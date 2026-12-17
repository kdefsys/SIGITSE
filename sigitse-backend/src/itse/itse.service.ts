import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DocumentType,
  ItseProcedureCode,
  PaymentStatus,
  Prisma,
  RequestStatus,
  RiskLevel,
  Role,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { existsSync } from 'fs';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewAction, ReviewItseDto } from './dto/review-itse.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { AnnulPaymentDto } from './dto/annul-payment.dto';
import { ClassifyRiskDto } from './dto/classify-risk.dto';
import { AssignInspectorDto } from './dto/assign-inspector.dto';
import {
  RecordInspectionResultDto,
  InspectionResult,
} from './dto/record-inspection-result.dto';
import { SaveItseDraftDto } from './dto/save-itse-draft.dto';
import {
  normalizeRequestFields,
  validateRequestFields,
} from './request-fields';
import { calculateDueDate, dateOnlyUtc, limaDate } from './business-calendar';
import {
  itseRequestResponseInclude,
  toItseRequestResponseDto,
} from './dto/itse-request-response.dto';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import {
  listReferenceFormats,
  resolveReferenceFormat,
} from './academic-notice';
import { removeUploadedFile, validatePdfFile } from './pdf-validation';
import { getProcedureFee } from './payment-catalog';
import { SubsanateRequestDto } from './dto/subsanate-request.dto';
import {
  formatInspectionChecklistSummary,
  getInspectionCategoryLabel,
  validateInspectionChecklist,
  validateReviewCategories,
} from './inspection-checklist';

const HISTORY_ACTION = {
  CLASSIFICATION_REQUESTED: 'CLASIFICACION_SOLICITADA',
  RISK_CLASSIFIED: 'RIESGO_CLASIFICADO',
  DOCUMENT_UPLOADED: 'DOCUMENTO_ADJUNTADO',
  SWORN_DECLARATION_UPLOADED: 'DECLARACION_JURADA_ADJUNTADA',
  PAYMENT_REGISTERED: 'PAGO_REGISTRADO',
  PAYMENT_ANNULLED: 'PAGO_ANULADO',
  INSPECTOR_ASSIGNED: 'INSPECTOR_ASIGNADO',
  INSPECTION_RECORDED: 'RESULTADO_INSPECCION_REGISTRADO',
  SUBSANATION_SUBMITTED: 'SUBSANACION_ENVIADA',
  STATUS_CHANGED: 'ESTADO_ACTUALIZADO',
} as const;

