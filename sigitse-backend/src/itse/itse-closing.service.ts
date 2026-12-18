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
  InspectionResult,
  InspectionSyncStatus,
  Prisma,
  RequestStatus,
  Role,
  VisitStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FileStorageService } from '../storage/file-storage.service';
import { calculateCertificateDates, dateOnlyUtc, limaDate } from './business-calendar';
import {
  CertificateSnapshot,
  ConclusionSnapshot,
  EmbeddedPhotoBinary,
  TechnicalReportSnapshot,
  buildCertificateSnapshot,
  buildConclusionSnapshot,
  buildTechnicalReportSnapshot,
  computeSnapshotHash,
  generateCertificateVerificationCode,
  renderCertificatePdf,
  renderConclusionPdf,
  renderTechnicalReportPdf,
} from './closing-documents';
import { InspectionCatalogDraftPayload } from './inspection-catalog';
import {
  buildRequestAccessWhere,
  findItseRequestDetail,
} from './itse-access.helper';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

export interface EmitConclusionParams {
  requestId: number;
  actorId: number;
  route: ConclusionRoute;
  outcome: RequestStatus;
  motivation: string;
  technicalReportId?: number | null;
  technicalReportNumber?: string | null;
  technicalReportVersion?: number | null;
  technicalResult?: InspectionResult | null;
  supportNotes?: string[];
}

function formatCode(prefix: string, date: Date, requestId: number, suffix?: string): string {
  const year = limaDate(date).slice(0, 4);
  const padded = String(requestId).padStart(6, '0');
  return suffix ? `${prefix}-${year}-${padded}-${suffix}` : `${prefix}-${year}-${padded}`;
}

