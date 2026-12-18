import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LiftingVerificationMode,
  ObservationLiftingStatus,
  Prisma,
  RequestStatus,
  Role,
  VisitStatus,
  VisitType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AssignInspectorDto } from './dto/assign-inspector.dto';
import {
  assertStatusTransition,
  isAssignableStatus,
} from './itse-state-machine';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import {
  findOverlappingVisit,
  parseScheduledDate,
  validateVisitWindow,
} from './visit-schedule';

const ACTIVE_VISIT_STATUSES = [VisitStatus.PROGRAMADA, VisitStatus.INICIADA];

const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  INICIAL: 'visita inicial',
  CONTINUACION: 'continuación de diligencia',
  VERIFICACION_LEVANTAMIENTO: 'verificación de levantamiento',
};

@Injectable()
export class ItseVisitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
  ) {}

  async listInspectorSchedule(
    inspectorId: number,
    date: string | undefined,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo el funcionario puede consultar la agenda de inspectores.',
      );
    }
    const inspector = await this.prisma.user.findUnique({
      where: { id: inspectorId },
      select: { id: true, name: true, role: true },
    });
    if (!inspector || inspector.role !== Role.INSPECTOR) {
      throw new NotFoundException('Inspector no encontrado.');
    }

    const targetDate = date?.trim() ? parseScheduledDate(date.trim()) : undefined;
    const visits = await this.prisma.inspectionVisit.findMany({
      where: {
        inspectorId,
        status: { in: ACTIVE_VISIT_STATUSES },
        ...(targetDate ? { scheduledDate: targetDate } : {}),
      },
      include: {
        itseRequest: {
          select: { id: true, expedienteNumber: true, title: true },
        },
      },
      orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
    });

    return visits.map((visit) => ({
      id: visit.id,
      itseRequestId: visit.itseRequestId,
      expedienteNumber: visit.itseRequest.expedienteNumber,
      requestTitle: visit.itseRequest.title,
      scheduledDate: visit.scheduledDate,
      startTime: visit.startTime,
      endTime: visit.endTime,
      visitType: visit.visitType,
      status: visit.status,
    }));
  }

  async assignAndSchedule(
    itseRequestId: number,
    dto: AssignInspectorDto,
    role: Role,
    userId: number,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo un funcionario puede asignar inspectores o programar visitas.',
      );
    }

    const inspector = await this.prisma.user.findUnique({
      where: { id: dto.inspectorId },
      select: { id: true, name: true, role: true },
    });
    if (!inspector || inspector.role !== Role.INSPECTOR) {
      throw new BadRequestException(
        'El usuario seleccionado no tiene el rol de INSPECTOR.',
      );
    }

    const hasAnySchedule = Boolean(
      dto.scheduledDate || dto.startTime || dto.endTime,
    );
    const hasCompleteSchedule = Boolean(
      dto.scheduledDate && dto.startTime && dto.endTime,
    );
    if (hasAnySchedule && !hasCompleteSchedule) {
      throw new BadRequestException(
        'Para agendar la visita debes indicar fecha, hora de inicio y hora de fin.',
      );
    }

    const scheduleWindow = hasCompleteSchedule
      ? validateVisitWindow(dto.scheduledDate!, dto.startTime!, dto.endTime!)
      : null;

    const currentRequest = await this.prisma.itseRequest.findUnique({
      where: { id: itseRequestId },
      select: {
        status: true,
        inspectorId: true,
        inspectionRespondedAt: true,
        establishmentAddress: true,
        observationLifting: {
          select: {
            id: true,
            status: true,
            verificationMode: true,
            originVisitId: true,
          },
        },
      },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const isSchedulingLiftingVisit =
      currentRequest.status === RequestStatus.EN_VERIFICACION &&
      currentRequest.observationLifting?.status ===
        ObservationLiftingStatus.EN_VERIFICACION &&
      currentRequest.observationLifting?.verificationMode ===
        LiftingVerificationMode.PRESENCIAL;

    const isRescheduling = currentRequest.status === RequestStatus.EN_REVISION;
    if (isSchedulingLiftingVisit) {
      if (!scheduleWindow) {
        throw new BadRequestException(
          'Indica fecha y horario para programar la visita presencial de verificación.',
        );
      }
    } else if (isRescheduling) {
      if (currentRequest.inspectionRespondedAt) {
        throw new ConflictException(
          'La inspección ya tiene un resultado registrado; emite el dictamen correspondiente.',
        );
      }
      if (!scheduleWindow) {
        throw new BadRequestException(
          'Indica fecha y horario para reprogramar la visita o reasignar el inspector.',
        );
      }
    } else {
      if (
        currentRequest.status === RequestStatus.OBSERVADO &&
        currentRequest.observationLifting
      ) {
        throw new ConflictException(
          'El expediente tiene un levantamiento de observaciones abierto; espera la respuesta del administrado antes de verificar.',
        );
      }
      if (!isAssignableStatus(currentRequest.status)) {
        throw new ConflictException(
          'Solo se puede asignar inspector a una solicitud presentada.',
        );
      }
      assertStatusTransition(
        currentRequest.status,
        RequestStatus.EN_REVISION,
        'Solo se puede asignar inspector a una solicitud presentada.',
      );
    }

    const notes = dto.notes?.trim() || null;
    let previousActiveVisit: { id: number } | null = null;

    if (scheduleWindow) {
      previousActiveVisit = await this.prisma.inspectionVisit.findFirst({
        where: {
          itseRequestId,
          status: { in: ACTIVE_VISIT_STATUSES },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      });

      if ((isRescheduling || previousActiveVisit !== null) && !notes) {
        throw new BadRequestException(
          'Indica el motivo de la reprogramación o reasignación de visita.',
        );
      }

      const dayVisits = await this.prisma.inspectionVisit.findMany({
        where: {
          inspectorId: dto.inspectorId,
          scheduledDate: scheduleWindow.scheduledDate,
          status: { in: ACTIVE_VISIT_STATUSES },
        },
        select: {
          id: true,
          itseRequestId: true,
          scheduledDate: true,
          startTime: true,
          endTime: true,
          status: true,
          itseRequest: { select: { expedienteNumber: true } },
        },
      });

      const overlap = findOverlappingVisit(
        dayVisits,
        scheduleWindow,
        previousActiveVisit?.id,
      );
      if (overlap) {
        const ref =
          overlap.itseRequest?.expedienteNumber ??
          `solicitud #${overlap.itseRequestId}`;
        throw new ConflictException(
          `El inspector ${inspector.name} ya tiene una visita programada de ${overlap.startTime} a ${overlap.endTime} (${ref}).`,
        );
      }
    }

    const visitType = isSchedulingLiftingVisit
      ? VisitType.VERIFICACION_LEVANTAMIENTO
      : (dto.visitType ??
        (currentRequest.status === RequestStatus.OBSERVADO
          ? VisitType.VERIFICACION_LEVANTAMIENTO
          : VisitType.INICIAL));

    const preserveInspectionContext = isRescheduling || isSchedulingLiftingVisit;

    return this.prisma.$transaction(async (transaction) => {
      const request = preserveInspectionContext
        ? await transaction.itseRequest.update({
            where: { id: itseRequestId },
            data: { inspectorId: dto.inspectorId },
          })
        : await transaction.itseRequest.update({
            where: { id: itseRequestId },
            data: {
              inspectorId: dto.inspectorId,
              status: RequestStatus.EN_REVISION,
              inspectionResult: null,
              inspectionObservation: null,
              inspectionRespondedAt: null,
              inspectionChecklist: Prisma.DbNull,
              inspectionCatalogDraft: Prisma.DbNull,
            },
          });

      if (scheduleWindow) {
        if (previousActiveVisit) {
          await transaction.inspectionVisit.update({
            where: { id: previousActiveVisit.id },
            data: {
              status: VisitStatus.CANCELADA,
              cancelReason: notes ?? 'Reprogramación de visita.',
            },
          });
        }

        const createdVisit = await transaction.inspectionVisit.create({
          data: {
            itseRequestId,
            inspectorId: dto.inspectorId,
            visitType,
            status: VisitStatus.PROGRAMADA,
            scheduledDate: scheduleWindow.scheduledDate,
            startTime: scheduleWindow.startTime,
            endTime: scheduleWindow.endTime,
            address:
              currentRequest.establishmentAddress ??
              'Dirección registrada en el expediente',
            notes,
            originVisitId:
              previousActiveVisit?.id ??
              (isSchedulingLiftingVisit
                ? (currentRequest.observationLifting?.originVisitId ?? null)
                : null),
            scheduledById: userId,
          },
        });

        if (isSchedulingLiftingVisit && currentRequest.observationLifting) {
          await transaction.observationLifting.update({
            where: { id: currentRequest.observationLifting.id },
            data: { verificationVisitId: createdVisit.id },
          });
        }
      }

      const historyAction = !scheduleWindow
        ? HISTORY_ACTION.INSPECTOR_ASSIGNED
        : previousActiveVisit || isRescheduling
          ? HISTORY_ACTION.VISIT_RESCHEDULED
          : HISTORY_ACTION.VISIT_SCHEDULED;

      const dateLabel = dto.scheduledDate?.trim();
      const description = !scheduleWindow
        ? `Inspector ${inspector.name} asignado a la solicitud.`
        : previousActiveVisit || isRescheduling
          ? `Visita reprogramada (${VISIT_TYPE_LABELS[visitType]}) con ${inspector.name} para el ${dateLabel} de ${scheduleWindow.startTime} a ${scheduleWindow.endTime}. Motivo: ${notes}.`
          : `Visita programada (${VISIT_TYPE_LABELS[visitType]}) con ${inspector.name} para el ${dateLabel} de ${scheduleWindow.startTime} a ${scheduleWindow.endTime}.${notes ? ` Nota: ${notes}.` : ''}`;

      await this.requestStatusSubject.notify({
        transaction,
        requestId: itseRequestId,
        actorId: userId,
        action: historyAction,
        description,
        fromStatus: preserveInspectionContext ? undefined : currentRequest.status,
        toStatus: preserveInspectionContext ? undefined : request.status,
      });

      return request;
    });
  }
}
