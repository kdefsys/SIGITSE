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
  VisitSuspensionCause,
  VisitType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ACADEMIC_WATERMARK } from './academic-notice';
import { dateOnlyUtc, limaDate } from './business-calendar';
import { buildSuspensionActaPdf } from './closing-documents';
import { AssignInspectorDto } from './dto/assign-inspector.dto';
import { SuspendVisitDto } from './dto/suspend-visit.dto';
import { validateInspectionCatalogDraft } from './inspection-catalog';
import { asJsonField, buildRequestAccessWhere, findItseRequestDetail } from './itse-access.helper';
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
import {
  assertCanScheduleContinuation,
  evaluateVisitSuspension,
  SUSPENSION_CAUSE_META,
} from './visit-suspension';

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
    let latestSuspendedVisit: {
      id: number;
      suspensionCause: VisitSuspensionCause | null;
      suspensionRequiresClosure: boolean;
      suspendedAt: Date | null;
      suggestedResumeDate: Date | null;
    } | null = null;

    if (scheduleWindow) {
      previousActiveVisit = await this.prisma.inspectionVisit.findFirst({
        where: {
          itseRequestId,
          status: { in: ACTIVE_VISIT_STATUSES },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      });

      if (!previousActiveVisit && (isRescheduling || isSchedulingLiftingVisit)) {
        latestSuspendedVisit = await this.prisma.inspectionVisit.findFirst({
          where: {
            itseRequestId,
            status: VisitStatus.SUSPENDIDA,
          },
          orderBy: [{ suspendedAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            suspensionCause: true,
            suspensionRequiresClosure: true,
            suspendedAt: true,
            suggestedResumeDate: true,
          },
        });
        if (latestSuspendedVisit) {
          assertCanScheduleContinuation({
            latestSuspendedVisit,
            scheduledDate: scheduleWindow.scheduledDate,
            notes,
          });
        }
      }

      if ((isRescheduling || previousActiveVisit !== null) && !notes && !latestSuspendedVisit) {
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
      : latestSuspendedVisit
        ? (dto.visitType ?? VisitType.CONTINUACION)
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
            ...(latestSuspendedVisit && notes
              ? { resumptionCommunication: notes }
              : {}),
            originVisitId:
              previousActiveVisit?.id ??
              latestSuspendedVisit?.id ??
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
        : latestSuspendedVisit
          ? HISTORY_ACTION.VISIT_CONTINUATION_SCHEDULED
          : previousActiveVisit || isRescheduling
            ? HISTORY_ACTION.VISIT_RESCHEDULED
            : HISTORY_ACTION.VISIT_SCHEDULED;

      const dateLabel = dto.scheduledDate?.trim();
      const description = !scheduleWindow
        ? `Inspector ${inspector.name} asignado a la solicitud.`
        : latestSuspendedVisit
          ? `Visita de continuación programada (${VISIT_TYPE_LABELS[visitType]}) con ${inspector.name} para el ${dateLabel} de ${scheduleWindow.startTime} a ${scheduleWindow.endTime}.${notes ? ` Comunicación: ${notes}` : ''}`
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

  async suspendVisit(
    requestId: number,
    visitId: number,
    dto: SuspendVisitDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException(
        'Solo el inspector asignado puede suspender una visita en curso.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        expedienteNumber: true,
        inspectorId: true,
        inspectionRespondedAt: true,
        observationLifting: { select: { verificationMode: true } },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const isInitialFlow =
      request.status === RequestStatus.EN_REVISION && !request.inspectionRespondedAt;
    const isPresencialVerificationFlow =
      request.status === RequestStatus.EN_VERIFICACION &&
      request.observationLifting?.verificationMode ===
        LiftingVerificationMode.PRESENCIAL;
    if (!isInitialFlow && !isPresencialVerificationFlow) {
      throw new ConflictException(
        'La solicitud no tiene una etapa de diligencia suspendible en este momento.',
      );
    }

    const visit = await this.prisma.inspectionVisit.findFirst({
      where: { id: visitId, itseRequestId: requestId },
      select: {
        id: true,
        inspectorId: true,
        status: true,
      },
    });
    if (!visit) {
      throw new NotFoundException('Visita de inspección no encontrada.');
    }
    if (visit.inspectorId !== userId) {
      throw new ForbiddenException(
        'Solo el inspector responsable de la visita puede suspenderla.',
      );
    }
    if (
      visit.status !== VisitStatus.PROGRAMADA &&
      visit.status !== VisitStatus.INICIADA
    ) {
      throw new ConflictException(
        'Solo puede suspenderse una visita programada o iniciada.',
      );
    }

    const validatedCatalog =
      dto.catalogInspection !== undefined
        ? validateInspectionCatalogDraft(dto.catalogInspection)
        : undefined;

    const priorSuspendedVisits = await this.prisma.inspectionVisit.findMany({
      where: {
        itseRequestId: requestId,
        status: VisitStatus.SUSPENDIDA,
        id: { not: visitId },
      },
      select: { suspensionCause: true },
    });

    const suspendedAt = new Date();
    const startLima = new Date(`${limaDate(suspendedAt)}T00:00:00.000Z`);
    const holidayEnd = new Date(startLima);
    holidayEnd.setUTCDate(holidayEnd.getUTCDate() + 20);
    const holidays = await this.prisma.businessHoliday.findMany({
      where: {
        scope: 'LIMA',
        date: { gte: dateOnlyUtc(startLima), lte: dateOnlyUtc(holidayEnd) },
      },
      select: { date: true },
    });
    const holidayDates = new Set(
      holidays.map(({ date }) => date.toISOString().slice(0, 10)),
    );

    const requestRef = request.expedienteNumber ?? `EXP-${requestId}`;
    const evaluated = evaluateVisitSuspension({
      cause: dto.cause,
      detail: dto.detail,
      priorSuspendedVisits,
      suspendedAt,
      holidayDates,
      requestRef,
      visitId,
    });

    const causeMeta = SUSPENSION_CAUSE_META[dto.cause];

    await this.prisma.$transaction(async (transaction) => {
      if (validatedCatalog !== undefined) {
        await transaction.itseRequest.update({
          where: { id: requestId },
          data: { inspectionCatalogDraft: asJsonField(validatedCatalog) },
        });
      }

      await transaction.inspectionVisit.update({
        where: { id: visitId },
        data: {
          status: VisitStatus.SUSPENDIDA,
          suspensionCause: dto.cause,
          suspensionDetail: evaluated.detail,
          suspensionActaNumber: evaluated.actaNumber,
          suspendedAt,
          suspendedById: userId,
          suggestedResumeDate: evaluated.suggestedResumeDate,
          suspensionRequiresClosure: evaluated.requiresClosure,
        },
      });

      const suffix = evaluated.requiresClosure
        ? 'Reincidencia registrada: corresponde finalización y denegatoria motivada (Art. 12).'
        : evaluated.suggestedResumeDate
          ? `Continuación sugerida hasta el ${evaluated.suggestedResumeDate.toISOString().slice(0, 10)} (2 días hábiles).`
          : 'Reprogramación al cese del evento con comunicación de reanudación.';

      await this.requestStatusSubject.notify({
        transaction,
        requestId,
        actorId: userId,
        action: HISTORY_ACTION.VISIT_SUSPENDED,
        description: `Visita #${visitId} suspendida (${evaluated.actaNumber}) por ${causeMeta.label}: ${evaluated.detail}. ${suffix}`,
      });
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  async getSuspensionActaForDownload(
    requestId: number,
    visitId: number,
    userId: number,
    role: Role,
  ) {
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        expedienteNumber: true,
        establishmentBusinessName: true,
        establishmentAddress: true,
        establishmentDistrict: true,
        inspectionCatalogDraft: true,
        _count: { select: { inspectionPhotos: true } },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const visit = await this.prisma.inspectionVisit.findFirst({
      where: { id: visitId, itseRequestId: requestId },
      include: {
        inspector: { select: { name: true } },
      },
    });
    if (!visit) {
      throw new NotFoundException('Visita no encontrada.');
    }
    if (visit.status !== VisitStatus.SUSPENDIDA || !visit.suspensionCause) {
      throw new BadRequestException(
        'La visita indicada no tiene un acta de suspensión emitida.',
      );
    }

    const catalogDraft = request.inspectionCatalogDraft as
      | { items?: unknown[] }
      | null;
    const savedAnswersCount = Array.isArray(catalogDraft?.items)
      ? catalogDraft.items.length
      : 0;
    const actaNumber =
      visit.suspensionActaNumber ??
      `ACTA-SUSP-${request.expedienteNumber ?? `EXP-${requestId}`}-V${visit.id}`;

    const pdfBytes = await buildSuspensionActaPdf({
      actaNumber,
      expedienteNumber: request.expedienteNumber ?? `Solicitud #${request.id}`,
      establishmentBusinessName:
        request.establishmentBusinessName ?? 'Establecimiento registrado',
      establishmentAddress:
        request.establishmentAddress ?? visit.address,
      establishmentDistrict: request.establishmentDistrict ?? 'San Miguel',
      visitId: visit.id,
      visitTypeLabel: VISIT_TYPE_LABELS[visit.visitType],
      scheduledDateIso: visit.scheduledDate.toISOString().slice(0, 10),
      timeWindow: `${visit.startTime}-${visit.endTime}`,
      inspectorName: visit.inspector.name,
      cause: visit.suspensionCause,
      detail: visit.suspensionDetail ?? 'Sin detalle registrado.',
      suspendedAtIso: (visit.suspendedAt ?? new Date()).toISOString(),
      suggestedResumeDateIso: visit.suggestedResumeDate
        ? visit.suggestedResumeDate.toISOString().slice(0, 10)
        : null,
      requiresClosure: visit.suspensionRequiresClosure,
      savedAnswersCount,
      savedPhotosCount: request._count.inspectionPhotos,
      academicNotice: ACADEMIC_WATERMARK,
    });

    return {
      filename: `${actaNumber}.pdf`,
      buffer: Buffer.from(pdfBytes),
    };
  }
}
