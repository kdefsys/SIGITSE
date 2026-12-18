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
  PaymentStatus,
  RequestStatus,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { calculateDueDate, dateOnlyUtc, limaDate } from './business-calendar';
import { AnnulPaymentDto } from './dto/annul-payment.dto';
import { AssignInspectorDto } from './dto/assign-inspector.dto';
import { ClassifyRiskDto } from './dto/classify-risk.dto';
import { CreateDocumentRequirementDto } from './dto/create-document-requirement.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import {
  itseRequestResponseInclude,
  toItseRequestResponseDto,
} from './dto/itse-request-response.dto';
import { RecordInspectionResultDto } from './dto/record-inspection-result.dto';
import { ResolveDocumentRequirementDto } from './dto/resolve-document-requirement.dto';
import { ResolveObservationLiftingDto } from './dto/resolve-observation-lifting.dto';
import { RespondDocumentRequirementDto } from './dto/respond-document-requirement.dto';
import { RespondObservationLiftingDto } from './dto/respond-observation-lifting.dto';
import { ReviewItseDto } from './dto/review-itse.dto';
import { SaveInspectionDraftDto } from './dto/save-inspection-draft.dto';
import { SaveItseDraftDto } from './dto/save-itse-draft.dto';
import { SelectLiftingVerificationModeDto } from './dto/select-lifting-verification-mode.dto';
import { SubsanateRequestDto } from './dto/subsanate-request.dto';
import { SuspendVisitDto } from './dto/suspend-visit.dto';
import { SyncInspectionDraftDto } from './dto/sync-inspection-draft.dto';
import { SyncInspectionPhotoDto } from './dto/sync-inspection-photo.dto';
import { DismissSyncConflictDto } from './dto/dismiss-sync-conflict.dto';
import { UploadInspectionPhotoDto } from './dto/upload-inspection-photo.dto';
import {
  asJsonField,
  canAccessItseRequest,
  findItseRequestDetail,
} from './itse-access.helper';
import { ItseClosingService } from './itse-closing.service';
import { ItseDocumentReviewService } from './itse-document-review.service';
import { ItseDocumentsService } from './itse-documents.service';
import { ItseInspectionService } from './itse-inspection.service';
import { ItseLiftingService } from './itse-lifting.service';
import { ItsePaymentsService } from './itse-payments.service';
import { assertStatusTransition } from './itse-state-machine';
import { ItseSyncService } from './itse-sync.service';
import { ItseVisitsService } from './itse-visits.service';
import { ItseWorkflowService } from './itse-workflow.service';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import {
  normalizeRequestFields,
  validateRequestFields,
} from './request-fields';
import {
  buildSubmittedSnapshot,
  formatExpedienteNumber,
} from './submission-cargo';

