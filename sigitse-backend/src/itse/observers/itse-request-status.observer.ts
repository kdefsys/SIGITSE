import type { Prisma, RequestStatus } from '@prisma/client';

export const HISTORY_ACTION = {
  DRAFT_SAVED: 'BORRADOR_GUARDADO',
  DRAFT_UPDATED: 'BORRADOR_ACTUALIZADO',
  CLASSIFICATION_REQUESTED: 'CLASIFICACION_SOLICITADA',
  RISK_CLASSIFIED: 'RIESGO_CLASIFICADO',
  REQUEST_SUBMITTED: 'SOLICITUD_PRESENTADA',
  DOCUMENT_UPLOADED: 'DOCUMENTO_ADJUNTADO',
  SWORN_DECLARATION_UPLOADED: 'DECLARACION_JURADA_ADJUNTADA',
  PAYMENT_REGISTERED: 'PAGO_REGISTRADO',
  PAYMENT_ANNULLED: 'PAGO_ANULADO',
  INSPECTOR_ASSIGNED: 'INSPECTOR_ASIGNADO',
  INSPECTION_RECORDED: 'RESULTADO_INSPECCION_REGISTRADO',
  SUBSANATION_SUBMITTED: 'SUBSANACION_ENVIADA',
  STATUS_CHANGED: 'ESTADO_ACTUALIZADO',
} as const;

export type ItseRequestStatusChangedEvent = {
  transaction: Pick<Prisma.TransactionClient, 'itseRequestHistory'>;
  requestId: number;
  actorId: number;
  action: string;
  description: string;
  fromStatus?: RequestStatus;
  toStatus?: RequestStatus;
};

export interface ItseRequestStatusObserver {
  update(event: ItseRequestStatusChangedEvent): Promise<void>;
}
