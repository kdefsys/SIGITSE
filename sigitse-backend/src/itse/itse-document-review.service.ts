import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  ConclusionRoute,
  DocumentRequirementStatus,
  DocumentType,
  RequestStatus,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FileStorageService } from '../storage/file-storage.service';
import { calculateDueDate, dateOnlyUtc, limaDate } from './business-calendar';
import {
  evaluateDocumentResolution,
  getDocumentObservationTargetLabel,
  isDocumentResponseLate,
  validateObservationDrafts,
} from './document-review';
import { CreateDocumentRequirementDto } from './dto/create-document-requirement.dto';
import { ResolveDocumentRequirementDto } from './dto/resolve-document-requirement.dto';
import { RespondDocumentRequirementDto } from './dto/respond-document-requirement.dto';
import {
  buildRequestAccessWhere,
  findItseRequestDetail,
} from './itse-access.helper';
import { assertStatusTransition } from './itse-state-machine';
import { ItseClosingService } from './itse-closing.service';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { removeUploadedFile, validatePdfFile } from './pdf-validation';

const MAX_DOCUMENT_SUBSANATION_FILES = 20;
const DOCUMENT_SUBSANATION_BUSINESS_DAYS = 2;

@Injectable()
export class ItseDocumentReviewService {
  private readonly defaultFileStorage = new FileStorageService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
    @Optional() private readonly closingService?: ItseClosingService,
    @Optional() private readonly fileStorage?: FileStorageService,
  ) {}

  private get storage(): FileStorageService {
    return this.fileStorage ?? this.defaultFileStorage;
  }

  async createRequirement(
    requestId: number,
    dto: CreateDocumentRequirementDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo el funcionario puede emitir observaciones documentales.',
      );
    }

    const current = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        documentRequirement: { select: { id: true } },
      },
    });
    if (!current) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (current.documentRequirement) {
      throw new ConflictException(
        'Ya se emitió el requerimiento único de observaciones documentales para este expediente.',
      );
    }
    assertStatusTransition(
      current.status,
      RequestStatus.SUBSANACION_DOCUMENTAL,
      'Solo se pueden enviar observaciones documentales cuando la solicitud fue presentada (Pendiente).',
    );

    const observations = validateObservationDrafts(dto.observations);
    const publishedAt = new Date();
    const dueAt = await this.calculateSubsanationDueAt(publishedAt);
    const summary = dto.summary?.trim() || null;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.documentRequirement.create({
        data: {
          itseRequestId: requestId,
          status: DocumentRequirementStatus.ABIERTO,
          summary,
          publishedAt,
          dueAt,
          createdById: userId,
          observations: {
            create: observations.map((item) => ({
              targetField: item.targetField,
              defect: item.defect,
              requestedCorrection: item.requestedCorrection,
              authorId: userId,
            })),
          },
        },
      });
      await transaction.itseRequest.update({
        where: { id: requestId },
        data: { status: RequestStatus.SUBSANACION_DOCUMENTAL },
      });

      const targetsText = observations
        .map((item) => getDocumentObservationTargetLabel(item.targetField))
        .join(', ');
      await this.requestStatusSubject.notify({
        transaction,
        requestId,
        actorId: userId,
        action: HISTORY_ACTION.DOCUMENT_REQUIREMENT_ISSUED,
        description: `Requerimiento único con ${observations.length} observación(es) documental(es) (${targetsText}). Vencimiento: ${dueAt.toISOString().slice(0, 10)}.`,
        fromStatus: current.status,
        toStatus: RequestStatus.SUBSANACION_DOCUMENTAL,
      });
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  async attachSubsanationDocument(
    requestId: number,
    file: Express.Multer.File,
    rawDocumentType: string | undefined,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO) {
      await removeUploadedFile(file?.path);
      throw new ForbiddenException(
        'Solo el administrado propietario puede adjuntar documentos de subsanación.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        documentRequirement: {
          select: {
            id: true,
            status: true,
            _count: { select: { documents: true } },
          },
        },
      },
    });
    if (!request) {
      await removeUploadedFile(file?.path);
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (
      request.status !== RequestStatus.SUBSANACION_DOCUMENTAL ||
      !request.documentRequirement ||
      request.documentRequirement.status !== DocumentRequirementStatus.ABIERTO
    ) {
      await removeUploadedFile(file?.path);
      throw new ConflictException(
        'Solo puedes adjuntar archivos de subsanación mientras exista un requerimiento documental abierto.',
      );
    }
    if (
      request.documentRequirement._count.documents >=
      MAX_DOCUMENT_SUBSANATION_FILES
    ) {
      await removeUploadedFile(file?.path);
      throw new BadRequestException(
        `Se admite un máximo de ${MAX_DOCUMENT_SUBSANATION_FILES} archivos por subsanación documental.`,
      );
    }

    const documentType =
      rawDocumentType === DocumentType.DECLARACION_JURADA
        ? DocumentType.DECLARACION_JURADA
        : DocumentType.SUBSANACION_DOCUMENTAL;

    await validatePdfFile(file);

    const storedPath = await this.storage.persistUploadedFile(file);
    const requirementId = request.documentRequirement.id;
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const latestDoc = await transaction.document.findFirst({
          where: { itseRequestId: requestId, documentType },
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
            documentType,
            version: nextVersion,
            itseRequestId: requestId,
            documentRequirementId: requirementId,
          },
          select: {
            id: true,
            documentType: true,
            version: true,
            documentRequirementId: true,
            originalName: true,
            mimeType: true,
            size: true,
            createdAt: true,
          },
        });

        const typeLabel =
          documentType === DocumentType.DECLARACION_JURADA
            ? 'Declaración Jurada (Anexo 4)'
            : 'Subsanación documental';
        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.DOCUMENT_SUBSANATION_UPLOADED,
          description: `Se adjuntó ${typeLabel} v${nextVersion}: ${file.originalname} (se conservan las versiones anteriores).`,
        });
        return document;
      });
    } catch (error) {
      await this.storage.deleteStoredFile(storedPath);
      throw error;
    }
  }

  async respondRequirement(
    requestId: number,
    dto: RespondDocumentRequirementDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException(
        'Solo el administrado propietario puede responder el requerimiento documental.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        documentRequirement: {
          select: { id: true, status: true, dueAt: true },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (!request.documentRequirement) {
      throw new ConflictException(
        'El expediente no cuenta con un requerimiento documental abierto.',
      );
    }
    assertStatusTransition(
      request.status,
      RequestStatus.DOCUMENTOS_SUBSANADOS,
      'El requerimiento documental no está disponible para respuesta.',
    );
    if (
      request.documentRequirement.status !== DocumentRequirementStatus.ABIERTO
    ) {
      throw new ConflictException(
        'El requerimiento documental ya fue respondido o resuelto.',
      );
    }

    const responseText = dto.responseText.trim();
    if (!responseText) {
      throw new BadRequestException(
        'Describe las correcciones o aclaraciones realizadas.',
      );
    }

    const respondedAt = new Date();
    const isLate = isDocumentResponseLate(
      respondedAt,
      request.documentRequirement.dueAt,
    );
    const requirementId = request.documentRequirement.id;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.documentRequirement.update({
        where: { id: requirementId },
        data: {
          status: DocumentRequirementStatus.RESPONDIDO,
          responseText,
          respondedAt,
          respondedById: userId,
          isLate,
        },
      });
      await transaction.itseRequest.update({
        where: { id: requestId },
        data: { status: RequestStatus.DOCUMENTOS_SUBSANADOS },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId,
        actorId: userId,
        action: HISTORY_ACTION.DOCUMENT_SUBSANATION_SUBMITTED,
        description: isLate
          ? `El administrado presentó respuesta documental fuera de plazo (tardía): ${responseText}`
          : `El administrado presentó respuesta documental dentro del plazo: ${responseText}`,
        fromStatus: request.status,
        toStatus: RequestStatus.DOCUMENTOS_SUBSANADOS,
      });
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  async resolveRequirement(
    requestId: number,
    dto: ResolveDocumentRequirementDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo el funcionario puede resolver la subsanación documental.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(requestId, userId, role),
      select: {
        id: true,
        status: true,
        documentRequirement: {
          select: {
            id: true,
            status: true,
            dueAt: true,
            observations: {
              select: { id: true },
              orderBy: { id: 'asc' },
            },
          },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (!request.documentRequirement) {
      throw new ConflictException(
        'No existe un requerimiento documental registrado para este expediente.',
      );
    }

    const requirement = request.documentRequirement;
    const resolvedAt = new Date();
    const resolutionSummary = dto.resolutionSummary?.trim() || null;

    if (dto.closeWithoutResponse) {
      assertStatusTransition(
        request.status,
        RequestStatus.RECHAZADO,
        'La solicitud no se encuentra pendiente de subsanación documental.',
      );
      if (
        request.status !== RequestStatus.SUBSANACION_DOCUMENTAL ||
        requirement.status !== DocumentRequirementStatus.ABIERTO
      ) {
        throw new ConflictException(
          'El cierre por vencimiento solo aplica cuando el requerimiento sigue abierto sin respuesta.',
        );
      }
      if (!isDocumentResponseLate(resolvedAt, requirement.dueAt)) {
        throw new ConflictException(
          'El plazo de subsanación documental de 2 días hábiles aún está vigente.',
        );
      }
      if (!resolutionSummary) {
        throw new BadRequestException(
          'Indica la motivación del cierre documental desfavorable.',
        );
      }

      await this.prisma.$transaction(async (transaction) => {
        await transaction.documentRequirement.update({
          where: { id: requirement.id },
          data: {
            status: DocumentRequirementStatus.VENCIDO_CERRADO,
            resolutionSummary,
            resolvedAt,
            resolvedById: userId,
          },
        });
        await transaction.itseRequest.update({
          where: { id: requestId },
          data: {
            status: RequestStatus.RECHAZADO,
            reviewObservation: resolutionSummary,
          },
        });
        await this.requestStatusSubject.notify({
          transaction,
          requestId,
          actorId: userId,
          action: HISTORY_ACTION.DOCUMENT_CLOSING_REJECTED,
          description: `Cierre documental desfavorable tras vencer el plazo de subsanación: ${resolutionSummary}`,
          fromStatus: request.status,
          toStatus: RequestStatus.RECHAZADO,
        });
        if (this.closingService) {
          await this.closingService.emitConclusionAndCertificateInTx(
            transaction,
            {
              requestId,
              actorId: userId,
              route: ConclusionRoute.CIERRE_DOCUMENTAL,
              outcome: RequestStatus.RECHAZADO,
              motivation: resolutionSummary,
              supportNotes: [
                'Cierre documental motivado tras vencimiento de plazo sin subsanación.',
              ],
            },
          );
        }
      });

      return findItseRequestDetail(this.prisma, requestId, userId, role);
    }

    if (
      request.status !== RequestStatus.DOCUMENTOS_SUBSANADOS ||
      requirement.status !== DocumentRequirementStatus.RESPONDIDO
    ) {
      throw new ConflictException(
        'La subsanación documental aún no ha sido respondida por el administrado.',
      );
    }

    const evaluation = evaluateDocumentResolution(
      requirement.observations.map((item) => item.id),
      dto.decisions ?? [],
    );

    const nextStatus = evaluation.allAccepted
      ? RequestStatus.PENDIENTE
      : RequestStatus.RECHAZADO;
    assertStatusTransition(request.status, nextStatus);

    if (!evaluation.allAccepted && !resolutionSummary) {
      throw new BadRequestException(
        'Indica la motivación del cierre documental desfavorable al mantener observaciones.',
      );
    }

    await this.prisma.$transaction(async (transaction) => {
      for (const decision of evaluation.decisions) {
        await transaction.documentObservation.update({
          where: { id: decision.observationId },
          data: {
            resolutionStatus: decision.status,
            resolutionNote: decision.resolutionNote,
            resolvedAt,
            resolvedById: userId,
          },
        });
      }
      await transaction.documentRequirement.update({
        where: { id: requirement.id },
        data: {
          status: evaluation.allAccepted
            ? DocumentRequirementStatus.ACEPTADO
            : DocumentRequirementStatus.RECHAZADO,
          resolutionSummary,
          resolvedAt,
          resolvedById: userId,
        },
      });
      await transaction.itseRequest.update({
        where: { id: requestId },
        data: {
          status: nextStatus,
          reviewObservation: evaluation.allAccepted ? null : resolutionSummary,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId,
        actorId: userId,
        action: evaluation.allAccepted
          ? HISTORY_ACTION.DOCUMENT_SUBSANATION_ACCEPTED
          : HISTORY_ACTION.DOCUMENT_CLOSING_REJECTED,
        description: evaluation.allAccepted
          ? `Subsanación documental aceptada (${evaluation.decisions.length} observación(es) resueltas). Expediente habilitado para programación.`
          : `Cierre documental desfavorable (${evaluation.keptCount} observación(es) mantenida(s)): ${resolutionSummary}`,
        fromStatus: request.status,
        toStatus: nextStatus,
      });
      if (!evaluation.allAccepted && this.closingService) {
        await this.closingService.emitConclusionAndCertificateInTx(
          transaction,
          {
            requestId,
            actorId: userId,
            route: ConclusionRoute.CIERRE_DOCUMENTAL,
            outcome: RequestStatus.RECHAZADO,
            motivation: resolutionSummary ?? 'Cierre documental desfavorable.',
            supportNotes: [
              `Cierre documental desfavorable (${evaluation.keptCount} observación(es) mantenida(s)).`,
            ],
          },
        );
      }
    });

    return findItseRequestDetail(this.prisma, requestId, userId, role);
  }

  private async calculateSubsanationDueAt(publishedAt: Date) {
    const startDate = new Date(`${limaDate(publishedAt)}T00:00:00.000Z`);
    const holidayEnd = new Date(startDate);
    holidayEnd.setUTCDate(holidayEnd.getUTCDate() + 30);
    const holidays = await this.prisma.businessHoliday.findMany({
      where: {
        scope: 'LIMA',
        date: { gte: dateOnlyUtc(startDate), lte: dateOnlyUtc(holidayEnd) },
      },
      select: { date: true },
    });
    return calculateDueDate(
      publishedAt,
      new Set(holidays.map(({ date }) => date.toISOString().slice(0, 10))),
      DOCUMENT_SUBSANATION_BUSINESS_DAYS,
    );
  }
}
