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
  PaymentStatus,
  Prisma,
  RequestStatus,
  Role,
} from '@prisma/client';
import { existsSync } from 'fs';
import { PrismaService } from '../prisma/prisma.service';
import { CreateItseRequestDto } from './dto/create-itse-request.dto';
import { ReviewAction, ReviewItseDto } from './dto/review-itse.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { AnnulPaymentDto } from './dto/annul-payment.dto';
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

const HISTORY_ACTION = {
  RECEIVED: 'SOLICITUD_RECIBIDA',
  DOCUMENT_UPLOADED: 'DOCUMENTO_ADJUNTADO',
  SWORN_DECLARATION_UPLOADED: 'DECLARACION_JURADA_ADJUNTADA',
  PAYMENT_REGISTERED: 'PAGO_REGISTRADO',
  PAYMENT_ANNULLED: 'PAGO_ANULADO',
  INSPECTOR_ASSIGNED: 'INSPECTOR_ASIGNADO',
  INSPECTION_RECORDED: 'RESULTADO_INSPECCION_REGISTRADO',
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
          procedureCode: dto.procedureCode,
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
    const requestedProcedureCode = dto.procedureCode;
    dto = normalizeRequestFields({ ...dto, ...(await this.getApplicantProfile(userId)) });
    validateRequestFields(dto, false);
    if (requestedProcedureCode !== undefined) {
      const current = await this.prisma.itseRequest.findFirst({
        where: { id, userId, status: RequestStatus.BORRADOR },
        select: {
          procedureCode: true,
          payments: {
            where: { status: PaymentStatus.REGISTRADO },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (
        current &&
        current.payments.length > 0 &&
        requestedProcedureCode !== current.procedureCode
      ) {
        throw new ConflictException(
          'Anula el pago registrado antes de cambiar el procedimiento del borrador.',
        );
      }
    }
    return this.prisma.$transaction(async (transaction) => {
      const result = await transaction.itseRequest.updateMany({
        where: { id, userId, status: RequestStatus.BORRADOR },
        data: {
          ...(requestedProcedureCode !== undefined
            ? { procedureCode: requestedProcedureCode }
            : {}),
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

  async submitDraft(id: number, userId: number) {
    const draft = await this.prisma.itseRequest.findFirst({
      where: { id, userId, status: RequestStatus.BORRADOR },
      select: {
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
      throw new NotFoundException('Borrador no encontrado.');
    }
    const {
      documents: draftDocuments,
      payments: draftPayments,
      procedureCode: draftProcedureCode,
      ...draftFields
    } = draft;
    const fields = normalizeRequestFields({
      ...draftFields,
      ...(await this.getApplicantProfile(userId)),
    });
    validateRequestFields(fields, true);
    if (!draftProcedureCode) {
      throw new BadRequestException({
        message: 'Selecciona el procedimiento y tasa referencial antes de presentar.',
        errors: {
          procedureCode: 'Selecciona el procedimiento aplicable.',
        },
      });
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
    const activePayment = draftPayments?.[0];
    if (!activePayment) {
      throw new BadRequestException({
        message:
          'Registra el pago simulado por derecho de trámite antes de presentar la solicitud.',
        errors: {
          payment: 'Registra el pago simulado vigente antes de presentar.',
        },
      });
    }
    if (
      activePayment.procedureCode &&
      activePayment.procedureCode !== draftProcedureCode
    ) {
      throw new ConflictException(
        'El pago registrado no corresponde al procedimiento seleccionado. Anula el pago y registra uno nuevo.',
      );
    }

    const startedAt = new Date();
    const dueAt = await this.calculateDueAt(startedAt);
    await this.prisma.$transaction(async (transaction) => {
      const result = await transaction.itseRequest.updateMany({
        where: { id, userId, status: RequestStatus.BORRADOR },
        data: {
          ...fields,
          establishmentRiskDeclaration: asJsonField(fields.establishmentRiskDeclaration),
          status: RequestStatus.PENDIENTE,
          startedAt,
          dueAt,
        },
      });
      if (result.count === 0) {
        throw new NotFoundException('Borrador no encontrado.');
      }
      await transaction.itseRequestHistory.create({
        data: {
          requestId: id,
          actorId: userId,
          action: 'SOLICITUD_PRESENTADA',
          description:
            'El administrado presentó la solicitud para su revisión.',
          fromStatus: RequestStatus.BORRADOR,
          toStatus: RequestStatus.PENDIENTE,
        },
      });
    });

    return this.findOne(id, userId, Role.ADMINISTRADO);
  }

  async create(dto: CreateItseRequestDto, userId: number) {
    dto = normalizeRequestFields({ ...dto, ...(await this.getApplicantProfile(userId)) });
    validateRequestFields(dto, true);
    const startedAt = new Date();
    const dueAt = await this.calculateDueAt(startedAt);

    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.itseRequest.create({
        data: {
          procedureCode: dto.procedureCode,
          applicationCase: dto.applicationCase,
          establishmentFunctions: dto.establishmentFunctions,
          title: dto.title,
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
          startedAt,
          dueAt,
        },
      });
      await transaction.itseRequestHistory.create({
        data: {
          requestId: request.id,
          actorId: userId,
          action: HISTORY_ACTION.RECEIVED,
          description: 'Solicitud recibida por el servidor.',
          toStatus: request.status,
        },
      });
      return request;
    });
  }

  listInspectors() {
    return this.prisma.user.findMany({
      where: { role: Role.INSPECTOR },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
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
    if (request.status !== RequestStatus.BORRADOR) {
      await removeUploadedFile(file?.path);
      throw new BadRequestException(
        'La declaración jurada inicial solo puede adjuntarse mientras la solicitud está en borrador.',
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

    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.itseRequest.update({
        where: this.accessWhere(id, userId, role),
        data: { status: reviewDto.action },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.STATUS_CHANGED,
        description: [
          `Estado actualizado de ${currentRequest.status} a ${request.status}.`,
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

    const receiptNumber = dto.receiptNumber.trim();
    if (!receiptNumber) {
      throw new BadRequestException(
        'Ingresa el número de comprobante u operación.',
      );
    }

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
        const sameProcedure =
          !dto.procedureCode ||
          existingByKey.procedureCode === dto.procedureCode;
        const sameDate =
          !dto.paymentDate ||
          existingByKey.paymentDate.toISOString().slice(0, 10) ===
            paymentDate.toISOString().slice(0, 10);
        if (
          existingByKey.receiptNumber === receiptNumber &&
          sameProcedure &&
          sameDate
        ) {
          return existingByKey;
        }
        throw new UnprocessableEntityException(
          'La clave de idempotencia ya fue usada con datos distintos.',
        );
      }
    }

    if (request.status !== RequestStatus.BORRADOR) {
      throw new ConflictException(
        'Solo se puede registrar el pago mientras la solicitud está en borrador.',
      );
    }

    const procedureCode = dto.procedureCode ?? request.procedureCode;
    if (!procedureCode) {
      throw new BadRequestException(
        'Selecciona el procedimiento (riesgo bajo o medio) antes de registrar el pago.',
      );
    }
    if (
      request.procedureCode &&
      dto.procedureCode &&
      request.procedureCode !== dto.procedureCode
    ) {
      throw new ConflictException(
        'El procedimiento del pago no coincide con el seleccionado en el borrador.',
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

    const fee = getProcedureFee(procedureCode);
    try {
      return await this.prisma.$transaction(async (transaction) => {
        if (!request.procedureCode) {
          await transaction.itseRequest.update({
            where: { id: itseRequestId },
            data: { procedureCode },
          });
        }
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

    if (request.status !== RequestStatus.BORRADOR) {
      throw new ConflictException(
        'No se puede anular el pago después de presentar la solicitud.',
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
    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.itseRequest.update({
        where: { id },
        data: {
          inspectionResult: dto.result,
          inspectionObservation: observation,
          inspectionRespondedAt: new Date(),
        },
      });
      await transaction.itseRequestHistory.create({
        data: {
          requestId: id,
          actorId: userId,
          action: HISTORY_ACTION.INSPECTION_RECORDED,
          description: `Resultado del inspector: ${dto.result === InspectionResult.CONFORME ? 'conforme' : 'con observaciones'}. ${observation}`,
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
    if (currentRequest.status === RequestStatus.BORRADOR) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.itseRequest.update({
        where: { id: itseRequestId },
        data: { inspectorId: dto.inspectorId, status: 'EN_REVISION' },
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
