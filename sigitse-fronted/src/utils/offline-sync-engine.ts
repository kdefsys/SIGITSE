import type { InspectionPhoto, ItseRequest } from '../types';
import type {
  createOfflineInspectionStore,
  PendingSyncOperation,
} from './offline-inspection-store';

export interface SyncDraftResult {
  operation: {
    id: number;
    clientOperationId: string;
    status: 'APLICADO' | 'CONFLICTO' | 'DESCARTADO';
    conflictReason: string | null;
  };
  idempotentReplay: boolean;
  conflict: boolean;
  inspectionRevision: number | null;
  request: ItseRequest | null;
}

export interface SyncPhotoResult {
  operation: {
    id: number;
    clientOperationId: string;
    status: 'APLICADO' | 'CONFLICTO' | 'DESCARTADO';
    conflictReason: string | null;
  };
  idempotentReplay: boolean;
  conflict: boolean;
  inspectionRevision: number | null;
  photo: InspectionPhoto | null;
}

export interface OfflineSyncTransport {
  syncDraft(requestId: number, op: PendingSyncOperation): Promise<SyncDraftResult>;
  syncPhoto(requestId: number, op: PendingSyncOperation): Promise<SyncPhotoResult>;
}

export interface SyncRunSummary {
  appliedCount: number;
  conflictCount: number;
  errorCount: number;
  latestRequest: ItseRequest | null;
  conflictReasons: string[];
  errors: string[];
}

const syncQueueTailByKey = new Map<string, Promise<unknown>>();

export async function syncRequestOperations(input: {
  requestId: number;
  userId: number;
  store: ReturnType<typeof createOfflineInspectionStore>;
  transport: OfflineSyncTransport;
  extractError?: (error: unknown) => string;
}): Promise<SyncRunSummary> {
  const lockKey = `${input.userId}:${input.requestId}`;
  const previous = syncQueueTailByKey.get(lockKey) ?? Promise.resolve();
  const nextRun = previous
    .catch(() => undefined)
    .then(() => runSyncRequestOperations(input));
  syncQueueTailByKey.set(lockKey, nextRun);
  try {
    return await nextRun;
  } finally {
    if (syncQueueTailByKey.get(lockKey) === nextRun) {
      syncQueueTailByKey.delete(lockKey);
    }
  }
}

async function runSyncRequestOperations(input: {
  requestId: number;
  userId: number;
  store: ReturnType<typeof createOfflineInspectionStore>;
  transport: OfflineSyncTransport;
  extractError?: (error: unknown) => string;
}): Promise<SyncRunSummary> {
  const { requestId, userId, store, transport } = input;
  const toMessage =
    input.extractError ??
    ((error: unknown) =>
      error instanceof Error ? error.message : 'Error de sincronización');

  const ops = (await store.listOperationsForRequest(requestId, userId)).filter(
    (op) => op.status === 'PENDIENTE' || op.status === 'ERROR',
  );

  let appliedCount = 0;
  let conflictCount = 0;
  let errorCount = 0;
  let latestRequest: ItseRequest | null = null;
  const conflictReasons: string[] = [];
  const errors: string[] = [];

  let visitRecord = await store.getDownloadedVisit(requestId, userId);

  if (ops.length > 0 && visitRecord) {
    visitRecord = { ...visitRecord, syncState: 'SINCRONIZANDO', lastError: null };
    await store.updateVisitRecord(visitRecord);
  }

  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index];
    await store.updateOperation({ ...op, status: 'SINCRONIZANDO' });
    try {
      if (op.operationType === 'SAVE_DRAFT') {
        const res = await transport.syncDraft(requestId, op);
        if (res.conflict) {
          conflictCount += 1;
          const reason =
            res.operation.conflictReason ??
            'La visita cambió en el servidor; operación en cuarentena.';
          conflictReasons.push(reason);
          await store.updateOperation({
            ...op,
            status: 'CONFLICTO',
            conflictReason: reason,
          });
        } else {
          appliedCount += 1;
          await store.removeOperation(op.clientOperationId);
          const previousBase = op.baseRevision;
          const nextRevision = res.inspectionRevision;
          if (typeof nextRevision === 'number' && nextRevision > previousBase) {
            for (let nextIdx = index + 1; nextIdx < ops.length; nextIdx += 1) {
              const queued = ops[nextIdx];
              if (queued.baseRevision === previousBase) {
                queued.baseRevision = nextRevision;
                await store.updateOperation(queued);
              }
            }
          }
          if (res.request) {
            latestRequest = res.request;
          }
          if (visitRecord) {
            const nextReq = res.request ?? {
              ...visitRecord.request,
              inspectionRevision:
                res.inspectionRevision ?? visitRecord.request.inspectionRevision ?? 0,
            };
            visitRecord = { ...visitRecord, request: nextReq };
            await store.updateVisitRecord(visitRecord);
          }
        }
      } else {
        const res = await transport.syncPhoto(requestId, op);
        if (res.conflict) {
          conflictCount += 1;
          const reason =
            res.operation.conflictReason ??
            'La visita cambió en el servidor; fotografía en cuarentena.';
          conflictReasons.push(reason);
          await store.updateOperation({
            ...op,
            status: 'CONFLICTO',
            conflictReason: reason,
          });
        } else {
          appliedCount += 1;
          await store.removeOperation(op.clientOperationId);
          if (visitRecord && res.photo) {
            const existingPhotos = visitRecord.request.inspectionPhotos ?? [];
            const deduped = existingPhotos.some((p) => p.id === res.photo!.id)
              ? existingPhotos
              : [res.photo, ...existingPhotos];
            visitRecord = {
              ...visitRecord,
              request: {
                ...visitRecord.request,
                inspectionPhotos: deduped,
              },
            };
            await store.updateVisitRecord(visitRecord);
            latestRequest = visitRecord.request;
          }
        }
      }
    } catch (cause: unknown) {
      errorCount += 1;
      const msg = toMessage(cause);
      errors.push(msg);
      await store.updateOperation({
        ...op,
        status: 'ERROR',
        errorMessage: msg,
      });
      break;
    }
  }

  const remaining = await store.listOperationsForRequest(requestId, userId);
  if (visitRecord) {
    const nextState = remaining.some((o) => o.status === 'CONFLICTO')
      ? 'CONFLICTO'
      : remaining.some((o) => o.status === 'ERROR')
        ? 'ERROR'
        : remaining.length > 0
          ? 'PENDIENTE'
          : 'SINCRONIZADO';
    await store.updateVisitRecord({
      ...visitRecord,
      syncState: nextState,
      lastError: errors[0] ?? null,
    });
  }

  return {
    appliedCount,
    conflictCount,
    errorCount,
    latestRequest,
    conflictReasons,
    errors,
  };
}
