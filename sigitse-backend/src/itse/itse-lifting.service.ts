import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  DocumentType,
  InspectionResult,
  LiftingItemOutcome,
  LiftingVerificationMode,
  ObservationLiftingStatus,
  Prisma,
  RequestStatus,
  Role,
  VisitStatus,
  VisitType,
} from '@prisma/client';
import { extname } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { calculateDueDate, dateOnlyUtc, limaDate } from './business-calendar';
import { RespondObservationLiftingDto } from './dto/respond-observation-lifting.dto';
import { ResolveObservationLiftingDto } from './dto/resolve-observation-lifting.dto';
import { SelectLiftingVerificationModeDto } from './dto/select-lifting-verification-mode.dto';
import { validateImageFile } from './image-validation';
import {
  buildRequestAccessWhere,
  findItseRequestDetail,
} from './itse-access.helper';
import { assertStatusTransition } from './itse-state-machine';
import {
  isLiftingResponseLate,
  LiftableObservationSeed,
  validateLiftingBusinessDays,
  validateLiftingResolution,
} from './observation-lifting';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { removeUploadedFile, validatePdfFile } from './pdf-validation';
import { FileStorageService } from '../storage/file-storage.service';

const CALENDAR_SCOPE = 'LIMA';
const MAX_LIFTING_EVIDENCE_FILES = 20;

export interface OpenObservationLiftingParams {
  requestId: number;
  actorId: number;
  originVisitId?: number | null;
  businessDays?: number | null;
  items: LiftableObservationSeed[];
  summaryText?: string;
}

