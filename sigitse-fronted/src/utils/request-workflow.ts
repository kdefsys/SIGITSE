import { RequestStatus, type ItseRequest, type RiskLevel } from '../types';

export const STATUS_LABELS: Record<RequestStatus, string> = {
  [RequestStatus.BORRADOR]: 'Borrador',
  [RequestStatus.POR_CLASIFICAR]: 'Por clasificar',
  [RequestStatus.PENDIENTE_PAGO]: 'Pendiente de pago',
  [RequestStatus.PENDIENTE]: 'Presentada',
  [RequestStatus.SUBSANACION_DOCUMENTAL]: 'Subsanación documental',
  [RequestStatus.DOCUMENTOS_SUBSANADOS]: 'Documentos subsanados',
  [RequestStatus.EN_REVISION]: 'En inspección',
  [RequestStatus.OBSERVADO]: 'Observado',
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
        Boolean(request.inspectionRespondedAt)
      );
    case 'OBSERVADOS':
      return request.status === RequestStatus.OBSERVADO;
    case 'VENCIDOS':
      return isRequestOverdue(request, todayIso);
  }
}

export function computeOperatorFilterCounts(
  requests: readonly ItseRequest[],
  todayIso: string = limaTodayIso(),
): OperatorFilterCounts {
  const counts: OperatorFilterCounts = {
    ALL: requests.length,
    POR_CLASIFICAR: 0,
    POR_ASIGNAR: 0,
    DOC_REVIEW: 0,
    LISTOS_DICTAMEN: 0,
    OBSERVADOS: 0,
    VENCIDOS: 0,
  };

  for (const request of requests) {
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
      request.inspectionRespondedAt
    ) {
      counts.LISTOS_DICTAMEN += 1;
    }
    if (request.status === RequestStatus.OBSERVADO) counts.OBSERVADOS += 1;
    if (isRequestOverdue(request, todayIso)) counts.VENCIDOS += 1;
  }

  return counts;
}

export function filterOperatorRequests(
  requests: readonly ItseRequest[],
  filter: OperatorFilterKey,
  query: string,
  todayIso: string = limaTodayIso(),
): ItseRequest[] {
  const normalizedQuery = query.trim().toLowerCase();
  const idQuery = normalizedQuery.startsWith('#')
    ? normalizedQuery.slice(1)
    : normalizedQuery;

  return requests.filter((request) => {
    if (!matchesOperatorFilter(request, filter, todayIso)) return false;
    if (!normalizedQuery) return true;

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
  });
}
