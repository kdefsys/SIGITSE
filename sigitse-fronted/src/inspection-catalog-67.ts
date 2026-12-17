import type {
  ApplicantConformity,
  DeliveryReceiptStatus,
  InspectionCatalogBlock,
  InspectionCatalogItemAnswer,
} from './types';

export const INSPECTION_CATALOG_VERSION = 'CAT-ITSE-POST-2018' as const;

export const APPLICANT_CONFORMITY_LABELS: Record<ApplicantConformity, string> = {
  CONFORME: 'Conforme',
  DISCONFORME: 'Disconforme',
  NO_PRESENTE: 'No presente',
};

export const DELIVERY_RECEIPT_LABELS: Record<DeliveryReceiptStatus, string> = {
  ENTREGADO: 'Acta entregada',
  IMPOSIBLE_ENTREGAR: 'Imposible entregar',
};

export interface CatalogItemDefinition {
  readonly code: string;
  readonly block: InspectionCatalogBlock;
  readonly group: string;
  readonly text: string;
  readonly hint?: string;
}

export interface CatalogBlockMeta {
  readonly block: InspectionCatalogBlock;
  readonly title: string;
  readonly shortTitle: string;
  readonly description: string;
  readonly relevanceLabel: string;
}

export const INSPECTION_BLOCK_META: readonly CatalogBlockMeta[] = [
  {
    block: 'INCENDIO',
    title: 'a) Riesgo de incendio (K01–K26)',
    shortTitle: 'Incendio (26)',
    description:
      'Condiciones de evacuación, instalaciones eléctricas, plan de seguridad, GLP y sistemas contra incendio por función.',
    relevanceLabel: 'Relevante en riesgo',
  },
  {
    block: 'COLAPSO',
    title: 'b) Riesgo de colapso (K27–K38)',
    shortTitle: 'Colapso (12)',
    description:
      'Evaluación visual de cimentación, estructuras de concreto, albañilería, adobe, madera o bambú y acero.',
    relevanceLabel: 'Relevante en riesgo',
  },
  {
    block: 'OTROS_RIESGOS',
    title: 'c) Otros riesgos (K39–K51)',
    shortTitle: 'Otros riesgos (13)',
    description:
      'Puesta a tierra, protección diferencial, rampas, aberturas, racks, soportes, extracción de CO, juegos y vidrios.',
    relevanceLabel: 'Relevante en riesgo',
  },
  {
    block: 'OBSERVACIONES_MENORES',
    title: 'd) Observaciones menores (K52–K67)',
    shortTitle: 'Obs. menores (16)',
    description:
      'Señalización, extintores, luces de emergencia, orden en tableros y puesta a tierra no relevantes en riesgo.',
    relevanceLabel: 'No relevante en riesgo',
  },
] as const;

