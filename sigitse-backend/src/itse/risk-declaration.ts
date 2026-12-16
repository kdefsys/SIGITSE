import { EstablishmentFunction } from '@prisma/client';

export const RISK_CRITERIA_BY_FUNCTION: Record<
  EstablishmentFunction,
  readonly string[]
> = {
  SALUD: ['1.1', '1.2', '1.3', '1.4', '1.5'],
  ENCUENTRO: ['2.1', '2.2', '2.3', '2.4'],
  HOSPEDAJE: ['3.1', '3.2', '3.3', '3.4'],
  EDUCACION: ['4.1', '4.2', '4.3', '4.4'],
  INDUSTRIAL: ['5.1', '5.2', '5.3'],
  OFICINAS_ADMINISTRATIVAS: ['6.1', '6.2', '6.3', '6.4', '6.5'],
  COMERCIO: ['7.1', '7.2', '7.3', '7.4', '7.5', '7.6'],
  ALMACEN: ['8.1', '8.2', '8.3'],
};

type RiskDeclaration = {
  version: 'ANITSE_20250528_200';
  criteria: Record<string, unknown>;
  additionalFactors: { glpOrFuel: unknown; boiler: unknown };
  declarationAccepted: unknown;
};

export function validateRiskDeclaration(
  value: unknown,
  functions: readonly EstablishmentFunction[] | null | undefined,
  complete: boolean,
): string | undefined {
  if (value == null && !complete) return undefined;
  if (!isRecord(value)) return 'Completa la declaración del Anexo 2.';

  const declaration = value as Partial<RiskDeclaration>;
  if (
    declaration.version !== 'ANITSE_20250528_200' ||
    !isRecord(declaration.criteria) ||
    !isRecord(declaration.additionalFactors)
  ) {
    return 'La declaración del Anexo 2 no tiene un formato válido.';
  }

  const selectedFunctions = functions ?? [];
  const selectedCriteria = selectedFunctions.flatMap(
    (item) => RISK_CRITERIA_BY_FUNCTION[item] ?? [],
  );
  const allCriteria = Object.values(RISK_CRITERIA_BY_FUNCTION).flat();
  for (const [code, answer] of Object.entries(declaration.criteria)) {
    const functionValue = Object.entries(RISK_CRITERIA_BY_FUNCTION).find(([, codes]) => codes.includes(code))?.[0];
    if (!functionValue || !['APLICA', 'NO_CORRESPONDE'].includes(String(answer))) {
      return 'Revisa las respuestas de las características del establecimiento.';
    }
    if (!selectedFunctions.includes(functionValue as EstablishmentFunction) && answer === 'APLICA') {
      return 'Marca como no correspondiente los criterios de funciones no seleccionadas.';
    }
    if (!selectedFunctions.includes(functionValue as EstablishmentFunction) && answer !== 'NO_CORRESPONDE') {
      return 'Las funciones no seleccionadas deben quedar como no correspondientes.';
    }
  }

  if (complete) {
    if (!allCriteria.every((code) => declaration.criteria?.[code] === 'APLICA' || declaration.criteria?.[code] === 'NO_CORRESPONDE') ||
        !selectedCriteria.every((code) => declaration.criteria?.[code] === 'APLICA' || declaration.criteria?.[code] === 'NO_CORRESPONDE')) {
      return 'Indica si cada característica de las funciones seleccionadas aplica o no corresponde.';
    }
    if (typeof declaration.additionalFactors?.glpOrFuel !== 'boolean' || typeof declaration.additionalFactors?.boiler !== 'boolean') {
      return 'Responde los dos factores adicionales del Anexo 2.';
    }
    if (declaration.declarationAccepted !== true) {
      return 'Confirma que la información declarada es correcta.';
    }
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
