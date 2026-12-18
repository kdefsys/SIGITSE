import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  Headers,
  MaxFileSizeValidator,
  Optional,
  ParseFilePipe,
  ParseIntPipe,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { createReadStream } from 'fs';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { ItseService } from './itse.service';
import { FileStorageService } from '../storage/file-storage.service';
import { MAX_PDF_SIZE_BYTES } from './pdf-validation';
import { MAX_PHOTO_SIZE_BYTES } from './image-validation';
import { ReviewItseDto } from './dto/review-itse.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { AnnulPaymentDto } from './dto/annul-payment.dto';
import { ClassifyRiskDto } from './dto/classify-risk.dto';
import { CreateDocumentRequirementDto } from './dto/create-document-requirement.dto';
import { AssignInspectorDto } from './dto/assign-inspector.dto';
import { RecordInspectionResultDto } from './dto/record-inspection-result.dto';
import { ResolveDocumentRequirementDto } from './dto/resolve-document-requirement.dto';
import { ResolveObservationLiftingDto } from './dto/resolve-observation-lifting.dto';
import { RespondDocumentRequirementDto } from './dto/respond-document-requirement.dto';
import { RespondObservationLiftingDto } from './dto/respond-observation-lifting.dto';
import { SuspendVisitDto } from './dto/suspend-visit.dto';
import { SyncInspectionDraftDto } from './dto/sync-inspection-draft.dto';
import { SyncInspectionPhotoDto } from './dto/sync-inspection-photo.dto';
import { DismissSyncConflictDto } from './dto/dismiss-sync-conflict.dto';
import { SaveInspectionDraftDto } from './dto/save-inspection-draft.dto';
import { SaveItseDraftDto } from './dto/save-itse-draft.dto';
import { SelectLiftingVerificationModeDto } from './dto/select-lifting-verification-mode.dto';
import { SubsanateRequestDto } from './dto/subsanate-request.dto';
import { UploadInspectionPhotoDto } from './dto/upload-inspection-photo.dto';
import type { Request } from 'express';
import { ItseRequestAccessGuard } from './guards/itse-request-access.guard';

type AuthenticatedRequest = Request & {
  user: { userId: number; email: string; role: Role };
};

@Controller('itse')
export class ItseController {
  private readonly defaultFileStorage = new FileStorageService();

  constructor(
    private readonly itseService: ItseService,
    @Optional() private readonly fileStorage?: FileStorageService,
  ) {}

