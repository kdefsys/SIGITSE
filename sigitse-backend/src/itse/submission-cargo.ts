import {
  ApplicantCondition,
  DocumentType,
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
  PaymentStatus,
  RiskLevel,
} from '@prisma/client';
import { PDFDocument, PDFPage, PDFFont, StandardFonts, degrees, rgb } from 'pdf-lib';
import { ACADEMIC_WATERMARK } from './academic-notice';
import { limaDate } from './business-calendar';

export interface SubmittedCargoSnapshot {
  version: 'CARGO_ITSE_V1';
  academicNotice: string;
  requestId: number;
  expedienteNumber: string;
  submittedAt: string;
  startedAt: string;
  dueAt: string | null;
  procedureCode: ItseProcedureCode | null;
  riskLevel: RiskLevel | null;
  riskCriterion: string | null;
  applicationCase: ItseApplicationCase | null;
  establishmentFunctions: EstablishmentFunction[];
  title: string;
  description: string;
  applicant: {
    name: string | null;
    condition: ApplicantCondition | null;
    documentType: string | null;
    documentNumber: string | null;
    address: string | null;
    email: string | null;
    phone: string | null;
  };
  establishment: {
    businessName: string | null;
    ruc: string | null;
    address: string | null;
    reference: string | null;
    locality: string | null;
    district: string | null;
    activity: string | null;
    openingHours: string | null;
    area: number | null;
    floorCount: number | null;
    operatingFloors: string | null;
  };
  payment: {
    receiptNumber: string | null;
    amount: number | null;
    paymentDate: string | null;
  };
  swornDeclaration: {
    originalName: string | null;
    size: number | null;
    createdAt: string | null;
  };
}

export interface BuildSubmittedSnapshotInput {
  requestId: number;
  expedienteNumber: string;
  submittedAt: Date;
  startedAt: Date;
  dueAt: Date | null;
  procedureCode: ItseProcedureCode | null;
  riskLevel: RiskLevel | null;
  riskCriterion: string | null;
  applicationCase: ItseApplicationCase | null;
  establishmentFunctions: EstablishmentFunction[];
  title: string;
  description: string;
  applicantName: string | null;
  applicantCondition: ApplicantCondition | null;
  applicantDocumentType: string | null;
  applicantDocumentNumber: string | null;
  applicantAddress: string | null;
  applicantEmail: string | null;
  applicantPhone: string | null;
  establishmentBusinessName: string | null;
  establishmentRuc: string | null;
  establishmentAddress: string | null;
  establishmentReference: string | null;
  establishmentLocality: string | null;
  establishmentDistrict: string | null;
  establishmentActivity: string | null;
  establishmentOpeningHours: string | null;
  establishmentArea: number | null;
  establishmentFloorCount: number | null;
  establishmentOperatingFloors: string | null;
  payment: {
    receiptNumber: string;
    amount: number;
    paymentDate: Date;
  } | null;
  swornDeclaration: {
    originalName: string;
    size: number;
    createdAt: Date;
  } | null;
}

export interface FallbackSnapshotRequest {
  id: number;
  expedienteNumber: string | null;
  submittedAt: Date | null;
  startedAt: Date | null;
  dueAt: Date | null;
  procedureCode: ItseProcedureCode | null;
  riskLevel: RiskLevel | null;
  riskCriterion: string | null;
  applicationCase: ItseApplicationCase | null;
  establishmentFunctions: EstablishmentFunction[];
  title: string;
  description: string;
  applicantName: string | null;
  applicantCondition: ApplicantCondition | null;
  applicantDocumentType: string | null;
  applicantDocumentNumber: string | null;
  applicantAddress: string | null;
  applicantEmail: string | null;
  applicantPhone: string | null;
  establishmentBusinessName: string | null;
  establishmentRuc: string | null;
  establishmentAddress: string | null;
  establishmentReference: string | null;
  establishmentLocality: string | null;
  establishmentDistrict: string | null;
  establishmentActivity: string | null;
  establishmentOpeningHours: string | null;
  establishmentArea: number | null;
  establishmentFloorCount: number | null;
  establishmentOperatingFloors: string | null;
  payments: Array<{
    receiptNumber: string;
    amount: number;
    status: string;
    paymentDate: Date;
  }>;
  documents: Array<{
    documentType: string;
    originalName: string;
    size: number;
    createdAt: Date;
  }>;
}

