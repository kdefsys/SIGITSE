import { describe, expect, it, vi } from 'vitest';
import { RequestStatus, type InspectionCatalogPayload, type ItseRequest } from '../types';
import {
  createMemoryOfflineAdapter,
  createOfflineInspectionStore,
} from './offline-inspection-store';
import { syncRequestOperations } from './offline-sync-engine';

const baseRequest: ItseRequest = {
  id: 15,
  title: 'Tienda Sync',
  status: RequestStatus.EN_REVISION,
  applicationCase: 'NO_REQUIERE_LICENCIA',
  establishmentFunctions: ['COMERCIO'],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
  startedAt: '2026-12-02T10:00:00.000Z',
  dueAt: '2026-12-28T00:00:00.000Z',
  applicantName: 'Ana Pérez',
  applicantCondition: 'PROPIETARIO',
  applicantAddress: 'Av. 1',
  applicantDocumentType: 'DNI',
  applicantDocumentNumber: '44556677',
  applicantEmail: 'ana@example.com',
  applicantPhone: '+51999111222',
  applicantPhoneCountry: 'PE',
  establishmentBusinessName: 'Tienda SAC',
  establishmentRuc: '20123456789',
  establishmentAddress: 'Av. 1',
  establishmentReference: null,
  establishmentLocality: null,
  establishmentDistrict: 'San Miguel',
  establishmentActivity: 'Comercio',
  establishmentOpeningHours: '08:00-20:00',
  establishmentArea: 90,
  establishmentFloorCount: 1,
  establishmentOperatingFloors: '1',
  inspectionRevision: 1,
};

const sampleCatalog: InspectionCatalogPayload = {
  catalogVersion: 'CAT-ITSE-POST-2018',
  preChecks: { riskMatchesEstablishment: true, establishmentImplemented: true },
  items: [{ code: 'K01', status: 'CUMPLE', detail: null, noPhotoReason: null }],
  outcome: {
    applicantConformity: null,
    deliveryReceiptStatus: null,
    deliveryReceiptNote: null,
    panelNoPhotoReason: null,
    compliesRelevantSafety: null,
    hasMinorObservations: null,
  },
};

describe('offline-sync-engine (HU-022 / HU-023)', () => {
  it('reuses the exact same clientOperationId across network failure retries until synchronized', async () => {
    const store = createOfflineInspectionStore(createMemoryOfflineAdapter());
    await store.saveLocalDraftOperation({
      request: baseRequest,
      userId: 7,
      catalogInspection: sampleCatalog,
      clientOperationId: 'fixed-op-uuid',
    });

    const seenIds: string[] = [];
    const transport = {
      syncDraft: vi
        .fn()
        .mockImplementationOnce(async (_id, op) => {
          seenIds.push(op.clientOperationId);
          throw new Error('Network Error');
        })
        .mockImplementationOnce(async (_id, op) => {
          seenIds.push(op.clientOperationId);
          return {
            operation: {
              id: 1,
              clientOperationId: op.clientOperationId,
              status: 'APLICADO' as const,
              conflictReason: null,
            },
            idempotentReplay: false,
            conflict: false,
            inspectionRevision: 2,
            request: { ...baseRequest, inspectionRevision: 2 },
          };
        }),
      syncPhoto: vi.fn(),
    };

    const firstAttempt = await syncRequestOperations({
      requestId: 15,
      userId: 7,
      store,
      transport,
    });
    expect(firstAttempt.errorCount).toBe(1);
    expect((await store.getDownloadedVisit(15, 7))?.syncState).toBe('ERROR');

    const retryAttempt = await syncRequestOperations({
      requestId: 15,
      userId: 7,
      store,
      transport,
    });
    expect(retryAttempt.appliedCount).toBe(1);
    expect(seenIds).toEqual(['fixed-op-uuid', 'fixed-op-uuid']);
    expect(await store.listOperationsForRequest(15, 7)).toHaveLength(0);
    expect((await store.getDownloadedVisit(15, 7))?.syncState).toBe('SINCRONIZADO');
  });

  it('marks operation as CONFLICTO and preserves record when server quarantines it', async () => {
    const store = createOfflineInspectionStore(createMemoryOfflineAdapter());
    await store.saveLocalDraftOperation({
      request: baseRequest,
      userId: 7,
      catalogInspection: sampleCatalog,
      clientOperationId: 'conflict-op-1',
    });

    const summary = await syncRequestOperations({
      requestId: 15,
      userId: 7,
      store,
      transport: {
        syncDraft: async () => ({
          operation: {
            id: 9,
            clientOperationId: 'conflict-op-1',
            status: 'CONFLICTO',
            conflictReason: 'La visita fue reasignada a otro inspector.',
          },
          idempotentReplay: false,
          conflict: true,
          inspectionRevision: null,
          request: null,
        }),
        syncPhoto: vi.fn(),
      },
    });

    expect(summary.conflictCount).toBe(1);
    expect((await store.getDownloadedVisit(15, 7))?.syncState).toBe('CONFLICTO');
    const ops = await store.listOperationsForRequest(15, 7);
    expect(ops[0].status).toBe('CONFLICTO');
  });

  it('propagates bumped inspectionRevision to subsequent queued photos in the same offline batch', async () => {
    const store = createOfflineInspectionStore(createMemoryOfflineAdapter());
    await store.saveLocalDraftOperation({
      request: baseRequest,
      userId: 7,
      catalogInspection: sampleCatalog,
      clientOperationId: 'draft-batch-1',
      nowIso: '2026-12-18T10:00:00.000Z',
    });
    await store.enqueueLocalPhotoOperation({
      request: baseRequest,
      userId: 7,
      blob: new Blob(['img'], { type: 'image/png' }),
      fileName: 'evidencia.png',
      mimeType: 'image/png',
      size: 3,
      caption: 'Evidencia offline',
      itemCode: 'K01',
      clientOperationId: 'photo-batch-1',
      nowIso: '2026-12-18T10:01:00.000Z',
    });

    let seenPhotoBaseRevision: number | null = null;
    const summary = await syncRequestOperations({
      requestId: 15,
      userId: 7,
      store,
      transport: {
        syncDraft: async (_id, op) => ({
          operation: {
            id: 2,
            clientOperationId: op.clientOperationId,
            status: 'APLICADO',
            conflictReason: null,
          },
          idempotentReplay: false,
          conflict: false,
          inspectionRevision: 2,
          request: { ...baseRequest, inspectionRevision: 2 },
        }),
        syncPhoto: async (_id, op) => {
          seenPhotoBaseRevision = op.baseRevision;
          return {
            operation: {
              id: 3,
              clientOperationId: op.clientOperationId,
              status: 'APLICADO',
              conflictReason: null,
            },
            idempotentReplay: false,
            conflict: false,
            inspectionRevision: 2,
            photo: {
              id: 50,
              itemCode: 'K01',
              caption: 'Evidencia offline',
              originalName: 'evidencia.png',
              mimeType: 'image/png',
              size: 3,
              createdAt: '2026-12-18T10:02:00.000Z',
            },
          };
        },
      },
    });

    expect(seenPhotoBaseRevision).toBe(2);
    expect(summary.appliedCount).toBe(2);
    expect(summary.conflictCount).toBe(0);
    expect(await store.listOperationsForRequest(15, 7)).toHaveLength(0);
    expect((await store.getDownloadedVisit(15, 7))?.syncState).toBe('SINCRONIZADO');
  });
});
