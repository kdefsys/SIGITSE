import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DocumentType, RequestStatus, Role } from '@prisma/client';
import { existsSync } from 'fs';
import { PrismaService } from '../prisma/prisma.service';
import {
  listReferenceFormats,
  resolveReferenceFormat,
} from './academic-notice';
import {
  buildRequestAccessWhere,
  ensureItseRequestAccess,
} from './itse-access.helper';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { removeUploadedFile, validatePdfFile } from './pdf-validation';

@Injectable()
export class ItseDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
  ) {}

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
      where: buildRequestAccessWhere(itseRequestId, userId, role),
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
      await this.requestStatusSubject.notify({
        transaction,
        requestId: itseRequestId,
        actorId: userId,
        action: HISTORY_ACTION.SWORN_DECLARATION_UPLOADED,
        description: `Se adjuntó la Declaración Jurada (Anexo 4): ${file.originalname}.`,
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
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException(
        'Solo el propietario puede adjuntar documentos.',
      );
    }
    await ensureItseRequestAccess(this.prisma, itseRequestId, userId, role);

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
      await this.requestStatusSubject.notify({
        transaction,
        requestId: itseRequestId,
        actorId: userId,
        action: HISTORY_ACTION.DOCUMENT_UPLOADED,
        description: `Se adjuntó el documento ${file.originalname}.`,
      });
      return document;
    });
  }

  async findDocumentForDownload(
    requestId: number,
    documentId: number,
    userId: number,
    role: Role,
  ) {
    await ensureItseRequestAccess(this.prisma, requestId, userId, role);
    const document = await this.prisma.document.findFirst({
      where: { id: documentId, itseRequestId: requestId },
    });
    if (!document) {
      throw new NotFoundException('Documento no encontrado.');
    }
    return document;
  }
}
