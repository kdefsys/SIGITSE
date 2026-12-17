export interface InspectionChecklistOption {
  readonly code: string;
  readonly label: string;
  readonly reference: string;
  readonly criteriaHint: string;
}

export const inspectionChecklistOptions: readonly InspectionChecklistOption[] = [
  {
    code: 'EVACUACION_SENALIZACION',
    label: 'Medios de evacuación, señalización y salidas',
    reference: 'RNE A.010 / A.130',
    criteriaHint:
      'Pasadizos y salidas >= 1.20 m libres de obstáculos, barra antipánico si aforo > 100, sin material combustible bajo escaleras.',
  },
  {
    code: 'INSTALACIONES_ELECTRICAS',
    label: 'Instalaciones eléctricas',
    reference: 'CNE-U 020 / 030 / 080',
    criteriaHint:
      'Gabinete metálico o termoplástico en buen estado, termomagnéticos acordes al conductor, sin cable mellizo ni sobrecarga.',
  },
  {
    code: 'PROTECCION_INCENDIOS',
    label: 'Medios de protección contra incendios y GLP',
    reference: 'NTP 350.043 / D.S. 027-94-EM',
    criteriaHint:
      'Plan de seguridad si >= 2 pisos, extintores operativos, cilindros/tuberías de GLP ventilados y a distancia reglamentaria.',
  },
  {
    code: 'ESTRUCTURAS_COLAPSO',
    label: 'Condiciones estructurales y riesgo de colapso',
    reference: 'RNE E.050–E.090',
    criteriaHint:
      'Cimentación, muros, losas, madera y acero sin fisuras críticas, pandeos, humedad severa ni corrosión estructural.',
  },
  {
    code: 'RIESGO_ELECTROCUCION',
    label: 'Protección contra electrocución y puesta a tierra',
    reference: 'CNE-U 020 / 060',
    criteriaHint:
      'Tablero metálico aterrado, mandil de protección, interruptores diferenciales y puesta a tierra en equipos y estructuras.',
  },
  {
    code: 'CAIDAS_SOPORTES_VIDRIOS',
    label: 'Caídas, soportes y vidrios de seguridad',
    reference: 'RNE A.130 / E.040 / E.090',
    criteriaHint:
      'Rampas <= 12%, barandas >= 1.00 m en desniveles, racks/equipos fijados y vidrios templados, laminados o con lámina.',
  },
  {
    code: 'DOCUMENTACION_CONDICIONES',
    label: 'Documentación y coherencia con el Anexo 4',
    reference: 'D.S. N.° 002-2018-PCM',
    criteriaHint:
      'Coherencia física del local con la declaración jurada, constancias de operatividad y mantenimiento vigentes.',
  },
];

const LABEL_BY_CODE = new Map<string, string>(
  inspectionChecklistOptions.map((item) => [item.code, `${item.label} (${item.reference})`]),
);

export function inspectionCategoryLabel(code: string): string {
  return LABEL_BY_CODE.get(code) ?? code;
}