@Injectable()
export class ItseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
    private readonly documentReviewService: ItseDocumentReviewService,
    private readonly documentsService: ItseDocumentsService,
    private readonly inspectionService: ItseInspectionService,
    private readonly paymentsService: ItsePaymentsService,
    private readonly visitsService: ItseVisitsService,
    private readonly workflowService: ItseWorkflowService,
    private readonly closingService: ItseClosingService,
    @Optional() private readonly liftingService?: ItseLiftingService,
    @Optional() private readonly syncService?: ItseSyncService,
  ) {}

  async createDraft(dto: SaveItseDraftDto, userId: number) {
    dto = normalizeRequestFields({
      ...dto,
      ...(await this.getApplicantProfile(userId)),
    });
    validateRequestFields(dto, false);
    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.itseRequest.create({
        data: {
          applicationCase: dto.applicationCase,
          establishmentFunctions: dto.establishmentFunctions,
          title: dto.title ?? '',
          description: dto.description ?? '',
          applicantName: dto.applicantName,
          applicantCondition: dto.applicantCondition,
          applicantAddress: dto.applicantAddress,
          applicantDocumentType: dto.applicantDocumentType,
          applicantDocumentNumber: dto.applicantDocumentNumber,
          applicantEmail: dto.applicantEmail,
          applicantPhone: dto.applicantPhone,
          applicantPhoneCountry: dto.applicantPhoneCountry,
          establishmentBusinessName: dto.establishmentBusinessName,
          establishmentRuc: dto.establishmentRuc,
          establishmentAddress: dto.establishmentAddress,
          establishmentReference: dto.establishmentReference,
          establishmentLocality: dto.establishmentLocality,
          establishmentDistrict: dto.establishmentDistrict,
          establishmentActivity: dto.establishmentActivity,
          establishmentOpeningHours: dto.establishmentOpeningHours,
          establishmentArea: dto.establishmentArea,
          establishmentFloorCount: dto.establishmentFloorCount,
          establishmentOperatingFloors: dto.establishmentOperatingFloors,
          establishmentRiskDeclaration: asJsonField(
            dto.establishmentRiskDeclaration,
          ),
          userId,
          status: RequestStatus.BORRADOR,
          startedAt: null,
          dueAt: null,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: request.id,
        actorId: userId,
        action: HISTORY_ACTION.DRAFT_SAVED,
        description: 'Se guardó el expediente como borrador.',
        toStatus: RequestStatus.BORRADOR,
      });
      return request;
    });
  }

  async listDrafts(userId: number) {
    const drafts = await this.prisma.itseRequest.findMany({
      where: { userId, status: RequestStatus.BORRADOR },
      include: itseRequestResponseInclude,
      orderBy: { updatedAt: 'desc' },
    });
    return drafts.map(toItseRequestResponseDto);
  }

  async updateDraft(id: number, userId: number, dto: SaveItseDraftDto) {
    dto = normalizeRequestFields({
      ...dto,
      ...(await this.getApplicantProfile(userId)),
    });
    validateRequestFields(dto, false);
    return this.prisma.$transaction(async (transaction) => {
      const result = await transaction.itseRequest.updateMany({
        where: { id, userId, status: RequestStatus.BORRADOR },
        data: {
          ...(dto.applicationCase !== undefined
            ? { applicationCase: dto.applicationCase }
            : {}),
          ...(dto.establishmentFunctions !== undefined
            ? { establishmentFunctions: dto.establishmentFunctions }
            : {}),
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.applicantName !== undefined
            ? { applicantName: dto.applicantName }
            : {}),
          ...(dto.applicantCondition !== undefined
            ? { applicantCondition: dto.applicantCondition }
            : {}),
          ...(dto.applicantAddress !== undefined
            ? { applicantAddress: dto.applicantAddress }
            : {}),
          ...(dto.applicantDocumentType !== undefined
            ? { applicantDocumentType: dto.applicantDocumentType }
            : {}),
          ...(dto.applicantDocumentNumber !== undefined
            ? { applicantDocumentNumber: dto.applicantDocumentNumber }
            : {}),
          ...(dto.applicantEmail !== undefined
            ? { applicantEmail: dto.applicantEmail }
            : {}),
          ...(dto.applicantPhone !== undefined
            ? { applicantPhone: dto.applicantPhone }
            : {}),
          ...(dto.applicantPhoneCountry !== undefined
            ? { applicantPhoneCountry: dto.applicantPhoneCountry }
            : {}),
          ...(dto.establishmentBusinessName !== undefined
            ? { establishmentBusinessName: dto.establishmentBusinessName }
            : {}),
          ...(dto.establishmentRuc !== undefined
            ? { establishmentRuc: dto.establishmentRuc }
            : {}),
          ...(dto.establishmentAddress !== undefined
            ? { establishmentAddress: dto.establishmentAddress }
            : {}),
          ...(dto.establishmentReference !== undefined
            ? { establishmentReference: dto.establishmentReference }
            : {}),
          ...(dto.establishmentLocality !== undefined
            ? { establishmentLocality: dto.establishmentLocality }
            : {}),
          ...(dto.establishmentDistrict !== undefined
            ? { establishmentDistrict: dto.establishmentDistrict }
            : {}),
          ...(dto.establishmentActivity !== undefined
            ? { establishmentActivity: dto.establishmentActivity }
            : {}),
          ...(dto.establishmentOpeningHours !== undefined
            ? { establishmentOpeningHours: dto.establishmentOpeningHours }
            : {}),
          ...(dto.establishmentArea !== undefined
            ? { establishmentArea: dto.establishmentArea }
            : {}),
          ...(dto.establishmentFloorCount !== undefined
            ? { establishmentFloorCount: dto.establishmentFloorCount }
            : {}),
          ...(dto.establishmentOperatingFloors !== undefined
            ? {
                establishmentOperatingFloors: dto.establishmentOperatingFloors,
              }
            : {}),
          ...(dto.establishmentRiskDeclaration !== undefined
            ? {
                establishmentRiskDeclaration: asJsonField(
                  dto.establishmentRiskDeclaration,
                ),
              }
            : {}),
        },
      });
      if (result.count === 0) {
        throw new NotFoundException('Borrador no encontrado.');
      }

      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.DRAFT_UPDATED,
        description: 'Se actualizaron los datos del borrador.',
        toStatus: RequestStatus.BORRADOR,
      });
      return { id };
    });
  }

  async requestClassification(id: number, userId: number) {
    const draft = await this.prisma.itseRequest.findFirst({
      where: { id, userId, status: RequestStatus.BORRADOR },
      select: {
        status: true,
        applicationCase: true,
        establishmentFunctions: true,
        title: true,
        description: true,
        applicantName: true,
        applicantCondition: true,
        applicantAddress: true,
        applicantDocumentType: true,
        applicantDocumentNumber: true,
        applicantEmail: true,
        applicantPhone: true,
        applicantPhoneCountry: true,
        establishmentBusinessName: true,
        establishmentRuc: true,
        establishmentAddress: true,
        establishmentReference: true,
        establishmentLocality: true,
        establishmentDistrict: true,
        establishmentActivity: true,
        establishmentOpeningHours: true,
        establishmentArea: true,
        establishmentFloorCount: true,
        establishmentOperatingFloors: true,
        establishmentRiskDeclaration: true,
      },
    });
    if (!draft) {
      throw new NotFoundException('Borrador no encontrado.');
    }
    const { status: currentStatus = RequestStatus.BORRADOR, ...draftFields } =
      draft;
    assertStatusTransition(currentStatus, RequestStatus.POR_CLASIFICAR);

    const fields = normalizeRequestFields({
      ...draftFields,
      ...(await this.getApplicantProfile(userId)),
    });
    validateRequestFields(fields, true);

    await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.itseRequest.updateMany({
        where: { id, userId, status: RequestStatus.BORRADOR },
        data: {
          ...fields,
          establishmentRiskDeclaration: asJsonField(
            fields.establishmentRiskDeclaration,
          ),
          status: RequestStatus.POR_CLASIFICAR,
          startedAt: null,
          dueAt: null,
        },
      });
      if (result.count === 0) {
        throw new NotFoundException('Borrador no encontrado.');
      }
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.CLASSIFICATION_REQUESTED,
        description:
          'El administrado envió los datos y el Anexo 2 para clasificación del nivel de riesgo.',
        fromStatus: RequestStatus.BORRADOR,
        toStatus: RequestStatus.POR_CLASIFICAR,
      });
    });

    return this.findOne(id, userId, Role.ADMINISTRADO);
  }

  classifyRisk(id: number, dto: ClassifyRiskDto, userId: number, role: Role) {
    return this.workflowService.classifyRisk(id, dto, userId, role);
  }

  async submitDraft(id: number, userId: number, idempotencyKey?: string) {
    const normalizedKey = idempotencyKey?.trim() || null;
    const draft = await this.prisma.itseRequest.findFirst({
      where: { id, userId },
      select: {
        status: true,
        expedienteNumber: true,
        submittedAt: true,
        submissionIdempotencyKey: true,
        procedureCode: true,
        riskLevel: true,
        riskCriterion: true,
        applicationCase: true,
        establishmentFunctions: true,
        title: true,
        description: true,
        applicantName: true,
        applicantCondition: true,
        applicantAddress: true,
        applicantDocumentType: true,
        applicantDocumentNumber: true,
        applicantEmail: true,
        applicantPhone: true,
        applicantPhoneCountry: true,
        establishmentBusinessName: true,
        establishmentRuc: true,
        establishmentAddress: true,
        establishmentReference: true,
        establishmentLocality: true,
        establishmentDistrict: true,
        establishmentActivity: true,
        establishmentOpeningHours: true,
        establishmentArea: true,
        establishmentFloorCount: true,
        establishmentOperatingFloors: true,
        establishmentRiskDeclaration: true,
        documents: {
          where: { documentType: DocumentType.DECLARACION_JURADA },
          select: { id: true, originalName: true, size: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        payments: {
          where: { status: PaymentStatus.REGISTRADO },
          select: {
            id: true,
            receiptNumber: true,
            procedureCode: true,
            amount: true,
            paymentDate: true,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
        },
      },
    });
    if (!draft) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (draft.expedienteNumber) {
      if (normalizedKey && draft.submissionIdempotencyKey === normalizedKey) {
        return this.findOne(id, userId, Role.ADMINISTRADO);
      }
      throw new ConflictException(
        `La solicitud ya fue presentada formalmente con el expediente ${draft.expedienteNumber}.`,
      );
    }

    const {
      status: currentStatus,
      documents: draftDocuments,
      payments: draftPayments,
      procedureCode: draftProcedureCode,
      riskLevel: draftRiskLevel,
      riskCriterion: draftRiskCriterion,
      expedienteNumber: _existingExpediente,
      submittedAt: _existingSubmittedAt,
      submissionIdempotencyKey: _existingKey,
      ...draftFields
    } = draft;
    assertStatusTransition(
      currentStatus,
      RequestStatus.PENDIENTE,
      'La solicitud debe contar con clasificación de riesgo Bajo o Medio antes de presentarse formalmente.',
    );

    const fields = normalizeRequestFields({
      ...draftFields,
      ...(await this.getApplicantProfile(userId)),
    });
    validateRequestFields(fields, true);
    if (!draftProcedureCode) {
      throw new BadRequestException({
        message:
          'La solicitud aún no tiene una tasa clasificada por el funcionario.',
        errors: {
          procedureCode: 'Falta la clasificación del procedimiento.',
        },
      });
    }
    const activePayment = draftPayments?.[0];
    if (!activePayment) {
      throw new BadRequestException({
        message:
          'Simula el pago por derecho de trámite antes de presentar la solicitud.',
        errors: {
          payment: 'Simula el pago vigente antes de presentar.',
        },
      });
    }
    if (
      activePayment.procedureCode &&
      activePayment.procedureCode !== draftProcedureCode
    ) {
      throw new ConflictException(
        'El pago registrado no corresponde al procedimiento clasificado.',
      );
    }
    const swornDoc = draftDocuments?.[0];
    if (!swornDoc) {
      throw new BadRequestException({
        message:
          'Adjunta la Declaración Jurada (Anexo 4) en PDF antes de presentar la solicitud.',
        errors: {
          swornDeclaration:
            'Adjunta la Declaración Jurada (Anexo 4) en formato PDF.',
        },
      });
    }

    const submittedAt = new Date();
    const startedAt = submittedAt;
    const dueAt = await this.calculateDueAt(startedAt);
    const expedienteNumber = formatExpedienteNumber(id, submittedAt);
    const submittedSnapshot = buildSubmittedSnapshot({
      requestId: id,
      expedienteNumber,
      submittedAt,
      startedAt,
      dueAt,
      procedureCode: draftProcedureCode,
      riskLevel: draftRiskLevel ?? null,
      riskCriterion: draftRiskCriterion ?? null,
      applicationCase: fields.applicationCase ?? null,
      establishmentFunctions: fields.establishmentFunctions ?? [],
      title: fields.title ?? '',
      description: fields.description ?? '',
      applicantName: fields.applicantName ?? null,
      applicantCondition: fields.applicantCondition ?? null,
      applicantDocumentType: fields.applicantDocumentType ?? null,
      applicantDocumentNumber: fields.applicantDocumentNumber ?? null,
      applicantAddress: fields.applicantAddress ?? null,
      applicantEmail: fields.applicantEmail ?? null,
      applicantPhone: fields.applicantPhone ?? null,
      establishmentBusinessName: fields.establishmentBusinessName ?? null,
      establishmentRuc: fields.establishmentRuc ?? null,
      establishmentAddress: fields.establishmentAddress ?? null,
      establishmentReference: fields.establishmentReference ?? null,
      establishmentLocality: fields.establishmentLocality ?? null,
      establishmentDistrict: fields.establishmentDistrict ?? null,
      establishmentActivity: fields.establishmentActivity ?? null,
      establishmentOpeningHours: fields.establishmentOpeningHours ?? null,
      establishmentArea: fields.establishmentArea ?? null,
      establishmentFloorCount: fields.establishmentFloorCount ?? null,
      establishmentOperatingFloors: fields.establishmentOperatingFloors ?? null,
      payment: activePayment.receiptNumber
        ? {
            receiptNumber: activePayment.receiptNumber,
            amount: activePayment.amount,
            paymentDate: activePayment.paymentDate ?? submittedAt,
          }
        : null,
      swornDeclaration: swornDoc.originalName
        ? {
            originalName: swornDoc.originalName,
            size: swornDoc.size ?? 0,
            createdAt: swornDoc.createdAt ?? submittedAt,
          }
        : null,
    });

    const concurrentWinner = await this.prisma.$transaction(
      async (transaction) => {
        const result = await transaction.itseRequest.updateMany({
          where: { id, userId, status: RequestStatus.PENDIENTE_PAGO },
          data: {
            ...fields,
            establishmentRiskDeclaration: asJsonField(
              fields.establishmentRiskDeclaration,
            ),
            status: RequestStatus.PENDIENTE,
            startedAt,
            dueAt,
            submittedAt,
            expedienteNumber,
            submissionIdempotencyKey: normalizedKey,
            submittedSnapshot: asJsonField(submittedSnapshot),
          },
        });
        if (result.count === 0) {
          const latest = await transaction.itseRequest.findFirst({
            where: { id, userId },
            select: {
              expedienteNumber: true,
              submissionIdempotencyKey: true,
            },
          });
          if (
            latest?.expedienteNumber &&
            normalizedKey &&
            latest.submissionIdempotencyKey === normalizedKey
          ) {
            return true;
          }
          if (latest?.expedienteNumber) {
            throw new ConflictException(
              `La solicitud ya fue presentada formalmente con el expediente ${latest.expedienteNumber}.`,
            );
          }
          throw new NotFoundException('Solicitud no encontrada.');
        }
        await this.requestStatusSubject.notify({
          transaction,
          requestId: id,
          actorId: userId,
          action: HISTORY_ACTION.REQUEST_SUBMITTED,
          description: `El administrado presentó formalmente la solicitud (${expedienteNumber}) con comprobante ${activePayment.receiptNumber ?? 'simulado'} y Declaración Jurada Anexo 4.`,
          fromStatus: RequestStatus.PENDIENTE_PAGO,
          toStatus: RequestStatus.PENDIENTE,
        });
        return false;
      },
    );

    if (concurrentWinner) {
      return this.findOne(id, userId, Role.ADMINISTRADO);
    }
    return this.findOne(id, userId, Role.ADMINISTRADO);
  }

  async listInspectors() {
    const inspectors = await this.prisma.user.findMany({
      where: { role: Role.INSPECTOR },
      select: {
        id: true,
        name: true,
        _count: {
          select: {
            inspectorRequests: {
              where: { status: RequestStatus.EN_REVISION },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    return inspectors
      .map((inspector) => ({
        id: inspector.id,
        name: inspector.name,
        activeAssignments: inspector._count.inspectorRequests,
      }))
      .sort(
        (a, b) =>
          a.activeAssignments - b.activeAssignments ||
          a.name.localeCompare(b.name, 'es'),
      );
  }

  async findAll(userId: number, role: Role) {
    if (role === Role.ADMIN) {
      throw new ForbiddenException('El administrador solo gestiona cuentas.');
    }
    const where =
      role === Role.FUNCIONARIO
        ? { status: { not: RequestStatus.BORRADOR } }
        : role === Role.INSPECTOR
          ? { inspectorId: userId, status: { not: RequestStatus.BORRADOR } }
          : { userId, status: { not: RequestStatus.BORRADOR } };

    const requests = await this.prisma.itseRequest.findMany({
      where,
      include: itseRequestResponseInclude,
    });

    return requests.map(toItseRequestResponseDto);
  }

  findOne(id: number, userId: number, role: Role) {
    return findItseRequestDetail(this.prisma, id, userId, role);
  }

  canAccessRequest(id: number, userId: number, role: Role): Promise<boolean> {
    return canAccessItseRequest(this.prisma, id, userId, role);
  }

  listFormats() {
    return this.documentsService.listFormats();
  }

  getFormatForDownload(code: string) {
    return this.documentsService.getFormatForDownload(code);
  }

  attachSwornDeclaration(
    itseRequestId: number,
    file: Express.Multer.File,
    userId: number,
    role: Role,
  ) {
    return this.documentsService.attachSwornDeclaration(
      itseRequestId,
      file,
      userId,
      role,
    );
  }

  attachDocument(
    itseRequestId: number,
    file: Express.Multer.File,
    userId: number,
    role: Role,
  ) {
    return this.documentsService.attachDocument(
      itseRequestId,
      file,
      userId,
      role,
    );
  }

  reviewRequest(
    id: number,
    reviewDto: ReviewItseDto,
    userId: number,
    role: Role,
  ) {
    return this.workflowService.reviewRequest(id, reviewDto, userId, role);
  }

  submitSubsanation(
    id: number,
    dto: SubsanateRequestDto,
    userId: number,
    role: Role,
  ) {
    return this.workflowService.submitSubsanation(id, dto, userId, role);
  }

  registerPayment(
    itseRequestId: number,
    dto: CreatePaymentDto,
    userId: number,
    role: Role,
    idempotencyKey?: string,
  ) {
    return this.paymentsService.registerPayment(
      itseRequestId,
      dto,
      userId,
      role,
      idempotencyKey,
    );
  }

  annulPayment(
    itseRequestId: number,
    paymentId: number,
    dto: AnnulPaymentDto,
    userId: number,
    role: Role,
    idempotencyKey?: string,
  ) {
    return this.paymentsService.annulPayment(
      itseRequestId,
      paymentId,
      dto,
      userId,
      role,
      idempotencyKey,
    );
  }

  recordInspectionResult(
    id: number,
    dto: RecordInspectionResultDto,
    userId: number,
    role: Role,
  ) {
    return this.workflowService.recordInspectionResult(id, dto, userId, role);
  }

  saveInspectionDraft(
    id: number,
    dto: SaveInspectionDraftDto,
    userId: number,
    role: Role,
  ) {
    return this.inspectionService.saveDraft(id, dto, userId, role);
  }

  uploadInspectionPhoto(
    id: number,
    file: Express.Multer.File,
    dto: UploadInspectionPhotoDto,
    userId: number,
    role: Role,
  ) {
    return this.inspectionService.uploadPhoto(id, file, dto, userId, role);
  }

  deleteInspectionPhoto(
    id: number,
    photoId: number,
    userId: number,
    role: Role,
  ) {
    return this.inspectionService.deletePhoto(id, photoId, userId, role);
  }

  findInspectionPhotoForDownload(
    id: number,
    photoId: number,
    userId: number,
    role: Role,
  ) {
    return this.inspectionService.findPhotoForDownload(
      id,
      photoId,
      userId,
      role,
    );
  }

  assignInspector(
    itseRequestId: number,
    dto: AssignInspectorDto,
    role: Role,
    userId: number,
  ) {
    return this.workflowService.assignInspector(
      itseRequestId,
      dto,
      role,
      userId,
    );
  }

  listInspectorSchedule(
    inspectorId: number,
    date: string | undefined,
    role: Role,
  ) {
    return this.visitsService.listInspectorSchedule(inspectorId, date, role);
  }

  suspendVisit(
    requestId: number,
    visitId: number,
    dto: SuspendVisitDto,
    userId: number,
    role: Role,
  ) {
    return this.visitsService.suspendVisit(requestId, visitId, dto, userId, role);
  }

  getSuspensionActaForDownload(
    requestId: number,
    visitId: number,
    userId: number,
    role: Role,
  ) {
    return this.visitsService.getSuspensionActaForDownload(
      requestId,
      visitId,
      userId,
      role,
    );
  }

  syncInspectionDraft(
    requestId: number,
    dto: SyncInspectionDraftDto,
    userId: number,
    role: Role,
  ) {
    if (!this.syncService) {
      throw new ConflictException(
        'El servicio de sincronización offline no está disponible.',
      );
    }
    return this.syncService.syncDraft(requestId, dto, userId, role);
  }

  syncInspectionPhoto(
    requestId: number,
    file: Express.Multer.File,
    dto: SyncInspectionPhotoDto,
    userId: number,
    role: Role,
  ) {
    if (!this.syncService) {
      throw new ConflictException(
        'El servicio de sincronización offline no está disponible.',
      );
    }
    return this.syncService.syncPhoto(requestId, file, dto, userId, role);
  }

  dismissSyncConflict(
    requestId: number,
    operationId: number,
    dto: DismissSyncConflictDto,
    userId: number,
    role: Role,
  ) {
    if (!this.syncService) {
      throw new ConflictException(
        'El servicio de sincronización offline no está disponible.',
      );
    }
    return this.syncService.dismissConflict(
      requestId,
      operationId,
      dto,
      userId,
      role,
    );
  }

  findDocumentForDownload(
    requestId: number,
    documentId: number,
    userId: number,
    role: Role,
  ) {
    return this.documentsService.findDocumentForDownload(
      requestId,
      documentId,
      userId,
      role,
    );
  }

  getCargoForDownload(requestId: number, userId: number, role: Role) {
    return this.documentsService.getCargoForDownload(requestId, userId, role);
  }

  createDocumentRequirement(
    requestId: number,
    dto: CreateDocumentRequirementDto,
    userId: number,
    role: Role,
  ) {
    return this.documentReviewService.createRequirement(
      requestId,
      dto,
      userId,
      role,
    );
  }

  attachDocumentSubsanationFile(
    requestId: number,
    file: Express.Multer.File,
    documentType: string | undefined,
    userId: number,
    role: Role,
  ) {
    return this.documentReviewService.attachSubsanationDocument(
      requestId,
      file,
      documentType,
      userId,
      role,
    );
  }

  respondDocumentRequirement(
    requestId: number,
    dto: RespondDocumentRequirementDto,
    userId: number,
    role: Role,
  ) {
    return this.documentReviewService.respondRequirement(
      requestId,
      dto,
      userId,
      role,
    );
  }

  resolveDocumentRequirement(
    requestId: number,
    dto: ResolveDocumentRequirementDto,
    userId: number,
    role: Role,
  ) {
    return this.documentReviewService.resolveRequirement(
      requestId,
      dto,
      userId,
      role,
    );
  }

  generateTechnicalReport(id: number, userId: number, role: Role) {
    return this.closingService.generateTechnicalReport(id, userId, role);
  }

  getTechnicalReportForDownload(id: number, userId: number, role: Role) {
    return this.closingService.downloadTechnicalReportPdf(id, userId, role);
  }

  getConclusionForDownload(id: number, userId: number, role: Role) {
    return this.closingService.downloadConclusionPdf(id, userId, role);
  }

  getCertificateForDownload(id: number, userId: number, role: Role) {
    return this.closingService.downloadCertificatePdf(id, userId, role);
  }

  uploadLiftingEvidence(
    requestId: number,
    file: Express.Multer.File,
    userId: number,
    role: Role,
  ) {
    if (!this.liftingService) {
      throw new ConflictException(
        'El servicio de levantamiento de observaciones no está disponible.',
      );
    }
    return this.liftingService.uploadEvidence(requestId, file, userId, role);
  }

  respondObservationLifting(
    requestId: number,
    dto: RespondObservationLiftingDto,
    userId: number,
    role: Role,
  ) {
    if (!this.liftingService) {
      throw new ConflictException(
        'El servicio de levantamiento de observaciones no está disponible.',
      );
    }
    return this.liftingService.respondLifting(requestId, dto, userId, role);
  }

  selectLiftingVerificationMode(
    requestId: number,
    dto: SelectLiftingVerificationModeDto,
    userId: number,
    role: Role,
  ) {
    if (!this.liftingService) {
      throw new ConflictException(
        'El servicio de levantamiento de observaciones no está disponible.',
      );
    }
    return this.liftingService.selectVerificationMode(
      requestId,
      dto,
      userId,
      role,
    );
  }

  resolveObservationLifting(
    requestId: number,
    dto: ResolveObservationLiftingDto,
    userId: number,
    role: Role,
  ) {
    if (!this.liftingService) {
      throw new ConflictException(
        'El servicio de levantamiento de observaciones no está disponible.',
      );
    }
    return this.liftingService.resolveLifting(requestId, dto, userId, role);
  }

  private async getApplicantProfile(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        documentType: true,
        documentNumber: true,
        address: true,
        phone: true,
        phoneCountry: true,
      },
    });
    if (
      !user ||
      !user.documentType ||
      !user.documentNumber ||
      !user.address ||
      !user.phone ||
      !user.phoneCountry
    ) {
      throw new BadRequestException(
        'Completa tu perfil antes de guardar la solicitud.',
      );
    }
    return {
      applicantName: user.name,
      applicantAddress: user.address,
      applicantDocumentType: user.documentType,
      applicantDocumentNumber: user.documentNumber,
      applicantEmail: user.email,
      applicantPhone: user.phone,
      applicantPhoneCountry: user.phoneCountry,
    };
  }

  private async calculateDueAt(startedAt: Date) {
    const startDate = new Date(`${limaDate(startedAt)}T00:00:00.000Z`);
    const holidayEnd = new Date(startDate);
    holidayEnd.setUTCDate(holidayEnd.getUTCDate() + 60);
    const holidays = await this.prisma.businessHoliday.findMany({
      where: {
        scope: 'LIMA',
        date: { gte: dateOnlyUtc(startDate), lte: dateOnlyUtc(holidayEnd) },
      },
      select: { date: true },
    });
    return calculateDueDate(
      startedAt,
      new Set(holidays.map(({ date }) => date.toISOString().slice(0, 10))),
    );
  }
}
