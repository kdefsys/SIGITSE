import { createHash, randomBytes } from 'node:crypto';
import {
  ConclusionRoute,
  InspectionResult,
  RequestStatus,
  RiskLevel,
  VisitSuspensionCause,
} from '@prisma/client';
import {
  PDFDocument,
  PDFFont,
  PDFPage,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';
import { ACADEMIC_WATERMARK } from './academic-notice';
import {
  INSPECTION_67_CATALOG,
  InspectionCatalogBlock,
  InspectionCatalogDraftPayload,
} from './inspection-catalog';
import { getInspectionCategoryLabel } from './inspection-checklist';
import {
  formatLimaDateTime,
  formatUtcDate,
  sanitizePdfText,
  wrapText,
} from './submission-cargo';
import { SUSPENSION_CAUSE_META } from './visit-suspension';

export interface TechnicalReportPhotoSnapshot {
  id: number;
  itemCode: string | null;
  caption: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  path: string;
}

export interface TechnicalReportLiftingItemSnapshot {
  itemCode: string;
  itemLabel: string;
  originalDetail: string;
  applicantResponse: string | null;
  outcome: string;
  verificationNote: string | null;
  evidenceSummary: string | null;
  verifiedAt: string | null;
}

export interface TechnicalReportLiftingSnapshot {
  status: string;
  grantedBusinessDays: number;
  dueAt: string;
  respondedAt: string | null;
  isLate: boolean;
  responseNote: string | null;
  verificationMode: string | null;
  resolutionSummary: string | null;
  resolvedAt: string | null;
  items: TechnicalReportLiftingItemSnapshot[];
}

export interface TechnicalReportSnapshot {
  versionTag: 'ITSE_TECHNICAL_REPORT_V1';
  academicNotice: string;
  reportNumber: string;
  version: number;
  requestId: number;
  expedienteNumber: string;
  generatedAt: string;
  generatedBy: string;
  inspectorName: string;
  inspectionRespondedAt: string | null;
  result: InspectionResult;
  observation: string | null;
  riskLevel: RiskLevel | null;
  establishment: {
    businessName: string;
    address: string;
    district: string;
    activity: string;
    area: number | null;
    floorCount: number | null;
  };
  applicant: {
    name: string;
    documentType: string | null;
    documentNumber: string | null;
  };
  catalogInspection: InspectionCatalogDraftPayload | null;
  legacyChecklist: Array<{
    code: string;
    status: string;
    detail: string | null;
  }>;
  observationLifting?: TechnicalReportLiftingSnapshot | null;
  photos: TechnicalReportPhotoSnapshot[];
}

export interface EmbeddedPhotoBinary {
  id: number;
  mimeType: string;
  bytes: Uint8Array;
}

export interface ConclusionSnapshot {
  versionTag: 'ITSE_CONCLUSION_V1';
  academicNotice: string;
  documentNumber: string;
  requestId: number;
  expedienteNumber: string;
  route: ConclusionRoute;
  outcome: RequestStatus;
  issuedAt: string;
  issuedBy: string;
  motivation: string;
  technicalReportNumber: string | null;
  technicalReportVersion: number | null;
  technicalResult: InspectionResult | null;
  establishment: {
    businessName: string;
    address: string;
    district: string;
    activity: string;
    riskLevel: RiskLevel | null;
  };
  applicantName: string;
  supportNotes: string[];
}

export interface CertificateSnapshot {
  versionTag: 'ITSE_CERTIFICATE_V1';
  academicNotice: string;
  certificateNumber: string;
  verificationCode: string;
  version: number;
  expedienteNumber: string;
  conclusionDocumentNumber: string;
  technicalReportNumber: string;
  municipality: string;
  businessName: string;
  address: string;
  district: string;
  province: string;
  department: string;
  applicantName: string;
  applicantDocument: string;
  activity: string;
  areaLabel: string;
  floorLabel: string;
  riskLevel: RiskLevel | null;
  issuedDate: string;
  expiresAt: string;
  renewalReferenceDate: string;
  disclaimer: string;
}

const CATALOG_ITEM_BY_CODE = new Map(
  INSPECTION_67_CATALOG.map((item) => [item.code, item]),
);

const BLOCK_TITLES: Record<InspectionCatalogBlock, string> = {
  INCENDIO: 'a) Riesgo de incendio (K01-K26)',
  COLAPSO: 'b) Riesgo de colapso (K27-K38)',
  OTROS_RIESGOS: 'c) Otros riesgos (K39-K51)',
  OBSERVACIONES_MENORES: 'd) Observaciones menores (K52-K67)',
};

const CONFORMITY_LABELS: Record<string, string> = {
  CONFORME: 'Conforme',
  DISCONFORME: 'Disconforme',
  NO_PRESENTE: 'Administrado no presente',
};

const DELIVERY_LABELS: Record<string, string> = {
  ENTREGADO: 'Acta entregada al administrado',
  IMPOSIBLE_ENTREGAR: 'Imposible entregar acta',
};

const ROUTE_LABELS: Record<ConclusionRoute, string> = {
  ORDINARIO_FAVORABLE: 'Procedimiento ordinario favorable',
  ORDINARIO_DESFAVORABLE: 'Procedimiento ordinario desfavorable',
  CIERRE_DOCUMENTAL: 'Cierre documental desfavorable',
  CIERRE_RIESGO_FUERA_ALCANCE:
    'Cierre por nivel de riesgo fuera del alcance ITSE posterior',
  CIERRE_ANTICIPADO_CAMPO: 'Cierre anticipado de campo (Art. 12)',
};

const STATUS_TEXT: Record<string, string> = {
  CUMPLE: 'Cumple',
  NO_CUMPLE: 'No cumple',
  NO_APLICA: 'No aplica',
};

function canonicalizeForHash(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeForHash);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort((a, b) =>
      a.localeCompare(b),
    )) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeForHash(entry);
      }
    }
    return sorted;
  }
  return value;
}

