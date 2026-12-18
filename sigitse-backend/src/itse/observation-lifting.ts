import { BadRequestException } from '@nestjs/common';
import { limaDate } from './business-calendar';
import {
  INSPECTION_67_CATALOG,
  InspectionCatalogDraftPayload,
} from './inspection-catalog';

export const MIN_LIFTING_BUSINESS_DAYS = 1;
export const MAX_LIFTING_BUSINESS_DAYS = 3;

const CATALOG_ITEM_BY_CODE = new Map(
  INSPECTION_67_CATALOG.map((item) => [item.code, item]),
);

export interface LiftableObservationSeed {
  itemCode: string;
  itemLabel: string;
  originalDetail: string;
}

export interface CatalogLiftingAnalysis {
  hasRelevantFailures: boolean;
  minorFailures: LiftableObservationSeed[];
}

export interface LiftingResolutionDecisionInput {
  itemCode: string;
  outcome: 'CUMPLE' | 'NO_CUMPLE';
  verificationNote: string;
  evidenceSummary?: string | null;
}

export interface NormalizedLiftingDecision {
  itemCode: string;
  outcome: 'CUMPLE' | 'NO_CUMPLE';
  verificationNote: string;
  evidenceSummary: string | null;
}

export interface ValidatedLiftingResolution {
  allResolvedConforming: boolean;
  passedCount: number;
  failedCount: number;
  normalizedDecisions: NormalizedLiftingDecision[];
}

export function validateLiftingBusinessDays(days?: number | null): number {
  if (days === undefined || days === null) {
    return MAX_LIFTING_BUSINESS_DAYS;
  }
  if (
    !Number.isInteger(days) ||
    days < MIN_LIFTING_BUSINESS_DAYS ||
    days > MAX_LIFTING_BUSINESS_DAYS
  ) {
    throw new BadRequestException(
      `El plazo de levantamiento debe estar entre ${MIN_LIFTING_BUSINESS_DAYS} y ${MAX_LIFTING_BUSINESS_DAYS} días hábiles.`,
    );
  }
  return days;
}

export function extractLiftableCatalogObservations(
  catalog: InspectionCatalogDraftPayload | null | undefined,
): CatalogLiftingAnalysis {
  if (!catalog) {
    return { hasRelevantFailures: false, minorFailures: [] };
  }

  let hasRelevantFailures =
    catalog.preChecks?.riskMatchesEstablishment === false ||
    catalog.preChecks?.establishmentImplemented === false ||
    catalog.outcome?.compliesRelevantSafety === false;

  const minorFailures: LiftableObservationSeed[] = [];

  for (const answer of catalog.items ?? []) {
    if (answer.status !== 'NO_CUMPLE') {
      continue;
    }
    const meta = CATALOG_ITEM_BY_CODE.get(answer.code);
    if (meta?.block === 'OBSERVACIONES_MENORES') {
      minorFailures.push({
        itemCode: answer.code,
        itemLabel: `${meta.group}: ${meta.text}`,
        originalDetail:
          answer.detail?.trim() ||
          'Observación subsanable registrada en el Anexo 6a.',
      });
    } else {
      hasRelevantFailures = true;
    }
  }

  return { hasRelevantFailures, minorFailures };
}

export function isLiftingResponseLate(
  dueAt: Date,
  submittedAt: Date,
): boolean {
  const dueIso = dueAt.toISOString().slice(0, 10);
  return limaDate(submittedAt) > dueIso;
}

export function validateLiftingResolution(
  originalItems: ReadonlyArray<{ itemCode: string }>,
  decisions: ReadonlyArray<LiftingResolutionDecisionInput>,
): ValidatedLiftingResolution {
  if (!Array.isArray(originalItems) || originalItems.length === 0) {
    throw new BadRequestException(
      'No existen observaciones originales registradas para verificar.',
    );
  }
  if (!Array.isArray(decisions) || decisions.length === 0) {
    throw new BadRequestException(
      'Debes registrar la verificación de todas las observaciones originales.',
    );
  }

  const expectedCodes = new Set(originalItems.map((item) => item.itemCode));
  const seenCodes = new Set<string>();
  const normalizedDecisions: NormalizedLiftingDecision[] = [];
  let passedCount = 0;
  let failedCount = 0;

  for (const decision of decisions) {
    const itemCode = decision.itemCode?.trim();
    if (!itemCode || !expectedCodes.has(itemCode)) {
      throw new BadRequestException(
        `El código de observación "${decision.itemCode}" no corresponde al levantamiento del expediente.`,
      );
    }
    if (seenCodes.has(itemCode)) {
      throw new BadRequestException(
        `La observación ${itemCode} está duplicada en la verificación.`,
      );
    }
    seenCodes.add(itemCode);

    if (decision.outcome !== 'CUMPLE' && decision.outcome !== 'NO_CUMPLE') {
      throw new BadRequestException(
        `El resultado de verificación para ${itemCode} debe ser CUMPLE o NO_CUMPLE.`,
      );
    }

    const verificationNote = decision.verificationNote?.trim() ?? '';
    if (!verificationNote) {
      throw new BadRequestException(
        `Indica el sustento técnico de verificación para la observación ${itemCode}.`,
      );
    }

    if (decision.outcome === 'CUMPLE') {
      passedCount += 1;
    } else {
      failedCount += 1;
    }

    normalizedDecisions.push({
      itemCode,
      outcome: decision.outcome,
      verificationNote,
      evidenceSummary: decision.evidenceSummary?.trim() || null,
    });
  }

  if (seenCodes.size !== expectedCodes.size) {
    const missing = [...expectedCodes].filter((code) => !seenCodes.has(code));
    throw new BadRequestException(
      `Falta verificar las siguientes observaciones originales: ${missing.join(', ')}.`,
    );
  }

  return {
    allResolvedConforming: failedCount === 0,
    passedCount,
    failedCount,
    normalizedDecisions,
  };
}