@Injectable()
export class ItseClosingService {
  private readonly defaultFileStorage = new FileStorageService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
    @Optional() private readonly fileStorage?: FileStorageService,
  ) {}

  private get storage(): FileStorageService {
    return this.fileStorage ?? this.defaultFileStorage;
  }

  async generateTechnicalReport(id: number, userId: number, role: Role) {
    if (role !== Role.INSPECTOR && role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo el inspector asignado o un funcionario puede generar el informe técnico.',
      );
    }

    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      include: {
        user: { select: { id: true, name: true, email: true } },
        inspector: { select: { id: true, name: true, email: true } },
        visits: { select: { id: true, status: true } },
        observationLifting: {
          include: { items: { orderBy: { id: 'asc' } } },
        },
        inspectionPhotos: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
        technicalReports: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { id: true, version: true, sha256: true, reportNumber: true },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    if (!request.inspectionRespondedAt || !request.inspectionResult) {
      throw new BadRequestException(
        'Primero debe completarse y registrarse el acta de inspección técnica.',
      );
    }

    const hasPendingVisit = request.visits.some(
      (visit) =>
        visit.status === VisitStatus.PROGRAMADA ||
        visit.status === VisitStatus.INICIADA,
    );
    if (hasPendingVisit) {
      throw new BadRequestException(
        'Finaliza todas las visitas programadas o iniciadas antes de generar el informe técnico.',
      );
    }

    const syncRepo = (
      this.prisma as unknown as {
        inspectionSyncOperation?: {
          count?: (args: {
            where: { itseRequestId: number; status: InspectionSyncStatus };
          }) => Promise<number>;
        };
      }
    ).inspectionSyncOperation;
    if (syncRepo?.count) {
      const pendingConflicts = await syncRepo.count({
        where: { itseRequestId: id, status: InspectionSyncStatus.CONFLICTO },
      });
      if (pendingConflicts > 0) {
        throw new ConflictException(
          `Existen ${pendingConflicts} conflicto(s) de sincronización pendientes. El funcionario debe resolverlos antes de emitir el informe técnico.`,
        );
      }
    }

    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });

    const latest = request.technicalReports[0] ?? null;
    const nextVersion = (latest?.version ?? 0) + 1;
    const now = new Date();
    const reportNumber = formatCode('INF-ITSE', now, id, `V${nextVersion}`);

    const legacyChecklist = Array.isArray(request.inspectionChecklist)
      ? (request.inspectionChecklist as Array<{
          code: string;
          status: string;
          detail?: string | null;
        }>)
      : [];

    const observationLiftingSnapshot = request.observationLifting
      ? {
          status: request.observationLifting.status,
          grantedBusinessDays: request.observationLifting.grantedBusinessDays,
          dueAt: request.observationLifting.dueAt.toISOString(),
          respondedAt: request.observationLifting.respondedAt
            ? request.observationLifting.respondedAt.toISOString()
            : null,
          isLate: request.observationLifting.isLate,
          responseNote: request.observationLifting.responseNote,
          verificationMode: request.observationLifting.verificationMode,
          resolutionSummary: request.observationLifting.resolutionSummary,
          resolvedAt: request.observationLifting.resolvedAt
            ? request.observationLifting.resolvedAt.toISOString()
            : null,
          items: request.observationLifting.items.map((item) => ({
            itemCode: item.itemCode,
            itemLabel: item.itemLabel,
            originalDetail: item.originalDetail,
            applicantResponse: item.applicantResponse,
            outcome: item.outcome,
            verificationNote: item.verificationNote,
            evidenceSummary: item.evidenceSummary,
            verifiedAt: item.verifiedAt ? item.verifiedAt.toISOString() : null,
          })),
        }
      : null;

    // Compute canonical hash over content-bearing fields (excluding volatile timestamp/version)
    const contentDigest = computeSnapshotHash({
      requestId: request.id,
      inspectionRespondedAt: request.inspectionRespondedAt.toISOString(),
      result: request.inspectionResult,
      observation: request.inspectionObservation,
      catalogInspection: request.inspectionCatalogDraft ?? null,
      legacyChecklist,
      observationLifting: observationLiftingSnapshot,
      photos: request.inspectionPhotos.map((p) => ({
        id: p.id,
        itemCode: p.itemCode,
        caption: p.caption,
        originalName: p.originalName,
        size: p.size,
      })),
    });

    if (latest && latest.sha256 === contentDigest) {
      return findItseRequestDetail(this.prisma, id, userId, role);
    }

    const snapshot = buildTechnicalReportSnapshot({
      reportNumber,
      version: nextVersion,
      requestId: request.id,
      expedienteNumber: request.expedienteNumber,
      generatedAt: now,
      generatedBy: actor?.name ?? 'Personal SIGITSE',
      inspectorName: request.inspector?.name ?? actor?.name ?? 'Inspector asignado',
      inspectionRespondedAt: request.inspectionRespondedAt,
      result: request.inspectionResult,
      observation: request.inspectionObservation,
      riskLevel: request.riskLevel,
      establishmentBusinessName: request.establishmentBusinessName,
      establishmentAddress: request.establishmentAddress,
      establishmentDistrict: request.establishmentDistrict,
      establishmentActivity: request.establishmentActivity,
      establishmentArea: request.establishmentArea,
      establishmentFloorCount: request.establishmentFloorCount,
      applicantName: request.applicantName ?? request.user.name,
      applicantDocumentType: request.applicantDocumentType,
      applicantDocumentNumber: request.applicantDocumentNumber,
      catalogInspection:
        (request.inspectionCatalogDraft as InspectionCatalogDraftPayload | null) ??
        null,
      legacyChecklist,
      observationLifting: observationLiftingSnapshot,
      photos: request.inspectionPhotos,
    });

    await this.prisma.$transaction(async (transaction) => {
      await transaction.technicalReport.create({
        data: {
          itseRequestId: request.id,
          version: nextVersion,
          reportNumber,
          result: request.inspectionResult!,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          sha256: contentDigest,
          photoCount: request.inspectionPhotos.length,
          generatedById: userId,
          generatedAt: now,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: request.id,
        actorId: userId,
        action: HISTORY_ACTION.TECHNICAL_REPORT_GENERATED,
        description: `Informe técnico y panel fotográfico emitidos (${reportNumber}, v${nextVersion}, ${request.inspectionPhotos.length} foto(s)).`,
      });
    });

    return findItseRequestDetail(this.prisma, id, userId, role);
  }

  async emitConclusionAndCertificateInTx(
    transaction: Prisma.TransactionClient,
    params: EmitConclusionParams,
  ): Promise<void> {
    const existing = await transaction.conclusionDocument.findUnique({
      where: { itseRequestId: params.requestId },
      select: { id: true },
    });
    if (existing) return;

    const request = await transaction.itseRequest.findUnique({
      where: { id: params.requestId },
      select: {
        id: true,
        expedienteNumber: true,
        riskLevel: true,
        applicantName: true,
        applicantDocumentType: true,
        applicantDocumentNumber: true,
        establishmentBusinessName: true,
        establishmentAddress: true,
        establishmentDistrict: true,
        establishmentActivity: true,
        establishmentArea: true,
        establishmentFloorCount: true,
        user: { select: { name: true } },
      },
    });
    if (!request) return;

    const issuer = await transaction.user.findUnique({
      where: { id: params.actorId },
      select: { name: true },
    });

    const issuedAt = new Date();
    const documentNumber = formatCode('RES-ITSE', issuedAt, params.requestId);
    const conclusionSnapshot = buildConclusionSnapshot({
      documentNumber,
      requestId: request.id,
      expedienteNumber: request.expedienteNumber,
      route: params.route,
      outcome: params.outcome,
      issuedAt,
      issuedBy: issuer?.name ?? 'Funcionario municipal',
      motivation: params.motivation,
      technicalReportNumber: params.technicalReportNumber ?? null,
      technicalReportVersion: params.technicalReportVersion ?? null,
      technicalResult: params.technicalResult ?? null,
      establishmentBusinessName: request.establishmentBusinessName,
      establishmentAddress: request.establishmentAddress,
      establishmentDistrict: request.establishmentDistrict,
      establishmentActivity: request.establishmentActivity,
      riskLevel: request.riskLevel,
      applicantName: request.applicantName ?? request.user.name,
      supportNotes: params.supportNotes ?? [],
    });

    const conclusion = await transaction.conclusionDocument.create({
      data: {
        itseRequestId: request.id,
        documentNumber,
        route: params.route,
        outcome: params.outcome,
        motivation: params.motivation,
        technicalReportId: params.technicalReportId ?? null,
        snapshot: conclusionSnapshot as unknown as Prisma.InputJsonValue,
        issuedById: params.actorId,
        issuedAt,
      },
    });

    await this.requestStatusSubject.notify({
      transaction,
      requestId: request.id,
      actorId: params.actorId,
      action: HISTORY_ACTION.CONCLUSION_ISSUED,
      description: `Documento de conclusión emitido (${documentNumber} · ${params.outcome}).`,
    });

    if (params.outcome === RequestStatus.APROBADO && params.technicalReportId) {
      const approxExpiry = new Date(issuedAt);
      approxExpiry.setUTCFullYear(approxExpiry.getUTCFullYear() + 2);
      const holidayWindowStart = new Date(approxExpiry);
      holidayWindowStart.setUTCDate(holidayWindowStart.getUTCDate() - 90);

      const holidayRows = await transaction.businessHoliday.findMany({
        where: {
          scope: 'LIMA',
          date: {
            gte: dateOnlyUtc(holidayWindowStart),
            lte: dateOnlyUtc(approxExpiry),
          },
        },
        select: { date: true },
      });
      const holidaySet = new Set(
        holidayRows.map(({ date }) => date.toISOString().slice(0, 10)),
      );
      const dates = calculateCertificateDates(issuedAt, holidaySet);

      const certificateNumber = formatCode('CERT-ITSE', issuedAt, request.id);
      const verificationCode = generateCertificateVerificationCode();
      const certSnapshot = buildCertificateSnapshot({
        certificateNumber,
        verificationCode,
        version: 1,
        expedienteNumber: request.expedienteNumber,
        requestId: request.id,
        conclusionDocumentNumber: documentNumber,
        technicalReportNumber: params.technicalReportNumber ?? 'N/D',
        establishmentBusinessName: request.establishmentBusinessName,
        establishmentAddress: request.establishmentAddress,
        establishmentDistrict: request.establishmentDistrict,
        applicantName: request.applicantName ?? request.user.name,
        applicantDocumentType: request.applicantDocumentType,
        applicantDocumentNumber: request.applicantDocumentNumber,
        establishmentActivity: request.establishmentActivity,
        establishmentArea: request.establishmentArea,
        establishmentFloorCount: request.establishmentFloorCount,
        riskLevel: request.riskLevel,
        issuedDate: dates.issuedDate,
        expiresAt: dates.expiresAt,
        renewalReferenceDate: dates.renewalReferenceDate,
      });

      await transaction.itseCertificate.create({
        data: {
          itseRequestId: request.id,
          conclusionDocumentId: conclusion.id,
          technicalReportId: params.technicalReportId,
          certificateNumber,
          verificationCode,
          version: 1,
          issuedAt,
          issuedDate: dates.issuedDate,
          expiresAt: dates.expiresAt,
          renewalReferenceDate: dates.renewalReferenceDate,
          snapshot: certSnapshot as unknown as Prisma.InputJsonValue,
        },
      });

      await this.requestStatusSubject.notify({
        transaction,
        requestId: request.id,
        actorId: params.actorId,
        action: HISTORY_ACTION.CERTIFICATE_ISSUED,
        description: `Certificado ITSE demostrativo emitido (${certificateNumber}, código ${verificationCode}).`,
      });
    }
  }

  async downloadTechnicalReportPdf(id: number, userId: number, role: Role) {
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      select: {
        id: true,
        technicalReports: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { reportNumber: true, sha256: true, snapshot: true },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    const latest = request.technicalReports[0];
    if (!latest) {
      throw new NotFoundException('Aún no existe un informe técnico generado.');
    }

    const snapshot = latest.snapshot as unknown as TechnicalReportSnapshot;
    const photoBinaries = await this.loadPhotoBinaries(snapshot.photos ?? []);
    const pdfBytes = await renderTechnicalReportPdf(
      snapshot,
      latest.sha256,
      photoBinaries,
    );

    return {
      filename: `${latest.reportNumber}.pdf`,
      buffer: Buffer.from(pdfBytes),
    };
  }

  async downloadConclusionPdf(id: number, userId: number, role: Role) {
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      select: {
        id: true,
        conclusionDocument: {
          select: { documentNumber: true, snapshot: true },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (!request.conclusionDocument) {
      throw new NotFoundException(
        'Aún no se ha emitido el documento de conclusión.',
      );
    }

    const snapshot = request.conclusionDocument
      .snapshot as unknown as ConclusionSnapshot;
    const pdfBytes = await renderConclusionPdf(snapshot);
    return {
      filename: `${request.conclusionDocument.documentNumber}.pdf`,
      buffer: Buffer.from(pdfBytes),
    };
  }

  async downloadCertificatePdf(id: number, userId: number, role: Role) {
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      select: {
        id: true,
        status: true,
        certificate: {
          select: { certificateNumber: true, snapshot: true },
        },
      },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (request.status !== RequestStatus.APROBADO || !request.certificate) {
      throw new NotFoundException(
        'El expediente no cuenta con un certificado ITSE emitido.',
      );
    }

    const snapshot = request.certificate
      .snapshot as unknown as CertificateSnapshot;
    const pdfBytes = await renderCertificatePdf(snapshot);
    return {
      filename: `${request.certificate.certificateNumber}.pdf`,
      buffer: Buffer.from(pdfBytes),
    };
  }

  private async loadPhotoBinaries(
    photos: ReadonlyArray<{ id: number; mimeType: string; path: string }>,
  ): Promise<EmbeddedPhotoBinary[]> {
    const results: EmbeddedPhotoBinary[] = [];
    for (const photo of photos) {
      try {
        const bytes = await this.storage.readBuffer(photo.path);
        results.push({ id: photo.id, mimeType: photo.mimeType, bytes });
      } catch {
        // Rendered cleanly as unavailable preview note in PDF
      }
    }
    return results;
  }
}
