import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  InspectionSyncOperationType,
  InspectionSyncStatus,
  Role,
  VisitStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FileStorageService } from '../storage/file-storage.service';
import { DismissSyncConflictDto } from './dto/dismiss-sync-conflict.dto';
import { SyncInspectionDraftDto } from './dto/sync-inspection-draft.dto';
import { SyncInspectionPhotoDto } from './dto/sync-inspection-photo.dto';
import { validateImageFile } from './image-validation';
import {
  isValidCatalogItemCode,
  validateInspectionCatalogDraft,
} from './inspection-catalog';
import { evaluateSyncPreconditions } from './inspection-sync';
import { asJsonField, findItseRequestDetail } from './itse-access.helper';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { removeUploadedFile } from './pdf-validation';

const MAX_INSPECTION_PHOTOS = 40;

@Injectable()
export class ItseSyncService {
  private readonly defaultFileStorage = new FileStorageService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
    @Optional() private readonly fileStorage?: FileStorageService,
  ) {}

  private get storage(): FileStorageService {
    return this.fileStorage ?? this.defaultFileStorage;
  }

  async syncDraft(
    requestId: number,
    dto: SyncInspectionDraftDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException(
        'Solo un inspector puede sincronizar avances de inspección.',
      );
    }

    const clientOperationId = dto.clientOperationId.trim();
    const existing = await this.prisma.inspectionSyncOperation.findUnique({
      where: { clientOperationId },
    });
    if (existing) {
      if (existing.actorId !== userId || existing.itseRequestId !== requestId) {
        throw new ConflictException(
          'El identificador de operación ya fue utilizado en otro contexto.',
        );
      }
      return this.formatReplayResponse(existing, requestId, userId, role);
    }

    const validatedDraft = validateInspectionCatalogDraft(dto.catalogInspection);
    const context = await this.loadInspectorContext(requestId, userId);

    const decision = evaluateSyncPreconditions({
      isCurrentInspector: context.isCurrentInspector,
      hasHistoricalVisit: context.hasHistoricalVisit,
      requestStatus: context.request.status,
      inspectionRespondedAt: context.request.inspectionRespondedAt,
      activeVisitId: context.activeVisitId,
      submittedVisitId: dto.visitId,
      baseRevision: dto.baseRevision,
      currentRevision: context.request.inspectionRevision,
    });

    if (decision.kind === 'NOT_FOUND') {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (decision.kind === 'TERMINAL_FORBIDDEN') {
      throw new ConflictException(
        'El expediente ya concluyó y no admite sincronizaciones posteriores.',
      );
    }

    const clientRecordedAt = new Date(dto.clientRecordedAt);

    if (decision.kind === 'CONFLICT') {
      const quarantined = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.inspectionSyncOperation.create({
          data: {
            clientOperationId,
            itseRequestId: requestId,
            visitId: dto.visitId ?? null,
            actorId: userId,
            operationType: InspectionSyncOperationType.SAVE_DRAFT,
            status: InspectionSyncStatus.CONFLICTO,
            baseRevision: dto.baseRevision ?? null,
            clientRecordedAt,
            conflictReason: decision.reason,
            payload: asJsonField(validatedDraft),
          },
        });
        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.SYNC_CONFLICT_DETECTED,
          description: `Envío offline de borrador en cuarentena (${clientOperationId}): ${decision.reason}`,
        });
        return created;
      });

      return {
        operation: this.serializeOperation(quarantined),
        idempotentReplay: false,
        conflict: true,
        inspectionRevision: null,
        request: null,
      };
    }

    const result = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.itseRequest.update({
        where: { id: requestId },
        data: {
          inspectionCatalogDraft: asJsonField(validatedDraft),
          inspectionRevision: { increment: 1 },
        },
        select: { inspectionRevision: true },
      });

      const started = await transaction.inspectionVisit.updateMany({
        where: {
          itseRequestId: requestId,
          inspectorId: userId,
          status: VisitStatus.PROGRAMADA,
        },
        data: { status: VisitStatus.INICIADA },
      });
      if (started.count > 0) {
        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.VISIT_STARTED,
          description:
            'El inspector inició el llenado del catálogo CAT-ITSE-POST-2018 desde modo offline.',
        });
      }

      const operation = await transaction.inspectionSyncOperation.create({
        data: {
          clientOperationId,
          itseRequestId: requestId,
          visitId: dto.visitId ?? context.activeVisitId,
          actorId: userId,
          operationType: InspectionSyncOperationType.SAVE_DRAFT,
          status: InspectionSyncStatus.APLICADO,
          baseRevision: dto.baseRevision ?? null,
          clientRecordedAt,
        },
      });

      return { operation, nextRevision: updated.inspectionRevision };
    });

    return {
      operation: this.serializeOperation(result.operation),
      idempotentReplay: false,
      conflict: false,
      inspectionRevision: result.nextRevision,
      request: await findItseRequestDetail(this.prisma, requestId, userId, role),
    };
  }

  async syncPhoto(
    requestId: number,
    file: Express.Multer.File,
    dto: SyncInspectionPhotoDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      await removeUploadedFile(file?.path);
      throw new ForbiddenException(
        'Solo un inspector puede sincronizar fotografías de inspección.',
      );
    }

    const clientOperationId = dto.clientOperationId.trim();
    const existing = await this.prisma.inspectionSyncOperation.findUnique({
      where: { clientOperationId },
    });
    if (existing) {
      await removeUploadedFile(file?.path);
      if (existing.actorId !== userId || existing.itseRequestId !== requestId) {
        throw new ConflictException(
          'El identificador de operación ya fue utilizado en otro contexto.',
        );
      }
      return this.formatReplayResponse(existing, requestId, userId, role);
    }

    try {
      await validateImageFile(file);
    } catch (error) {
      await removeUploadedFile(file?.path);
      throw error;
    }

    const caption = dto.caption.trim();
    if (!caption) {
      await removeUploadedFile(file.path);
      throw new BadRequestException(
        'Ingresa una descripción para la fotografía sincronizada.',
      );
    }

    const itemCode = dto.itemCode?.trim() || null;
    if (itemCode && !isValidCatalogItemCode(itemCode)) {
      await removeUploadedFile(file.path);
      throw new BadRequestException(
        `El código de ítem ${itemCode} no pertenece al catálogo CAT-ITSE-POST-2018.`,
      );
    }

    let context: Awaited<ReturnType<typeof this.loadInspectorContext>>;
    try {
      context = await this.loadInspectorContext(requestId, userId);
    } catch (error) {
      await removeUploadedFile(file.path);
      throw error;
    }

    const decision = evaluateSyncPreconditions({
      isCurrentInspector: context.isCurrentInspector,
      hasHistoricalVisit: context.hasHistoricalVisit,
      requestStatus: context.request.status,
      inspectionRespondedAt: context.request.inspectionRespondedAt,
      activeVisitId: context.activeVisitId,
      submittedVisitId: dto.visitId,
      baseRevision: dto.baseRevision,
      currentRevision: context.request.inspectionRevision,
    });

    if (decision.kind === 'NOT_FOUND') {
      await removeUploadedFile(file.path);
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (decision.kind === 'TERMINAL_FORBIDDEN') {
      await removeUploadedFile(file.path);
      throw new ConflictException(
        'El expediente ya concluyó y no admite sincronizaciones posteriores.',
      );
    }

    const clientRecordedAt = new Date(dto.clientRecordedAt);

    if (decision.kind === 'CONFLICT') {
      const quarantinedPath = await this.storage.persistUploadedFile(file);
      try {
        const quarantined = await this.prisma.$transaction(async (transaction) => {
          const created = await transaction.inspectionSyncOperation.create({
            data: {
              clientOperationId,
              itseRequestId: requestId,
              visitId: dto.visitId ?? null,
              actorId: userId,
              operationType: InspectionSyncOperationType.UPLOAD_PHOTO,
              status: InspectionSyncStatus.CONFLICTO,
              baseRevision: dto.baseRevision ?? null,
              clientRecordedAt,
              conflictReason: decision.reason,
              quarantinedPhotoPath: quarantinedPath,
              payload: {
                caption,
                itemCode,
                originalName: file.originalname,
                mimeType: file.mimetype,
                size: file.size,
              },
            },
          });
          await this.requestStatusSubject.notify({
            transaction,
            requestId,
            actorId: userId,
            action: HISTORY_ACTION.SYNC_CONFLICT_DETECTED,
            description: `Fotografía offline en cuarentena (${clientOperationId}): ${decision.reason}`,
          });
          return created;
        });

        return {
          operation: this.serializeOperation(quarantined),
          idempotentReplay: false,
          conflict: true,
          inspectionRevision: null,
          photo: null,
        };
      } catch (error) {
        await this.storage.deleteStoredFile(quarantinedPath);
        throw error;
      }
    }

    const currentPhotoCount = await this.prisma.inspectionPhoto.count({
      where: { itseRequestId: requestId },
    });
    if (currentPhotoCount >= MAX_INSPECTION_PHOTOS) {
      await removeUploadedFile(file.path);
      throw new ConflictException(
        `Se alcanzó el máximo de ${MAX_INSPECTION_PHOTOS} fotografías por expediente.`,
      );
    }

    const storedPath = await this.storage.persistUploadedFile(file);
    try {
      const result = await this.prisma.$transaction(async (transaction) => {
        const photo = await transaction.inspectionPhoto.create({
          data: {
            itseRequestId: requestId,
            visitId: context.activeVisitId,
            itemCode,
            caption,
            filename: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            path: storedPath,
            uploadedById: userId,
            clientOperationId,
          },
        });

        const operation = await transaction.inspectionSyncOperation.create({
          data: {
            clientOperationId,
            itseRequestId: requestId,
            visitId: dto.visitId ?? context.activeVisitId,
            actorId: userId,
            operationType: InspectionSyncOperationType.UPLOAD_PHOTO,
            status: InspectionSyncStatus.APLICADO,
            baseRevision: dto.baseRevision ?? null,
            clientRecordedAt,
          },
        });

        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.INSPECTION_PHOTO_UPLOADED,
          description: itemCode
            ? `Fotografía sincronizada para el ítem ${itemCode}: ${caption}.`
            : `Fotografía sincronizada en el panel general: ${caption}.`,
        });

        return { photo, operation };
      });

      return {
        operation: this.serializeOperation(result.operation),
        idempotentReplay: false,
        conflict: false,
        inspectionRevision: context.request.inspectionRevision,
        photo: result.photo,
      };
    } catch (error) {
      await this.storage.deleteStoredFile(storedPath);
      throw error;
    }
  }

  async dismissConflict(
    requestId: number,
    operationId: number,
    dto: DismissSyncConflictDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo un funcionario puede resolver conflictos de sincronización.',
      );
    }

    const note = dto.note.trim();
    if (!note) {
      throw new BadRequestException(
        'Indica el motivo para conservar la versión vigente y descartar el conflicto.',
      );
    }

    const operation = await this.prisma.inspectionSyncOperation.findFirst({
      where: { id: operationId, itseRequestId: requestId },
    });
    if (!operation) {
      throw new NotFoundException('Operación de sincronización no encontrada.');
    }
    if (operation.status !== InspectionSyncStatus.CONFLICTO) {
      throw new ConflictException(
        'La operación indicada no tiene un conflicto pendiente de resolución.',
      );
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.inspectionSyncOperation.update({
        where: { id: operationId },
        data: {
          status: InspectionSyncStatus.DESCARTADO,
          resolvedAt: new Date(),
          resolvedById: userId,
          resolutionNote: note,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId,
        actorId: userId,
        action: HISTORY_ACTION.SYNC_CONFLICT_RESOLVED,
        description: `Conflicto de sincronización #${operationId} (${operation.clientOperationId}) descartado conservando la versión vigente: ${note}`,
      });
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  private async loadInspectorContext(requestId: number, userId: number) {
    const request = await this.prisma.itseRequest.findUnique({
      where: { id: requestId },
      select: {
        id: true,
        status: true,
        inspectorId: true,
        inspectionRespondedAt: true,
        inspectionRevision: true,
        visits: {
          where: {
            OR: [
              { status: { in: [VisitStatus.PROGRAMADA, VisitStatus.INICIADA] } },
              { inspectorId: userId },
            ],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            inspectorId: true,
            status: true,
          },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const activeVisit = request.visits.find(
      (visit) =>
        visit.status === VisitStatus.PROGRAMADA ||
        visit.status === VisitStatus.INICIADA,
    );
    const hasHistoricalVisit = request.visits.some(
      (visit) => visit.inspectorId === userId,
    );

    return {
      request,
      isCurrentInspector: request.inspectorId === userId,
      hasHistoricalVisit,
      activeVisitId: activeVisit?.id ?? null,
    };
  }

  private async formatReplayResponse(
    existing: {
      id: number;
      clientOperationId: string;
      operationType: InspectionSyncOperationType;
      status: InspectionSyncStatus;
      conflictReason: string | null;
      clientRecordedAt: Date;
      receivedAt: Date;
    },
    requestId: number,
    userId: number,
    role: Role,
  ) {
    if (existing.status === InspectionSyncStatus.CONFLICTO) {
      return {
        operation: this.serializeOperation(existing),
        idempotentReplay: true,
        conflict: true,
        inspectionRevision: null,
        request: null,
      };
    }

    const photo =
      existing.operationType === InspectionSyncOperationType.UPLOAD_PHOTO
        ? await this.prisma.inspectionPhoto.findUnique({
            where: { clientOperationId: existing.clientOperationId },
          })
        : null;
    const reqState = await this.prisma.itseRequest.findUnique({
      where: { id: requestId },
      select: { inspectionRevision: true, inspectorId: true },
    });

    return {
      operation: this.serializeOperation(existing),
      idempotentReplay: true,
      conflict: false,
      inspectionRevision: reqState?.inspectionRevision ?? null,
      photo,
      request:
        existing.operationType === InspectionSyncOperationType.SAVE_DRAFT &&
        reqState?.inspectorId === userId
          ? await findItseRequestDetail(this.prisma, requestId, userId, role)
          : null,
    };
  }

  private serializeOperation(op: {
    id: number;
    clientOperationId: string;
    operationType: InspectionSyncOperationType;
    status: InspectionSyncStatus;
    conflictReason: string | null;
    clientRecordedAt: Date;
    receivedAt: Date;
  }) {
    return {
      id: op.id,
      clientOperationId: op.clientOperationId,
      operationType: op.operationType,
      status: op.status,
      conflictReason: op.conflictReason,
      clientRecordedAt: op.clientRecordedAt,
      receivedAt: op.receivedAt,
    };
  }
}
