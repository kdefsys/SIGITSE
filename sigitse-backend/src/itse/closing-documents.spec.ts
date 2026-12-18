import {
  ConclusionRoute,
  InspectionResult,
  RequestStatus,
  RiskLevel,
  VisitSuspensionCause,
} from '@prisma/client';
import {
  buildCertificateSnapshot,
  buildConclusionSnapshot,
  buildSuspensionActaPdf,
  buildTechnicalReportSnapshot,
  computeSnapshotHash,
  generateCertificateVerificationCode,
  renderCertificatePdf,
  renderConclusionPdf,
  renderTechnicalReportPdf,
} from './closing-documents';

const VALID_1PX_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('closing-documents (HU-027, HU-028)', () => {
  it('computes deterministic SHA-256 hashes independent of key order and unique verification codes', () => {
    const a = { b: 2, a: 1, nested: { y: true, x: 'ok' } };
    const b = { nested: { x: 'ok', y: true }, a: 1, b: 2 };
    expect(computeSnapshotHash(a)).toBe(computeSnapshotHash(b));

    const code1 = generateCertificateVerificationCode();
    const code2 = generateCertificateVerificationCode();
    expect(code1).toMatch(/^SIGITSE-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
    expect(code1).not.toBe(code2);
  });

  it('renders valid PDFs for technical report with embedded PNG, conclusion, and certificate', async () => {
    const reportSnap = buildTechnicalReportSnapshot({
      reportNumber: 'INF-ITSE-2026-000010-V1',
      version: 1,
      requestId: 10,
      expedienteNumber: 'EXP-2026-000010',
      generatedAt: new Date('2026-12-17T12:00:00.000Z'),
      generatedBy: 'Inspector Uno',
      inspectorName: 'Inspector Uno',
      inspectionRespondedAt: new Date('2026-12-17T11:30:00.000Z'),
      result: InspectionResult.CONFORME,
      observation: 'Todo conforme en visita.',
      riskLevel: RiskLevel.BAJO,
      establishmentBusinessName: 'Bodega San Miguel SAC',
      establishmentAddress: 'Av. La Marina 500',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Comercio minorista',
      establishmentArea: 80,
      establishmentFloorCount: 1,
      applicantName: 'Ana Pérez',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '44556677',
      catalogInspection: {
        catalogVersion: 'CAT-ITSE-POST-2018',
        preChecks: {
          riskMatchesEstablishment: true,
          establishmentImplemented: true,
        },
        items: [
          { code: 'K01', status: 'CUMPLE', detail: null, noPhotoReason: null },
        ],
        outcome: {
          applicantConformity: 'CONFORME',
          deliveryReceiptStatus: 'ENTREGADO',
          deliveryReceiptNote: null,
          panelNoPhotoReason: null,
          compliesRelevantSafety: true,
          hasMinorObservations: false,
        },
      },
      legacyChecklist: [],
      photos: [
        {
          id: 5,
          itemCode: null,
          caption: 'Fachada principal',
          originalName: 'fachada.png',
          mimeType: 'image/png',
          size: VALID_1PX_PNG.length,
          createdAt: new Date('2026-12-17T11:15:00.000Z'),
          path: 'uploads/photo-1.png',
        },
      ],
    });

    const reportPdf = await renderTechnicalReportPdf(
      reportSnap,
      computeSnapshotHash(reportSnap),
      [{ id: 5, mimeType: 'image/png', bytes: VALID_1PX_PNG }],
    );
    expect(Buffer.from(reportPdf).subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const conclusionSnap = buildConclusionSnapshot({
      documentNumber: 'RES-ITSE-2026-000010',
      requestId: 10,
      expedienteNumber: 'EXP-2026-000010',
      route: ConclusionRoute.ORDINARIO_FAVORABLE,
      outcome: RequestStatus.APROBADO,
      issuedAt: new Date('2026-12-17T12:15:00.000Z'),
      issuedBy: 'Funcionario Municipal',
      motivation: 'Cumple con las condiciones de seguridad verificadas.',
      technicalReportNumber: 'INF-ITSE-2026-000010-V1',
      technicalReportVersion: 1,
      technicalResult: InspectionResult.CONFORME,
      establishmentBusinessName: 'Bodega San Miguel SAC',
      establishmentAddress: 'Av. La Marina 500',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Comercio minorista',
      riskLevel: RiskLevel.BAJO,
      applicantName: 'Ana Pérez',
      supportNotes: ['Informe técnico v1 conforme.'],
    });
    const conclusionPdf = await renderConclusionPdf(conclusionSnap);
    expect(Buffer.from(conclusionPdf).subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const certSnap = buildCertificateSnapshot({
      certificateNumber: 'CERT-ITSE-2026-000010',
      verificationCode: 'SIGITSE-ABCD-1234-EF56',
      version: 1,
      expedienteNumber: 'EXP-2026-000010',
      requestId: 10,
      conclusionDocumentNumber: 'RES-ITSE-2026-000010',
      technicalReportNumber: 'INF-ITSE-2026-000010-V1',
      establishmentBusinessName: 'Bodega San Miguel SAC',
      establishmentAddress: 'Av. La Marina 500',
      establishmentDistrict: 'San Miguel',
      applicantName: 'Ana Pérez',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '44556677',
      establishmentActivity: 'Comercio minorista',
      establishmentArea: 80,
      establishmentFloorCount: 1,
      riskLevel: RiskLevel.BAJO,
      issuedDate: new Date('2026-12-17T00:00:00.000Z'),
      expiresAt: new Date('2028-12-17T00:00:00.000Z'),
      renewalReferenceDate: new Date('2028-11-03T00:00:00.000Z'),
    });
    const certPdf = await renderCertificatePdf(certSnap);
    expect(Buffer.from(certPdf).subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const suspPdf = await buildSuspensionActaPdf({
      actaNumber: 'ACTA-SUSP-EXP-2026-000010-V1',
      expedienteNumber: 'EXP-2026-000010',
      establishmentBusinessName: 'Bodega San Miguel SAC',
      establishmentAddress: 'Av. La Marina 500',
      establishmentDistrict: 'San Miguel',
      visitId: 1,
      visitTypeLabel: 'Visita inicial',
      scheduledDateIso: '2026-12-17',
      timeWindow: '09:00-10:30',
      inspectorName: 'Inspector de prueba',
      cause: VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO,
      detail: 'El establecimiento cuenta con depósitos anexos que requieren jornada de continuación.',
      suspendedAtIso: '2026-12-17T15:00:00.000Z',
      suggestedResumeDateIso: '2026-12-21',
      requiresClosure: false,
      savedAnswersCount: 15,
      savedPhotosCount: 2,
    });
    expect(Buffer.from(suspPdf).subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