const WIN_ANSI_EXTRA = new Set([
  0x20ac, // €
  0x201a, // ‚
  0x0192, // ƒ
  0x201e, // „
  0x2026, // …
  0x2020, // †
  0x2021, // ‡
  0x02c6, // ˆ
  0x2030, // ‰
  0x0160, // Š
  0x2039, // ‹
  0x0152, // Œ
  0x017d, // Ž
  0x2018, // ‘
  0x2019, // ’
  0x201c, // “
  0x201d, // ”
  0x2022, // •
  0x2013, // –
  0x2014, // —
  0x02dc, // ˜
  0x2122, // ™
  0x0161, // š
  0x203a, // ›
  0x0153, // œ
  0x017e, // ž
  0x0178, // Ÿ
]);

const CONDITION_LABELS: Record<ApplicantCondition, string> = {
  PROPIETARIO: 'Propietario',
  REPRESENTANTE_LEGAL: 'Representante legal',
  CONDUCTOR_ADMINISTRADOR: 'Conductor / administrador',
};

const APPLICATION_CASE_LABELS: Record<ItseApplicationCase, string> = {
  NO_REQUIERE_LICENCIA: 'Establecimiento que no requiere licencia de funcionamiento',
  CERTIFICADO_NO_RENOVADO: 'Certificado ITSE vencido / no renovado',
  MODIFICACION_AMPLIACION: 'Modificación o ampliación del establecimiento',
};

const FUNCTION_LABELS: Record<EstablishmentFunction, string> = {
  ALMACEN: 'Almacén',
  COMERCIO: 'Comercio',
  EDUCACION: 'Educación',
  ENCUENTRO: 'Encuentro',
  HOSPEDAJE: 'Hospedaje',
  INDUSTRIAL: 'Industrial',
  OFICINAS_ADMINISTRATIVAS: 'Oficinas administrativas',
  SALUD: 'Salud',
};

const RISK_LABELS: Record<RiskLevel, string> = {
  BAJO: 'Riesgo Bajo',
  MEDIO: 'Riesgo Medio',
  ALTO: 'Riesgo Alto',
  MUY_ALTO: 'Riesgo Muy Alto',
};

const PROCEDURE_LABELS: Record<ItseProcedureCode, string> = {
  SIG_ITSE_B: 'SIG-ITSE-B · Riesgo Bajo (Tasa referencial S/ 104.70)',
  SIG_ITSE_M: 'SIG-ITSE-M · Riesgo Medio (Tasa referencial S/ 125.30)',
};

export function formatExpedienteNumber(requestId: number, date: Date): string {
  const limaYear = limaDate(date).slice(0, 4);
  return `EXP-${limaYear}-${String(requestId).padStart(6, '0')}`;
}

export function buildSubmittedSnapshot(
  input: BuildSubmittedSnapshotInput,
): SubmittedCargoSnapshot {
  return {
    version: 'CARGO_ITSE_V1',
    academicNotice: ACADEMIC_WATERMARK,
    requestId: input.requestId,
    expedienteNumber: input.expedienteNumber,
    submittedAt: input.submittedAt.toISOString(),
    startedAt: input.startedAt.toISOString(),
    dueAt: input.dueAt ? input.dueAt.toISOString() : null,
    procedureCode: input.procedureCode,
    riskLevel: input.riskLevel,
    riskCriterion: input.riskCriterion,
    applicationCase: input.applicationCase,
    establishmentFunctions: [...input.establishmentFunctions],
    title: input.title,
    description: input.description,
    applicant: {
      name: input.applicantName,
      condition: input.applicantCondition,
      documentType: input.applicantDocumentType,
      documentNumber: input.applicantDocumentNumber,
      address: input.applicantAddress,
      email: input.applicantEmail,
      phone: input.applicantPhone,
    },
    establishment: {
      businessName: input.establishmentBusinessName,
      ruc: input.establishmentRuc,
      address: input.establishmentAddress,
      reference: input.establishmentReference,
      locality: input.establishmentLocality,
      district: input.establishmentDistrict,
      activity: input.establishmentActivity,
      openingHours: input.establishmentOpeningHours,
      area: input.establishmentArea,
      floorCount: input.establishmentFloorCount,
      operatingFloors: input.establishmentOperatingFloors,
    },
    payment: {
      receiptNumber: input.payment?.receiptNumber ?? null,
      amount: input.payment?.amount ?? null,
      paymentDate: input.payment?.paymentDate.toISOString() ?? null,
    },
    swornDeclaration: {
      originalName: input.swornDeclaration?.originalName ?? null,
      size: input.swornDeclaration?.size ?? null,
      createdAt: input.swornDeclaration?.createdAt.toISOString() ?? null,
    },
  };
}