  private get storage(): FileStorageService {
    return this.fileStorage ?? this.defaultFileStorage;
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, file, callback) => {
          const ext = extname(file.originalname).toLowerCase();
          callback(null, `${file.fieldname}-${randomUUID()}${ext}`);
        },
      }),
    }),
  )
  async uploadDocument(
    @Param('id', ParseIntPipe) itseRequestId: number,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }), // 10 MB
          new FileTypeValidator({ fileType: '.(png|jpeg|jpg|pdf)' }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.attachDocument(
      itseRequestId,
      file,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/sworn-declaration')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, _file, callback) => {
          callback(null, `dj-${randomUUID()}.pdf`);
        },
      }),
      limits: { fileSize: MAX_PDF_SIZE_BYTES },
    }),
  )
  async uploadSwornDeclaration(
    @Param('id', ParseIntPipe) itseRequestId: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException('Debes seleccionar un archivo PDF.');
    }
    return this.itseService.attachSwornDeclaration(
      itseRequestId,
      file,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Post('drafts')
  createDraft(@Body() dto: SaveItseDraftDto, @Req() req: AuthenticatedRequest) {
    return this.itseService.createDraft(dto, req.user.userId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Patch(':id/draft')
  updateDraft(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveItseDraftDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.updateDraft(id, req.user.userId, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/request-classification')
  requestClassification(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.requestClassification(id, req.user.userId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Patch(':id/classify-risk')
  classifyRisk(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ClassifyRiskDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.classifyRisk(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/submit')
  submitDraft(
    @Param('id', ParseIntPipe) id: number,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.submitDraft(id, req.user.userId, idempotencyKey);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Get('drafts')
  listDrafts(@Req() req: AuthenticatedRequest) {
    return this.itseService.listDrafts(req.user.userId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.itseService.findAll(req.user.userId, req.user.role);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Get('inspectors')
  listInspectors() {
    return this.itseService.listInspectors();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Get('inspectors/:inspectorId/schedule')
  listInspectorSchedule(
    @Param('inspectorId', ParseIntPipe) inspectorId: number,
    @Query('date') date: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.listInspectorSchedule(
      inspectorId,
      date,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get('formats')
  listFormats() {
    return this.itseService.listFormats();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get('formats/:code/download')
  downloadFormat(@Param('code') code: string) {
    const format = this.itseService.getFormatForDownload(code);
    const filename = encodeURIComponent(format.filename);
    return new StreamableFile(createReadStream(format.filePath), {
      type: 'application/pdf',
      disposition: `attachment; filename*=UTF-8''${filename}`,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.findOne(id, req.user.userId, req.user.role);
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get(':id/cargo/download')
  async downloadCargo(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const cargo = await this.itseService.getCargoForDownload(
      id,
      req.user.userId,
      req.user.role,
    );
    return this.pdfStream(cargo.filename, cargo.buffer);
  }

  private pdfStream(filename: string, buffer: Buffer): StreamableFile {
    const encoded = encodeURIComponent(filename);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename*=UTF-8''${encoded}`,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('INSPECTOR', 'FUNCIONARIO')
  @Post(':id/technical-report')
  generateTechnicalReport(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.generateTechnicalReport(
      id,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get(':id/technical-report/download')
  async downloadTechnicalReport(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const report = await this.itseService.getTechnicalReportForDownload(
      id,
      req.user.userId,
      req.user.role,
    );
    return this.pdfStream(report.filename, report.buffer);
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get(':id/conclusion/download')
  async downloadConclusion(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const doc = await this.itseService.getConclusionForDownload(
      id,
      req.user.userId,
      req.user.role,
    );
    return this.pdfStream(doc.filename, doc.buffer);
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get(':id/certificate/download')
  async downloadCertificate(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const cert = await this.itseService.getCertificateForDownload(
      id,
      req.user.userId,
      req.user.role,
    );
    return this.pdfStream(cert.filename, cert.buffer);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get(':id/documents/:documentId/download')
  async downloadDocument(
    @Param('id', ParseIntPipe) id: number,
    @Param('documentId', ParseIntPipe) documentId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const document = await this.itseService.findDocumentForDownload(
      id,
      documentId,
      req.user.userId,
      req.user.role,
    );
    const filename = encodeURIComponent(document.originalName);
    const stream = await this.storage.getDownloadStream(document.path);
    return new StreamableFile(stream, {
      type: document.mimeType,
      disposition: `attachment; filename*=UTF-8''${filename}`,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Post(':id/document-requirement')
  createDocumentRequirement(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateDocumentRequirementDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.createDocumentRequirement(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/document-requirement/documents')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, _file, callback) => {
          callback(null, `subsanacion-doc-${randomUUID()}.pdf`);
        },
      }),
      limits: { fileSize: MAX_PDF_SIZE_BYTES },
    }),
  )
  async uploadDocumentSubsanationFile(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('documentType') documentType: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException('Debes seleccionar un archivo PDF.');
    }
    return this.itseService.attachDocumentSubsanationFile(
      id,
      file,
      documentType,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/document-requirement/respond')
  respondDocumentRequirement(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RespondDocumentRequirementDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.respondDocumentRequirement(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Post(':id/document-requirement/resolve')
  resolveDocumentRequirement(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResolveDocumentRequirementDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.resolveDocumentRequirement(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/subsanar')
  submitSubsanation(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SubsanateRequestDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.submitSubsanation(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/lifting/documents')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, file, callback) => {
          const ext = extname(file.originalname).toLowerCase() || '.bin';
          callback(null, `lifting-${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: MAX_PDF_SIZE_BYTES },
    }),
  )
  uploadLiftingEvidence(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Debes seleccionar un archivo PDF, PNG o JPEG válido.',
      );
    }
    return this.itseService.uploadLiftingEvidence(
      id,
      file,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/lifting/respond')
  respondObservationLifting(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RespondObservationLiftingDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.respondObservationLifting(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('INSPECTOR')
  @Post(':id/lifting/verification-mode')
  selectLiftingVerificationMode(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SelectLiftingVerificationModeDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.selectLiftingVerificationMode(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('INSPECTOR')
  @Post(':id/lifting/resolve')
  resolveObservationLifting(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResolveObservationLiftingDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.resolveObservationLifting(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Patch(':id/review')
  reviewRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() reviewDto: ReviewItseDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.reviewRequest(
      id,
      reviewDto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('INSPECTOR')
  @Put(':id/inspection-draft')
  saveInspectionDraft(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveInspectionDraftDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.saveInspectionDraft(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('INSPECTOR')
  @Post(':id/inspection-photos')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, file, callback) => {
          const ext = extname(file.originalname).toLowerCase() || '.jpg';
          callback(null, `photo-${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: MAX_PHOTO_SIZE_BYTES },
    }),
  )
  async uploadInspectionPhoto(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UploadInspectionPhotoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException('Debes seleccionar una fotografía JPEG o PNG.');
    }
    return this.itseService.uploadInspectionPhoto(
      id,
      file,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('INSPECTOR')
  @Delete(':id/inspection-photos/:photoId')
  deleteInspectionPhoto(
    @Param('id', ParseIntPipe) id: number,
    @Param('photoId', ParseIntPipe) photoId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.deleteInspectionPhoto(
      id,
      photoId,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  @Get(':id/inspection-photos/:photoId/download')
  async downloadInspectionPhoto(
    @Param('id', ParseIntPipe) id: number,
    @Param('photoId', ParseIntPipe) photoId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const photo = await this.itseService.findInspectionPhotoForDownload(
      id,
      photoId,
      req.user.userId,
      req.user.role,
    );
    const filename = encodeURIComponent(photo.originalName);
    const stream = await this.storage.getDownloadStream(photo.path);
    return new StreamableFile(stream, {
      type: photo.mimeType,
      disposition: `attachment; filename*=UTF-8''${filename}`,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('INSPECTOR')
  @Patch(':id/inspection-result')
  recordInspectionResult(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RecordInspectionResultDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.recordInspectionResult(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/payment')
  registerPayment(
    @Param('id', ParseIntPipe) itseRequestId: number,
    @Body() dto: CreatePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.registerPayment(
      itseRequestId,
      dto,
      req.user.userId,
      req.user.role,
      idempotencyKey,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMINISTRADO')
  @Post(':id/payment/:paymentId/annul')
  annulPayment(
    @Param('id', ParseIntPipe) itseRequestId: number,
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body() dto: AnnulPaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.annulPayment(
      itseRequestId,
      paymentId,
      dto,
      req.user.userId,
      req.user.role,
      idempotencyKey,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Patch(':id/assign-inspector')
  assignInspector(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignInspectorDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.assignInspector(
      id,
      dto,
      req.user.role,
      req.user.userId,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('INSPECTOR')
  @Post(':id/visits/:visitId/suspend')
  suspendVisit(
    @Param('id', ParseIntPipe) id: number,
    @Param('visitId', ParseIntPipe) visitId: number,
    @Body() dto: SuspendVisitDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.suspendVisit(
      id,
      visitId,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, ItseRequestAccessGuard)
  @Get(':id/visits/:visitId/suspension-acta/download')
  @Roles('FUNCIONARIO', 'INSPECTOR', 'ADMINISTRADO')
  async downloadSuspensionActa(
    @Param('id', ParseIntPipe) id: number,
    @Param('visitId', ParseIntPipe) visitId: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const acta = await this.itseService.getSuspensionActaForDownload(
      id,
      visitId,
      req.user.userId,
      req.user.role,
    );
    return this.pdfStream(acta.filename, acta.buffer);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('INSPECTOR')
  @Post(':id/inspection-sync/draft')
  syncInspectionDraft(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SyncInspectionDraftDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.syncInspectionDraft(
      id,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('INSPECTOR')
  @Post(':id/inspection-sync/photos')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, file, callback) => {
          const ext = extname(file.originalname).toLowerCase() || '.jpg';
          callback(null, `sync-photo-${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: MAX_PHOTO_SIZE_BYTES },
    }),
  )
  syncInspectionPhoto(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: SyncInspectionPhotoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BadRequestException(
        'Debes seleccionar una fotografía JPEG o PNG.',
      );
    }
    return this.itseService.syncInspectionPhoto(
      id,
      file,
      dto,
      req.user.userId,
      req.user.role,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('FUNCIONARIO')
  @Post(':id/sync-conflicts/:operationId/dismiss')
  dismissSyncConflict(
    @Param('id', ParseIntPipe) id: number,
    @Param('operationId', ParseIntPipe) operationId: number,
    @Body() dto: DismissSyncConflictDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.itseService.dismissSyncConflict(
      id,
      operationId,
      dto,
      req.user.userId,
      req.user.role,
    );
  }
}
