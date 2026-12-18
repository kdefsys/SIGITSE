import {
  RequestStatus,
  type InspectionVisit,
  type ItseRequest,
  type RiskLevel,
  type VisitSuspensionCause,
} from '../types';

export const SUSPENSION_CAUSE_LABELS: Record<VisitSuspensionCause, string> = {
  AUSENCIA_ADMINISTRADO: 'Ausencia del administrado o persona designada',
  COMPLEJIDAD_ESTABLECIMIENTO: 'Complejidad del establecimiento',
  IMPEDIMENTO_VERIFICACION: 'Impedimento de acceso o verificación',
  CASO_FORTUITO_FUERZA_MAYOR: 'Caso fortuito o fuerza mayor',
};

export const STATUS_LABELS: Record<RequestStatus, string> = {
  [RequestStatus.BORRADOR]: 'Borrador',
  [RequestStatus.POR_CLASIFICAR]: 'Por clasificar',
  [RequestStatus.PENDIENTE_PAGO]: 'Pendiente de pago',
  [RequestStatus.PENDIENTE]: 'Presentada',
  [RequestStatus.SUBSANACION_DOCUMENTAL]: 'Subsanación documental',
  [RequestStatus.DOCUMENTOS_SUBSANADOS]: 'Documentos subsanados',
  [RequestStatus.EN_REVISION]: 'En inspección',
  [RequestStatus.OBSERVADO]: 'Observado',
  [RequestStatus.LEVANTAMIENTO_PRESENTADO]: 'Levantamiento presentado',
  [RequestStatus.EN_VERIFICACION]: 'En verificación',
  [RequestStatus.APROBADO]: 'Aprobado',
  [RequestStatus.RECHAZADO]: 'Rechazado',
};

export const RISK_LABELS: Record<RiskLevel, string> = {
  BAJO: 'Riesgo Bajo',
  MEDIO: 'Riesgo Medio',
  ALTO: 'Riesgo Alto',
  MUY_ALTO: 'Riesgo Muy Alto',
};

export const PROCEDURE_SHORT_CODE: Record<'SIG_ITSE_B' | 'SIG_ITSE_M', string> = {
  SIG_ITSE_B: 'SIG-ITSE-B · S/ 104.70',
  SIG_ITSE_M: 'SIG-ITSE-M · S/ 125.30',
};

export const WORKFLOW_STEP_LABELS = [
  'Borrador',
  'Clasificación',
  'Pago y Anexo 4',
  'Inspección',
  'Dictamen',
] as const;

export type WorkflowActor = 'ADMINISTRADO' | 'MUNICIPALIDAD' | 'FINALIZADO';

export interface WorkflowProgress {
  step: 1 | 2 | 3 | 4 | 5;
  actor: WorkflowActor;
  actionRequired: boolean;
  tone: 'neutral' | 'action' | 'wait' | 'warn' | 'success' | 'danger';
  headline: string;
  guidance: string;
}

const ACTIVE_DEADLINE_STATUSES = new Set<string>([
  RequestStatus.PENDIENTE,
  RequestStatus.SUBSANACION_DOCUMENTAL,
  RequestStatus.DOCUMENTOS_SUBSANADOS,
  RequestStatus.EN_REVISION,
  RequestStatus.OBSERVADO,
  RequestStatus.LEVANTAMIENTO_PRESENTADO,
  RequestStatus.EN_VERIFICACION,
]);

/**
 * Validación de correo en tiempo lineal O(n), sin expresiones regulares con backtracking.
 */
export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (!email || email.length > 254) return false;
  if (/\s/.test(email)) return false;

  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) return false;

  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (!local || !domain || domain.length > 253) return false;

  const dotIndex = domain.indexOf('.');
  if (dotIndex <= 0 || domain.endsWith('.')) return false;

  const labels = domain.split('.');
  return labels.every((label) => label.length > 0);
}

