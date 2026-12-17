import { BadRequestException } from '@nestjs/common';

export const INSPECTION_CATALOG_VERSION = 'CAT-ITSE-POST-2018' as const;

export type InspectionCatalogBlock =
  | 'INCENDIO'
  | 'COLAPSO'
  | 'OTROS_RIESGOS'
  | 'OBSERVACIONES_MENORES';

export type InspectionCatalogStatus = 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA';
export type ApplicantConformity = 'CONFORME' | 'DISCONFORME' | 'NO_PRESENTE';
export type DeliveryReceiptStatus = 'ENTREGADO' | 'IMPOSIBLE_ENTREGAR';

export interface CatalogItemDefinition {
  readonly code: string;
  readonly block: InspectionCatalogBlock;
  readonly group: string;
  readonly text: string;
  readonly hint?: string;
}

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

const ITEM_BY_CODE = new Map<string, CatalogItemDefinition>(
  INSPECTION_67_CATALOG.map((item) => [item.code, item]),
);

const VALID_STATUSES = new Set<string>(['CUMPLE', 'NO_CUMPLE', 'NO_APLICA']);
const VALID_CONFORMITIES = new Set<string>([
  'CONFORME',
  'DISCONFORME',
  'NO_PRESENTE',
]);
const VALID_DELIVERY_STATUSES = new Set<string>([
  'ENTREGADO',
  'IMPOSIBLE_ENTREGAR',
]);

export interface InspectionCatalogItemAnswer {
  code: string;
  status: InspectionCatalogStatus;
  detail: string | null;
  noPhotoReason: string | null;
}

export interface InspectionCatalogDraftPayload {
  catalogVersion: typeof INSPECTION_CATALOG_VERSION;
  preChecks: {
    riskMatchesEstablishment: boolean | null;
    establishmentImplemented: boolean | null;
  };
  items: InspectionCatalogItemAnswer[];
  outcome: {
    applicantConformity: ApplicantConformity | null;
    deliveryReceiptStatus: DeliveryReceiptStatus | null;
    deliveryReceiptNote: string | null;
    panelNoPhotoReason: string | null;
    compliesRelevantSafety: boolean | null;
    hasMinorObservations: boolean | null;
  };
}

export interface InspectionCatalogFinalPayload {
  catalogVersion: typeof INSPECTION_CATALOG_VERSION;
  preChecks: {
    riskMatchesEstablishment: boolean;
    establishmentImplemented: boolean;
  };
  items: InspectionCatalogItemAnswer[];
  outcome: {
    applicantConformity: ApplicantConformity;
    deliveryReceiptStatus: DeliveryReceiptStatus;
    deliveryReceiptNote: string | null;
    panelNoPhotoReason: string | null;
    compliesRelevantSafety: boolean;
    hasMinorObservations: boolean;
  };
}

export function isValidCatalogItemCode(code: string): boolean {
  return ITEM_BY_CODE.has(code);
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseRawItems(rawItems: unknown): InspectionCatalogItemAnswer[] {
  if (!Array.isArray(rawItems)) return [];
  const seen = new Set<string>();
  const parsed: InspectionCatalogItemAnswer[] = [];

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') {
      throw new BadRequestException('Formato inválido en los ítems de inspección.');
    }
    const row = entry as Record<string, unknown>;
    const code = typeof row.code === 'string' ? row.code.trim() : '';
    if (!ITEM_BY_CODE.has(code)) {
      throw new BadRequestException(`Código de verificación inválido: ${code || '(vacío)'}.`);
    }
    if (seen.has(code)) {
      throw new BadRequestException(`El ítem ${code} está duplicado en la inspección.`);
    }
    if (typeof row.status !== 'string' || !VALID_STATUSES.has(row.status)) {
      throw new BadRequestException(
        `El ítem ${code} debe indicar Cumple, No cumple o No aplica.`,
      );
    }
    seen.add(code);
    parsed.push({
      code,
      status: row.status as InspectionCatalogStatus,
      detail: normalizeOptionalString(row.detail),
      noPhotoReason: normalizeOptionalString(row.noPhotoReason),
    });
  }

  return parsed;
}

export function validateInspectionCatalogDraft(
  raw: unknown,
): InspectionCatalogDraftPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('Formato inválido de borrador de inspección.');
  }
  const obj = raw as Record<string, unknown>;
  const preChecksRaw =
    obj.preChecks && typeof obj.preChecks === 'object'
      ? (obj.preChecks as Record<string, unknown>)
      : {};
  const outcomeRaw =
    obj.outcome && typeof obj.outcome === 'object'
      ? (obj.outcome as Record<string, unknown>)
      : {};

  const items = parseRawItems(obj.items);

  return {
    catalogVersion: INSPECTION_CATALOG_VERSION,
    preChecks: {
      riskMatchesEstablishment:
        typeof preChecksRaw.riskMatchesEstablishment === 'boolean'
          ? preChecksRaw.riskMatchesEstablishment
          : null,
      establishmentImplemented:
        typeof preChecksRaw.establishmentImplemented === 'boolean'
          ? preChecksRaw.establishmentImplemented
          : null,
    },
    items,
    outcome: {
      applicantConformity:
        typeof outcomeRaw.applicantConformity === 'string' &&
        VALID_CONFORMITIES.has(outcomeRaw.applicantConformity)
          ? (outcomeRaw.applicantConformity as ApplicantConformity)
          : null,
      deliveryReceiptStatus:
        typeof outcomeRaw.deliveryReceiptStatus === 'string' &&
        VALID_DELIVERY_STATUSES.has(outcomeRaw.deliveryReceiptStatus)
          ? (outcomeRaw.deliveryReceiptStatus as DeliveryReceiptStatus)
          : null,
      deliveryReceiptNote: normalizeOptionalString(
        outcomeRaw.deliveryReceiptNote,
      ),
      panelNoPhotoReason: normalizeOptionalString(outcomeRaw.panelNoPhotoReason),
      compliesRelevantSafety: null,
      hasMinorObservations: null,
    },
  };
}

