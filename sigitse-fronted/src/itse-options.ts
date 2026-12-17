export const itseProcedureLabel = 'ITSE posterior al inicio de actividades';

export const SIMULATED_PAYMENT_NOTICE =
  'Pago simulado para demostración académica. No se realizará ningún cobro.';

export const procedureCodeOptions = [
  {
    value: 'SIG_ITSE_B',
    displayCode: 'SIG-ITSE-B',
    label: 'SIG-ITSE-B · Riesgo Bajo (S/ 104.70)',
    amount: 104.7,
  },
  {
    value: 'SIG_ITSE_M',
    displayCode: 'SIG-ITSE-M',
    label: 'SIG-ITSE-M · Riesgo Medio (S/ 125.30)',
    amount: 125.3,
  },
] as const;

export const applicationCaseOptions = [
  { value: 'NO_REQUIERE_LICENCIA', label: 'No requiere licencia de funcionamiento', description: 'El establecimiento no requiere licencia de funcionamiento.' },
  { value: 'CERTIFICADO_NO_RENOVADO', label: 'Certificado ITSE no renovado', description: 'El establecimiento tiene licencia y su certificado ITSE no fue renovado antes de vencer.' },
  { value: 'MODIFICACION_AMPLIACION', label: 'Modificación o ampliación', description: 'El establecimiento tiene certificado ITSE y fue modificado o ampliado, afectando sus condiciones iniciales de seguridad.' },
] as const;

export const establishmentFunctionOptions = [
  { value: 'ALMACEN', label: 'Almacén' },
  { value: 'COMERCIO', label: 'Comercio' },
  { value: 'EDUCACION', label: 'Educación' },
  { value: 'ENCUENTRO', label: 'Encuentro' },
  { value: 'HOSPEDAJE', label: 'Hospedaje' },
  { value: 'INDUSTRIAL', label: 'Industrial' },
  { value: 'OFICINAS_ADMINISTRATIVAS', label: 'Oficinas administrativas' },
  { value: 'SALUD', label: 'Salud' },
] as const;