export function limaTodayIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function formatShortDate(value: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${value.slice(0, 10)}T00:00:00.000Z`));
}

export function isRequestOverdue(
  request: Pick<ItseRequest, 'status' | 'dueAt'>,
  todayIso: string = limaTodayIso(),
): boolean {
  if (!request.dueAt) return false;
  if (!ACTIVE_DEADLINE_STATUSES.has(request.status)) return false;
  return todayIso > request.dueAt.slice(0, 10);
}

export function isDocumentRequirementOverdue(
  request: Pick<ItseRequest, 'documentRequirement'>,
  todayIso: string = limaTodayIso(),
): boolean {
  const req = request.documentRequirement;
  if (!req || req.status !== 'ABIERTO' || !req.dueAt) return false;
  return todayIso > req.dueAt.slice(0, 10);
}

export function isLiftingOverdue(
  request: Pick<ItseRequest, 'observationLifting'>,
  todayIso: string = limaTodayIso(),
): boolean {
  const lifting = request.observationLifting;
  if (!lifting || !lifting.dueAt) return false;
  if (lifting.isLate) return true;
  if (lifting.status !== 'PENDIENTE' || lifting.respondedAt) return false;
  return todayIso > lifting.dueAt.slice(0, 10);
}

export function isLiftingVerificationPendingVisit(
  request: Pick<ItseRequest, 'status' | 'observationLifting' | 'activeVisit'>,
): boolean {
  if (request.status !== RequestStatus.EN_VERIFICACION) return false;
  if (request.observationLifting?.verificationMode !== 'PRESENCIAL') return false;
  const visit = request.activeVisit;
  return !(
    visit?.visitType === 'VERIFICACION_LEVANTAMIENTO' &&
    (visit.status === 'PROGRAMADA' || visit.status === 'INICIADA')
  );
}

export function getPendingSuspendedVisit(
  request: Pick<
    ItseRequest,
    'status' | 'inspectionRespondedAt' | 'observationLifting' | 'activeVisit' | 'visits'
  >,
): InspectionVisit | null {
  if (request.activeVisit) return null;
  const inSuspendedCapableStatus =
    (request.status === RequestStatus.EN_REVISION && !request.inspectionRespondedAt) ||
    (request.status === RequestStatus.EN_VERIFICACION &&
      request.observationLifting?.verificationMode === 'PRESENCIAL');
  if (!inSuspendedCapableStatus) return null;

  const visits = request.visits ?? [];
  const latestVisit = visits[0] ?? null;
  if (latestVisit?.status === 'SUSPENDIDA') {
    return latestVisit;
  }
  return null;
}

function hasFreshPostLiftingReport(
  request: Pick<ItseRequest, 'latestTechnicalReport' | 'observationLifting'>,
): boolean {
  if (!request.latestTechnicalReport) return false;
  const resolvedAt = request.observationLifting?.resolvedAt;
  if (!resolvedAt) return true;
  return request.latestTechnicalReport.generatedAt >= resolvedAt;
}

export function getWorkflowProgress(status: RequestStatus): WorkflowProgress {
  switch (status) {
    case RequestStatus.BORRADOR:
      return {
        step: 1,
        actor: 'ADMINISTRADO',
        actionRequired: true,
        tone: 'action',
        headline: 'Tu turno · Completa y envía el borrador',
        guidance: 'Envía los datos del local y la declaración del Anexo 2 para clasificación municipal.',
      };
    case RequestStatus.POR_CLASIFICAR:
      return {
        step: 2,
        actor: 'MUNICIPALIDAD',
        actionRequired: false,
        tone: 'wait',
        headline: 'En trámite municipal · Clasificación de riesgo',
        guidance: 'El funcionario está evaluando el Anexo 2 según la Matriz de Riesgos (Anexo 3).',
      };
    case RequestStatus.PENDIENTE_PAGO:
      return {
        step: 3,
        actor: 'ADMINISTRADO',
        actionRequired: true,
        tone: 'action',
        headline: 'Tu turno · Paga la tasa y adjunta Anexo 4',
        guidance: 'Simula el pago de la tasa asignada, adjunta la Declaración Jurada firmada y presenta formalmente.',
      };
    case RequestStatus.PENDIENTE:
      return {
        step: 4,
        actor: 'MUNICIPALIDAD',
        actionRequired: false,
        tone: 'wait',
        headline: 'En trámite municipal · Por revisar o asignar inspector',
        guidance: 'Tu solicitud fue presentada formalmente. La municipalidad verificará documentos o asignará un inspector.',
      };
    case RequestStatus.SUBSANACION_DOCUMENTAL:
      return {
        step: 4,
        actor: 'ADMINISTRADO',
        actionRequired: true,
        tone: 'warn',
        headline: 'Tu turno · Subsanación documental requerida (2 días hábiles)',
        guidance: 'La municipalidad observó requisitos documentales. Responde y adjunta las correcciones sin eliminar archivos previos.',
      };
    case RequestStatus.DOCUMENTOS_SUBSANADOS:
      return {
        step: 4,
        actor: 'MUNICIPALIDAD',
        actionRequired: false,
        tone: 'wait',
        headline: 'En trámite municipal · Subsanación documental en revisión',
        guidance: 'Tus descargos documentales fueron recibidos. El funcionario evaluará si se acepta cada observación.',
      };
    case RequestStatus.EN_REVISION:
      return {
        step: 4,
        actor: 'MUNICIPALIDAD',
        actionRequired: false,
        tone: 'wait',
        headline: 'En trámite municipal · Inspección y dictamen',
        guidance: 'El inspector técnico está evaluando las condiciones de seguridad del establecimiento.',
      };
    case RequestStatus.OBSERVADO:
      return {
        step: 4,
        actor: 'ADMINISTRADO',
        actionRequired: true,
        tone: 'warn',
        headline: 'Tu turno · Subsanar observaciones',
        guidance: 'Revisa los incumplimientos detectados, corrígelos y envía el descargo de subsanación.',
      };
    case RequestStatus.LEVANTAMIENTO_PRESENTADO:
      return {
        step: 4,
        actor: 'MUNICIPALIDAD',
        actionRequired: false,
        tone: 'wait',
        headline: 'En trámite municipal · Levantamiento presentado',
        guidance:
          'Tu descargo fue recibido. El inspector definirá si la verificación será documental o mediante visita presencial.',
      };
    case RequestStatus.EN_VERIFICACION:
      return {
        step: 4,
        actor: 'MUNICIPALIDAD',
        actionRequired: false,
        tone: 'wait',
        headline: 'En trámite municipal · Verificación de levantamiento',
        guidance:
          'La municipalidad está comprobando la corrección de las observaciones antes de emitir el informe técnico y dictamen.',
      };
    case RequestStatus.APROBADO:
      return {
        step: 5,
        actor: 'FINALIZADO',
        actionRequired: false,
        tone: 'success',
        headline: 'Trámite aprobado · Certificado ITSE emitido',
        guidance: 'El expediente concluyó favorablemente dentro del procedimiento de ITSE posterior.',
      };
    case RequestStatus.RECHAZADO:
      return {
        step: 5,
        actor: 'FINALIZADO',
        actionRequired: false,
        tone: 'danger',
        headline: 'Expediente concluido / no procedente',
        guidance: 'Revisa el sustento en el detalle del expediente para conocer el motivo del cierre.',
      };
  }
}

export type OperatorFilterKey =
  | 'ALL'
  | 'POR_CLASIFICAR'
  | 'POR_ASIGNAR'
  | 'DOC_REVIEW'
  | 'LISTOS_DICTAMEN'
  | 'OBSERVADOS'
  | 'VENCIDOS';

export type OperatorFilterCounts = Record<OperatorFilterKey, number>;

function matchesOperatorFilter(
  request: ItseRequest,
  filter: OperatorFilterKey,
  todayIso: string,
): boolean {
  switch (filter) {
    case 'ALL':
      return true;
    case 'POR_CLASIFICAR':
      return request.status === RequestStatus.POR_CLASIFICAR;
    case 'POR_ASIGNAR':
      return request.status === RequestStatus.PENDIENTE;
    case 'DOC_REVIEW':
      return (
        request.status === RequestStatus.SUBSANACION_DOCUMENTAL ||
        request.status === RequestStatus.DOCUMENTOS_SUBSANADOS
      );
    case 'LISTOS_DICTAMEN':
      return (
        request.status === RequestStatus.EN_REVISION &&
        hasFreshPostLiftingReport(request)
      );
    case 'OBSERVADOS':
      return (
        request.status === RequestStatus.OBSERVADO ||
        request.status === RequestStatus.LEVANTAMIENTO_PRESENTADO ||
        request.status === RequestStatus.EN_VERIFICACION
      );
    case 'VENCIDOS':
      return (
        isRequestOverdue(request, todayIso) ||
        isLiftingOverdue(request, todayIso)
      );
  }
}

export function computeOperatorFilterCounts(
  requests: readonly ItseRequest[],
  todayIso: string = limaTodayIso(),
): OperatorFilterCounts {
  const list = Array.isArray(requests) ? requests : [];
  const counts: OperatorFilterCounts = {
    ALL: list.length,
    POR_CLASIFICAR: 0,
    POR_ASIGNAR: 0,
    DOC_REVIEW: 0,
    LISTOS_DICTAMEN: 0,
    OBSERVADOS: 0,
    VENCIDOS: 0,
  };

  for (const request of list) {
    if (request.status === RequestStatus.POR_CLASIFICAR) counts.POR_CLASIFICAR += 1;
    if (request.status === RequestStatus.PENDIENTE) counts.POR_ASIGNAR += 1;
    if (
      request.status === RequestStatus.SUBSANACION_DOCUMENTAL ||
      request.status === RequestStatus.DOCUMENTOS_SUBSANADOS
    ) {
      counts.DOC_REVIEW += 1;
    }
    if (
      request.status === RequestStatus.EN_REVISION &&
      hasFreshPostLiftingReport(request)
    ) {
      counts.LISTOS_DICTAMEN += 1;
    }
    if (
      request.status === RequestStatus.OBSERVADO ||
      request.status === RequestStatus.LEVANTAMIENTO_PRESENTADO ||
      request.status === RequestStatus.EN_VERIFICACION
    ) {
      counts.OBSERVADOS += 1;
    }
    if (
      isRequestOverdue(request, todayIso) ||
      isLiftingOverdue(request, todayIso)
    ) {
      counts.VENCIDOS += 1;
    }
  }

  return counts;
}

function matchesSearchQuery(request: ItseRequest, query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return true;

  const idQuery = normalizedQuery.startsWith('#')
    ? normalizedQuery.slice(1)
    : normalizedQuery;

  const haystacks = [
    String(request.id),
    `#${request.id}`,
    request.expedienteNumber ?? '',
    request.title,
    request.establishmentBusinessName ?? '',
    request.applicantName ?? '',
    request.user?.name ?? '',
    request.establishmentRuc ?? '',
    request.inspector?.name ?? '',
  ];

  return haystacks.some((value) => {
    const lower = value.toLowerCase();
    return lower.includes(normalizedQuery) || (idQuery.length > 0 && lower === idQuery);
  });
}