export function parseSubmittedSnapshot(
  value: unknown,
): SubmittedCargoSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const candidate = value as Partial<SubmittedCargoSnapshot>;
  if (
    candidate.version !== 'CARGO_ITSE_V1' ||
    typeof candidate.expedienteNumber !== 'string' ||
    typeof candidate.submittedAt !== 'string' ||
    !candidate.applicant ||
    !candidate.establishment ||
    !candidate.payment ||
    !candidate.swornDeclaration
  ) {
    return null;
  }
  return candidate as SubmittedCargoSnapshot;
}

export function buildFallbackSnapshotFromRequest(
  request: FallbackSnapshotRequest,
): SubmittedCargoSnapshot {
  const referenceDate = request.submittedAt ?? request.startedAt ?? new Date();
  const expedienteNumber =
    request.expedienteNumber ??
    formatExpedienteNumber(request.id, referenceDate);
  const activePayment =
    request.payments.find((item) => item.status === PaymentStatus.REGISTRADO) ??
    null;
  const swornDoc =
    request.documents.find(
      (item) => item.documentType === DocumentType.DECLARACION_JURADA,
    ) ?? null;

  return buildSubmittedSnapshot({
    requestId: request.id,
    expedienteNumber,
    submittedAt: referenceDate,
    startedAt: request.startedAt ?? referenceDate,
    dueAt: request.dueAt,
    procedureCode: request.procedureCode,
    riskLevel: request.riskLevel,
    riskCriterion: request.riskCriterion,
    applicationCase: request.applicationCase,
    establishmentFunctions: request.establishmentFunctions,
    title: request.title,
    description: request.description,
    applicantName: request.applicantName,
    applicantCondition: request.applicantCondition,
    applicantDocumentType: request.applicantDocumentType,
    applicantDocumentNumber: request.applicantDocumentNumber,
    applicantAddress: request.applicantAddress,
    applicantEmail: request.applicantEmail,
    applicantPhone: request.applicantPhone,
    establishmentBusinessName: request.establishmentBusinessName,
    establishmentRuc: request.establishmentRuc,
    establishmentAddress: request.establishmentAddress,
    establishmentReference: request.establishmentReference,
    establishmentLocality: request.establishmentLocality,
    establishmentDistrict: request.establishmentDistrict,
    establishmentActivity: request.establishmentActivity,
    establishmentOpeningHours: request.establishmentOpeningHours,
    establishmentArea: request.establishmentArea,
    establishmentFloorCount: request.establishmentFloorCount,
    establishmentOperatingFloors: request.establishmentOperatingFloors,
    payment: activePayment
      ? {
          receiptNumber: activePayment.receiptNumber,
          amount: activePayment.amount,
          paymentDate: activePayment.paymentDate,
        }
      : null,
    swornDeclaration: swornDoc
      ? {
          originalName: swornDoc.originalName,
          size: swornDoc.size,
          createdAt: swornDoc.createdAt,
        }
      : null,
  });
}

export function sanitizePdfText(text: string): string {
  const normalized = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  let output = '';
  for (const char of normalized) {
    if (char === '\n') {
      output += '\n';
      continue;
    }
    const code = char.codePointAt(0) ?? 32;
    const isWinAnsi =
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTRA.has(code);
    output += isWinAnsi ? char : ' ';
  }
  return output.replace(/ +/g, ' ').trim();
}

export function formatLimaDateTime(iso: string | null): string {
  if (!iso) return 'No registrado';
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Lima',
  }).format(new Date(iso));
}

export function formatUtcDate(iso: string | null): string {
  if (!iso) return 'No registrado';
  const normalized = iso.length === 10 ? `${iso}T00:00:00.000Z` : iso;
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(normalized));
}

