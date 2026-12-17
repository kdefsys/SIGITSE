import { BadRequestException } from '@nestjs/common';
import {
  INSPECTION_67_CATALOG,
  INSPECTION_CATALOG_VERSION,
  isValidCatalogItemCode,
  validateInspectionCatalogDraft,
  validateInspectionCatalogFinal,
} from './inspection-catalog';

describe('inspection-catalog (CAT-ITSE-POST-2018 · HU-019 / HU-020)', () => {
  const buildAllCompleteAnswers = (
    override?: Record<string, { status: 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA'; detail?: string; noPhotoReason?: string }>,
  ) =>
    INSPECTION_67_CATALOG.map((item) => {
      const custom = override?.[item.code];
      if (custom) {
        return { code: item.code, ...custom };
      }
      return {
        code: item.code,
        status: 'CUMPLE' as const,
        detail: null,
        noPhotoReason: null,
      };
    });

  it('defines the exact 67 CAT-ITSE-POST-2018 items across the 4 official blocks', () => {
    expect(INSPECTION_CATALOG_VERSION).toBe('CAT-ITSE-POST-2018');
    expect(INSPECTION_67_CATALOG).toHaveLength(67);

    const byBlock = {
      INCENDIO: INSPECTION_67_CATALOG.filter((i) => i.block === 'INCENDIO'),
      COLAPSO: INSPECTION_67_CATALOG.filter((i) => i.block === 'COLAPSO'),
      OTROS_RIESGOS: INSPECTION_67_CATALOG.filter((i) => i.block === 'OTROS_RIESGOS'),
      OBSERVACIONES_MENORES: INSPECTION_67_CATALOG.filter(
        (i) => i.block === 'OBSERVACIONES_MENORES',
      ),
    };
    expect(byBlock.INCENDIO).toHaveLength(26);
    expect(byBlock.COLAPSO).toHaveLength(12);
    expect(byBlock.OTROS_RIESGOS).toHaveLength(13);
    expect(byBlock.OBSERVACIONES_MENORES).toHaveLength(16);

    expect(isValidCatalogItemCode('K01')).toBe(true);
    expect(isValidCatalogItemCode('K67')).toBe(true);
    expect(isValidCatalogItemCode('K68')).toBe(false);
  });

  it('validates partial drafts and rejects invalid item codes or statuses', () => {
    const draft = validateInspectionCatalogDraft({
      preChecks: {
        riskMatchesEstablishment: true,
        establishmentImplemented: true,
      },
      items: [
        { code: 'K01', status: 'CUMPLE', detail: null },
        { code: 'K10', status: 'NO_APLICA', detail: 'No cuenta con GLP.' },
      ],
    });

    expect(draft.catalogVersion).toBe('CAT-ITSE-POST-2018');
    expect(draft.items).toHaveLength(2);

    expect(() =>
      validateInspectionCatalogDraft({
        items: [{ code: 'K99', status: 'CUMPLE' }],
      }),
    ).toThrow(BadRequestException);
  });

  it('enforces justification on NO_APLICA and detail + photo (or noPhotoReason) on NO_CUMPLE', () => {
    // Missing NO_APLICA justification
    expect(() =>
      validateInspectionCatalogFinal(
        {
          preChecks: {
            riskMatchesEstablishment: true,
            establishmentImplemented: true,
          },
          items: buildAllCompleteAnswers({
            K10: { status: 'NO_APLICA', detail: '   ' },
          }),
          outcome: {
            applicantConformity: 'CONFORME',
            deliveryReceiptStatus: 'ENTREGADO',
          },
        },
        'CONFORME',
        new Set<string>(),
        1,
      ),
    ).toThrow(BadRequestException);

    // Missing photo AND noPhotoReason on NO_CUMPLE
    expect(() =>
      validateInspectionCatalogFinal(
        {
          preChecks: {
            riskMatchesEstablishment: true,
            establishmentImplemented: true,
          },
          items: buildAllCompleteAnswers({
            K01: { status: 'NO_CUMPLE', detail: 'Pasadizo de 0.90 m.' },
          }),
          outcome: {
            applicantConformity: 'CONFORME',
            deliveryReceiptStatus: 'ENTREGADO',
          },
        },
        'CON_OBSERVACIONES',
        new Set<string>(),
        1,
      ),
    ).toThrow(BadRequestException);

    // Missing panel photo AND panelNoPhotoReason
    expect(() =>
      validateInspectionCatalogFinal(
        {
          preChecks: {
            riskMatchesEstablishment: true,
            establishmentImplemented: true,
          },
          items: buildAllCompleteAnswers(),
          outcome: {
            applicantConformity: 'CONFORME',
            deliveryReceiptStatus: 'ENTREGADO',
          },
        },
        'CONFORME',
        new Set<string>(),
        0,
      ),
    ).toThrow(BadRequestException);

    // Valid finalization with K01 photo + K10 justified NO_APLICA + K52 minor NO_CUMPLE with noPhotoReason
    const finalized = validateInspectionCatalogFinal(
      {
        preChecks: {
          riskMatchesEstablishment: true,
          establishmentImplemented: true,
        },
        items: buildAllCompleteAnswers({
          K01: { status: 'NO_CUMPLE', detail: 'Ancho menor a 1.20 m.' },
          K10: { status: 'NO_APLICA', detail: 'Local sin instalaciones GLP.' },
          K52: {
            status: 'NO_CUMPLE',
            detail: 'Cajas en pasillo de salida.',
            noPhotoReason: 'Administrado retiró temporalmente las cajas durante la toma.',
          },
        }),
        outcome: {
          applicantConformity: 'DISCONFORME',
          deliveryReceiptStatus: 'ENTREGADO',
        },
      },
      'CON_OBSERVACIONES',
      new Set(['K01']),
      2,
    );

    expect(finalized.payload.items).toHaveLength(67);
    expect(finalized.payload.outcome.compliesRelevantSafety).toBe(false);
    expect(finalized.payload.outcome.hasMinorObservations).toBe(true);
    expect(finalized.summary).toContain('CAT-ITSE-POST-2018');
  });
});