export function computeSnapshotHash(snapshot: unknown): string {
  const canonical = JSON.stringify(canonicalizeForHash(snapshot));
  return createHash('sha256').update(canonical).digest('hex');
}

export function generateCertificateVerificationCode(): string {
  const hex = randomBytes(6).toString('hex').toUpperCase();
  return `SIGITSE-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export function buildTechnicalReportSnapshot(input: {
  reportNumber: string;
  version: number;
  requestId: number;
  expedienteNumber: string | null;
  generatedAt: Date;
  generatedBy: string;
  inspectorName: string;
  inspectionRespondedAt: Date | null;
  result: InspectionResult;
  observation: string | null;
  riskLevel: RiskLevel | null;
  establishmentBusinessName: string | null;
  establishmentAddress: string | null;
  establishmentDistrict: string | null;
  establishmentActivity: string | null;
  establishmentArea: number | null;
  establishmentFloorCount: number | null;
  applicantName: string | null;
  applicantDocumentType: string | null;
  applicantDocumentNumber: string | null;
  catalogInspection: InspectionCatalogDraftPayload | null;
  legacyChecklist: Array<{
    code: string;
    status: string;
    detail?: string | null;
  }>;
  observationLifting?: TechnicalReportLiftingSnapshot | null;
  photos: Array<{
    id: number;
    itemCode: string | null;
    caption: string;
    originalName: string;
    mimeType: string;
    size: number;
    createdAt: Date;
    path: string;
  }>;
}): TechnicalReportSnapshot {
  return {
    versionTag: 'ITSE_TECHNICAL_REPORT_V1',
    academicNotice: ACADEMIC_WATERMARK,
    reportNumber: input.reportNumber,
    version: input.version,
    requestId: input.requestId,
    expedienteNumber: input.expedienteNumber ?? `SOL-${input.requestId}`,
    generatedAt: input.generatedAt.toISOString(),
    generatedBy: input.generatedBy,
    inspectorName: input.inspectorName,
    inspectionRespondedAt: input.inspectionRespondedAt
      ? input.inspectionRespondedAt.toISOString()
      : null,
    result: input.result,
    observation: input.observation,
    riskLevel: input.riskLevel,
    establishment: {
      businessName: input.establishmentBusinessName ?? 'No registrado',
      address: input.establishmentAddress ?? 'No registrado',
      district: input.establishmentDistrict ?? 'San Miguel',
      activity: input.establishmentActivity ?? 'No registrado',
      area: input.establishmentArea,
      floorCount: input.establishmentFloorCount,
    },
    applicant: {
      name: input.applicantName ?? 'No registrado',
      documentType: input.applicantDocumentType,
      documentNumber: input.applicantDocumentNumber,
    },
    catalogInspection: input.catalogInspection,
    legacyChecklist: input.legacyChecklist.map((item) => ({
      code: item.code,
      status: item.status,
      detail: item.detail ?? null,
    })),
    observationLifting: input.observationLifting ?? null,
    photos: input.photos.map((photo) => ({
      id: photo.id,
      itemCode: photo.itemCode,
      caption: photo.caption,
      originalName: photo.originalName,
      mimeType: photo.mimeType,
      size: photo.size,
      createdAt: photo.createdAt.toISOString(),
      path: photo.path,
    })),
  };
}

export function buildConclusionSnapshot(input: {
  documentNumber: string;
  requestId: number;
  expedienteNumber: string | null;
  route: ConclusionRoute;
  outcome: RequestStatus;
  issuedAt: Date;
  issuedBy: string;
  motivation: string;
  technicalReportNumber: string | null;
  technicalReportVersion: number | null;
  technicalResult: InspectionResult | null;
  establishmentBusinessName: string | null;
  establishmentAddress: string | null;
  establishmentDistrict: string | null;
  establishmentActivity: string | null;
  riskLevel: RiskLevel | null;
  applicantName: string | null;
  supportNotes: string[];
}): ConclusionSnapshot {
  return {
    versionTag: 'ITSE_CONCLUSION_V1',
    academicNotice: ACADEMIC_WATERMARK,
    documentNumber: input.documentNumber,
    requestId: input.requestId,
    expedienteNumber: input.expedienteNumber ?? `SOL-${input.requestId}`,
    route: input.route,
    outcome: input.outcome,
    issuedAt: input.issuedAt.toISOString(),
    issuedBy: input.issuedBy,
    motivation: input.motivation,
    technicalReportNumber: input.technicalReportNumber,
    technicalReportVersion: input.technicalReportVersion,
    technicalResult: input.technicalResult,
    establishment: {
      businessName: input.establishmentBusinessName ?? 'No registrado',
      address: input.establishmentAddress ?? 'No registrado',
      district: input.establishmentDistrict ?? 'San Miguel',
      activity: input.establishmentActivity ?? 'No registrado',
      riskLevel: input.riskLevel,
    },
    applicantName: input.applicantName ?? 'No registrado',
    supportNotes: input.supportNotes,
  };
}

export function buildCertificateSnapshot(input: {
  certificateNumber: string;
  verificationCode: string;
  version: number;
  expedienteNumber: string | null;
  requestId: number;
  conclusionDocumentNumber: string;
  technicalReportNumber: string;
  establishmentBusinessName: string | null;
  establishmentAddress: string | null;
  establishmentDistrict: string | null;
  applicantName: string | null;
  applicantDocumentType: string | null;
  applicantDocumentNumber: string | null;
  establishmentActivity: string | null;
  establishmentArea: number | null;
  establishmentFloorCount: number | null;
  riskLevel: RiskLevel | null;
  issuedDate: Date;
  expiresAt: Date;
  renewalReferenceDate: Date;
}): CertificateSnapshot {
  const docLabel = [input.applicantDocumentType, input.applicantDocumentNumber]
    .filter(Boolean)
    .join(' ');
  return {
    versionTag: 'ITSE_CERTIFICATE_V1',
    academicNotice: ACADEMIC_WATERMARK,
    certificateNumber: input.certificateNumber,
    verificationCode: input.verificationCode,
    version: input.version,
    expedienteNumber: input.expedienteNumber ?? `SOL-${input.requestId}`,
    conclusionDocumentNumber: input.conclusionDocumentNumber,
    technicalReportNumber: input.technicalReportNumber,
    municipality: 'Municipalidad Distrital de San Miguel',
    businessName: input.establishmentBusinessName ?? 'No registrado',
    address: input.establishmentAddress ?? 'No registrado',
    district: input.establishmentDistrict ?? 'San Miguel',
    province: 'Lima',
    department: 'Lima',
    applicantName: input.applicantName ?? 'No registrado',
    applicantDocument: docLabel || 'No registrado',
    activity: input.establishmentActivity ?? 'No registrado',
    areaLabel:
      input.establishmentArea !== null ? `${input.establishmentArea} m2` : 'No registrado',
    floorLabel:
      input.establishmentFloorCount !== null
        ? `${input.establishmentFloorCount} piso(s)`
        : 'No registrado',
    riskLevel: input.riskLevel,
    issuedDate: input.issuedDate.toISOString().slice(0, 10),
    expiresAt: input.expiresAt.toISOString().slice(0, 10),
    renewalReferenceDate: input.renewalReferenceDate.toISOString().slice(0, 10),
    disclaimer:
      'El presente certificado demostrativo corresponde al procedimiento ITSE y no autoriza por si solo el funcionamiento del establecimiento.',
  };
}

interface PdfContext {
  pdfDoc: PDFDocument;
  regular: PDFFont;
  bold: PDFFont;
  pageWidth: number;
  pageHeight: number;
  marginX: number;
  contentWidth: number;
  topBannerHeight: number;
  bottomLimit: number;
  page: PDFPage;
  cursorY: number;
}

const PDF_COLORS = {
  ink: rgb(0.09, 0.17, 0.3),
  subtle: rgb(0.32, 0.37, 0.45),
  border: rgb(0.84, 0.87, 0.91),
  surface: rgb(0.96, 0.97, 0.99),
  brand: rgb(0.0, 0.32, 0.8),
  noticeBg: rgb(0.68, 0.12, 0.12),
  watermark: rgb(0.88, 0.89, 0.92),
  danger: rgb(0.68, 0.18, 0.14),
};

function drawAcademicChrome(
  page: PDFPage,
  bold: PDFFont,
  notice: string,
  pageWidth: number,
  pageHeight: number,
  topBannerHeight: number,
) {
  page.drawRectangle({
    x: 0,
    y: pageHeight - topBannerHeight,
    width: pageWidth,
    height: topBannerHeight,
    color: PDF_COLORS.noticeBg,
  });
  const bannerText = sanitizePdfText(notice || ACADEMIC_WATERMARK);
  const bannerWidth = bold.widthOfTextAtSize(bannerText, 8.5);
  page.drawText(bannerText, {
    x: Math.max(12, (pageWidth - bannerWidth) / 2),
    y: pageHeight - 18,
    size: 8.5,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizePdfText(ACADEMIC_WATERMARK), {
    x: 92,
    y: 260,
    size: 16,
    font: bold,
    color: PDF_COLORS.watermark,
    rotate: degrees(34),
    opacity: 0.45,
  });
}

async function createPdfContext(
  title: string,
  subject: string,
  academicNotice: string,
): Promise<PdfContext> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizePdfText(title));
  pdfDoc.setSubject(sanitizePdfText(subject));
  pdfDoc.setCreator('SIGITSE');

  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const topBannerHeight = 28;
  const page = pdfDoc.addPage([pageWidth, pageHeight]);
  drawAcademicChrome(page, bold, academicNotice, pageWidth, pageHeight, topBannerHeight);

  return {
    pdfDoc,
    regular,
    bold,
    pageWidth,
    pageHeight,
    marginX: 44,
    contentWidth: pageWidth - 88,
    topBannerHeight,
    bottomLimit: 52,
    page,
    cursorY: pageHeight - topBannerHeight - 26,
  };
}

function addPage(ctx: PdfContext, academicNotice: string) {
  ctx.page = ctx.pdfDoc.addPage([ctx.pageWidth, ctx.pageHeight]);
  drawAcademicChrome(
    ctx.page,
    ctx.bold,
    academicNotice,
    ctx.pageWidth,
    ctx.pageHeight,
    ctx.topBannerHeight,
  );
  ctx.cursorY = ctx.pageHeight - ctx.topBannerHeight - 26;
}

function ensureSpace(ctx: PdfContext, neededHeight: number, academicNotice: string) {
  if (ctx.cursorY - neededHeight >= ctx.bottomLimit) return;
  addPage(ctx, academicNotice);
}

function drawSectionHeader(ctx: PdfContext, title: string, academicNotice: string) {
  ensureSpace(ctx, 32, academicNotice);
  ctx.cursorY -= 6;
  ctx.page.drawRectangle({
    x: ctx.marginX,
    y: ctx.cursorY - 18,
    width: ctx.contentWidth,
    height: 20,
    color: PDF_COLORS.surface,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.75,
  });
  ctx.page.drawText(sanitizePdfText(title), {
    x: ctx.marginX + 8,
    y: ctx.cursorY - 12,
    size: 9.5,
    font: ctx.bold,
    color: PDF_COLORS.ink,
  });
  ctx.cursorY -= 26;
}

function drawKeyValueRow(
  ctx: PdfContext,
  label: string,
  value: string,
  academicNotice: string,
) {
  const labelWidth = 162;
  const valueLines = wrapText(value, ctx.regular, 9, ctx.contentWidth - labelWidth - 8);
  const rowHeight = Math.max(15, valueLines.length * 12 + 4);
  ensureSpace(ctx, rowHeight, academicNotice);

  ctx.page.drawText(sanitizePdfText(label), {
    x: ctx.marginX,
    y: ctx.cursorY - 10,
    size: 8.5,
    font: ctx.bold,
    color: PDF_COLORS.subtle,
  });

  valueLines.forEach((line, index) => {
    ctx.page.drawText(line, {
      x: ctx.marginX + labelWidth,
      y: ctx.cursorY - 10 - index * 12,
      size: 9,
      font: ctx.regular,
      color: PDF_COLORS.ink,
    });
  });

  ctx.cursorY -= rowHeight;
}

function drawParagraph(
  ctx: PdfContext,
  text: string,
  academicNotice: string,
  options?: { bold?: boolean; size?: number; color?: ReturnType<typeof rgb> },
) {
  const font = options?.bold ? ctx.bold : ctx.regular;
  const size = options?.size ?? 9;
  const lines = wrapText(text, font, size, ctx.contentWidth);
  for (const line of lines) {
    ensureSpace(ctx, 14, academicNotice);
    ctx.page.drawText(line, {
      x: ctx.marginX,
      y: ctx.cursorY - 10,
      size,
      font,
      color: options?.color ?? PDF_COLORS.ink,
    });
    ctx.cursorY -= 13;
  }
}

function drawPageFooters(ctx: PdfContext, docCode: string) {
  const pages = ctx.pdfDoc.getPages();
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: ctx.marginX, y: 36 },
      end: { x: ctx.pageWidth - ctx.marginX, y: 36 },
      thickness: 0.5,
      color: PDF_COLORS.border,
    });
    p.drawText(
      sanitizePdfText(`SIGITSE · ${docCode} · Página ${idx + 1} de ${pages.length}`),
      {
        x: ctx.marginX,
        y: 22,
        size: 8,
        font: ctx.regular,
        color: PDF_COLORS.subtle,
      },
    );
  });
}

export async function renderTechnicalReportPdf(
  snapshot: TechnicalReportSnapshot,
  sha256: string,
  photoBinaries: readonly EmbeddedPhotoBinary[],
): Promise<Uint8Array> {
  const ctx = await createPdfContext(
    `Informe Técnico ${snapshot.reportNumber}`,
    'Informe Técnico ITSE y Panel Fotográfico (SIGITSE)',
    snapshot.academicNotice,
  );

  ctx.page.drawText(
    sanitizePdfText('MUNICIPALIDAD DISTRITAL DE SAN MIGUEL · INFORME TÉCNICO ITSE'),
    { x: ctx.marginX, y: ctx.cursorY - 12, size: 12, font: ctx.bold, color: PDF_COLORS.brand },
  );
  ctx.cursorY -= 20;
  ctx.page.drawText(
    sanitizePdfText(
      `${snapshot.reportNumber} (v${snapshot.version}) · Expediente ${snapshot.expedienteNumber}`,
    ),
    { x: ctx.marginX, y: ctx.cursorY - 10, size: 10, font: ctx.bold, color: PDF_COLORS.ink },
  );
  ctx.cursorY -= 18;

  drawSectionHeader(ctx, '1. Identificación y resultado general', snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Expediente:', snapshot.expedienteNumber, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Informe técnico:', `${snapshot.reportNumber} (v${snapshot.version})`, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Huella SHA-256:', sha256.slice(0, 32), snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Fecha de emisión:', formatLimaDateTime(snapshot.generatedAt), snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Inspector:', snapshot.inspectorName, snapshot.academicNotice);
  drawKeyValueRow(
    ctx,
    'Resultado técnico:',
    snapshot.result === InspectionResult.CONFORME ? 'Conforme' : 'Con observaciones',
    snapshot.academicNotice,
  );
  drawKeyValueRow(ctx, 'Establecimiento:', snapshot.establishment.businessName, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Dirección:', `${snapshot.establishment.address} (${snapshot.establishment.district})`, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Giro / Actividad:', snapshot.establishment.activity, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Administrado:', snapshot.applicant.name, snapshot.academicNotice);

  if (snapshot.observation) {
    drawSectionHeader(ctx, '2. Comentario técnico del inspector', snapshot.academicNotice);
    drawParagraph(ctx, snapshot.observation, snapshot.academicNotice);
  }

  if (snapshot.catalogInspection) {
    const items = snapshot.catalogInspection.items;
    const pre = snapshot.catalogInspection.preChecks;
    const outcome = snapshot.catalogInspection.outcome;
    drawSectionHeader(
      ctx,
      '3. Consolidado del catálogo CAT-ITSE-POST-2018 (67 ítems)',
      snapshot.academicNotice,
    );
    drawKeyValueRow(
      ctx,
      'Riesgo corresponde:',
      pre.riskMatchesEstablishment === true ? 'Sí' : pre.riskMatchesEstablishment === false ? 'No' : 'Pendiente',
      snapshot.academicNotice,
    );
    drawKeyValueRow(
      ctx,
      'Local implementado:',
      pre.establishmentImplemented === true ? 'Sí' : pre.establishmentImplemented === false ? 'No' : 'Pendiente',
      snapshot.academicNotice,
    );
    drawKeyValueRow(
      ctx,
      'Conformidad:',
      outcome.applicantConformity
        ? (CONFORMITY_LABELS[outcome.applicantConformity] ?? outcome.applicantConformity)
        : 'Pendiente',
      snapshot.academicNotice,
    );
    drawKeyValueRow(
      ctx,
      'Entrega del acta:',
      outcome.deliveryReceiptStatus
        ? `${DELIVERY_LABELS[outcome.deliveryReceiptStatus] ?? outcome.deliveryReceiptStatus}${outcome.deliveryReceiptNote ? ` (${outcome.deliveryReceiptNote})` : ''}`
        : 'Pendiente',
      snapshot.academicNotice,
    );

    const answerByCode = new Map(items.map((item) => [item.code, item]));
    const blocks: InspectionCatalogBlock[] = [
      'INCENDIO',
      'COLAPSO',
      'OTROS_RIESGOS',
      'OBSERVACIONES_MENORES',
    ];
    for (const block of blocks) {
      const defs = INSPECTION_67_CATALOG.filter((d) => d.block === block);
      const answered = defs.map((d) => answerByCode.get(d.code)).filter(Boolean);
      const fails = answered.filter((a) => a?.status === 'NO_CUMPLE').length;
      drawKeyValueRow(
        ctx,
        BLOCK_TITLES[block],
        `${answered.length}/${defs.length} respondidos · ${fails} No cumple`,
        snapshot.academicNotice,
      );
    }

    const nonConforming = items.filter((item) => item.status === 'NO_CUMPLE');
    if (nonConforming.length > 0) {
      drawSectionHeader(ctx, '4. Detalle de incumplimientos detectados', snapshot.academicNotice);
      for (const fail of nonConforming) {
        const meta = CATALOG_ITEM_BY_CODE.get(fail.code);
        drawParagraph(
          ctx,
          `[${fail.code}] ${meta?.group ?? 'Verificación'}: ${fail.detail ?? 'No cumple'}${fail.noPhotoReason ? ` (Sin foto: ${fail.noPhotoReason})` : ''}`,
          snapshot.academicNotice,
          { color: PDF_COLORS.danger },
        );
      }
    }

    drawSectionHeader(ctx, '5. Detalle completo de verificaciones', snapshot.academicNotice);
    for (const def of INSPECTION_67_CATALOG) {
      const ans = answerByCode.get(def.code);
      const st = ans ? (STATUS_TEXT[ans.status] ?? ans.status) : 'Sin responder';
      const note = ans?.detail ? ` - ${ans.detail}` : '';
      drawParagraph(
        ctx,
        `${def.code} (${def.group}): ${st}${note}`,
        snapshot.academicNotice,
        { size: 8.2 },
      );
    }
  } else if (snapshot.legacyChecklist.length > 0) {
    drawSectionHeader(ctx, '3. Verificación por categorías (Anexo 6a)', snapshot.academicNotice);
    for (const row of snapshot.legacyChecklist) {
      drawKeyValueRow(
        ctx,
        getInspectionCategoryLabel(row.code),
        `${STATUS_TEXT[row.status] ?? row.status}${row.detail ? ` - ${row.detail}` : ''}`,
        snapshot.academicNotice,
      );
    }
  }

  if (snapshot.observationLifting) {
    const lifting = snapshot.observationLifting;
    drawSectionHeader(
      ctx,
      '6. Levantamiento de observaciones y verificación (Art. 23)',
      snapshot.academicNotice,
    );
    drawKeyValueRow(
      ctx,
      'Plazo concedido:',
      `${lifting.grantedBusinessDays} día(s) hábil(es) · Vencimiento: ${formatUtcDate(lifting.dueAt)}`,
      snapshot.academicNotice,
    );
    drawKeyValueRow(
      ctx,
      'Recepción del administrado:',
      lifting.respondedAt
        ? `${formatLimaDateTime(lifting.respondedAt)}${lifting.isLate ? ' (Fuera de plazo / tardía)' : ' (En plazo)'}`
        : 'Sin respuesta registrada',
      snapshot.academicNotice,
    );
    drawKeyValueRow(
      ctx,
      'Medio de verificación:',
      lifting.verificationMode ?? 'No definido',
      snapshot.academicNotice,
    );
    if (lifting.resolutionSummary) {
      drawKeyValueRow(
        ctx,
        'Resultado de verificación:',
        lifting.resolutionSummary,
        snapshot.academicNotice,
      );
    }
    for (const item of lifting.items) {
      drawParagraph(
        ctx,
        `[${item.itemCode}] ${item.itemLabel} | Observación original: ${item.originalDetail} | Descargo: ${item.applicantResponse ?? 'Sin descargo específico'} | Verificación: ${item.outcome}${item.verificationNote ? ` - ${item.verificationNote}` : ''}`,
        snapshot.academicNotice,
        {
          size: 8.5,
          color: item.outcome === 'CUMPLE' ? PDF_COLORS.ink : PDF_COLORS.danger,
        },
      );
    }
  }

  // Panel Fotográfico
  addPage(ctx, snapshot.academicNotice);
  drawSectionHeader(
    ctx,
    `Panel Fotográfico (${snapshot.photos.length} evidencia(s))`,
    snapshot.academicNotice,
  );

  if (snapshot.photos.length === 0) {
    const reason =
      snapshot.catalogInspection?.outcome?.panelNoPhotoReason ??
      'No se adjuntaron fotografías durante la diligencia.';
    drawParagraph(ctx, reason, snapshot.academicNotice);
  } else {
    const binaryById = new Map(photoBinaries.map((b) => [b.id, b]));
    for (const photo of snapshot.photos) {
      ensureSpace(ctx, 250, snapshot.academicNotice);
      const label = photo.itemCode ? `[${photo.itemCode}] ${photo.caption}` : `[Panel general] ${photo.caption}`;
      drawParagraph(ctx, label, snapshot.academicNotice, { bold: true, size: 9 });
      drawParagraph(
        ctx,
        `Archivo: ${photo.originalName} · ${Math.max(1, Math.round(photo.size / 1024))} KB · ${formatLimaDateTime(photo.createdAt)}`,
        snapshot.academicNotice,
        { size: 8, color: PDF_COLORS.subtle },
      );

      const bin = binaryById.get(photo.id);
      if (bin) {
        try {
          const embedded =
            bin.mimeType === 'image/png'
              ? await ctx.pdfDoc.embedPng(bin.bytes)
              : await ctx.pdfDoc.embedJpg(bin.bytes);
          const maxW = 260;
          const maxH = 175;
          const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1);
          const drawW = Math.max(24, embedded.width * scale);
          const drawH = Math.max(24, embedded.height * scale);
          ctx.page.drawImage(embedded, {
            x: ctx.marginX,
            y: ctx.cursorY - drawH - 4,
            width: drawW,
            height: drawH,
          });
          ctx.cursorY -= drawH + 16;
        } catch {
          drawParagraph(
            ctx,
            'No fue posible decodificar la vista previa de esta imagen en el PDF.',
            snapshot.academicNotice,
            { size: 8, color: PDF_COLORS.subtle },
          );
        }
      } else {
        drawParagraph(
          ctx,
          'Archivo de imagen no disponible en almacenamiento local.',
          snapshot.academicNotice,
          { size: 8, color: PDF_COLORS.subtle },
        );
      }
    }
  }

  drawPageFooters(ctx, snapshot.reportNumber);
  return ctx.pdfDoc.save();
}

export async function renderConclusionPdf(
  snapshot: ConclusionSnapshot,
): Promise<Uint8Array> {
  const ctx = await createPdfContext(
    `Conclusión ${snapshot.documentNumber}`,
    'Documento de Conclusión del Trámite ITSE (SIGITSE)',
    snapshot.academicNotice,
  );

  ctx.page.drawText(
    sanitizePdfText('MUNICIPALIDAD DISTRITAL DE SAN MIGUEL · CONCLUSIÓN DE PROCEDIMIENTO ITSE'),
    { x: ctx.marginX, y: ctx.cursorY - 12, size: 11.5, font: ctx.bold, color: PDF_COLORS.brand },
  );
  ctx.cursorY -= 20;
  ctx.page.drawText(
    sanitizePdfText(`${snapshot.documentNumber} · Expediente ${snapshot.expedienteNumber}`),
    { x: ctx.marginX, y: ctx.cursorY - 10, size: 10, font: ctx.bold, color: PDF_COLORS.ink },
  );
  ctx.cursorY -= 18;

  drawSectionHeader(ctx, '1. Datos del procedimiento concluido', snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Documento de conclusión:', snapshot.documentNumber, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Expediente:', snapshot.expedienteNumber, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Ruta de cierre:', ROUTE_LABELS[snapshot.route], snapshot.academicNotice);
  drawKeyValueRow(
    ctx,
    'Resultado final:',
    snapshot.outcome === RequestStatus.APROBADO
      ? 'CONCLUIDO FAVORABLE (APROBADO)'
      : 'CONCLUIDO DESFAVORABLE (RECHAZADO)',
    snapshot.academicNotice,
  );
  drawKeyValueRow(ctx, 'Fecha de emisión:', formatLimaDateTime(snapshot.issuedAt), snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Emitido por:', snapshot.issuedBy, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Administrado:', snapshot.applicantName, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Establecimiento:', snapshot.establishment.businessName, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Dirección:', `${snapshot.establishment.address} (${snapshot.establishment.district})`, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Giro / Actividad:', snapshot.establishment.activity, snapshot.academicNotice);

  drawSectionHeader(ctx, '2. Sustento y motivación municipal', snapshot.academicNotice);
  if (snapshot.technicalReportNumber) {
    drawKeyValueRow(
      ctx,
      'Informe técnico:',
      `${snapshot.technicalReportNumber} (v${snapshot.technicalReportVersion ?? 1})`,
      snapshot.academicNotice,
    );
  }
  drawParagraph(ctx, snapshot.motivation, snapshot.academicNotice);
  for (const note of snapshot.supportNotes) {
    drawParagraph(ctx, `- ${note}`, snapshot.academicNotice, { size: 8.5, color: PDF_COLORS.subtle });
  }

  drawPageFooters(ctx, snapshot.documentNumber);
  return ctx.pdfDoc.save();
}

export async function renderCertificatePdf(
  snapshot: CertificateSnapshot,
): Promise<Uint8Array> {
  const ctx = await createPdfContext(
    `Certificado ITSE ${snapshot.certificateNumber}`,
    'Certificado ITSE Demostrativo (Anexo 13 · SIGITSE)',
    snapshot.academicNotice,
  );

  ctx.page.drawRectangle({
    x: ctx.marginX - 8,
    y: 52,
    width: ctx.contentWidth + 16,
    height: ctx.pageHeight - ctx.topBannerHeight - 70,
    borderColor: PDF_COLORS.brand,
    borderWidth: 1.4,
  });

  ctx.page.drawText(
    sanitizePdfText('CERTIFICADO DE INSPECCIÓN TÉCNICA DE SEGURIDAD EN EDIFICACIONES'),
    { x: ctx.marginX + 8, y: ctx.cursorY - 12, size: 11.5, font: ctx.bold, color: PDF_COLORS.brand },
  );
  ctx.cursorY -= 18;
  ctx.page.drawText(
    sanitizePdfText(
      `N.° ${snapshot.certificateNumber} · Código de verificación: ${snapshot.verificationCode}`,
    ),
    { x: ctx.marginX + 8, y: ctx.cursorY - 10, size: 9.5, font: ctx.bold, color: PDF_COLORS.ink },
  );
  ctx.cursorY -= 20;

  ctx.marginX += 8;
  ctx.contentWidth -= 16;

  drawSectionHeader(ctx, 'Datos oficiales del certificado (Anexo 13)', snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Municipalidad:', snapshot.municipality, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Nombre comercial:', snapshot.businessName, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Dirección:', snapshot.address, snapshot.academicNotice);
  drawKeyValueRow(
    ctx,
    'Ubicación:',
    `${snapshot.district}, ${snapshot.province}, ${snapshot.department}`,
    snapshot.academicNotice,
  );
  drawKeyValueRow(ctx, 'Solicitante:', `${snapshot.applicantName} (${snapshot.applicantDocument})`, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Giro / Actividad:', snapshot.activity, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Área y pisos:', `${snapshot.areaLabel} · ${snapshot.floorLabel}`, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Nivel de riesgo:', snapshot.riskLevel ?? 'No registrado', snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Expediente:', snapshot.expedienteNumber, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Resolución / Conclusión:', snapshot.conclusionDocumentNumber, snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Informe técnico:', snapshot.technicalReportNumber, snapshot.academicNotice);

  drawSectionHeader(ctx, 'Vigencia y trazabilidad', snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Fecha de expedición:', formatUtcDate(snapshot.issuedDate), snapshot.academicNotice);
  drawKeyValueRow(ctx, 'Fecha de caducidad:', formatUtcDate(snapshot.expiresAt), snapshot.academicNotice);
  drawKeyValueRow(
    ctx,
    'Referencia de renovación:',
    formatUtcDate(snapshot.renewalReferenceDate),
    snapshot.academicNotice,
  );
  drawKeyValueRow(ctx, 'Versión y código único:', `v${snapshot.version} · ${snapshot.verificationCode}`, snapshot.academicNotice);

  drawSectionHeader(ctx, 'Aviso reglamentario y alcance académico', snapshot.academicNotice);
  drawParagraph(ctx, snapshot.disclaimer, snapshot.academicNotice, {
    bold: true,
    size: 9,
    color: PDF_COLORS.noticeBg,
  });

  drawPageFooters(ctx, snapshot.certificateNumber);
  return ctx.pdfDoc.save();
}

export interface SuspensionActaPdfInput {
  actaNumber: string;
  expedienteNumber: string;
  establishmentBusinessName: string;
  establishmentAddress: string;
  establishmentDistrict: string;
  visitId: number;
  visitTypeLabel: string;
  scheduledDateIso: string;
  timeWindow: string;
  inspectorName: string;
  cause: VisitSuspensionCause;
  detail: string;
  suspendedAtIso: string;
  suggestedResumeDateIso: string | null;
  requiresClosure: boolean;
  savedAnswersCount: number;
  savedPhotosCount: number;
  academicNotice?: string;
}

export async function buildSuspensionActaPdf(
  input: SuspensionActaPdfInput,
): Promise<Uint8Array> {
  const notice = input.academicNotice ?? ACADEMIC_WATERMARK;
  const ctx = await createPdfContext(
    `Acta de Suspensión ${input.actaNumber}`,
    'Acta de Suspensión de Diligencia ITSE (Art. 12 · D.S. N.° 002-2018-PCM)',
    notice,
  );
  const causeMeta = SUSPENSION_CAUSE_META[input.cause];

  ctx.page.drawText(
    sanitizePdfText(
      'MUNICIPALIDAD DISTRITAL DE SAN MIGUEL · ACTA DE SUSPENSIÓN DE INSPECCIÓN ITSE',
    ),
    { x: ctx.marginX, y: ctx.cursorY - 12, size: 11, font: ctx.bold, color: PDF_COLORS.brand },
  );
  ctx.cursorY -= 20;
  ctx.page.drawText(
    sanitizePdfText(`${input.actaNumber} · Expediente ${input.expedienteNumber}`),
    { x: ctx.marginX, y: ctx.cursorY - 10, size: 10, font: ctx.bold, color: PDF_COLORS.ink },
  );
  ctx.cursorY -= 18;

  drawSectionHeader(ctx, '1. Datos de la diligencia suspendida', notice);
  drawKeyValueRow(ctx, 'Número de acta:', input.actaNumber, notice);
  drawKeyValueRow(ctx, 'Expediente:', input.expedienteNumber, notice);
  drawKeyValueRow(ctx, 'Establecimiento:', input.establishmentBusinessName, notice);
  drawKeyValueRow(
    ctx,
    'Dirección:',
    `${input.establishmentAddress} (${input.establishmentDistrict})`,
    notice,
  );
  drawKeyValueRow(
    ctx,
    'Visita:',
    `#${input.visitId} · ${input.visitTypeLabel} (${formatUtcDate(input.scheduledDateIso)} · ${input.timeWindow})`,
    notice,
  );
  drawKeyValueRow(ctx, 'Inspector responsable:', input.inspectorName, notice);
  drawKeyValueRow(
    ctx,
    'Fecha y hora de suspensión:',
    formatLimaDateTime(input.suspendedAtIso),
    notice,
  );

  drawSectionHeader(ctx, '2. Causal legal y fundamentación (Art. 12)', notice);
  drawKeyValueRow(ctx, 'Causal invocada:', causeMeta.label, notice);
  drawKeyValueRow(ctx, 'Regla normativa:', causeMeta.ruleSummary, notice);
  drawKeyValueRow(
    ctx,
    'Reincidencia / cierre:',
    input.requiresClosure
      ? 'Sí — reincidencia registrada; corresponde cierre anticipado y denegatoria motivada.'
      : 'No — habilitado para programación de visita de continuación.',
    notice,
  );
  if (input.suggestedResumeDateIso) {
    drawKeyValueRow(
      ctx,
      'Plazo sugerido (2 d.h.):',
      formatUtcDate(input.suggestedResumeDateIso),
      notice,
    );
  }
  drawParagraph(ctx, `Descripción de hechos: ${input.detail}`, notice);

  drawSectionHeader(ctx, '3. Conservación de avance y cómputo de plazos', notice);
  drawKeyValueRow(
    ctx,
    'Registro técnico conservado:',
    `${input.savedAnswersCount}/67 ítems del catálogo y ${input.savedPhotosCount} fotografía(s) preservadas.`,
    notice,
  );
  drawParagraph(
    ctx,
    'La suspensión de la diligencia no altera los plazos legales del procedimiento ni borra avances o evidencias registradas. Documento académico sin validez administrativa.',
    notice,
    { size: 8.5, color: PDF_COLORS.subtle },
  );

  drawPageFooters(ctx, input.actaNumber);
  return ctx.pdfDoc.save();
}
