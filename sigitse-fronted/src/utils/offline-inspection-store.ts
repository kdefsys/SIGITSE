import { RequestStatus, type InspectionCatalogPayload, type ItseRequest } from '../types';

export type LocalSyncState =
  | 'GUARDADO_LOCAL'
  | 'PENDIENTE'
  | 'SINCRONIZANDO'
  | 'SINCRONIZADO'
  | 'ERROR'
  | 'CONFLICTO';

export type PendingSyncOpStatus =
  | 'PENDIENTE'
  | 'SINCRONIZANDO'
  | 'ERROR'
  | 'CONFLICTO';

export interface DownloadedInspectionRecord {
  requestId: number;
  userId: number;
  request: ItseRequest;
  downloadedAt: string;
  closedAt: string | null;
  lastLocalSavedAt: string | null;
  syncState: LocalSyncState;
  lastError: string | null;
}

export interface PendingPhotoPayload {
  blob: Blob;
  fileName: string;
  mimeType: string;
  size: number;
  caption: string;
  itemCode: string | null;
}

export interface PendingSyncOperation {
  clientOperationId: string;
  requestId: number;
  userId: number;
  visitId: number | null;
  baseRevision: number;
  operationType: 'SAVE_DRAFT' | 'UPLOAD_PHOTO';
  status: PendingSyncOpStatus;
  clientRecordedAt: string;
  catalogInspection?: InspectionCatalogPayload;
  photo?: PendingPhotoPayload;
  errorMessage?: string | null;
  conflictReason?: string | null;
}

export interface OfflineStorageAdapter {
  getVisit(requestId: number): Promise<DownloadedInspectionRecord | null>;
  putVisit(record: DownloadedInspectionRecord): Promise<void>;
  deleteVisit(requestId: number): Promise<void>;
  getAllVisits(): Promise<DownloadedInspectionRecord[]>;
  getOperation(clientOperationId: string): Promise<PendingSyncOperation | null>;
  putOperation(op: PendingSyncOperation): Promise<void>;
  deleteOperation(clientOperationId: string): Promise<void>;
  getAllOperations(): Promise<PendingSyncOperation[]>;
}

const DB_NAME = 'sigitse-offline-v1';
const DB_VERSION = 1;
const STORE_VISITS = 'downloadedVisits';
const STORE_OPS = 'pendingOperations';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function createMemoryOfflineAdapter(): OfflineStorageAdapter {
  const visits = new Map<number, DownloadedInspectionRecord>();
  const ops = new Map<string, PendingSyncOperation>();

  return {
    async getVisit(requestId) {
      return visits.get(requestId) ?? null;
    },
    async putVisit(record) {
      visits.set(record.requestId, record);
    },
    async deleteVisit(requestId) {
      visits.delete(requestId);
    },
    async getAllVisits() {
      return [...visits.values()];
    },
    async getOperation(clientOperationId) {
      return ops.get(clientOperationId) ?? null;
    },
    async putOperation(op) {
      ops.set(op.clientOperationId, op);
    },
    async deleteOperation(clientOperationId) {
      ops.delete(clientOperationId);
    },
    async getAllOperations() {
      return [...ops.values()];
    },
  };
}

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VISITS)) {
        db.createObjectStore(STORE_VISITS, { keyPath: 'requestId' });
      }
      if (!db.objectStoreNames.contains(STORE_OPS)) {
        db.createObjectStore(STORE_OPS, { keyPath: 'clientOperationId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('No se pudo abrir IndexedDB.'));
  });
}

function wrapRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error en operación de IndexedDB.'));
  });
}

export function createIndexedDbOfflineAdapter(): OfflineStorageAdapter {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const getDb = () => {
    if (!dbPromise) dbPromise = openIndexedDb();
    return dbPromise;
  };

  return {
    async getVisit(requestId) {
      const db = await getDb();
      const tx = db.transaction(STORE_VISITS, 'readonly');
      const result = await wrapRequest(tx.objectStore(STORE_VISITS).get(requestId));
      return (result as DownloadedInspectionRecord | undefined) ?? null;
    },
    async putVisit(record) {
      const db = await getDb();
      const tx = db.transaction(STORE_VISITS, 'readwrite');
      await wrapRequest(tx.objectStore(STORE_VISITS).put(record));
    },
    async deleteVisit(requestId) {
      const db = await getDb();
      const tx = db.transaction(STORE_VISITS, 'readwrite');
      await wrapRequest(tx.objectStore(STORE_VISITS).delete(requestId));
    },
    async getAllVisits() {
      const db = await getDb();
      const tx = db.transaction(STORE_VISITS, 'readonly');
      return (await wrapRequest(tx.objectStore(STORE_VISITS).getAll())) as DownloadedInspectionRecord[];
    },
    async getOperation(clientOperationId) {
      const db = await getDb();
      const tx = db.transaction(STORE_OPS, 'readonly');
      const result = await wrapRequest(tx.objectStore(STORE_OPS).get(clientOperationId));
      return (result as PendingSyncOperation | undefined) ?? null;
    },
    async putOperation(op) {
      const db = await getDb();
      const tx = db.transaction(STORE_OPS, 'readwrite');
      await wrapRequest(tx.objectStore(STORE_OPS).put(op));
    },
    async deleteOperation(clientOperationId) {
      const db = await getDb();
      const tx = db.transaction(STORE_OPS, 'readwrite');
      await wrapRequest(tx.objectStore(STORE_OPS).delete(clientOperationId));
    },
    async getAllOperations() {
      const db = await getDb();
      const tx = db.transaction(STORE_OPS, 'readonly');
      return (await wrapRequest(tx.objectStore(STORE_OPS).getAll())) as PendingSyncOperation[];
    },
  };
}

