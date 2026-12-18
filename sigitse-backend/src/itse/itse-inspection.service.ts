import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  LiftingVerificationMode,
  RequestStatus,
  Role,
  VisitStatus,
  VisitType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FileStorageService } from '../storage/file-storage.service';
import { SaveInspectionDraftDto } from './dto/save-inspection-draft.dto';
import { UploadInspectionPhotoDto } from './dto/upload-inspection-photo.dto';
import { validateImageFile } from './image-validation';
import {
  isValidCatalogItemCode,
  validateInspectionCatalogDraft,
} from './inspection-catalog';
import {
  asJsonField,
  buildRequestAccessWhere,
  ensureItseRequestAccess,
  findItseRequestDetail,
} from './itse-access.helper';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { removeUploadedFile } from './pdf-validation';

const MAX_INSPECTION_PHOTOS = 40;

@Injectable()
export class ItseInspectionService {
  private readonly defaultFileStorage = new FileStorageService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
    @Optional() private readonly fileStorage?: FileStorageService,
  ) {}

  private get storage(): FileStorageService {
    return this.fileStorage ?? this.defaultFileStorage;
  }

  async saveDraft(
    requestId: number,
    dto: SaveInspectionDraftDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException(
        'Solo el inspector asignado puede guardar avances de inspección.',
      );
    }
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: { id: true, status: true, inspectionRespondedAt: true },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (
      request.status !== RequestStatus.EN_REVISION ||
      request.inspectionRespondedAt
    ) {
      throw new ConflictException(
        'La inspección ya fue finalizada o no se encuentra en curso.',
      );
    }

    const validatedDraft = validateInspectionCatalogDraft(dto.catalogInspection);

    await this.prisma.$transaction(async (transaction) => {
      await transaction.itseRequest.update({
        where: { id: requestId },
        data: {
          inspectionCatalogDraft: asJsonField(validatedDraft),
          inspectionRevision: { increment: 1 },
        },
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
            'El inspector inició el llenado en campo del catálogo CAT-ITSE-POST-2018 (67 verificaciones).',
        });
      }
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  async uploadPhoto(
    requestId: number,
    file: Express.Multer.File,
    dto: UploadInspectionPhotoDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      await removeUploadedFile(file?.path);
      throw new ForbiddenException(
        'Solo el inspector asignado puede adjuntar fotografías de inspección.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        inspectionRespondedAt: true,
        _count: { select: { inspectionPhotos: true } },
        observationLifting: {
          select: { id: true, status: true, verificationMode: true },
        },
        visits: {
          where: {
            inspectorId: userId,
            status: { in: [VisitStatus.PROGRAMADA, VisitStatus.INICIADA] },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { id: true, status: true, visitType: true },
        },
      },
    });
    if (!request) {
      await removeUploadedFile(file?.path);
      throw new NotFoundException('Solicitud no encontrada.');
    }
    const activeVisit = request.visits[0] ?? null;
    const canUploadInInitial =
      request.status === RequestStatus.EN_REVISION && !request.inspectionRespondedAt;
    const canUploadInPresencialVerification =
      request.status === RequestStatus.EN_VERIFICACION &&
      request.observationLifting?.verificationMode ===
        LiftingVerificationMode.PRESENCIAL &&
      activeVisit?.visitType === VisitType.VERIFICACION_LEVANTAMIENTO;

    if (!canUploadInInitial && !canUploadInPresencialVerification) {
      await removeUploadedFile(file?.path);
      throw new ConflictException(
        'No puedes adjuntar fotografías fuera de una inspección o visita de verificación activa.',
      );
    }
    if (request._count.inspectionPhotos >= MAX_INSPECTION_PHOTOS) {
      await removeUploadedFile(file?.path);
      throw new BadRequestException(
        `Se admite un máximo de ${MAX_INSPECTION_PHOTOS} fotografías por expediente.`,
      );
    }

    const caption = dto.caption?.trim();
    if (!caption) {
      await removeUploadedFile(file?.path);
      throw new BadRequestException('Describe la fotografía adjuntada.');
    }

    const itemCode = dto.itemCode?.trim() || null;
    if (itemCode && !isValidCatalogItemCode(itemCode)) {
      await removeUploadedFile(file?.path);
      throw new BadRequestException(
        `Código de ítem de inspección inválido: ${itemCode}.`,
      );
    }

    await validateImageFile(file);

    const storedPath = await this.storage.persistUploadedFile(file);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        if (activeVisit && activeVisit.status === VisitStatus.PROGRAMADA) {
          await transaction.inspectionVisit.update({
            where: { id: activeVisit.id },
            data: { status: VisitStatus.INICIADA },
          });
        }

        const photo = await transaction.inspectionPhoto.create({
          data: {
            itseRequestId: requestId,
            visitId: activeVisit?.id ?? null,
            itemCode,
            caption,
            filename: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            path: storedPath,
            uploadedById: userId,
          },
          select: {
            id: true,
            visitId: true,
            itemCode: true,
            caption: true,
            originalName: true,
            mimeType: true,
            size: true,
            createdAt: true,
            uploadedBy: { select: { id: true, name: true, email: true } },
          },
        });

        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.INSPECTION_PHOTO_UPLOADED,
          description: itemCode
            ? `Evidencia fotográfica vinculada al ítem ${itemCode}: ${caption}.`
            : `Evidencia fotográfica adjuntada al panel general: ${caption}.`,
        });

        return photo;
      });
    } catch (error) {
      await this.storage.deleteStoredFile(storedPath);
      throw error;
    }
  }

  async deletePhoto(
    requestId: number,
    photoId: number,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException(
        'Solo el inspector asignado puede retirar evidencias antes de finalizar.',
      );
    }
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        inspectionRespondedAt: true,
        observationLifting: {
          select: { verificationMode: true },
        },
        visits: {
          where: {
            inspectorId: userId,
            visitType: VisitType.VERIFICACION_LEVANTAMIENTO,
            status: { in: [VisitStatus.PROGRAMADA, VisitStatus.INICIADA] },
          },
          take: 1,
          select: { id: true },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    const canDeleteInInitial =
      request.status === RequestStatus.EN_REVISION && !request.inspectionRespondedAt;
    const canDeleteInPresencialVerification =
      request.status === RequestStatus.EN_VERIFICACION &&
      request.observationLifting?.verificationMode ===
        LiftingVerificationMode.PRESENCIAL &&
      request.visits.length > 0;
    if (!canDeleteInInitial && !canDeleteInPresencialVerification) {
      throw new ConflictException(
        'No se pueden eliminar fotografías después de finalizar la visita.',
      );
    }

    const photo = await this.prisma.inspectionPhoto.findFirst({
      where: { id: photoId, itseRequestId: requestId },
      select: { id: true, path: true },
    });
    if (!photo) {
      throw new NotFoundException('Fotografía no encontrada.');
    }

    await this.prisma.inspectionPhoto.delete({ where: { id: photoId } });
    await this.storage.deleteStoredFile(photo.path);
    return { deletedId: photoId };
  }

  async findPhotoForDownload(
    requestId: number,
    photoId: number,
    userId: number,
    role: Role,
  ) {
    await ensureItseRequestAccess(this.prisma, requestId, userId, role);
    const photo = await this.prisma.inspectionPhoto.findFirst({
      where: { id: photoId, itseRequestId: requestId },
    });
    if (!photo) {
      throw new NotFoundException('Fotografía no encontrada.');
    }
    return photo;
  }
}