export function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const sanitized = sanitizePdfText(text);
  if (!sanitized) return ['—'];
  const paragraphs = sanitized.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const letter of word) {
            const nextChunk = `${chunk}${letter}`;
            if (font.widthOfTextAtSize(nextChunk, fontSize) <= maxWidth) {
              chunk = nextChunk;
            } else {
              if (chunk) lines.push(chunk);
              chunk = letter;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : ['—'];
}

export async function buildCargoPdf(
  snapshot: SubmittedCargoSnapshot,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(sanitizePdfText(`Cargo ITSE ${snapshot.expedienteNumber}`));
  pdfDoc.setSubject('Cargo de recepción de solicitud ITSE posterior (SIGITSE)');
  pdfDoc.setCreator('SIGITSE');

  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2;
  const topBannerHeight = 28;
  const bottomLimit = 54;

  const colors = {
    ink: rgb(0.09, 0.17, 0.3),
    subtle: rgb(0.32, 0.37, 0.45),
    border: rgb(0.84, 0.87, 0.91),
    surface: rgb(0.96, 0.97, 0.99),
    brand: rgb(0.0, 0.32, 0.8),
    noticeBg: rgb(0.68, 0.12, 0.12),
    watermark: rgb(0.88, 0.89, 0.92),
  };

  const drawChrome = (page: PDFPage) => {
    page.drawRectangle({
      x: 0,
      y: pageHeight - topBannerHeight,
      width: pageWidth,
      height: topBannerHeight,
      color: colors.noticeBg,
    });
    const bannerText = sanitizePdfText(
      snapshot.academicNotice || ACADEMIC_WATERMARK,
    );
    const bannerWidth = bold.widthOfTextAtSize(bannerText, 8.5);
    page.drawText(bannerText, {
      x: (pageWidth - bannerWidth) / 2,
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
      color: colors.watermark,
      rotate: degrees(34),
      opacity: 0.45,
    });
  };

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  drawChrome(page);
  let cursorY = pageHeight - topBannerHeight - 26;

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight >= bottomLimit) return;
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    drawChrome(page);
    cursorY = pageHeight - topBannerHeight - 26;
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(32);
    cursorY -= 6;
    page.drawRectangle({
      x: marginX,
      y: cursorY - 18,
      width: contentWidth,
      height: 20,
      color: colors.surface,
      borderColor: colors.border,
      borderWidth: 0.75,
    });
    page.drawText(sanitizePdfText(title), {
      x: marginX + 8,
      y: cursorY - 12,
      size: 9.5,
      font: bold,
      color: colors.brand,
    });
    cursorY -= 26;
  };

  const drawField = (label: string, value: string | null | undefined) => {
    const labelWidth = 148;
    const valueWidth = contentWidth - labelWidth - 10;
    const textValue = value && value.trim() ? value : 'No consignado';
    const wrapped = wrapText(textValue, regular, 9, valueWidth);
    const rowHeight = Math.max(15, wrapped.length * 12 + 4);
    ensureSpace(rowHeight);

    page.drawText(sanitizePdfText(`${label}:`), {
      x: marginX + 4,
      y: cursorY - 9,
      size: 8.8,
      font: bold,
      color: colors.subtle,
    });

    wrapped.forEach((line, index) => {
      page.drawText(line, {
        x: marginX + labelWidth,
        y: cursorY - 9 - index * 12,
        size: 9,
        font: regular,
        color: colors.ink,
      });
    });

    cursorY -= rowHeight;
  };

  // Document header
  page.drawText(sanitizePdfText('SIGITSE · Gestión Municipal ITSE Posterior'), {
    x: marginX,
    y: cursorY,
    size: 9,
    font: bold,
    color: colors.brand,
  });
  cursorY -= 16;

  page.drawText(
    sanitizePdfText('CARGO DE RECEPCIÓN DE SOLICITUD ITSE POSTERIOR'),
    {
      x: marginX,
      y: cursorY,
      size: 14,
      font: bold,
      color: colors.ink,
    },
  );
  cursorY -= 16;

  // Summary box
  const summaryHeight = 76;
  page.drawRectangle({
    x: marginX,
    y: cursorY - summaryHeight,
    width: contentWidth,
    height: summaryHeight,
    color: colors.surface,
    borderColor: colors.brand,
    borderWidth: 1,
  });
  const boxTop = cursorY - 15;
  page.drawText(sanitizePdfText(`Expediente N.° ${snapshot.expedienteNumber}`), {
    x: marginX + 12,
    y: boxTop,
    size: 12,
    font: bold,
    color: colors.ink,
  });
  page.drawText(
    sanitizePdfText(`Solicitud interna: #${snapshot.requestId}`),
    {
      x: marginX + 330,
      y: boxTop,
      size: 9,
      font: regular,
      color: colors.subtle,
    },
  );
  page.drawText(
    sanitizePdfText(
      `Fecha de recepción (Lima): ${formatLimaDateTime(snapshot.submittedAt)}`,
    ),
    {
      x: marginX + 12,
      y: boxTop - 18,
      size: 9,
      font: regular,
      color: colors.ink,
    },
  );
  page.drawText(
    sanitizePdfText(
      `Procedimiento: ${snapshot.procedureCode ? PROCEDURE_LABELS[snapshot.procedureCode] : 'Sin clasificar'}`,
    ),
    {
      x: marginX + 12,
      y: boxTop - 33,
      size: 9,
      font: regular,
      color: colors.ink,
    },
  );
  page.drawText(
    sanitizePdfText(
      `Inicio de cómputo: ${formatLimaDateTime(snapshot.startedAt)}   ·   Vencimiento (9 días hábiles): ${formatUtcDate(snapshot.dueAt)}`,
    ),
    {
      x: marginX + 12,
      y: boxTop - 48,
      size: 8.8,
      font: bold,
      color: colors.brand,
    },
  );
  cursorY -= summaryHeight + 12;

  // Section 1: Solicitante
  drawSectionHeader('1. Datos del solicitante');
  drawField('Solicitante', snapshot.applicant.name);
  drawField(
    'Condición',
    snapshot.applicant.condition
      ? CONDITION_LABELS[snapshot.applicant.condition]
      : null,
  );
  drawField(
    'Documento de identidad',
    snapshot.applicant.documentType && snapshot.applicant.documentNumber
      ? `${snapshot.applicant.documentType} ${snapshot.applicant.documentNumber}`
      : null,
  );
  drawField('Domicilio', snapshot.applicant.address);
  drawField('Correo electrónico', snapshot.applicant.email);
  drawField('Teléfono de contacto', snapshot.applicant.phone);

  // Section 2: Establecimiento
  drawSectionHeader('2. Datos del establecimiento y procedimiento');
  drawField('Título de solicitud', snapshot.title);
  drawField('Razón social / titular', snapshot.establishment.businessName);
  drawField('RUC', snapshot.establishment.ruc);
  drawField('Dirección del local', snapshot.establishment.address);
  drawField('Referencia', snapshot.establishment.reference);
  drawField(
    'Localidad / distrito',
    [snapshot.establishment.locality, snapshot.establishment.district]
      .filter(Boolean)
      .join(' · '),
  );
  drawField('Giro o actividad', snapshot.establishment.activity);
  drawField('Horario de atención', snapshot.establishment.openingHours);
  drawField(
    'Área ocupada y pisos',
    `${snapshot.establishment.area ?? '—'} m² · ${snapshot.establishment.floorCount ?? '—'} piso(s) · Funciona en: ${snapshot.establishment.operatingFloors ?? '—'}`,
  );
  drawField(
    'Supuesto de aplicación',
    snapshot.applicationCase
      ? APPLICATION_CASE_LABELS[snapshot.applicationCase]
      : null,
  );
  drawField(
    'Funciones declaradas',
    snapshot.establishmentFunctions.length > 0
      ? snapshot.establishmentFunctions
          .map((fn) => FUNCTION_LABELS[fn] ?? fn)
          .join(', ')
      : null,
  );
  drawField('Detalle de solicitud', snapshot.description);

  // Section 3: Clasificación y pago simulado
  drawSectionHeader('3. Clasificación de riesgo (Anexo 3) y pago simulado');
  drawField(
    'Nivel de riesgo clasificado',
    snapshot.riskLevel ? RISK_LABELS[snapshot.riskLevel] : null,
  );
  drawField('Sustento Anexo 3', snapshot.riskCriterion);
  drawField(
    'Comprobante simulado',
    snapshot.payment.receiptNumber
      ? `${snapshot.payment.receiptNumber} · S/ ${(snapshot.payment.amount ?? 0).toFixed(2)} · Pago del ${formatLimaDateTime(snapshot.payment.paymentDate)}`
      : null,
  );
  drawField(
    'Condición de pago',
    'Pago simulado para fines académicos, sin cobro real ni transacción bancaria.',
  );

  // Section 4: Declaración jurada
  drawSectionHeader('4. Declaración Jurada (Anexo 4) adjunta');
  drawField('Archivo PDF suscrito', snapshot.swornDeclaration.originalName);
  drawField(
    'Tamaño y registro',
    snapshot.swornDeclaration.size !== null
      ? `${(snapshot.swornDeclaration.size / 1024).toFixed(1)} KB · Adjuntado el ${formatLimaDateTime(snapshot.swornDeclaration.createdAt)}`
      : null,
  );

  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    const footer = sanitizePdfText(
      `SIGITSE · Prototipo académico sin validez administrativa · Página ${idx + 1} de ${pages.length}`,
    );
    p.drawLine({
      start: { x: marginX, y: 38 },
      end: { x: pageWidth - marginX, y: 38 },
      thickness: 0.5,
      color: colors.border,
    });
    p.drawText(footer, {
      x: marginX,
      y: 24,
      size: 8,
      font: regular,
      color: colors.subtle,
    });
  });

  return pdfDoc.save();
}
