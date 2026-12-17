import { ItseProcedureCode, RiskLevel } from '@prisma/client';

export type RiskAdditionalFactorCode = 'GLP_OR_FUEL' | 'BOILER';

export interface RiskMatrixEntry {
  readonly fire: RiskLevel;
  readonly collapse: RiskLevel;
}

export interface RiskMatrixMatchedCriterion {
  readonly code: string;
  readonly fire: RiskLevel;
  readonly collapse: RiskLevel;
}

export interface RiskMatrixAssessment {
  readonly fireRisk: RiskLevel;
  readonly collapseRisk: RiskLevel;
  readonly suggestedRiskLevel: RiskLevel;
  readonly suggestedProcedureCode: ItseProcedureCode | null;
  readonly matchedCriteria: readonly RiskMatrixMatchedCriterion[];
  readonly additionalFactorsTriggered: readonly RiskAdditionalFactorCode[];
  readonly suggestedCriterion: string;
}

const RISK_RANK: Record<RiskLevel, number> = {
  [RiskLevel.BAJO]: 1,
  [RiskLevel.MEDIO]: 2,
  [RiskLevel.ALTO]: 3,
  [RiskLevel.MUY_ALTO]: 4,
};

const RISK_LABEL: Record<RiskLevel, string> = {
  [RiskLevel.BAJO]: 'Bajo',
  [RiskLevel.MEDIO]: 'Medio',
  [RiskLevel.ALTO]: 'Alto',
  [RiskLevel.MUY_ALTO]: 'Muy Alto',
};

const FACTOR_LABEL: Record<RiskAdditionalFactorCode, string> = {
  GLP_OR_FUEL: 'GLP > 0.45 m³ o combustible > 1 m³',
  BOILER: 'Uso de caldero',
};

const pair = (fire: RiskLevel, collapse: RiskLevel): RiskMatrixEntry => ({
  fire,
  collapse,
});

/**
 * Matriz oficial de Riesgos por Función (Anexo 3 · R.J. N.º 016-2018-CENEPRED/J).
 */
export const RISK_MATRIX_BY_CRITERION: Record<string, RiskMatrixEntry> = {
  // 1. Salud
  '1.1': pair(RiskLevel.BAJO, RiskLevel.BAJO),
  '1.2': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '1.3': pair(RiskLevel.ALTO, RiskLevel.MEDIO),
  '1.4': pair(RiskLevel.MUY_ALTO, RiskLevel.MUY_ALTO),
  '1.5': pair(RiskLevel.MUY_ALTO, RiskLevel.MUY_ALTO),
  // 2. Encuentro
  '2.1': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '2.2': pair(RiskLevel.ALTO, RiskLevel.MEDIO),
  '2.3': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '2.4': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  // 3. Hospedaje
  '3.1': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '3.2': pair(RiskLevel.ALTO, RiskLevel.MEDIO),
  '3.3': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '3.4': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  // 4. Educación
  '4.1': pair(RiskLevel.ALTO, RiskLevel.MEDIO),
  '4.2': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '4.3': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '4.4': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  // 5. Industrial
  '5.1': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '5.2': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '5.3': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  // 6. Oficinas administrativas
  '6.1': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '6.2': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '6.3': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '6.4': pair(RiskLevel.ALTO, RiskLevel.MEDIO),
  '6.5': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  // 7. Comercio
  '7.1': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '7.2': pair(RiskLevel.MEDIO, RiskLevel.BAJO),
  '7.3': pair(RiskLevel.ALTO, RiskLevel.MEDIO),
  '7.4': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '7.5': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '7.6': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  // 8. Almacén
  '8.1': pair(RiskLevel.ALTO, RiskLevel.MEDIO),
  '8.2': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
  '8.3': pair(RiskLevel.MUY_ALTO, RiskLevel.ALTO),
};