@Injectable()
export class ItseLiftingService {
  private readonly defaultFileStorage = new FileStorageService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
    @Optional() private readonly fileStorage?: FileStorageService,
  ) {}

  private get storage(): FileStorageService {
    return this.fileStorage ?? this.defaultFileStorage;
  }

  async openLiftingInTx(
    transaction: Prisma.TransactionClient,
    params: OpenObservationLiftingParams,
  ): Promise<{ id: number; dueAt: Date; grantedBusinessDays: number }> {
    const existing = await transaction.observationLifting.findUnique({
      where: { itseRequestId: params.requestId },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'El expediente ya agotó su única oportunidad de levantamiento de observaciones.',
      );
    }

    if (!params.items.length) {
      throw new BadRequestException(
        'Debe registrarse al menos una observación subsanable para abrir el levantamiento.',
      );
    }

    const grantedBusinessDays = validateLiftingBusinessDays(params.businessDays);
    const publishedAt = new Date();
    const dueAt = await this.calculateLiftingDueAt(
      transaction,
      publishedAt,
      grantedBusinessDays,
    );

    const lifting = await transaction.observationLifting.create({
      data: {
        itseRequestId: params.requestId,
        status: ObservationLiftingStatus.PENDIENTE,
        grantedBusinessDays,
        publishedAt,
        dueAt,
        createdById: params.actorId,
        originVisitId: params.originVisitId ?? null,
        items: {
          create: params.items.map((item) => ({
            itemCode: item.itemCode,
            itemLabel: item.itemLabel,
            originalDetail: item.originalDetail,
            outcome: LiftingItemOutcome.PENDIENTE,
          })),
        },
      },
      select: { id: true, dueAt: true, grantedBusinessDays: true },
    });

    await this.requestStatusSubject.notify({
      transaction,
      requestId: params.requestId,
      actorId: params.actorId,
      action: HISTORY_ACTION.OBSERVATION_LIFTING_OPENED,
      description: [
        `Se habilitó levantamiento de ${params.items.length} observación(es) por ${grantedBusinessDays} día(s) hábil(es) (vence ${dueAt.toISOString().slice(0, 10)}).`,
        params.summaryText?.trim() || null,
      ]
        .filter(Boolean)
        .join(' '),
      fromStatus: RequestStatus.EN_REVISION,
      toStatus: RequestStatus.OBSERVADO,
    });

    return lifting;
  }

  async uploadEvidence(
    requestId: number,
    file: Express.Multer.File,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO) {
      await removeUploadedFile(file?.path);
      throw new ForbiddenException(
        'Solo el administrado propietario puede adjuntar evidencias de levantamiento.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        observationLifting: {
          select: {
            id: true,
            status: true,
            respondedAt: true,
            _count: { select: { documents: true } },
          },
        },
      },
    });
    if (!request) {
      await removeUploadedFile(file?.path);
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const lifting = request.observationLifting;
    if (
      !lifting ||
      request.status !== RequestStatus.OBSERVADO ||
      lifting.status !== ObservationLiftingStatus.PENDIENTE ||
      lifting.respondedAt !== null
    ) {
      await removeUploadedFile(file?.path);
      throw new ConflictException(
        'Solo puedes adjuntar evidencias mientras el levantamiento de observaciones esté abierto.',
      );
    }

    if (lifting._count.documents >= MAX_LIFTING_EVIDENCE_FILES) {
      await removeUploadedFile(file?.path);
      throw new BadRequestException(
        `Se admite un máximo de ${MAX_LIFTING_EVIDENCE_FILES} evidencias por levantamiento.`,
      );
    }

    const extension = extname(file.originalname || '').toLowerCase();
    if (extension === '.pdf') {
      await validatePdfFile(file);
    } else {
      await validateImageFile(file);
    }

    const storedPath = await this.storage.persistUploadedFile(file);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const latestDoc = await transaction.document.findFirst({
          where: {
            itseRequestId: requestId,
            documentType: DocumentType.LEVANTAMIENTO_OBSERVACIONES,
          },
          orderBy: [{ version: 'desc' }, { id: 'desc' }],
          select: { version: true },
        });
        const nextVersion = (latestDoc?.version ?? 0) + 1;

        const document = await transaction.document.create({
          data: {
            filename: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            path: storedPath,
            documentType: DocumentType.LEVANTAMIENTO_OBSERVACIONES,
            version: nextVersion,
            itseRequestId: requestId,
            observationLiftingId: lifting.id,
          },
          select: {
            id: true,
            documentType: true,
            version: true,
            observationLiftingId: true,
            originalName: true,
            mimeType: true,
            size: true,
            createdAt: true,
          },
        });

        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.OBSERVATION_LIFTING_EVIDENCE_UPLOADED,
          description: `Se adjuntó evidencia de levantamiento v${nextVersion}: ${file.originalname}.`,
        });

        return document;
      });
    } catch (error) {
      await this.storage.deleteStoredFile(storedPath);
      throw error;
    }
  }

  async respondLifting(
    requestId: number,
    dto: RespondObservationLiftingDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException(
        'Solo el propietario puede presentar el levantamiento de observaciones.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        observationLifting: {
          select: {
            id: true,
            status: true,
            dueAt: true,
            respondedAt: true,
            items: { select: { id: true, itemCode: true } },
          },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const lifting = request.observationLifting;
    if (!lifting) {
      throw new ConflictException(
        'El expediente no cuenta con un levantamiento de observaciones habilitado.',
      );
    }
    if (
      request.status !== RequestStatus.OBSERVADO ||
      lifting.status !== ObservationLiftingStatus.PENDIENTE ||
      lifting.respondedAt !== null
    ) {
      throw new ConflictException(
        'El levantamiento de observaciones ya fue respondido o el expediente no admite nuevas presentaciones.',
      );
    }

    const responseNote = dto.responseNote.trim();
    if (!responseNote) {
      throw new BadRequestException(
        'Describe las acciones ejecutadas para levantar las observaciones.',
      );
    }

    const itemByCode = new Map(
      lifting.items.map((item) => [item.itemCode, item.id]),
    );
    const normalizedItemResponses: Array<{ id: number; response: string }> = [];
    const seenItemCodes = new Set<string>();
    for (const itemResp of dto.itemResponses ?? []) {
      const code = itemResp.itemCode.trim();
      const targetId = itemByCode.get(code);
      if (!targetId) {
        throw new BadRequestException(
          `El código "${itemResp.itemCode}" no pertenece a las observaciones del expediente.`,
        );
      }
      if (seenItemCodes.has(code)) {
        throw new BadRequestException(
          `La respuesta para ${code} está duplicada.`,
        );
      }
      const text = itemResp.response.trim();
      if (!text) {
        throw new BadRequestException(
          `La respuesta para la observación ${code} no puede estar vacía.`,
        );
      }
      seenItemCodes.add(code);
      normalizedItemResponses.push({ id: targetId, response: text });
    }

    const submittedAt = new Date();
    const isLate = isLiftingResponseLate(lifting.dueAt, submittedAt);

    if (!isLate) {
      assertStatusTransition(
        request.status,
        RequestStatus.LEVANTAMIENTO_PRESENTADO,
      );
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.observationLifting.update({
        where: { id: lifting.id },
        data: {
          status: isLate
            ? ObservationLiftingStatus.PENDIENTE
            : ObservationLiftingStatus.PRESENTADO,
          responseNote,
          respondedAt: submittedAt,
          respondedById: userId,
          isLate,
        },
      });

      for (const itemResp of normalizedItemResponses) {
        await transaction.observationLiftingItem.update({
          where: { id: itemResp.id },
          data: { applicantResponse: itemResp.response },
        });
      }

      if (isLate) {
        await transaction.itseRequest.update({
          where: { id: requestId },
          data: {
            subsanationNote: responseNote,
            subsanationSubmittedAt: submittedAt,
          },
        });
        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.OBSERVATION_LIFTING_LATE_RECEIVED,
          description: `Recepción tardía de levantamiento registrada fuera del plazo (${lifting.dueAt.toISOString().slice(0, 10)}). No habilita verificación; queda a decisión motivada del funcionario: ${responseNote}`,
          fromStatus: RequestStatus.OBSERVADO,
          toStatus: RequestStatus.OBSERVADO,
        });
      } else {
        await transaction.itseRequest.update({
          where: { id: requestId },
          data: {
            status: RequestStatus.LEVANTAMIENTO_PRESENTADO,
            subsanationNote: responseNote,
            subsanationSubmittedAt: submittedAt,
          },
        });
        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.OBSERVATION_LIFTING_SUBMITTED,
          description: `El administrado presentó el levantamiento de observaciones dentro del plazo: ${responseNote}`,
          fromStatus: RequestStatus.OBSERVADO,
          toStatus: RequestStatus.LEVANTAMIENTO_PRESENTADO,
        });
      }
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  async selectVerificationMode(
    requestId: number,
    dto: SelectLiftingVerificationModeDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException(
        'Solo el inspector asignado puede definir el medio de verificación del levantamiento.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        observationLifting: {
          select: { id: true, status: true, isLate: true },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const lifting = request.observationLifting;
    if (
      !lifting ||
      request.status !== RequestStatus.LEVANTAMIENTO_PRESENTADO ||
      lifting.status !== ObservationLiftingStatus.PRESENTADO ||
      lifting.isLate
    ) {
      throw new ConflictException(
        'El expediente no tiene un levantamiento presentado en plazo pendiente de verificación.',
      );
    }

    assertStatusTransition(request.status, RequestStatus.EN_VERIFICACION);
    const notes = dto.notes?.trim() || null;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.observationLifting.update({
        where: { id: lifting.id },
        data: {
          status: ObservationLiftingStatus.EN_VERIFICACION,
          verificationMode: dto.mode,
          verificationStartedAt: new Date(),
          verificationStartedById: userId,
        },
      });
      await transaction.itseRequest.update({
        where: { id: requestId },
        data: { status: RequestStatus.EN_VERIFICACION },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId,
        actorId: userId,
        action: HISTORY_ACTION.OBSERVATION_LIFTING_VERIFICATION_STARTED,
        description: [
          dto.mode === LiftingVerificationMode.DOCUMENTAL
            ? 'Inspector inició verificación documental del levantamiento (sin visita física).'
            : 'Inspector solicitó verificación presencial del levantamiento (pendiente de programación municipal).',
          notes,
        ]
          .filter(Boolean)
          .join(' '),
        fromStatus: RequestStatus.LEVANTAMIENTO_PRESENTADO,
        toStatus: RequestStatus.EN_VERIFICACION,
      });
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  async resolveLifting(
    requestId: number,
    dto: ResolveObservationLiftingDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException(
        'Solo el inspector asignado puede registrar la verificación del levantamiento.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        observationLifting: {
          select: {
            id: true,
            status: true,
            verificationMode: true,
            verificationVisitId: true,
            items: { select: { id: true, itemCode: true } },
          },
        },
        visits: {
          where: { visitType: VisitType.VERIFICACION_LEVANTAMIENTO },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true, status: true, inspectorId: true },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const lifting = request.observationLifting;
    if (
      !lifting ||
      request.status !== RequestStatus.EN_VERIFICACION ||
      lifting.status !== ObservationLiftingStatus.EN_VERIFICACION ||
      !lifting.verificationMode
    ) {
      throw new ConflictException(
        'El expediente no se encuentra en verificación de levantamiento.',
      );
    }

    const mode = lifting.verificationMode;
    if (mode === LiftingVerificationMode.PRESENCIAL) {
      const validVisits = request.visits.filter(
        (visit) => visit.status !== VisitStatus.CANCELADA,
      );
      if (!lifting.verificationVisitId && validVisits.length === 0) {
        throw new ConflictException(
          'El funcionario debe agendar primero la visita presencial de verificación.',
        );
      }
      const suspendedWithoutNext = validVisits[0]?.status === VisitStatus.SUSPENDIDA;
      if (suspendedWithoutNext) {
        throw new ConflictException(
          'La visita de verificación está suspendida; solicita al funcionario programar una continuación antes de resolver.',
        );
      }
    }

    const validated = validateLiftingResolution(lifting.items, dto.items);
    assertStatusTransition(request.status, RequestStatus.EN_REVISION);

    const itemIdByCode = new Map(
      lifting.items.map((item) => [item.itemCode, item.id]),
    );
    const now = new Date();
    const nextResult = validated.allResolvedConforming
      ? InspectionResult.CONFORME
      : InspectionResult.CON_OBSERVACIONES;
    const summary =
      dto.summary?.trim() ||
      (validated.allResolvedConforming
        ? `Verificación ${mode === LiftingVerificationMode.DOCUMENTAL ? 'documental' : 'presencial'} conforme: ${validated.passedCount} observación(es) subsanada(s).`
        : `Verificación ${mode === LiftingVerificationMode.DOCUMENTAL ? 'documental' : 'presencial'} con observaciones persistentes (${validated.failedCount} pendiente(s)).`);

    await this.prisma.$transaction(async (transaction) => {
      for (const decision of validated.normalizedDecisions) {
        const targetId = itemIdByCode.get(decision.itemCode)!;
        await transaction.observationLiftingItem.update({
          where: { id: targetId },
          data: {
            outcome:
              decision.outcome === 'CUMPLE'
                ? LiftingItemOutcome.CUMPLE
                : LiftingItemOutcome.NO_CUMPLE,
            verificationNote: decision.verificationNote,
            verificationMode: mode,
            evidenceSummary: decision.evidenceSummary,
            verifiedAt: now,
            verifiedById: userId,
          },
        });
      }

      await transaction.observationLifting.update({
        where: { id: lifting.id },
        data: {
          status: validated.allResolvedConforming
            ? ObservationLiftingStatus.RESUELTO_CONFORME
            : ObservationLiftingStatus.RESUELTO_CON_OBSERVACIONES,
          resolutionSummary: summary,
          resolvedAt: now,
          resolvedById: userId,
        },
      });

      if (mode === LiftingVerificationMode.PRESENCIAL) {
        await transaction.inspectionVisit.updateMany({
          where: {
            itseRequestId: requestId,
            visitType: VisitType.VERIFICACION_LEVANTAMIENTO,
            status: { in: [VisitStatus.PROGRAMADA, VisitStatus.INICIADA] },
          },
          data: { status: VisitStatus.FINALIZADA },
        });
      }

      await transaction.itseRequest.update({
        where: { id: requestId },
        data: {
          status: RequestStatus.EN_REVISION,
          inspectionResult: nextResult,
          inspectionRespondedAt: now,
        },
      });

      await this.requestStatusSubject.notify({
        transaction,
        requestId,
        actorId: userId,
        action: HISTORY_ACTION.OBSERVATION_LIFTING_RESOLVED,
        description: `${summary} Resultado actualizado a ${nextResult} (se conservan los antecedentes originales).`,
        fromStatus: RequestStatus.EN_VERIFICACION,
        toStatus: RequestStatus.EN_REVISION,
      });
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  private async calculateLiftingDueAt(
    transaction: Prisma.TransactionClient,
    publishedAt: Date,
    businessDays: number,
  ): Promise<Date> {
    const startDate = new Date(`${limaDate(publishedAt)}T00:00:00.000Z`);
    const windowEnd = new Date(startDate);
    windowEnd.setUTCDate(windowEnd.getUTCDate() + 30);

    const holidays = await transaction.businessHoliday.findMany({
      where: {
        scope: CALENDAR_SCOPE,
        date: { gte: dateOnlyUtc(startDate), lte: dateOnlyUtc(windowEnd) },
      },
      select: { date: true },
    });

    return calculateDueDate(
      publishedAt,
      new Set(holidays.map(({ date }) => date.toISOString().slice(0, 10))),
      businessDays,
    );
  }
}
