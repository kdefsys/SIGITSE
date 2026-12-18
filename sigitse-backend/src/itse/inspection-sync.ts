import { RequestStatus } from '@prisma/client';

export type SyncPreconditionDecision =
  | { readonly kind: 'APPLY' }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'TERMINAL_FORBIDDEN' }
  | { readonly kind: 'CONFLICT'; readonly reason: string };

export function evaluateSyncPreconditions(input: {
  isCurrentInspector: boolean;
  hasHistoricalVisit: boolean;
  requestStatus: RequestStatus;
  inspectionRespondedAt: Date | null;
  activeVisitId: number | null;
  submittedVisitId?: number | null;
  baseRevision?: number | null;
  currentRevision: number;
}): SyncPreconditionDecision {
  if (!input.isCurrentInspector && !input.hasHistoricalVisit) {
    return { kind: 'NOT_FOUND' };
  }

  if (
    input.requestStatus === RequestStatus.APROBADO ||
    input.requestStatus === RequestStatus.RECHAZADO
  ) {
    return { kind: 'TERMINAL_FORBIDDEN' };
  }

  if (!input.isCurrentInspector && input.hasHistoricalVisit) {
    return {
      kind: 'CONFLICT',
      reason:
        'La visita fue reasignada a otro inspector; tu envío quedó resguardado en cuarentena sin alterar el expediente vigente.',
    };
  }

  if (input.inspectionRespondedAt) {
    return {
      kind: 'CONFLICT',
      reason:
        'La inspección ya fue finalizada en el servidor; tu envío quedó resguardado en cuarentena.',
    };
  }

  if (
    input.submittedVisitId !== undefined &&
    input.submittedVisitId !== null &&
    input.submittedVisitId !== input.activeVisitId
  ) {
    return {
      kind: 'CONFLICT',
      reason:
        'La visita descargada cambió de estado o fue reemplazada; tu envío quedó en cuarentena.',
    };
  }

  if (
    input.baseRevision !== undefined &&
    input.baseRevision !== null &&
    input.baseRevision < input.currentRevision
  ) {
    return {
      kind: 'CONFLICT',
      reason:
        'Existen cambios más recientes en el servidor; tu envío quedó en cuarentena para evitar sobrescritura silenciosa.',
    };
  }

  return { kind: 'APPLY' };
}