function maxRisk(a: RiskLevel | null, b: RiskLevel): RiskLevel {
  if (!a) return b;
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractMatchedCriteria(
  criteriaObj: Record<string, unknown> | null,
): RiskMatrixMatchedCriterion[] {
  if (!criteriaObj) return [];
  const matched: RiskMatrixMatchedCriterion[] = [];
  for (const [code, answer] of Object.entries(criteriaObj)) {
    if (answer !== 'APLICA') continue;
    const entry = RISK_MATRIX_BY_CRITERION[code];
    if (entry) {
      matched.push({ code, fire: entry.fire, collapse: entry.collapse });
    }
  }
  return matched;
}

function extractTriggeredFactors(
  factorsObj: Record<string, unknown> | null,
): RiskAdditionalFactorCode[] {
  if (!factorsObj) return [];
  const triggered: RiskAdditionalFactorCode[] = [];
  if (factorsObj.glpOrFuel === true) triggered.push('GLP_OR_FUEL');
  if (factorsObj.boiler === true) triggered.push('BOILER');
  return triggered;
}

function resolveProcedureCode(
  level: RiskLevel,
): ItseProcedureCode | null {
  if (level === RiskLevel.BAJO) return ItseProcedureCode.SIG_ITSE_B;
  if (level === RiskLevel.MEDIO) return ItseProcedureCode.SIG_ITSE_M;
  return null;
}

function buildSuggestedCriterion(params: {
  matchedCriteria: readonly RiskMatrixMatchedCriterion[];
  factors: readonly RiskAdditionalFactorCode[];
  fireRisk: RiskLevel;
  collapseRisk: RiskLevel;
  suggestedRiskLevel: RiskLevel;
  suggestedProcedureCode: ItseProcedureCode | null;
}): string {
  const parts: string[] = [];
  if (params.matchedCriteria.length > 0) {
    parts.push(
      `Criterios Anexo 2: ${params.matchedCriteria.map((item) => item.code).join(', ')}`,
    );
  }
  if (params.factors.length > 0) {
    parts.push(
      `Factores adicionales: ${params.factors.map((code) => FACTOR_LABEL[code]).join(', ')}`,
    );
  }
  const routeNote =
    params.suggestedProcedureCode === ItseProcedureCode.SIG_ITSE_B
      ? 'corresponde SIG-ITSE-B (posterior al inicio de actividades)'
      : params.suggestedProcedureCode === ItseProcedureCode.SIG_ITSE_M
        ? 'corresponde SIG-ITSE-M (posterior al inicio de actividades)'
        : 'corresponde trámite de ITSE previa al inicio de actividades';

  return `${parts.join('. ')}. Matriz Anexo 3: Incendio ${RISK_LABEL[params.fireRisk]}, Colapso ${RISK_LABEL[params.collapseRisk]} -> Riesgo resultante ${RISK_LABEL[params.suggestedRiskLevel]} (${routeNote}).`;
}

/**
 * Evalúa automáticamente la declaración del Anexo 2 según la Matriz de Riesgos (Anexo 3).
 * Devuelve `null` si no existe ningún criterio aplicable ni factor adicional activo.
 */
export function evaluateRiskMatrix(
  declaration: unknown,
): RiskMatrixAssessment | null {
  if (!isRecord(declaration)) return null;

  const criteriaObj = isRecord(declaration.criteria)
    ? declaration.criteria
    : null;
  const factorsObj = isRecord(declaration.additionalFactors)
    ? declaration.additionalFactors
    : null;

  const matchedCriteria = extractMatchedCriteria(criteriaObj);
  const additionalFactorsTriggered = extractTriggeredFactors(factorsObj);

  if (
    matchedCriteria.length === 0 &&
    additionalFactorsTriggered.length === 0
  ) {
    return null;
  }

  let fireRisk: RiskLevel | null = null;
  let collapseRisk: RiskLevel | null = null;

  for (const item of matchedCriteria) {
    fireRisk = maxRisk(fireRisk, item.fire);
    collapseRisk = maxRisk(collapseRisk, item.collapse);
  }

  if (additionalFactorsTriggered.length > 0) {
    fireRisk = maxRisk(fireRisk, RiskLevel.ALTO);
    collapseRisk = maxRisk(collapseRisk, RiskLevel.MEDIO);
  }

  const resolvedFire = fireRisk as RiskLevel;
  const resolvedCollapse = collapseRisk as RiskLevel;
  const suggestedRiskLevel = maxRisk(resolvedFire, resolvedCollapse);
  const suggestedProcedureCode = resolveProcedureCode(suggestedRiskLevel);

  return {
    fireRisk: resolvedFire,
    collapseRisk: resolvedCollapse,
    suggestedRiskLevel,
    suggestedProcedureCode,
    matchedCriteria,
    additionalFactorsTriggered,
    suggestedCriterion: buildSuggestedCriterion({
      matchedCriteria,
      factors: additionalFactorsTriggered,
      fireRisk: resolvedFire,
      collapseRisk: resolvedCollapse,
      suggestedRiskLevel,
      suggestedProcedureCode,
    }),
  };
}