export function validateInspectionCatalogFinal(
  raw: unknown,
  result: 'CONFORME' | 'CON_OBSERVACIONES',
  linkedPhotoItemCodes: ReadonlySet<string>,
  totalPhotosCount: number,
): { payload: InspectionCatalogFinalPayload; summary: string } {
  const draft = validateInspectionCatalogDraft(raw);

  if (
    draft.preChecks.riskMatchesEstablishment === null ||
    draft.preChecks.establishmentImplemented === null
  ) {
    throw new BadRequestException(
      'Completa las dos comprobaciones previas antes de finalizar la visita.',
    );
  }

  if (draft.items.length !== INSPECTION_67_CATALOG.length) {
    throw new BadRequestException(
      `Debes responder las ${INSPECTION_67_CATALOG.length} verificaciones del catálogo ${INSPECTION_CATALOG_VERSION}.`,
    );
  }

  const byCode = new Map(draft.items.map((item) => [item.code, item]));
  const orderedItems = INSPECTION_67_CATALOG.map((def) => {
    const answer = byCode.get(def.code);
    if (!answer) {
      throw new BadRequestException(`Falta responder la verificación ${def.code}.`);
    }
    if (answer.status === 'NO_CUMPLE') {
      if (!answer.detail) {
        throw new BadRequestException(
          `Describe el hallazgo en ${def.code} (marcado como No cumple).`,
        );
      }
      if (!linkedPhotoItemCodes.has(def.code) && !answer.noPhotoReason) {
        throw new BadRequestException(
          `Adjunta una fotografía para ${def.code} o registra la imposibilidad justificada de toma fotográfica.`,
        );
      }
    }
    if (answer.status === 'NO_APLICA' && !answer.detail) {
      throw new BadRequestException(
        `Indica el motivo de no aplicación en ${def.code}.`,
      );
    }
    return answer;
  });

  if (totalPhotosCount === 0 && !draft.outcome.panelNoPhotoReason) {
    throw new BadRequestException(
      'Adjunta al menos una fotografía en el panel fotográfico o registra la imposibilidad justificada.',
    );
  }

  const nonConformingAll = orderedItems.filter(
    (item) => item.status === 'NO_CUMPLE',
  );
  if (result === 'CONFORME' && nonConformingAll.length > 0) {
    throw new BadRequestException(
      'No puedes registrar resultado Conforme si existen verificaciones marcadas como No cumple.',
    );
  }
  if (result === 'CON_OBSERVACIONES' && nonConformingAll.length === 0) {
    throw new BadRequestException(
      'Marca al menos una verificación como No cumple cuando el resultado sea Con observaciones.',
    );
  }

  if (!draft.outcome.applicantConformity) {
    throw new BadRequestException(
      'Registra la conformidad o disconformidad expresada por el administrado.',
    );
  }
  if (!draft.outcome.deliveryReceiptStatus) {
    throw new BadRequestException(
      'Registra la constancia de entrega o imposibilidad de entrega del acta.',
    );
  }
  if (
    draft.outcome.deliveryReceiptStatus === 'IMPOSIBLE_ENTREGAR' &&
    !draft.outcome.deliveryReceiptNote
  ) {
    throw new BadRequestException(
      'Indica el motivo de imposibilidad de obtener cargo de entrega.',
    );
  }

  const nonConformingRelevant = nonConformingAll.filter(
    (item) => ITEM_BY_CODE.get(item.code)?.block !== 'OBSERVACIONES_MENORES',
  );
  const nonConformingMinor = nonConformingAll.filter(
    (item) => ITEM_BY_CODE.get(item.code)?.block === 'OBSERVACIONES_MENORES',
  );

  const compliesRelevantSafety = nonConformingRelevant.length === 0;
  const hasMinorObservations = nonConformingMinor.length > 0;
  const compliantCount = orderedItems.filter(
    (item) => item.status === 'CUMPLE',
  ).length;
  const notApplicableCount = orderedItems.filter(
    (item) => item.status === 'NO_APLICA',
  ).length;

  const payload: InspectionCatalogFinalPayload = {
    catalogVersion: INSPECTION_CATALOG_VERSION,
    preChecks: {
      riskMatchesEstablishment: draft.preChecks.riskMatchesEstablishment,
      establishmentImplemented: draft.preChecks.establishmentImplemented,
    },
    items: orderedItems,
    outcome: {
      applicantConformity: draft.outcome.applicantConformity,
      deliveryReceiptStatus: draft.outcome.deliveryReceiptStatus,
      deliveryReceiptNote: draft.outcome.deliveryReceiptNote,
      panelNoPhotoReason: draft.outcome.panelNoPhotoReason,
      compliesRelevantSafety,
      hasMinorObservations,
    },
  };

  const summary =
    nonConformingAll.length === 0
      ? `${INSPECTION_CATALOG_VERSION}: ${compliantCount} cumple, ${notApplicableCount} no aplica, 0 incumplimientos; ${totalPhotosCount} foto(s).`
      : `${INSPECTION_CATALOG_VERSION}: ${compliantCount} cumple, ${nonConformingAll.length} no cumple (${nonConformingMinor.length} del bloque K52-K67), ${notApplicableCount} no aplica; ${totalPhotosCount} foto(s).`;

  return { payload, summary };
}
