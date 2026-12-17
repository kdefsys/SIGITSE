import {
  ApplicantCondition,
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
  RiskLevel,
} from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { ACADEMIC_WATERMARK } from './academic-notice';
import {
  buildCargoPdf,
  buildFallbackSnapshotFromRequest,
  buildSubmittedSnapshot,
  formatExpedienteNumber,
  parseSubmittedSnapshot,
  sanitizePdfText,
  type SubmittedCargoSnapshot,
} from './submission-cargo';

describe('submission-cargo (HU-013)', () => {
  const sampleInput = {
    requestId: 42,
    expedienteNumber: 'EXP-2025-000042',
    submittedAt: new Date('2026-01-01T02:00:00.000Z'),
    startedAt: new Date('2026-01-01T02:00:00.000Z'),
    dueAt: new Date('2026-01-14T00:00:00.000Z'),
    procedureCode: ItseProcedureCode.SIG_ITSE_B,
    riskLevel: RiskLevel.BAJO,
    riskCriterion: 'Local comercial de un piso hasta 100 m2 sin GLP ni caldero.',
    applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
    establishmentFunctions: [EstablishmentFunction.COMERCIO],
    title: 'Bodega San Martín — Sucursal N.° 1',
    description:
      'Inspección técnica posterior para establecimiento comercial con texto largo que debe ajustarse automáticamente en múltiples líneas sin desbordar el margen del documento PDF.',
    applicantName: 'María José Peña Ñañez',
    applicantCondition: ApplicantCondition.PROPIETARIO,
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantAddress: 'Jr. Áncash 123, Cercado de Lima',
    applicantEmail: 'maria@example.com',
    applicantPhone: '+51999111222',
    establishmentBusinessName: 'Comercial Peña S.A.C.',
    establishmentRuc: '20601234567',
    establishmentAddress: 'Av. La Marina 2020 — Piso 1',
    establishmentReference: 'Frente al parque central',
    establishmentLocality: 'Lima',
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Venta minorista de abarrotes y bebidas',
    establishmentOpeningHours: 'Lunes a sábado de 08:00 a 21:00 horas',
    establishmentArea: 85.75,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    payment: {
      receiptNumber: 'SIM-20251231-AB12CD34',
      amount: 104.7,
      paymentDate: new Date('2025-12-31T20:15:00.000Z'),
    },
    swornDeclaration: {
      originalName: 'anexo4_firmado_peña.pdf',
      size: 245760,
      createdAt: new Date('2025-12-31T20:20:00.000Z'),
    },
  };

  it('formats expedienteNumber using America/Lima calendar year', () => {
    expect(
      formatExpedienteNumber(42, new Date('2026-01-01T02:00:00.000Z')),
    ).toBe('EXP-2025-000042');
    expect(
      formatExpedienteNumber(7, new Date('2026-01-01T06:00:00.000Z')),
    ).toBe('EXP-2026-000007');
  });

  it('builds and parses an immutable SubmittedCargoSnapshot (CARGO_ITSE_V1)', () => {
    const snapshot = buildSubmittedSnapshot(sampleInput);

    expect(snapshot.version).toBe('CARGO_ITSE_V1');
    expect(snapshot.expedienteNumber).toBe('EXP-2025-000042');
    expect(snapshot.academicNotice).toBe(ACADEMIC_WATERMARK);
    expect(snapshot.applicant.name).toBe('María José Peña Ñañez');
    expect(snapshot.establishment.district).toBe('San Miguel');
    expect(snapshot.payment.receiptNumber).toBe('SIM-20251231-AB12CD34');
    expect(snapshot.swornDeclaration.originalName).toBe(
      'anexo4_firmado_peña.pdf',
    );

    const parsed = parseSubmittedSnapshot(snapshot);
    expect(parsed).toEqual(snapshot);
    expect(parseSubmittedSnapshot({ version: 'OTHER' })).toBeNull();
    expect(parseSubmittedSnapshot(null)).toBeNull();
  });

  it('builds a fallback snapshot for legacy submitted requests without stored snapshot', () => {
    const fallback = buildFallbackSnapshotFromRequest({
      id: 9,
      expedienteNumber: null,
      submittedAt: null,
      startedAt: new Date('2026-12-16T15:00:00.000Z'),
      dueAt: new Date('2026-12-29T00:00:00.000Z'),
      procedureCode: ItseProcedureCode.SIG_ITSE_M,
      riskLevel: RiskLevel.MEDIO,
      riskCriterion: 'Criterio Anexo 3',
      applicationCase: ItseApplicationCase.MODIFICACION_AMPLIACION,
      establishmentFunctions: [EstablishmentFunction.OFICINAS_ADMINISTRATIVAS],
      title: 'Oficina Central',
      description: 'Descripción',
      applicantName: 'Carlos Pérez',
      applicantCondition: ApplicantCondition.REPRESENTANTE_LEGAL,
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '12345678',
      applicantAddress: 'Av. Arequipa 100',
      applicantEmail: 'carlos@example.com',
      applicantPhone: '+51988777666',
      establishmentBusinessName: 'Servicios SAC',
      establishmentRuc: '20123456789',
      establishmentAddress: 'Av. Arequipa 100',
      establishmentReference: null,
      establishmentLocality: 'Lima',
      establishmentDistrict: 'Miraflores',
      establishmentActivity: 'Consultoría',
      establishmentOpeningHours: '09:00 - 18:00',
      establishmentArea: 120,
      establishmentFloorCount: 2,
      establishmentOperatingFloors: '1, 2',
      payments: [
        {
          receiptNumber: 'SIM-20261216-11223344',
          amount: 125.3,
          status: 'REGISTRADO',
          paymentDate: new Date('2026-12-16T14:50:00.000Z'),
        },
      ],
      documents: [
        {
          documentType: 'DECLARACION_JURADA',
          originalName: 'dj.pdf',
          size: 102400,
          createdAt: new Date('2026-12-16T14:55:00.000Z'),
        },
      ],
    });

    expect(fallback.expedienteNumber).toBe('EXP-2026-000009');
    expect(fallback.procedureCode).toBe(ItseProcedureCode.SIG_ITSE_M);
    expect(fallback.payment.amount).toBe(125.3);
  });

  it('sanitizes unsupported Unicode characters while preserving Spanish WinAnsi punctuation', () => {
    const cleaned = sanitizePdfText(
      'DEMOSTRACIÓN ACADÉMICA — N.° 002-2018-PCM · Ñañez ✅🚀\r\nLínea 2',
    );
    expect(cleaned).toContain('DEMOSTRACIÓN ACADÉMICA');
    expect(cleaned).toContain('Ñañez');
    expect(cleaned).toContain('N.°');
    expect(cleaned).not.toContain('✅');
    expect(cleaned).not.toContain('\r');
  });

  it('generates a valid multi-line A4 PDF document loadable by pdf-lib', async () => {
    const snapshot: SubmittedCargoSnapshot = buildSubmittedSnapshot({
      ...sampleInput,
      description: Array.from(
        { length: 24 },
        (_, index) =>
          `Línea ${index + 1}: Verificación completa de datos, declaración jurada Anexo 4 y pago simulado — ñandú.`,
      ).join(' '),
    });

    const pdfBytes = await buildCargoPdf(snapshot);
    const header = Buffer.from(pdfBytes.slice(0, 5)).toString('ascii');
    expect(header).toBe('%PDF-');

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
