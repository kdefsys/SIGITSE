import { BadRequestException } from '@nestjs/common';

export type InspectionChecklistStatus = 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA';

export interface InspectionCategoryDefinition {
  readonly code: InspectionCategoryCode;
  readonly label: string;
}

export const INSPECTION_CHECKLIST_CATALOG = [
  {
    code: 'EVACUACION_SENALIZACION',
    label: 'Medios de evacuación, señalización y salidas (RNE A.010 / A.130)',
  },
  {
    code: 'INSTALACIONES_ELECTRICAS',
    label: 'Instalaciones eléctricas (CNE-U)',
  },
  {
    code: 'PROTECCION_INCENDIOS',
    label:
      'Medios de protección contra incendios y GLP (NTP 350.043 / D.S. 027-94-EM)',
  },
  {
    code: 'ESTRUCTURAS_COLAPSO',
    label:
      'Condiciones estructurales y riesgo de colapso (RNE E.050–E.090)',
  },
  {
    code: 'RIESGO_ELECTROCUCION',
    label:
      'Protección contra electrocución y puesta a tierra (CNE-U 020 / 060)',
  },
  {
    code: 'CAIDAS_SOPORTES_VIDRIOS',
    label:
      'Caídas, soportes y vidrios de seguridad (RNE A.130 / E.040 / E.090)',
  },
  {
    code: 'DOCUMENTACION_CONDICIONES',
    label: 'Documentación y coherencia con el Anexo 4 (D.S. 002-2018-PCM)',
  },
] as const;

export type InspectionCategoryCode =
  (typeof INSPECTION_CHECKLIST_CATALOG)[number]['code'];

export const INSPECTION_CATEGORY_CODES: readonly InspectionCategoryCode[] =
  INSPECTION_CHECKLIST_CATALOG.map((item) => item.code);

const CATEGORY_LABEL_BY_CODE = new Map<string, string>(
  INSPECTION_CHECKLIST_CATALOG.map((item) => [item.code, item.label]),
);

const VALID_STATUSES = new Set<string>(['CUMPLE', 'NO_CUMPLE', 'NO_APLICA']);

export interface InspectionChecklistItem {
  code: InspectionCategoryCode;
  status: InspectionChecklistStatus;
  detail: string | null;
}

/**
 * Valida y normaliza el checklist del Anexo 6a garantizando coherencia con el resultado.
 */
export function validateInspectionChecklist(
  items: ReadonlyArray<{ code: string; status: string; detail?: string | null }>,
  result: 'CONFORME' | 'CON_OBSERVACIONES',
): InspectionChecklistItem[] {
  if (
    !Array.isArray(items) ||
    items.length !== INSPECTION_CHECKLIST_CATALOG.length
  ) {
    throw new BadRequestException(
      'Completa todas las categorías de verificación del Anexo 6a.',
    );
  }

  const seen = new Set<string>();
  const normalizedByCode = new Map<string, InspectionChecklistItem>();

  for (const raw of items) {
    const code = typeof raw.code === 'string' ? raw.code.trim() : '';
    if (!CATEGORY_LABEL_BY_CODE.has(code) || seen.has(code)) {
      throw new BadRequestException(
        'El checklist contiene categorías inválidas o duplicadas.',
      );
    }
    seen.add(code);

    if (typeof raw.status !== 'string' || !VALID_STATUSES.has(raw.status)) {
      throw new BadRequestException(
        'Cada categoría del Anexo 6a debe indicar Cumple, No cumple o No aplica.',
      );
    }

    const detail =
      typeof raw.detail === 'string' && raw.detail.trim().length > 0
        ? raw.detail.trim()
        : null;

    if (raw.status === 'NO_CUMPLE' && !detail) {
      throw new BadRequestException(
        `Describe el hallazgo para la categoría «${CATEGORY_LABEL_BY_CODE.get(code)}».`,
      );
    }

    normalizedByCode.set(code, {
      code: code as InspectionCategoryCode,
      status: raw.status as InspectionChecklistStatus,
      detail,
    });
  }

  const normalized = INSPECTION_CATEGORY_CODES.map(
    (code) => normalizedByCode.get(code)!,
  );
  const nonConformingCount = normalized.filter(
    (item) => item.status === 'NO_CUMPLE',
  ).length;

  if (result === 'CONFORME' && nonConformingCount > 0) {
    throw new BadRequestException(
      'No puedes registrar resultado Conforme si existen categorías marcadas como No cumple.',
    );
  }
  if (result === 'CON_OBSERVACIONES' && nonConformingCount === 0) {
    throw new BadRequestException(
      'Marca al menos una categoría como No cumple cuando el resultado sea Con observaciones.',
    );
  }

  return normalized;
}

/**
 * Valida categorías seleccionadas al observar o rechazar en dictamen.
 */
export function validateReviewCategories(
  categories: readonly string[],
): InspectionCategoryCode[] {
  if (!Array.isArray(categories)) {
    throw new BadRequestException('Formato inválido de categorías.');
  }
  const seen = new Set<string>();
  const normalized: InspectionCategoryCode[] = [];

  for (const raw of categories) {
    const code = typeof raw === 'string' ? raw.trim() : '';
    if (!CATEGORY_LABEL_BY_CODE.has(code)) {
      throw new BadRequestException(
        `Categoría de observación no reconocida: ${code || '(vacía)'}.`,
      );
    }
    if (seen.has(code)) {
      throw new BadRequestException(
        'No repitas categorías de observación en el dictamen.',
      );
    }
    seen.add(code);
    normalized.push(code as InspectionCategoryCode);
  }

  return normalized;
}

export function getInspectionCategoryLabel(code: string): string {
  return CATEGORY_LABEL_BY_CODE.get(code) ?? code;
}

/**
 * Resume en texto los hallazgos `NO_CUMPLE` (o conformidad general) para el historial.
 */
export function formatInspectionChecklistSummary(
  items: readonly InspectionChecklistItem[],
): string {
  const nonConforming = items.filter((item) => item.status === 'NO_CUMPLE');
  if (nonConforming.length === 0) {
    return 'Checklist Anexo 6a sin incumplimientos.';
  }
  const details = nonConforming
    .map(
      (item) =>
        `${getInspectionCategoryLabel(item.code)}: ${item.detail ?? 'Sin detalle'}`,
    )
    .join('; ');
  return `Hallazgos Anexo 6a: ${details}.`;
}
