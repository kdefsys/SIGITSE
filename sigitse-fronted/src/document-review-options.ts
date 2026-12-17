export const DOCUMENT_OBSERVATION_TARGETS = [
  { value: 'DECLARACION_JURADA', label: 'Declaración Jurada (Anexo 4)' },
  { value: 'DATOS_SOLICITANTE', label: 'Datos del solicitante' },
  { value: 'DATOS_ESTABLECIMIENTO', label: 'Datos del establecimiento' },
  { value: 'ANEXO_2', label: 'Declaración Anexo 2 (características)' },
  { value: 'PAGO_DERECHO', label: 'Pago por derecho de trámite' },
  { value: 'OTRO_DOCUMENTO', label: 'Otro documento o requisito' },
] as const;

const TARGET_LABEL_BY_CODE = new Map<string, string>(
  DOCUMENT_OBSERVATION_TARGETS.map((item) => [item.value, item.label]),
);

export function documentObservationTargetLabel(code: string): string {
  return TARGET_LABEL_BY_CODE.get(code) ?? code;
}
