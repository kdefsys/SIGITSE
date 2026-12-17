import { ItseProcedureCode, RiskLevel } from '@prisma/client';
import { RISK_CRITERIA_BY_FUNCTION } from './risk-declaration';
import { evaluateRiskMatrix, RISK_MATRIX_BY_CRITERION } from './risk-matrix';

function buildDeclaration(
  applies: string[],
  factors: { glpOrFuel?: boolean; boiler?: boolean } = {},
) {
  const applySet = new Set(applies);
  const allCodes = Object.values(RISK_CRITERIA_BY_FUNCTION).flat();
  return {
    version: 'ANITSE_20250528_200',
    criteria: Object.fromEntries(
      allCodes.map((code) => [
        code,
        applySet.has(code) ? 'APLICA' : 'NO_CORRESPONDE',
      ]),
    ),
    additionalFactors: {
      glpOrFuel: factors.glpOrFuel ?? false,
      boiler: factors.boiler ?? false,
    },
    declarationAccepted: true,
  };
}

describe('Risk Matrix (Anexo 3 CENEPRED)', () => {
  it('classifies criterion 1.1 (Salud I-1/I-2) as BAJO / BAJO -> BAJO (SIG_ITSE_B)', () => {
    const result = evaluateRiskMatrix(buildDeclaration(['1.1']));

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.BAJO,
        collapseRisk: RiskLevel.BAJO,
        suggestedRiskLevel: RiskLevel.BAJO,
        suggestedProcedureCode: ItseProcedureCode.SIG_ITSE_B,
        additionalFactorsTriggered: [],
      }),
    );
    expect(result?.matchedCriteria.map((item) => item.code)).toEqual(['1.1']);
  });

  it('classifies criterion 7.1 (Comercio hasta 3 pisos / 750 m2) as MEDIO / BAJO -> MEDIO (SIG_ITSE_M)', () => {
    const result = evaluateRiskMatrix(buildDeclaration(['7.1']));

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.MEDIO,
        collapseRisk: RiskLevel.BAJO,
        suggestedRiskLevel: RiskLevel.MEDIO,
        suggestedProcedureCode: ItseProcedureCode.SIG_ITSE_M,
      }),
    );
  });

  it('classifies criterion 7.3 (Comercio > 3 pisos / > 750 m2) as ALTO / MEDIO -> ALTO (no SIG_ITSE)', () => {
    const result = evaluateRiskMatrix(buildDeclaration(['7.3']));

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.ALTO,
        collapseRisk: RiskLevel.MEDIO,
        suggestedRiskLevel: RiskLevel.ALTO,
        suggestedProcedureCode: null,
      }),
    );
  });

  it('classifies criterion 1.4 (Salud II) as MUY_ALTO / MUY_ALTO -> MUY_ALTO', () => {
    const result = evaluateRiskMatrix(buildDeclaration(['1.4']));

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.MUY_ALTO,
        collapseRisk: RiskLevel.MUY_ALTO,
        suggestedRiskLevel: RiskLevel.MUY_ALTO,
        suggestedProcedureCode: null,
      }),
    );
  });

  it.each(['5.2', '7.5', '8.2'])(
    'classifies criterion %s as MUY_ALTO / ALTO -> MUY_ALTO',
    (code) => {
      const result = evaluateRiskMatrix(buildDeclaration([code]));

      expect(result).toEqual(
        expect.objectContaining({
          fireRisk: RiskLevel.MUY_ALTO,
          collapseRisk: RiskLevel.ALTO,
          suggestedRiskLevel: RiskLevel.MUY_ALTO,
          suggestedProcedureCode: null,
        }),
      );
    },
  );

  it('takes the highest risk level across mixed functions (1.1 + 7.3 -> ALTO / MEDIO)', () => {
    const result = evaluateRiskMatrix(buildDeclaration(['1.1', '7.3']));

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.ALTO,
        collapseRisk: RiskLevel.MEDIO,
        suggestedRiskLevel: RiskLevel.ALTO,
        suggestedProcedureCode: null,
      }),
    );
    expect(result?.matchedCriteria.map((item) => item.code)).toEqual([
      '1.1',
      '7.3',
    ]);
  });

  it('elevates BAJO (1.1) to ALTO when glpOrFuel additional factor is true', () => {
    const result = evaluateRiskMatrix(
      buildDeclaration(['1.1'], { glpOrFuel: true }),
    );

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.ALTO,
        collapseRisk: RiskLevel.MEDIO,
        suggestedRiskLevel: RiskLevel.ALTO,
        suggestedProcedureCode: null,
        additionalFactorsTriggered: ['GLP_OR_FUEL'],
      }),
    );
  });

  it('elevates MEDIO (7.1) to ALTO when boiler additional factor is true', () => {
    const result = evaluateRiskMatrix(
      buildDeclaration(['7.1'], { boiler: true }),
    );

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.ALTO,
        collapseRisk: RiskLevel.MEDIO,
        suggestedRiskLevel: RiskLevel.ALTO,
        suggestedProcedureCode: null,
        additionalFactorsTriggered: ['BOILER'],
      }),
    );
  });

  it('does not downgrade MUY_ALTO (1.4) when additional factors are present', () => {
    const result = evaluateRiskMatrix(
      buildDeclaration(['1.4'], { glpOrFuel: true, boiler: true }),
    );

    expect(result).toEqual(
      expect.objectContaining({
        fireRisk: RiskLevel.MUY_ALTO,
        collapseRisk: RiskLevel.MUY_ALTO,
        suggestedRiskLevel: RiskLevel.MUY_ALTO,
        suggestedProcedureCode: null,
        additionalFactorsTriggered: ['GLP_OR_FUEL', 'BOILER'],
      }),
    );
  });

  it('returns null when declaration is empty, null, or all NO_CORRESPONDE without additional factors', () => {
    expect(evaluateRiskMatrix(null)).toBeNull();
    expect(evaluateRiskMatrix(undefined)).toBeNull();
    expect(evaluateRiskMatrix({})).toBeNull();
    expect(evaluateRiskMatrix(buildDeclaration([]))).toBeNull();
  });

  it('contains all 34 official criteria (1.1..8.3) and cites matched codes in suggestedCriterion', () => {
    const officialCodes = Object.values(RISK_CRITERIA_BY_FUNCTION).flat();
    expect(officialCodes).toHaveLength(34);

    for (const code of officialCodes) {
      expect(RISK_MATRIX_BY_CRITERION[code]).toBeDefined();
      const result = evaluateRiskMatrix(buildDeclaration([code]));
      expect(result).not.toBeNull();
      expect(result?.suggestedCriterion).toContain(code);
    }
  });
});
