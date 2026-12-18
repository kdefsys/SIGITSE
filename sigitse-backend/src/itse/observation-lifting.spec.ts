import { BadRequestException } from '@nestjs/common';
import {
  extractLiftableCatalogObservations,
  isLiftingResponseLate,
  validateLiftingBusinessDays,
  validateLiftingResolution,
} from './observation-lifting';
import { InspectionCatalogDraftPayload } from './inspection-catalog';

function makeCatalog(
  overrides: Partial<InspectionCatalogDraftPayload> = {},
): InspectionCatalogDraftPayload {
  return {
    catalogVersion: 'CAT-ITSE-POST-2018',
    preChecks: {
      riskMatchesEstablishment: true,
      establishmentImplemented: true,
    },
    items: [],
    outcome: {
      applicantConformity: 'CONFORME',
      deliveryReceiptStatus: 'ENTREGADO',
      deliveryReceiptNote: null,
      panelNoPhotoReason: null,
      compliesRelevantSafety: true,
      hasMinorObservations: false,
    },
    ...overrides,
  };
}

describe('observation-lifting pure rules (SRS §3.5.12)', () => {
  it('validates business days between 1 and 3 with default 3', () => {
    expect(validateLiftingBusinessDays()).toBe(3);
    expect(validateLiftingBusinessDays(1)).toBe(1);
    expect(validateLiftingBusinessDays(2)).toBe(2);
    expect(validateLiftingBusinessDays(3)).toBe(3);
    expect(() => validateLiftingBusinessDays(0)).toThrow(BadRequestException);
    expect(() => validateLiftingBusinessDays(4)).toThrow(BadRequestException);
    expect(() => validateLiftingBusinessDays(1.5)).toThrow(BadRequestException);
  });

  it('extracts K52-K67 minor failures and flags K01-K51 failures as relevant', () => {
    const onlyMinor = makeCatalog({
      items: [
        { code: 'K01', status: 'CUMPLE', detail: null, noPhotoReason: null },
        {
          code: 'K52',
          status: 'NO_CUMPLE',
          detail: 'Pasillo obstruido con cajas.',
          noPhotoReason: null,
        },
        {
          code: 'K56',
          status: 'NO_CUMPLE',
          detail: 'Extintor vencido.',
          noPhotoReason: null,
        },
      ],
      outcome: {
        applicantConformity: 'CONFORME',
        deliveryReceiptStatus: 'ENTREGADO',
        deliveryReceiptNote: null,
        panelNoPhotoReason: null,
        compliesRelevantSafety: true,
        hasMinorObservations: true,
      },
    });

    const minorAnalysis = extractLiftableCatalogObservations(onlyMinor);
    expect(minorAnalysis.hasRelevantFailures).toBe(false);
    expect(minorAnalysis.minorFailures).toHaveLength(2);
    expect(minorAnalysis.minorFailures[0]).toMatchObject({
      itemCode: 'K52',
      originalDetail: 'Pasillo obstruido con cajas.',
    });

    const withRelevant = makeCatalog({
      items: [
        {
          code: 'K04',
          status: 'NO_CUMPLE',
          detail: 'Tablero deteriorado.',
          noPhotoReason: null,
        },
        {
          code: 'K52',
          status: 'NO_CUMPLE',
          detail: 'Pasillo obstruido.',
          noPhotoReason: null,
        },
      ],
      outcome: {
        applicantConformity: 'DISCONFORME',
        deliveryReceiptStatus: 'ENTREGADO',
        deliveryReceiptNote: null,
        panelNoPhotoReason: null,
        compliesRelevantSafety: false,
        hasMinorObservations: true,
      },
    });

    const relevantAnalysis = extractLiftableCatalogObservations(withRelevant);
    expect(relevantAnalysis.hasRelevantFailures).toBe(true);
    expect(relevantAnalysis.minorFailures).toHaveLength(1);
  });

  it('detects late lifting submissions strictly after dueAt Lima local calendar day', () => {
    const dueAt = new Date('2026-12-21T00:00:00.000Z');
    expect(
      isLiftingResponseLate(dueAt, new Date('2026-12-22T04:59:59.000Z')),
    ).toBe(false);
    expect(
      isLiftingResponseLate(dueAt, new Date('2026-12-22T05:00:00.000Z')),
    ).toBe(true);
  });

  it('requires every original observation to be verified without duplicates or unknown codes', () => {
    const original = [{ itemCode: 'K52' }, { itemCode: 'K56' }];

    expect(() =>
      validateLiftingResolution(original, [
        { itemCode: 'K52', outcome: 'CUMPLE', verificationNote: 'Despejado.' },
      ]),
    ).toThrow(BadRequestException);

    expect(() =>
      validateLiftingResolution(original, [
        { itemCode: 'K52', outcome: 'CUMPLE', verificationNote: 'OK' },
        { itemCode: 'K52', outcome: 'CUMPLE', verificationNote: 'Dup' },
      ]),
    ).toThrow(BadRequestException);

    expect(() =>
      validateLiftingResolution(original, [
        { itemCode: 'K52', outcome: 'CUMPLE', verificationNote: 'OK' },
        { itemCode: 'K99', outcome: 'CUMPLE', verificationNote: 'Unknown' },
      ]),
    ).toThrow(BadRequestException);

    expect(() =>
      validateLiftingResolution(original, [
        { itemCode: 'K52', outcome: 'CUMPLE', verificationNote: '   ' },
        { itemCode: 'K56', outcome: 'NO_CUMPLE', verificationNote: 'Sigue igual.' },
      ]),
    ).toThrow(BadRequestException);

    const partialFail = validateLiftingResolution(original, [
      {
        itemCode: 'K52',
        outcome: 'CUMPLE',
        verificationNote: 'Pasillo libre de cajas.',
        evidenceSummary: 'Foto 01',
      },
      {
        itemCode: 'K56',
        outcome: 'NO_CUMPLE',
        verificationNote: 'Extintor sin recarga vigente.',
      },
    ]);
    expect(partialFail).toEqual({
      allResolvedConforming: false,
      passedCount: 1,
      failedCount: 1,
      normalizedDecisions: [
        {
          itemCode: 'K52',
          outcome: 'CUMPLE',
          verificationNote: 'Pasillo libre de cajas.',
          evidenceSummary: 'Foto 01',
        },
        {
          itemCode: 'K56',
          outcome: 'NO_CUMPLE',
          verificationNote: 'Extintor sin recarga vigente.',
          evidenceSummary: null,
        },
      ],
    });
  });
});
