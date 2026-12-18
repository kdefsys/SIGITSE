import api from '../api/axios';
import type {
  OfflineSyncTransport,
  SyncDraftResult,
  SyncPhotoResult,
} from './offline-sync-engine';
import type { PendingSyncOperation } from './offline-inspection-store';

export const axiosOfflineSyncTransport: OfflineSyncTransport = {
  async syncDraft(requestId: number, op: PendingSyncOperation): Promise<SyncDraftResult> {
    const { data } = await api.post<SyncDraftResult>(
      `/itse/${requestId}/inspection-sync/draft`,
      {
        clientOperationId: op.clientOperationId,
        visitId: op.visitId ?? undefined,
        baseRevision: op.baseRevision,
        clientRecordedAt: op.clientRecordedAt,
        catalogInspection: op.catalogInspection,
      },
    );
    return data;
  },

  async syncPhoto(requestId: number, op: PendingSyncOperation): Promise<SyncPhotoResult> {
    if (!op.photo) {
      throw new Error('La operación de fotografía no contiene datos binarios.');
    }
    const formData = new FormData();
    formData.append('file', op.photo.blob, op.photo.fileName);
    formData.append('clientOperationId', op.clientOperationId);
    formData.append('clientRecordedAt', op.clientRecordedAt);
    formData.append('caption', op.photo.caption);
    formData.append('baseRevision', String(op.baseRevision));
    if (op.visitId !== null) {
      formData.append('visitId', String(op.visitId));
    }
    if (op.photo.itemCode) {
      formData.append('itemCode', op.photo.itemCode);
    }

    const { data } = await api.post<SyncPhotoResult>(
      `/itse/${requestId}/inspection-sync/photos`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    return data;
  },
};