@Injectable()
export class ItseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
  ) {}

  async createDraft(dto: SaveItseDraftDto, userId: number) {
    dto = normalizeRequestFields({ ...dto, ...(await this.getApplicantProfile(userId)) });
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
          establishmentRiskDeclaration: asJsonField(dto.establishmentRiskDeclaration),
          userId,
          status: RequestStatus.BORRADOR,
          startedAt: null,
          dueAt: null,
        },
      });
      await transaction.itseRequestHistory.create({
        data: {
          requestId: request.id,
          actorId: userId,
          action: 'BORRADOR_GUARDADO',
          description: 'Se guardó el expediente como borrador.',
          toStatus: RequestStatus.BORRADOR,
        },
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
    dto = normalizeRequestFields({ ...dto, ...(await this.getApplicantProfile(userId)) });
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
            ? { establishmentOperatingFloors: dto.establishmentOperatingFloors }
            : {}),
          ...(dto.establishmentRiskDeclaration !== undefined
            ? { establishmentRiskDeclaration: asJsonField(dto.establishmentRiskDeclaration) }
            : {}),
        },
      });
      if (result.count === 0) {
        throw new NotFoundException('Borrador no encontrado.');
      }

      await transaction.itseRequestHistory.create({
        data: {
          requestId: id,
          actorId: userId,
          action: 'BORRADOR_ACTUALIZADO',
          description: 'Se actualizaron los datos del borrador.',
          toStatus: RequestStatus.BORRADOR,
        },
      });
      return { id };
    });
  }

  async requestClassification(id: number, userId: number) {
    const draft = await this.prisma.itseRequest.findFirst({
      where: { id, userId, status: RequestStatus.BORRADOR },
      select: {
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
    const fields = normalizeRequestFields({
      ...draft,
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

  async classifyRisk(
    id: number,
    dto: ClassifyRiskDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo el funcionario puede clasificar el nivel de riesgo.',
      );
    }
    const currentRequest = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(id, userId, role),
      select: { id: true, status: true },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (currentRequest.status !== RequestStatus.POR_CLASIFICAR) {
      throw new ConflictException(
        'La solicitud no está pendiente de clasificación de riesgo.',
      );
    }

    const criterion = dto.criterion.trim();
    if (!criterion) {
      throw new BadRequestException(
        'Indica el criterio o sustento de la clasificación según la Matriz de Riesgos.',
      );
    }

    const procedureCode =
      dto.riskLevel === RiskLevel.BAJO
        ? ItseProcedureCode.SIG_ITSE_B
        : dto.riskLevel === RiskLevel.MEDIO
          ? ItseProcedureCode.SIG_ITSE_M
          : null;
    const nextStatus = procedureCode
      ? RequestStatus.PENDIENTE_PAGO
      : RequestStatus.RECHAZADO;
    const fee = procedureCode ? getProcedureFee(procedureCode) : null;
    const summary = fee
      ? `Nivel de riesgo clasificado como ${dto.riskLevel} (${fee.displayCode}, tasa S/ ${fee.amount.toFixed(2)}). Sustento (Anexo 3): ${criterion}`
      : `Nivel de riesgo clasificado como ${dto.riskLevel}. Cierre motivado: corresponde trámite de ITSE previa al inicio de actividades. Sustento (Anexo 3): ${criterion}`;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.itseRequest.update({
        where: { id },
        data: {
          riskLevel: dto.riskLevel,
          riskCriterion: criterion,
          riskClassifiedAt: new Date(),
          riskClassifiedById: userId,
          procedureCode,
          status: nextStatus,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.RISK_CLASSIFIED,
        description: summary,
        fromStatus: RequestStatus.POR_CLASIFICAR,
        toStatus: nextStatus,
      });
    });

    return this.findOne(id, userId, role);
  }

  async submitDraft(id: number, userId: number) {
    const draft = await this.prisma.itseRequest.findFirst({
      where: { id, userId },
      select: {
        status: true,
        procedureCode: true,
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
          select: { id: true },
          take: 1,
        },
        payments: {
          where: { status: PaymentStatus.REGISTRADO },
          select: { id: true, procedureCode: true, amount: true },
          take: 1,
        },
      },
    });
    if (!draft) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    const {
      status: currentStatus,
      documents: draftDocuments,
      payments: draftPayments,
      procedureCode: draftProcedureCode,
      ...draftFields
    } = draft;
    if (currentStatus !== RequestStatus.PENDIENTE_PAGO) {
      throw new ConflictException(
        'La solicitud debe contar con clasificación de riesgo Bajo o Medio antes de presentarse formalmente.',
      );
    }
    const fields = normalizeRequestFields({
      ...draftFields,
      ...(await this.getApplicantProfile(userId)),
    });
    validateRequestFields(fields, true);
    if (!draftProcedureCode) {
      throw new BadRequestException({
        message: 'La solicitud aún no tiene una tasa clasificada por el funcionario.',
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
    if (!draftDocuments?.length) {
      throw new BadRequestException({
        message:
          'Adjunta la Declaración Jurada (Anexo 4) en PDF antes de presentar la solicitud.',
        errors: {
          swornDeclaration:
            'Adjunta la Declaración Jurada (Anexo 4) en formato PDF.',
        },
      });
    }

    const startedAt = new Date();
    const dueAt = await this.calculateDueAt(startedAt);
    await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.itseRequest.updateMany({
        where: { id, userId, status: RequestStatus.PENDIENTE_PAGO },
        data: {
          ...fields,
          establishmentRiskDeclaration: asJsonField(fields.establishmentRiskDeclaration),
          status: RequestStatus.PENDIENTE,
          startedAt,
          dueAt,
        },
      });
      if (result.count === 0) {
        throw new NotFoundException('Solicitud no encontrada.');
      }
      await transaction.itseRequestHistory.create({
        data: {
          requestId: id,
          actorId: userId,
          action: 'SOLICITUD_PRESENTADA',
          description:
            'El administrado presentó formalmente la solicitud con pago simulado y Anexo 4.',
          fromStatus: RequestStatus.PENDIENTE_PAGO,
          toStatus: RequestStatus.PENDIENTE,
        },
      });
    });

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
    if (role === Role.ADMIN)
      throw new ForbiddenException('El administrador solo gestiona cuentas.');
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

  async findOne(id: number, userId: number, role: Role) {
    const where = this.accessWhere(id, userId, role);
    const request = await this.prisma.itseRequest.findFirst({
      where,
      include: itseRequestResponseInclude,
    });

    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    return toItseRequestResponseDto(request);
  }

  async canAccessRequest(
    id: number,
    userId: number,
    role: Role,
  ): Promise<boolean> {
    const request = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(id, userId, role),
      select: { id: true },
    });

    return request !== null;
  }

  listFormats() {
    return listReferenceFormats();
  }

  getFormatForDownload(code: string) {
    const format = resolveReferenceFormat(code);
    if (!format || !existsSync(format.filePath)) {
      throw new NotFoundException('Formato no encontrado.');
    }
    return format;
  }

  async attachSwornDeclaration(
    itseRequestId: number,
    file: Express.Multer.File,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO) {
      await removeUploadedFile(file?.path);
      throw new ForbiddenException(
        'Solo el propietario puede adjuntar la declaración jurada.',
      );
    }
    const request = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(itseRequestId, userId, role),
      select: { id: true, status: true },
    });
    if (!request) {
      await removeUploadedFile(file?.path);
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (request.status !== RequestStatus.PENDIENTE_PAGO) {
      await removeUploadedFile(file?.path);
      throw new BadRequestException(
        'La Declaración Jurada (Anexo 4) solo puede adjuntarse cuando el riesgo fue clasificado como Bajo o Medio (Pendiente de pago).',
      );
    }
    await validatePdfFile(file);

    return this.prisma.$transaction(async (transaction) => {
      const document = await transaction.document.create({
        data: {
          filename: file.filename,
          originalName: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
          path: file.path,
          documentType: DocumentType.DECLARACION_JURADA,
          itseRequestId,
        },
        select: {
          id: true,
          documentType: true,
          originalName: true,
          mimeType: true,
          size: true,
          createdAt: true,
        },
      });
      await transaction.itseRequestHistory.create({
        data: {
          requestId: itseRequestId,
          actorId: userId,
          action: HISTORY_ACTION.SWORN_DECLARATION_UPLOADED,
          description: `Se adjuntó la Declaración Jurada (Anexo 4): ${file.originalname}.`,
        },
      });
      return document;
    });
  }

  async attachDocument(
    itseRequestId: number,
    file: Express.Multer.File,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO)
      throw new ForbiddenException(
        'Solo el propietario puede adjuntar documentos.',
      );
    await this.ensureRequestAccess(itseRequestId, userId, role);

    return this.prisma.$transaction(async (transaction) => {
      const document = await transaction.document.create({
        data: {
          filename: file.filename,
          originalName: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
          path: file.path,
          itseRequestId,
        },
      });
      await transaction.itseRequestHistory.create({
        data: {
          requestId: itseRequestId,
          actorId: userId,
          action: HISTORY_ACTION.DOCUMENT_UPLOADED,
          description: `Se adjuntó el documento ${file.originalname}.`,
        },
      });
      return document;
    });
  }

  async reviewRequest(
    id: number,
    reviewDto: ReviewItseDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'No tienes permiso para revisar solicitudes.',
      );
    }
    const currentRequest = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(id, userId, role),
      select: { status: true, inspectorId: true, inspectionRespondedAt: true },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (
      currentRequest.status === RequestStatus.BORRADOR ||
      currentRequest.status === RequestStatus.POR_CLASIFICAR ||
      currentRequest.status === RequestStatus.PENDIENTE_PAGO
    ) {
      throw new BadRequestException(
        'La solicitud aún no ha sido presentada formalmente para dictamen.',
      );
    }
    if (
      currentRequest.status === RequestStatus.APROBADO ||
      currentRequest.status === RequestStatus.RECHAZADO
    ) {
      throw new BadRequestException('La solicitud ya tiene un dictamen final.');
    }
    if (
      reviewDto.action === ReviewAction.APROBAR &&
      (!currentRequest.inspectorId || !currentRequest.inspectionRespondedAt)
    ) {
      throw new BadRequestException(
        'Asigna un inspector y espera su resultado antes de aprobar la solicitud.',
      );
    }

    const observation = reviewDto.observation?.trim();
    if (reviewDto.action !== ReviewAction.APROBAR && !observation) {
      throw new BadRequestException(
        'Debes indicar el motivo de la observación o rechazo.',
      );
    }
    const normalizedCategories =
      reviewDto.action !== ReviewAction.APROBAR &&
      reviewDto.observationCategories?.length
        ? validateReviewCategories(reviewDto.observationCategories)
        : [];
    const categoryText =
      normalizedCategories.length > 0
        ? `Categorías: ${normalizedCategories.map(getInspectionCategoryLabel).join(', ')}.`
        : null;

    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.itseRequest.update({
        where: this.accessWhere(id, userId, role),
        data: {
          status: reviewDto.action,
          reviewObservation:
            reviewDto.action === ReviewAction.APROBAR
              ? null
              : (observation ?? null),
          reviewCategories:
            reviewDto.action === ReviewAction.APROBAR
              ? []
              : normalizedCategories,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.STATUS_CHANGED,
        description: [
          `Estado actualizado de ${currentRequest.status} a ${request.status}.`,
          categoryText,
          observation ? `Observación: ${observation}` : null,
        ]
          .filter(Boolean)
          .join(' '),
        fromStatus: currentRequest.status,
        toStatus: request.status,
      });
      return request;
    });
  }

  async submitSubsanation(
    id: number,
    dto: SubsanateRequestDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException(
        'Solo el propietario puede enviar la subsanación de observaciones.',
      );
    }
    const currentRequest = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(id, userId, role),
      select: { id: true, status: true },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (currentRequest.status !== RequestStatus.OBSERVADO) {
      throw new ConflictException(
        'Solo puedes subsanar solicitudes que se encuentren en estado Observado.',
      );
    }

    const note = dto.note.trim();
    if (!note) {
      throw new BadRequestException(
        'Describe las acciones realizadas para subsanar las observaciones.',
      );
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.itseRequest.update({
        where: { id },
        data: {
          status: RequestStatus.PENDIENTE,
          subsanationNote: note,
          subsanationSubmittedAt: new Date(),
          inspectionResult: null,
          inspectionObservation: null,
          inspectionRespondedAt: null,
          inspectionChecklist: Prisma.DbNull,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.SUBSANATION_SUBMITTED,
        description: `El administrado envió subsanación de observaciones: ${note}`,
        fromStatus: RequestStatus.OBSERVADO,
        toStatus: RequestStatus.PENDIENTE,
      });
    });

    return this.findOne(id, userId, role);
  }

  async registerPayment(
    itseRequestId: number,
    dto: CreatePaymentDto,
    userId: number,
    role: Role,
    idempotencyKey?: string,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException('No tienes permiso para registrar pagos.');
    }
    const request = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(itseRequestId, userId, role),
      select: { id: true, status: true, procedureCode: true },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const explicitReceipt = dto.receiptNumber?.trim() || null;

    const paymentDate = dto.paymentDate
      ? new Date(dto.paymentDate)
      : new Date();
    if (Number.isNaN(paymentDate.getTime())) {
      throw new BadRequestException('Ingresa una fecha de pago válida.');
    }

    const normalizedKey = idempotencyKey?.trim() || null;
    if (normalizedKey) {
      const existingByKey = await this.prisma.payment.findFirst({
        where: { itseRequestId, idempotencyKey: normalizedKey },
      });
      if (existingByKey) {
        const sameReceipt =
          !explicitReceipt || existingByKey.receiptNumber === explicitReceipt;
        const sameDate =
          !dto.paymentDate ||
          existingByKey.paymentDate.toISOString().slice(0, 10) ===
            paymentDate.toISOString().slice(0, 10);
        if (sameReceipt && sameDate) {
          return existingByKey;
        }
        throw new UnprocessableEntityException(
          'La clave de idempotencia ya fue usada con datos distintos.',
        );
      }
    }

    if (request.status !== RequestStatus.PENDIENTE_PAGO) {
      throw new ConflictException(
        'El pago solo se registra después de que el funcionario clasifique el riesgo como Bajo o Medio y antes de presentar la solicitud.',
      );
    }

    const procedureCode = request.procedureCode;
    if (!procedureCode) {
      throw new ConflictException(
        'La solicitud aún no tiene una clasificación de riesgo vigente.',
      );
    }

    const activePayment = await this.prisma.payment.findFirst({
      where: { itseRequestId, status: PaymentStatus.REGISTRADO },
      select: { id: true },
    });
    if (activePayment) {
      throw new ConflictException(
        'La solicitud ya tiene un pago registrado vigente. Anúlalo antes de registrar otro.',
      );
    }

    const receiptNumber =
      explicitReceipt ??
      `SIM-${limaDate(paymentDate).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const fee = getProcedureFee(procedureCode);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const payment = await transaction.payment.create({
          data: {
            receiptNumber,
            amount: fee.amount,
            procedureCode,
            status: PaymentStatus.REGISTRADO,
            paymentDate,
            idempotencyKey: normalizedKey,
            itseRequestId,
          },
        });
        await transaction.itseRequestHistory.create({
          data: {
            requestId: itseRequestId,
            actorId: userId,
            action: HISTORY_ACTION.PAYMENT_REGISTERED,
            description: `Pago simulado registrado (${fee.displayCode}, S/ ${fee.amount.toFixed(2)}, comprobante ${receiptNumber}).`,
          },
        });
        return payment;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'El número de comprobante ya está registrado o la solicitud ya tiene un pago vigente.',
        );
      }
      throw error;
    }
  }

  async annulPayment(
    itseRequestId: number,
    paymentId: number,
    dto: AnnulPaymentDto,
    userId: number,
    role: Role,
    idempotencyKey?: string,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException(
        'Solo el administrado propietario puede anular el pago.',
      );
    }
    const normalizedKey = idempotencyKey?.trim();
    if (!normalizedKey) {
      throw new BadRequestException(
        'Debes enviar el encabezado Idempotency-Key para anular el pago.',
      );
    }
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException(
        'Debes indicar el motivo de la anulación.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(itseRequestId, userId, role),
      select: { id: true, status: true },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, itseRequestId },
    });
    if (!payment) {
      throw new NotFoundException('Pago no encontrado.');
    }

    if (payment.annulmentIdempotencyKey === normalizedKey) {
      if (payment.annulmentReason === reason) {
        return payment;
      }
      throw new UnprocessableEntityException(
        'La clave de idempotencia ya fue usada con otro motivo de anulación.',
      );
    }

    if (request.status !== RequestStatus.PENDIENTE_PAGO) {
      throw new ConflictException(
        'No se puede anular el pago fuera del estado pendiente de pago.',
      );
    }
    if (payment.status === PaymentStatus.ANULADO) {
      throw new ConflictException('El pago ya fue anulado.');
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const updated = await transaction.payment.update({
          where: { id: paymentId },
          data: {
            status: PaymentStatus.ANULADO,
            annulledAt: new Date(),
            annulmentReason: reason,
            annulmentIdempotencyKey: normalizedKey,
          },
        });
        await transaction.itseRequestHistory.create({
          data: {
            requestId: itseRequestId,
            actorId: userId,
            action: HISTORY_ACTION.PAYMENT_ANNULLED,
            description: `Pago simulado anulado (comprobante ${payment.receiptNumber}). Motivo: ${reason}`,
          },
        });
        return updated;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'La anulación ya fue registrada con esa clave.',
        );
      }
      throw error;
    }
  }

  async recordInspectionResult(
    id: number,
    dto: RecordInspectionResultDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException('Solo el inspector asignado puede registrar el resultado.');
    }
    const request = await this.prisma.itseRequest.findFirst({
      where: this.accessWhere(id, userId, role),
      select: { id: true, status: true },
    });
    if (!request) throw new NotFoundException('Solicitud no encontrada.');
    if (request.status !== RequestStatus.EN_REVISION) {
      throw new BadRequestException('La solicitud no está pendiente de resultado de inspección.');
    }

    const observation = dto.observation.trim();
    const validatedChecklist =
      dto.checklist !== undefined
        ? validateInspectionChecklist(dto.checklist, dto.result)
        : undefined;
    const checklistSummary = validatedChecklist
      ? formatInspectionChecklistSummary(validatedChecklist)
      : null;

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.itseRequest.update({
        where: { id },
        data: {
          inspectionResult: dto.result,
          inspectionObservation: observation,
          inspectionRespondedAt: new Date(),
          ...(validatedChecklist !== undefined
            ? { inspectionChecklist: asJsonField(validatedChecklist) }
            : {}),
        },
      });
      await transaction.itseRequestHistory.create({
        data: {
          requestId: id,
          actorId: userId,
          action: HISTORY_ACTION.INSPECTION_RECORDED,
          description: [
            `Resultado del inspector: ${dto.result === InspectionResult.CONFORME ? 'conforme' : 'con observaciones'}.`,
            checklistSummary,
            observation,
          ]
            .filter(Boolean)
            .join(' '),
        },
      });
      return updated;
    });
  }

  async assignInspector(
    itseRequestId: number,
    dto: AssignInspectorDto,
    role: Role,
    userId: number,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo un funcionario puede asignar inspectores.',
      );
    }

    // Validar que el usuario exista y sea INSPECTOR
    const inspector = await this.prisma.user.findUnique({
      where: { id: dto.inspectorId },
    });

    if (!inspector || inspector.role !== 'INSPECTOR') {
      throw new BadRequestException(
        'El usuario seleccionado no tiene el rol de INSPECTOR.',
      );
    }

    const currentRequest = await this.prisma.itseRequest.findUnique({
      where: { id: itseRequestId },
      select: { status: true },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (
      currentRequest.status !== RequestStatus.PENDIENTE &&
      currentRequest.status !== RequestStatus.OBSERVADO
    ) {
      throw new ConflictException(
        'Solo se puede asignar inspector a una solicitud presentada.',
      );
    }

    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.itseRequest.update({
        where: { id: itseRequestId },
        data: {
          inspectorId: dto.inspectorId,
          status: RequestStatus.EN_REVISION,
          inspectionResult: null,
          inspectionObservation: null,
          inspectionRespondedAt: null,
          inspectionChecklist: Prisma.DbNull,
        },
      });
      await transaction.itseRequestHistory.create({
        data: {
          requestId: itseRequestId,
          actorId: userId,
          action: HISTORY_ACTION.INSPECTOR_ASSIGNED,
          description: `Inspector ${inspector.name} asignado a la solicitud.`,
          fromStatus: currentRequest.status,
          toStatus: request.status,
        },
      });
      return request;
    });
  }

  async findDocumentForDownload(
    requestId: number,
    documentId: number,
    userId: number,
    role: Role,
  ) {
    await this.ensureRequestAccess(requestId, userId, role);
    const document = await this.prisma.document.findFirst({
      where: { id: documentId, itseRequestId: requestId },
    });
    if (!document) {
      throw new NotFoundException('Documento no encontrado.');
    }
    return document;
  }

  private accessWhere(id: number, userId: number, role: Role) {
    if (role === Role.ADMIN)
      throw new ForbiddenException('El administrador solo gestiona cuentas.');
    if (role === Role.FUNCIONARIO) {
      return { id, status: { not: RequestStatus.BORRADOR } };
    }
    if (role === Role.INSPECTOR) {
      return {
        id,
        inspectorId: userId,
        status: { not: RequestStatus.BORRADOR },
      };
    }
    return { id, userId };
  }

  private async ensureRequestAccess(id: number, userId: number, role: Role) {
    if (!(await this.canAccessRequest(id, userId, role))) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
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
    if (!user || !user.documentType || !user.documentNumber || !user.address || !user.phone || !user.phoneCountry) {
      throw new BadRequestException('Completa tu perfil antes de guardar la solicitud.');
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

function asJsonField(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;
  return value as Prisma.InputJsonValue;
}