function compareByDeadlineAndId(a: ItseRequest, b: ItseRequest): number {
  const aDue = a.dueAt ? a.dueAt.slice(0, 10) : '9999-12-31';
  const bDue = b.dueAt ? b.dueAt.slice(0, 10) : '9999-12-31';
  if (aDue !== bDue) return aDue.localeCompare(bDue);
  return b.id - a.id;
}

function getOperatorPriorityRank(request: ItseRequest, todayIso: string): number {
  if (
    isRequestOverdue(request, todayIso) ||
    isLiftingOverdue(request, todayIso) ||
    (request.status === RequestStatus.SUBSANACION_DOCUMENTAL &&
      isDocumentRequirementOverdue(request, todayIso))
  ) {
    return 0;
  }
  if (
    request.status === RequestStatus.POR_CLASIFICAR ||
    request.status === RequestStatus.DOCUMENTOS_SUBSANADOS ||
    request.status === RequestStatus.PENDIENTE ||
    isLiftingVerificationPendingVisit(request) ||
    Boolean(getPendingSuspendedVisit(request)) ||
    (request.status === RequestStatus.EN_REVISION &&
      hasFreshPostLiftingReport(request))
  ) {
    return 1;
  }
  if (request.status === RequestStatus.EN_REVISION) {
    return 2;
  }
  if (
    request.status === RequestStatus.APROBADO ||
    request.status === RequestStatus.RECHAZADO
  ) {
    return 4;
  }
  return 3;
}