export const INSPECTION_67_CATALOG: readonly CatalogItemDefinition[] = [
  // a) Riesgo de incendio (K01–K26)
  { code: 'K01', block: 'INCENDIO', group: 'Evacuación', text: 'Medios de evacuación con ancho mínimo 1.20 m y/o evacuación segura.' },
  { code: 'K02', block: 'INCENDIO', group: 'Evacuación', text: 'Ambiente con aforo > 100 personas: puerta de salida con barra antipánico.' },
  { code: 'K03', block: 'INCENDIO', group: 'Evacuación', text: 'Sin materiales combustibles o inflamables bajo escaleras de evacuación.' },
  { code: 'K04', block: 'INCENDIO', group: 'Eléctrico', text: 'Gabinete eléctrico metálico o de resina termoplástica, conservado.' },
  { code: 'K05', block: 'INCENDIO', group: 'Eléctrico', text: 'Termomagnéticos acordes a la capacidad de los conductores; sin llaves de cuchilla.' },
  { code: 'K06', block: 'INCENDIO', group: 'Eléctrico', text: 'Un termomagnético por circuito; interruptor general interior o adyacente.' },
  { code: 'K07', block: 'INCENDIO', group: 'Eléctrico', text: 'Sin conductores tipo mellizo como instalación permanente de alumbrado o tomacorrientes.' },
  { code: 'K08', block: 'INCENDIO', group: 'Eléctrico', text: 'Sin circuitos de tomacorrientes sobrecargados por extensiones o adaptadores.' },
  { code: 'K09', block: 'INCENDIO', group: 'Plan', text: 'Establecimientos de 2 o más pisos: plan de seguridad frente a incendio y otros riesgos.' },
  { code: 'K10', block: 'INCENDIO', group: 'GLP', text: 'Cilindros tipo 10 con manguera flexible: limpia, sin rajaduras ni grasa, firmemente sujeta.', hint: 'Solo si usa GLP' },
  { code: 'K11', block: 'INCENDIO', group: 'GLP', text: 'Cilindros tipo 45: tuberías de cobre o fierro galvanizado.', hint: 'Solo si usa GLP' },
  { code: 'K12', block: 'INCENDIO', group: 'GLP', text: 'Cilindros a > 0.30 m de interruptores y > 0.50 m de tomacorrientes, ventilados y alejados de calor.', hint: 'Solo si usa GLP' },
  { code: 'K13', block: 'INCENDIO', group: 'GLP', text: 'Sin cilindros en semisótanos, sótanos, cajas de escalera, pasillos o pasadizos comunes ni vía pública.', hint: 'Solo si usa GLP' },
  { code: 'K14', block: 'INCENDIO', group: 'Comercio', text: 'Detección y alarma centralizada operativa; excepciones del formulario: restaurantes < 300 m², mercados sin techo común, tiendas < 250 m².', hint: 'Función Comercio' },
  { code: 'K15', block: 'INCENDIO', group: 'Comercio', text: 'Extintores de acetato de potasio si hay freidoras, humos y vapores de grasa.', hint: 'Función Comercio' },
  { code: 'K16', block: 'INCENDIO', group: 'Encuentro', text: 'Detección y alarma centralizada operativa; exceptúa locales < 100 m² techados.', hint: 'Función Encuentro' },
  { code: 'K17', block: 'INCENDIO', group: 'Encuentro', text: 'Extintores tipo K si hay freidoras, humos y vapores de grasa.', hint: 'Función Encuentro' },
  { code: 'K18', block: 'INCENDIO', group: 'Oficinas', text: 'Detección y alarma centralizada; exceptúa locales < 280 m² por piso y hasta 4 pisos, con pulsador.', hint: 'Función Oficinas' },
  { code: 'K19', block: 'INCENDIO', group: 'Oficinas', text: 'Edificaciones con conformidad de obra <= 5 años: detección, alarma, red húmeda, gabinetes y rociadores en oficinas de más de 5 niveles.', hint: 'Función Oficinas' },
  { code: 'K20', block: 'INCENDIO', group: 'Oficinas', text: 'Mismo bloque que K19: dos escaleras de evacuación a prueba de fuego y humo, operativas.', hint: 'Alternativa a K21' },
  { code: 'K21', block: 'INCENDIO', group: 'Oficinas', text: 'Alternativa a K20: una escalera a prueba de fuego y humo si, conjuntamente, altura <= 30 m, planta <= 650 m², <= 100 evacuantes por planta, detección y alarma y demás condiciones.', hint: 'Alternativa a K20' },
  { code: 'K22', block: 'INCENDIO', group: 'Salud', text: 'Detección y alarma centralizada operativa cuando existe; obligatoria en centros de 2 o más pisos.', hint: 'Función Salud' },
  { code: 'K23', block: 'INCENDIO', group: 'Salud', text: 'Escalera presurizada operativa y con constancia de mantenimiento cuando existe.', hint: 'Función Salud' },
  { code: 'K24', block: 'INCENDIO', group: 'Salud', text: 'Sistema de agua contra incendios operativo y con constancia cuando existe; obligatorio en centros de 3 o más niveles.', hint: 'Función Salud' },
  { code: 'K25', block: 'INCENDIO', group: 'Hospedaje', text: 'Extintores tipo K si hay freidoras, humos y vapores de grasa.', hint: 'Función Hospedaje' },
  { code: 'K26', block: 'INCENDIO', group: 'Hospedaje', text: 'Detección y alarma centralizada operativa.', hint: 'Función Hospedaje' },

  // b) Riesgo de colapso (K27–K38)
  { code: 'K27', block: 'COLAPSO', group: 'Cimentación', text: 'No expuesta ni inestable por filtraciones, erosión, socavamiento u otras causas.' },
  { code: 'K28', block: 'COLAPSO', group: 'Concreto', text: 'Sin fisuras, grietas, rajaduras, deflexiones, pandeos, inclinaciones, acero expuesto o deterioro por humedad que comprometan la estructura.' },
  { code: 'K29', block: 'COLAPSO', group: 'Concreto', text: 'Losas y vigas sin daños por sobrecargas de tanques, equipos, antenas, publicidad u otros elementos.' },
  { code: 'K30', block: 'COLAPSO', group: 'Concreto', text: 'Muros de contención sin daños, deformaciones, inclinaciones, acero expuesto o deterioro por humedad.' },
  { code: 'K31', block: 'COLAPSO', group: 'Albañilería', text: 'Con elementos de confinamiento, amarre o arriostramiento correspondientes.' },
  { code: 'K32', block: 'COLAPSO', group: 'Albañilería', text: 'Muros sin humedad, rajaduras, grietas, inclinaciones u otros daños.' },
  { code: 'K33', block: 'COLAPSO', group: 'Adobe', text: 'Sin daños ni humedad; no usado como contención; sin construcciones de concreto o albañilería encima; protegido de lluvia donde corresponda.' },
  { code: 'K34', block: 'COLAPSO', group: 'Madera o bambú', text: 'Sin rajaduras, deformaciones, apolillamiento ni deterioro por humedad.' },
  { code: 'K35', block: 'COLAPSO', group: 'Madera o bambú', text: 'Elementos sin daños por cargas mayores a su capacidad.' },
  { code: 'K36', block: 'COLAPSO', group: 'Madera o bambú', text: 'Alejada o aislada de fuentes de calor, o protegida con material incombustible o tratamiento correspondiente.' },
  { code: 'K37', block: 'COLAPSO', group: 'Acero', text: 'Sin deformaciones excesivas; apoyos, uniones, pernos, soldaduras y anclajes seguros.' },
  { code: 'K38', block: 'COLAPSO', group: 'Acero', text: 'Sin óxido o corrosión y protegido frente a ellos.' },

  // c) Otros riesgos (K39–K51)
  { code: 'K39', block: 'OTROS_RIESGOS', group: 'Puesta a tierra', text: 'Tablero metálico conectado a tierra.' },
  { code: 'K40', block: 'OTROS_RIESGOS', group: 'Eléctrico', text: 'Tablero con placa de protección o mandil.' },
  { code: 'K41', block: 'OTROS_RIESGOS', group: 'Eléctrico', text: 'Circuitos con protección diferencial.' },
  { code: 'K42', block: 'OTROS_RIESGOS', group: 'Puesta a tierra', text: 'Carcasas de motores, grupos electrógenos y aire acondicionado conectadas a tierra.' },
  { code: 'K43', block: 'OTROS_RIESGOS', group: 'Puesta a tierra', text: 'Estructuras metálicas accesibles con equipamiento eléctrico conectadas a tierra.' },
  { code: 'K44', block: 'OTROS_RIESGOS', group: 'Estructural', text: 'Rampas con pendiente <= 12%, piso antideslizante y barandas, según el ítem del formulario.' },
  { code: 'K45', block: 'OTROS_RIESGOS', group: 'Estructural', text: 'Aberturas y zonas elevadas a más de 1 m con protección al vacío de al menos 1 m, según el ítem del formulario.' },
  { code: 'K46', block: 'OTROS_RIESGOS', group: 'Estructural', text: 'Soportes de antenas y paneles estables, anclados y sin deterioro que comprometa su estabilidad.' },
  { code: 'K47', block: 'OTROS_RIESGOS', group: 'Estructural', text: 'Racks fijos, estables y conservados.' },
  { code: 'K48', block: 'OTROS_RIESGOS', group: 'Estructural', text: 'Soportes de aire acondicionado y otros equipos firmes, conservados y con equipos asegurados.' },
  { code: 'K49', block: 'OTROS_RIESGOS', group: 'Otros', text: 'Extracción de monóxido de carbono en sótanos operativa y con constancia cuando existe.' },
  { code: 'K50', block: 'OTROS_RIESGOS', group: 'Otros', text: 'Juegos infantiles estables, seguros, bien instalados y conservados.' },
  { code: 'K51', block: 'OTROS_RIESGOS', group: 'Otros', text: 'Vidrios expuestos a impacto o rotura de seguridad, o con lámina o sistema de protección correspondiente.' },

  // d) Observaciones menores no relevantes en términos de riesgo (K52–K67)
  { code: 'K52', block: 'OBSERVACIONES_MENORES', group: 'Evacuación', text: 'Medios de evacuación libres de obstáculos.' },
  { code: 'K53', block: 'OBSERVACIONES_MENORES', group: 'Evacuación', text: 'Señalización de salida, zona segura, riesgo eléctrico, extintores y demás aplicable.' },
  { code: 'K54', block: 'OBSERVACIONES_MENORES', group: 'Evacuación', text: 'Luces de emergencia operativas.' },
  { code: 'K55', block: 'OBSERVACIONES_MENORES', group: 'Evacuación', text: 'Puertas de evacuación abren en sentido de salida o permanecen abiertas durante la atención sin impedir la circulación.' },
  { code: 'K56', block: 'OBSERVACIONES_MENORES', group: 'Extintores', text: 'Operativos y suficientes para el riesgo.' },
  { code: 'K57', block: 'OBSERVACIONES_MENORES', group: 'Extintores', text: 'Con tarjeta actualizada, numerados, accesibles, a altura <= 1.50 m y con constancia de operatividad y mantenimiento.' },
  { code: 'K58', block: 'OBSERVACIONES_MENORES', group: 'Extintores', text: 'A la intemperie, protegidos con gabinete o cobertor.' },
  { code: 'K59', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Espacios no usados cerrados con tapas.' },
  { code: 'K60', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Certificado anual de medición de puesta a tierra suscrito por profesional colegiado y habilitado, con valor <= 25 ohmios según el formulario.' },
  { code: 'K61', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Equipos que lo requieren con enchufes con espiga de tierra y tomacorrientes conectados a tierra.' },
  { code: 'K62', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Conductores protegidos por tubos o canaletas de PVC.' },
  { code: 'K63', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Cajas de paso con tapa.' },
  { code: 'K64', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Tableros identificados.' },
  { code: 'K65', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Directorio de circuitos visible y claro.' },
  { code: 'K66', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Espacio libre de al menos 1 m frente a tableros.' },
  { code: 'K67', block: 'OBSERVACIONES_MENORES', group: 'Tableros', text: 'Iluminación general y de emergencia en la ubicación de tableros.' },
] as const;

const ITEM_MAP = new Map<string, CatalogItemDefinition>(
  INSPECTION_67_CATALOG.map((item) => [item.code, item]),
);

export function getCatalogItemMeta(code: string): CatalogItemDefinition | undefined {
  return ITEM_MAP.get(code);
}

function mapCatalogDefinitionToCategory(def: CatalogItemDefinition): string {
  switch (def.block) {
    case 'INCENDIO':
      if (def.group === 'Evacuación') return 'EVACUACION_SENALIZACION';
      if (def.group === 'Eléctrico') return 'INSTALACIONES_ELECTRICAS';
      return 'PROTECCION_INCENDIOS';
    case 'COLAPSO':
      return 'ESTRUCTURAS_COLAPSO';
    case 'OTROS_RIESGOS':
      if (def.group === 'Puesta a tierra' || def.group === 'Eléctrico') {
        return 'RIESGO_ELECTROCUCION';
      }
      return 'CAIDAS_SOPORTES_VIDRIOS';
    case 'OBSERVACIONES_MENORES':
      if (def.group === 'Evacuación') return 'EVACUACION_SENALIZACION';
      if (def.group === 'Extintores') return 'PROTECCION_INCENDIOS';
      return 'INSTALACIONES_ELECTRICAS';
  }
}

export function mapCatalogItemsToReviewCategories(
  items: readonly InspectionCatalogItemAnswer[],
): string[] {
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const item of items) {
    if (item.status !== 'NO_CUMPLE') continue;
    const def = ITEM_MAP.get(item.code);
    if (!def) continue;
    const category = mapCatalogDefinitionToCategory(def);
    if (!seen.has(category)) {
      seen.add(category);
      categories.push(category);
    }
  }
  return categories;
}