let fallbackOperationCounter = 0;

function generateOperationId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}-${hex}`;
  }
  fallbackOperationCounter += 1;
  return `${prefix}-${Date.now()}-${fallbackOperationCounter.toString(36)}`;
}

function isRequestOperationallyClosed(request: ItseRequest): boolean {
  if (
    request.status === RequestStatus.APROBADO ||
    request.status === RequestStatus.RECHAZADO ||
    Boolean(request.inspectionRespondedAt)
  ) {
    return true;
  }
  return false;
}

function deriveSyncState(ops: PendingSyncOperation[]): LocalSyncState {
  if (ops.some((op) => op.status === 'CONFLICTO')) return 'CONFLICTO';
  if (ops.some((op) => op.status === 'SINCRONIZANDO')) return 'SINCRONIZANDO';
  if (ops.some((op) => op.status === 'ERROR')) return 'ERROR';
  if (ops.some((op) => op.status === 'PENDIENTE')) return 'PENDIENTE';
  return 'SINCRONIZADO';
}

export function createOfflineInspectionStore(adapter: OfflineStorageAdapter) {
  return {
    async listDownloadedVisits(userId: number): Promise<DownloadedInspectionRecord[]> {
      const all = await adapter.getAllVisits();
      return all
        .filter((record) => record.userId === userId)
        .sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
    },

    async getDownloadedVisit(
      requestId: number,
      userId: number,
    ): Promise<DownloadedInspectionRecord | null> {
      const existing = await adapter.getVisit(requestId);
      if (!existing || existing.userId !== userId) return null;
      return existing;
    },

    async saveDownloadedVisit(
      request: ItseRequest,
      userId: number,
      nowIso: string = new Date().toISOString(),
    ): Promise<DownloadedInspectionRecord> {
      const existing = await adapter.getVisit(request.id);
      const ops = (await adapter.getAllOperations()).filter(
        (op) => op.requestId === request.id && op.userId === userId,
      );
      const pendingDraft = ops.find(
        (op) =>
          op.operationType === 'SAVE_DRAFT' &&
          (op.status === 'PENDIENTE' || op.status === 'ERROR'),
      );

      // Si hay borrador local pendiente de sincronizar, no se sobrescribe al refrescar desde servidor
      const mergedRequest: ItseRequest = pendingDraft?.catalogInspection
        ? {
            ...request,
            inspectionCatalog: pendingDraft.catalogInspection,
          }
        : request;

      const closed = isRequestOperationallyClosed(request);
      const record: DownloadedInspectionRecord = {
        requestId: request.id,
        userId,
        request: mergedRequest,
        downloadedAt: existing?.downloadedAt ?? nowIso,
        closedAt: closed ? (existing?.closedAt ?? nowIso) : null,
        lastLocalSavedAt: existing?.lastLocalSavedAt ?? null,
        syncState: ops.length > 0 ? deriveSyncState(ops) : 'SINCRONIZADO',
        lastError: existing?.lastError ?? null,
      };
      await adapter.putVisit(record);
      return record;
    },

    async saveLocalDraftOperation(input: {
      request: ItseRequest;
      userId: number;
      catalogInspection: InspectionCatalogPayload;
      clientOperationId?: string;
      nowIso?: string;
    }): Promise<{
      record: DownloadedInspectionRecord;
      operation: PendingSyncOperation;
    }> {
      const nowIso = input.nowIso ?? new Date().toISOString();
      const allOps = (await adapter.getAllOperations()).filter(
        (op) => op.requestId === input.request.id && op.userId === input.userId,
      );

      const reusableDraft = allOps.find(
        (op) =>
          op.operationType === 'SAVE_DRAFT' &&
          (op.status === 'PENDIENTE' || op.status === 'ERROR'),
      );

      const existingVisit = await adapter.getVisit(input.request.id);
      const baseRevision =
        reusableDraft?.baseRevision ??
        existingVisit?.request.inspectionRevision ??
        input.request.inspectionRevision ??
        0;

      const operation: PendingSyncOperation = {
        clientOperationId:
          reusableDraft?.clientOperationId ??
          input.clientOperationId ??
          generateOperationId('draft'),
        requestId: input.request.id,
        userId: input.userId,
        visitId:
          input.request.activeVisit?.id ??
          existingVisit?.request.activeVisit?.id ??
          null,
        baseRevision,
        operationType: 'SAVE_DRAFT',
        status: 'PENDIENTE',
        clientRecordedAt: nowIso,
        catalogInspection: input.catalogInspection,
        errorMessage: null,
        conflictReason: null,
      };
      await adapter.putOperation(operation);

      const nextRequest: ItseRequest = {
        ...(existingVisit?.request ?? input.request),
        inspectionCatalog: input.catalogInspection,
      };
      const record: DownloadedInspectionRecord = {
        requestId: input.request.id,
        userId: input.userId,
        request: nextRequest,
        downloadedAt: existingVisit?.downloadedAt ?? nowIso,
        closedAt: null,
        lastLocalSavedAt: nowIso,
        syncState: 'GUARDADO_LOCAL',
        lastError: null,
      };
      await adapter.putVisit(record);
      return { record, operation };
    },

    async enqueueLocalPhotoOperation(input: {
      request: ItseRequest;
      userId: number;
      blob: Blob;
      fileName: string;
      mimeType: string;
      size: number;
      caption: string;
      itemCode: string | null;
      clientOperationId?: string;
      nowIso?: string;
    }): Promise<{
      record: DownloadedInspectionRecord;
      operation: PendingSyncOperation;
    }> {
      const nowIso = input.nowIso ?? new Date().toISOString();
      const existingVisit = await adapter.getVisit(input.request.id);
      const baseRevision =
        existingVisit?.request.inspectionRevision ??
        input.request.inspectionRevision ??
        0;

      const operation: PendingSyncOperation = {
        clientOperationId:
          input.clientOperationId ?? generateOperationId('photo'),
        requestId: input.request.id,
        userId: input.userId,
        visitId:
          input.request.activeVisit?.id ??
          existingVisit?.request.activeVisit?.id ??
          null,
        baseRevision,
        operationType: 'UPLOAD_PHOTO',
        status: 'PENDIENTE',
        clientRecordedAt: nowIso,
        photo: {
          blob: input.blob,
          fileName: input.fileName,
          mimeType: input.mimeType,
          size: input.size,
          caption: input.caption,
          itemCode: input.itemCode,
        },
        errorMessage: null,
        conflictReason: null,
      };
      await adapter.putOperation(operation);

      const record: DownloadedInspectionRecord = {
        requestId: input.request.id,
        userId: input.userId,
        request: existingVisit?.request ?? input.request,
        downloadedAt: existingVisit?.downloadedAt ?? nowIso,
        closedAt: null,
        lastLocalSavedAt: nowIso,
        syncState: 'PENDIENTE',
        lastError: null,
      };
      await adapter.putVisit(record);
      return { record, operation };
    },

    async listOperationsForRequest(
      requestId: number,
      userId: number,
    ): Promise<PendingSyncOperation[]> {
      const all = await adapter.getAllOperations();
      return all
        .filter((op) => op.requestId === requestId && op.userId === userId)
        .sort((a, b) => a.clientRecordedAt.localeCompare(b.clientRecordedAt));
    },

    async listOperationsByUser(userId: number): Promise<PendingSyncOperation[]> {
      const all = await adapter.getAllOperations();
      return all
        .filter((op) => op.userId === userId)
        .sort((a, b) => a.clientRecordedAt.localeCompare(b.clientRecordedAt));
    },

    async updateOperation(op: PendingSyncOperation): Promise<void> {
      await adapter.putOperation(op);
    },

    async removeOperation(clientOperationId: string): Promise<void> {
      await adapter.deleteOperation(clientOperationId);
    },

    async updateVisitRecord(record: DownloadedInspectionRecord): Promise<void> {
      await adapter.putVisit(record);
    },

    async purgeExpiredDownloadedVisits(nowMs: number = Date.now()): Promise<number> {
      const visits = await adapter.getAllVisits();
      const ops = await adapter.getAllOperations();
      let purged = 0;

      for (const visit of visits) {
        if (!visit.closedAt) continue;
        const closedMs = new Date(visit.closedAt).getTime();
        if (Number.isNaN(closedMs) || nowMs - closedMs <= SEVEN_DAYS_MS) {
          continue;
        }
        const hasPendingOps = ops.some(
          (op) => op.requestId === visit.requestId && op.userId === visit.userId,
        );
        if (hasPendingOps) continue;
        await adapter.deleteVisit(visit.requestId);
        purged += 1;
      }

      return purged;
    },
  };
}

let browserStoreSingleton: ReturnType<typeof createOfflineInspectionStore> | null =
  null;

export function getBrowserOfflineStore() {
  if (!browserStoreSingleton) {
    const adapter =
      typeof window !== 'undefined' && 'indexedDB' in window
        ? createIndexedDbOfflineAdapter()
        : createMemoryOfflineAdapter();
    browserStoreSingleton = createOfflineInspectionStore(adapter);
  }
  return browserStoreSingleton;
}