export function filterOperatorRequests(
  requests: readonly ItseRequest[],
  filter: OperatorFilterKey,
  query: string,
  todayIso: string = limaTodayIso(),
): ItseRequest[] {
  const list = Array.isArray(requests) ? requests : [];
  return list
    .filter(
      (request) =>
        matchesOperatorFilter(request, filter, todayIso) &&
        matchesSearchQuery(request, query),
    )
    .sort((a, b) => {
      const rankDiff =
        getOperatorPriorityRank(a, todayIso) - getOperatorPriorityRank(b, todayIso);
      if (rankDiff !== 0) return rankDiff;
      return compareByDeadlineAndId(a, b);
    });
}

export type InspectorFilterKey =
  | 'ALL'
  | 'VERIFICAR_LEVANTAMIENTO'
  | 'POR_INSPECCIONAR'
  | 'INFORME_PENDIENTE'
  | 'CON_INFORME';

export type InspectorFilterCounts = Record<InspectorFilterKey, number>;

export type InspectorStageKey =
  | 'VERIFICAR_LEVANTAMIENTO'
  | 'POR_INSPECCIONAR'
  | 'INFORME_PENDIENTE'
  | 'CON_INFORME'
  | 'OTRO';

export interface InspectorStageInfo {
  stage: InspectorStageKey;
  badgeLabel: string;
  badgeTone: 'info' | 'warning' | 'success' | 'neutral' | 'danger';
  detailText: string | null;
}

