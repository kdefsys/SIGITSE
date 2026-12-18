import { ConflictException } from '@nestjs/common';
import { RequestStatus } from '@prisma/client';

/** Transiciones válidas de estado para una solicitud ITSE según el flujo legal. */
export const ALLOWED_STATUS_TRANSITIONS: Readonly<
  Record<RequestStatus, readonly RequestStatus[]>
> = {
  [RequestStatus.BORRADOR]: [RequestStatus.POR_CLASIFICAR],
  [RequestStatus.POR_CLASIFICAR]: [
    RequestStatus.PENDIENTE_PAGO,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.PENDIENTE_PAGO]: [RequestStatus.PENDIENTE],
  [RequestStatus.PENDIENTE]: [
    RequestStatus.SUBSANACION_DOCUMENTAL,
    RequestStatus.EN_REVISION,
    RequestStatus.OBSERVADO,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.SUBSANACION_DOCUMENTAL]: [
    RequestStatus.DOCUMENTOS_SUBSANADOS,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.DOCUMENTOS_SUBSANADOS]: [
    RequestStatus.PENDIENTE,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.EN_REVISION]: [
    RequestStatus.APROBADO,
    RequestStatus.OBSERVADO,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.OBSERVADO]: [
    RequestStatus.LEVANTAMIENTO_PRESENTADO,
    RequestStatus.PENDIENTE,
    RequestStatus.EN_REVISION,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.LEVANTAMIENTO_PRESENTADO]: [
    RequestStatus.EN_VERIFICACION,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.EN_VERIFICACION]: [
    RequestStatus.EN_REVISION,
    RequestStatus.RECHAZADO,
  ],
  [RequestStatus.APROBADO]: [],
  [RequestStatus.RECHAZADO]: [],
};

const TERMINAL_STATUSES: ReadonlySet<RequestStatus> = new Set([
  RequestStatus.APROBADO,
  RequestStatus.RECHAZADO,
]);

const REVIEWABLE_STATUSES: ReadonlySet<RequestStatus> = new Set([
  RequestStatus.PENDIENTE,
  RequestStatus.EN_REVISION,
  RequestStatus.OBSERVADO,
]);

const ASSIGNABLE_STATUSES: ReadonlySet<RequestStatus> = new Set([
  RequestStatus.PENDIENTE,
  RequestStatus.OBSERVADO,
]);

export function canTransitionStatus(
  from: RequestStatus,
  to: RequestStatus,
): boolean {
  return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
}

export function isTerminalStatus(status: RequestStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function isReviewableStatus(status: RequestStatus): boolean {
  return REVIEWABLE_STATUSES.has(status);
}

export function isAssignableStatus(status: RequestStatus): boolean {
  return ASSIGNABLE_STATUSES.has(status);
}

export function assertStatusTransition(
  from: RequestStatus,
  to: RequestStatus,
  message = `Transición de estado no permitida (${from} -> ${to}).`,
): void {
  if (!canTransitionStatus(from, to)) {
    throw new ConflictException(message);
  }
}
