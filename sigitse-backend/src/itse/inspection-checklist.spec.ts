import { BadRequestException } from '@nestjs/common';
import {
  formatInspectionChecklistSummary,
  INSPECTION_CATEGORY_CODES,
  validateInspectionChecklist,
  validateReviewCategories,
} from './inspection-checklist';

function buildCompleteChecklist(
  overrides: Record<
    string,
    { status: 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA'; detail?: string }
  > = {},
) {
  return INSPECTION_CATEGORY_CODES.map((code) => ({
    code,
    status: overrides[code]?.status ?? 'CUMPLE',
    detail: overrides[code]?.detail ?? '',
  }));
}

describe('Inspection checklist (Anexo 6a)', () => {
  it('accepts a complete checklist with CUMPLE / NO_APLICA for CONFORME result', () => {
    const items = buildCompleteChecklist({
      RIESGO_ELECTROCUCION: { status: 'NO_APLICA', detail: 'Sin tableros metálicos' },
    });

    const normalized = validateInspectionChecklist(items, 'CONFORME');

    expect(normalized).toHaveLength(7);
    expect(normalized.find((item) => item.code === 'RIESGO_ELECTROCUCION')?.status).toBe(
      'NO_APLICA',
    );
  });

  it('rejects CONFORME when any category is marked NO_CUMPLE', () => {
    const items = buildCompleteChecklist({
      INSTALACIONES_ELECTRICAS: {
        status: 'NO_CUMPLE',
        detail: 'Cableado mellizo expuesto en cocina.',
      },
    });

    expect(() => validateInspectionChecklist(items, 'CONFORME')).toThrow(
      BadRequestException,
    );
  });

  it('rejects CON_OBSERVACIONES when no category is marked NO_CUMPLE', () => {
    const items = buildCompleteChecklist();

    expect(() =>
      validateInspectionChecklist(items, 'CON_OBSERVACIONES'),
    ).toThrow(BadRequestException);
  });

  it('rejects NO_CUMPLE items with blank or missing detail', () => {
    const items = buildCompleteChecklist({
      PROTECCION_INCENDIOS: { status: 'NO_CUMPLE', detail: '   ' },
    });

    expect(() =>
      validateInspectionChecklist(items, 'CON_OBSERVACIONES'),
    ).toThrow(BadRequestException);
  });

  it('rejects incomplete checklists or unknown/duplicate category codes', () => {
    const incomplete = buildCompleteChecklist().slice(0, 6);
    expect(() => validateInspectionChecklist(incomplete, 'CONFORME')).toThrow(
      BadRequestException,
    );

    const duplicated = [
      ...buildCompleteChecklist().slice(0, 6),
      { code: INSPECTION_CATEGORY_CODES[0], status: 'CUMPLE' as const },
    ];
    expect(() => validateInspectionChecklist(duplicated, 'CONFORME')).toThrow(
      BadRequestException,
    );

    const unknown = [
      ...buildCompleteChecklist().slice(0, 6),
      { code: 'OTRA_CATEGORIA', status: 'CUMPLE' as const },
    ];
    expect(() => validateInspectionChecklist(unknown, 'CONFORME')).toThrow(
      BadRequestException,
    );
  });

  it('accepts CON_OBSERVACIONES with trimmed NO_CUMPLE detail and formats a summary', () => {
    const items = buildCompleteChecklist({
      EVACUACION_SENALIZACION: {
        status: 'NO_CUMPLE',
        detail: '  Falta señalización fotoluminiscente en salida lateral.  ',
      },
    });

    const normalized = validateInspectionChecklist(items, 'CON_OBSERVACIONES');
    const summary = formatInspectionChecklistSummary(normalized);

    expect(
      normalized.find((item) => item.code === 'EVACUACION_SENALIZACION')?.detail,
    ).toBe('Falta señalización fotoluminiscente en salida lateral.');
    expect(summary).toContain('Medios de evacuación');
    expect(summary).toContain(
      'Falta señalización fotoluminiscente en salida lateral.',
    );
  });

  it('validates review observation categories against the official 7-category catalog', () => {
    expect(
      validateReviewCategories([
        'INSTALACIONES_ELECTRICAS',
        'PROTECCION_INCENDIOS',
      ]),
    ).toEqual(['INSTALACIONES_ELECTRICAS', 'PROTECCION_INCENDIOS']);

    expect(() =>
      validateReviewCategories(['INSTALACIONES_ELECTRICAS', 'DESCONOCIDA']),
    ).toThrow(BadRequestException);

    expect(() =>
      validateReviewCategories([
        'INSTALACIONES_ELECTRICAS',
        'INSTALACIONES_ELECTRICAS',
      ]),
    ).toThrow(BadRequestException);
  });
});