export function getInspectorStage(request: ItseRequest): InspectorStageInfo {
  if (request.status === RequestStatus.LEVANTAMIENTO_PRESENTADO) {
    return {
      stage: 'VERIFICAR_LEVANTAMIENTO',
      badgeLabel: 'Verificar levantamiento',
      badgeTone: 'warning',
      detailText: 'Descargos recibidos · Elegir modalidad',
    };
  }

  if (request.status === RequestStatus.EN_VERIFICACION) {
    if (isLiftingVerificationPendingVisit(request)) {
      return {
        stage: 'VERIFICAR_LEVANTAMIENTO',
        badgeLabel: 'Visita de verificación pendiente',
        badgeTone: 'info',
        detailText: 'Verificación presencial · Esperando programación',
      };
    }

    const modeLabel =
      request.observationLifting?.verificationMode === 'PRESENCIAL'
        ? 'Verificación presencial'
        : 'Verificación documental';

    return {
      stage: 'VERIFICAR_LEVANTAMIENTO',
      badgeLabel: 'En verificación',
      badgeTone: 'warning',
      detailText: modeLabel,
    };
  }

  if (request.status === RequestStatus.EN_REVISION && !request.inspectionRespondedAt) {
    const pendingSuspended = getPendingSuspendedVisit(request);
    if (pendingSuspended) {
      return {
        stage: 'OTRO',
        badgeLabel: 'Visita suspendida',
        badgeTone: 'warning',
        detailText: pendingSuspended.suspensionRequiresClosure
          ? 'Reincidencia Art. 12 · Pendiente de cierre municipal'
          : 'Esperando programación de continuación',
      };
    }

    const draftCount = request.inspectionCatalog?.items?.length ?? 0;
    let detailText: string | null = null;
    if (draftCount > 0) {
      detailText = `Borrador ${draftCount}/67`;
    } else if (request.activeVisit?.status === 'INICIADA') {
      detailText = 'Visita en curso';
    }
    return {
      stage: 'POR_INSPECCIONAR',
      badgeLabel: 'Pendiente de acta',
      badgeTone: 'info',
      detailText,
    };
  }

  if (
    request.status === RequestStatus.EN_REVISION &&
    Boolean(request.inspectionRespondedAt) &&
    !hasFreshPostLiftingReport(request)
  ) {
    let detailText =
      request.inspectionResult === 'CONFORME'
        ? 'Acta: Conforme'
        : 'Acta: Con observaciones';
    if (request.observationLifting?.status === 'RESUELTO_CONFORME') {
      detailText = 'Verificación: Conforme · Emitir informe';
    } else if (
      request.observationLifting?.status === 'RESUELTO_CON_OBSERVACIONES'
    ) {
      detailText = 'Verificación: Con observaciones · Emitir informe';
    }
    return {
      stage: 'INFORME_PENDIENTE',
      badgeLabel: 'Informe pendiente',
      badgeTone: 'warning',
      detailText,
    };
  }

  if (
    request.status === RequestStatus.EN_REVISION &&
    hasFreshPostLiftingReport(request)
  ) {
    const actaText =
      request.inspectionResult === 'CONFORME'
        ? 'Acta: Conforme'
        : 'Acta: Con observaciones';
    return {
      stage: 'CON_INFORME',
      badgeLabel: `Informe v${request.latestTechnicalReport!.version}`,
      badgeTone: 'info',
      detailText: `${actaText} · En dictamen`,
    };
  }

  return {
    stage: 'OTRO',
    badgeLabel: STATUS_LABELS[request.status] ?? request.status,
    badgeTone: 'neutral',
    detailText: request.latestTechnicalReport
      ? `Informe v${request.latestTechnicalReport.version}`
      : null,
  };
}

function matchesInspectorFilter(
  request: ItseRequest,
  filter: InspectorFilterKey,
): boolean {
  const { stage } = getInspectorStage(request);
  switch (filter) {
    case 'ALL':
      return true;
    case 'VERIFICAR_LEVANTAMIENTO':
      return stage === 'VERIFICAR_LEVANTAMIENTO';
    case 'POR_INSPECCIONAR':
      return stage === 'POR_INSPECCIONAR';
    case 'INFORME_PENDIENTE':
      return stage === 'INFORME_PENDIENTE';
    case 'CON_INFORME':
      return hasFreshPostLiftingReport(request);
  }
}

export function computeInspectorFilterCounts(
  requests: readonly ItseRequest[],
): InspectorFilterCounts {
  const list = Array.isArray(requests) ? requests : [];
  const counts: InspectorFilterCounts = {
    ALL: list.length,
    VERIFICAR_LEVANTAMIENTO: 0,
    POR_INSPECCIONAR: 0,
    INFORME_PENDIENTE: 0,
    CON_INFORME: 0,
  };

  for (const request of list) {
    const { stage } = getInspectorStage(request);
    if (stage === 'VERIFICAR_LEVANTAMIENTO') counts.VERIFICAR_LEVANTAMIENTO += 1;
    if (stage === 'POR_INSPECCIONAR') counts.POR_INSPECCIONAR += 1;
    if (stage === 'INFORME_PENDIENTE') counts.INFORME_PENDIENTE += 1;
    if (hasFreshPostLiftingReport(request)) counts.CON_INFORME += 1;
  }

  return counts;
}

function getInspectorPriorityRank(request: ItseRequest, todayIso: string): number {
  const { stage } = getInspectorStage(request);
  const overdue = isRequestOverdue(request, todayIso);
  if (stage === 'VERIFICAR_LEVANTAMIENTO') return overdue ? 0 : 1;
  if (stage === 'POR_INSPECCIONAR') return overdue ? 2 : 3;
  if (stage === 'INFORME_PENDIENTE') return overdue ? 4 : 5;
  if (stage === 'CON_INFORME') return 6;
  return 7;
}

export function filterAndSortInspectorRequests(
  requests: readonly ItseRequest[],
  filter: InspectorFilterKey,
  query: string,
  todayIso: string = limaTodayIso(),
): ItseRequest[] {
  const list = Array.isArray(requests) ? requests : [];
  return list
    .filter(
      (request) =>
        matchesInspectorFilter(request, filter) &&
        matchesSearchQuery(request, query),
    )
    .sort((a, b) => {
      const rankDiff =
        getInspectorPriorityRank(a, todayIso) - getInspectorPriorityRank(b, todayIso);
      if (rankDiff !== 0) return rankDiff;
      return compareByDeadlineAndId(a, b);
    });
}
