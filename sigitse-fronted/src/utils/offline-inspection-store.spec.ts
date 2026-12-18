import { describe, expect, it } from 'vitest';
import { RequestStatus, type InspectionCatalogPayload, type ItseRequest } from '../types';
import {
  createMemoryOfflineAdapter,
  createOfflineInspectionStore,
} from './offline-inspection-store';

function makeRequest(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 10,
    title: 'Bodega Offline',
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
    establishmentBusinessName: 'Bodega SAC',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. Universitaria 450',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Comercio',
    establishmentOpeningHours: '08:00-20:00',
    establishmentArea: 90,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    inspectionRevision: 2,
    activeVisit: {
      id: 77,
      itseRequestId: 10,
      inspectorId: 7,
      visitType: 'INICIAL',
      status: 'PROGRAMADA',
      scheduledDate: '2026-12-20',
      startTime: '09:00',
      endTime: '10:30',
      address: 'Av. Universitaria 450',
      notes: null,
      cancelReason: null,
      originVisitId: null,
      createdAt: '2026-12-10T09:00:00.000Z',
      inspector: { id: 7, name: 'Inspector Uno', email: 'i@example.com' },
    },
    ...overrides,
  };
}

function makeCatalog(itemStatus: 'CUMPLE' | 'NO_CUMPLE'): InspectionCatalogPayload {
  return {
    catalogVersion: 'CAT-ITSE-POST-2018',
    preChecks: { riskMatchesEstablishment: true, establishmentImplemented: true },
    items: [{ code: 'K01', status: itemStatus, detail: null, noPhotoReason: null }],
    outcome: {
      applicantConformity: null,
      deliveryReceiptStatus: null,
      deliveryReceiptNote: null,
      panelNoPhotoReason: null,
      compliesRelevantSafety: null,
      hasMinorObservations: null,
    },
  };
}

describe('offline-inspection-store (HU-021 / SRS §3.5.13)', () => {
  it('persists downloaded visit, coalesces pending local drafts without losing edits across server refresh, and queues photos', async () => {
    const adapter = createMemoryOfflineAdapter();
    const store = createOfflineInspectionStore(adapter);
    const req = makeRequest();

    await store.saveDownloadedVisit(req, 7, '2026-12-18T10:00:00.000Z');
    const firstSave = await store.saveLocalDraftOperation({
      request: req,
      userId: 7,
      catalogInspection: makeCatalog('CUMPLE'),
      nowIso: '2026-12-18T10:05:00.000Z',
    });
    const secondSave = await store.saveLocalDraftOperation({
      request: req,
      userId: 7,
      catalogInspection: makeCatalog('NO_CUMPLE'),
      nowIso: '2026-12-18T10:06:00.000Z',
    });

    // Reuses the same clientOperationId for coalesced local drafts while pending
    expect(secondSave.operation.clientOperationId).toBe(
      firstSave.operation.clientOperationId,
    );

    // Refreshing from server must NOT wipe pending local draft
    const serverRefresh = await store.saveDownloadedVisit(
      makeRequest({ inspectionCatalog: makeCatalog('CUMPLE'), inspectionRevision: 3 }),
      7,
    );
    expect(serverRefresh.request.inspectionCatalog?.items[0].status).toBe('NO_CUMPLE');

    await store.enqueueLocalPhotoOperation({
      request: req,
      userId: 7,
      blob: new Blob(['png-bytes'], { type: 'image/png' }),
      fileName: 'foto-k01.png',
      mimeType: 'image/png',
      size: 9,
      caption: 'Evidencia K01',
      itemCode: 'K01',
    });

    const ops = await store.listOperationsForRequest(10, 7);
    expect(ops).toHaveLength(2);
  });

  it('purges closed visits older than 7 days only when no pending or conflicted operations remain', async () => {
    const adapter = createMemoryOfflineAdapter();
    const store = createOfflineInspectionStore(adapter);

    const closedSynced = makeRequest({
      id: 20,
      status: RequestStatus.APROBADO,
      inspectionRespondedAt: '2026-12-01T10:00:00.000Z',
    });
    const closedWithPending = makeRequest({
      id: 21,
      status: RequestStatus.RECHAZADO,
      inspectionRespondedAt: '2026-12-01T10:00:00.000Z',
    });

    await store.saveDownloadedVisit(closedSynced, 7, '2026-12-01T12:00:00.000Z');
    await store.saveLocalDraftOperation({
      request: closedWithPending,
      userId: 7,
      catalogInspection: makeCatalog('CUMPLE'),
      nowIso: '2026-12-01T12:00:00.000Z',
    });
    await store.saveDownloadedVisit(closedWithPending, 7, '2026-12-01T12:05:00.000Z');

    const tenDaysLater = new Date('2026-12-11T13:00:00.000Z').getTime();
    const purged = await store.purgeExpiredDownloadedVisits(tenDaysLater);

    expect(purged).toBe(1);
    expect(await store.getDownloadedVisit(20, 7)).toBeNull();
    expect(await store.getDownloadedVisit(21, 7)).not.toBeNull();
  });

  it('uses secure crypto/monotonic fallbacks without Math.random and tracks CONFLICTO state', async () => {
    const originalCrypto = globalThis.crypto;
    const getRandomValuesSpy = (arr: Uint8Array) => {
      arr.fill(0xab);
      return arr;
    };

    try {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: { getRandomValues: getRandomValuesSpy },
      });

      const storeWithRandomValues = createOfflineInspectionStore(createMemoryOfflineAdapter());
      const op1 = await storeWithRandomValues.saveLocalDraftOperation({
        request: makeRequest({ id: 22 }),
        userId: 7,
        catalogInspection: makeCatalog('CUMPLE'),
        nowIso: '2026-12-18T11:00:00.000Z',
      });
      expect(op1.operation.clientOperationId).toMatch(/^draft-abababababababab$/);

      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: undefined,
      });

      const storeFallback = createOfflineInspectionStore(createMemoryOfflineAdapter());
      const op2 = await storeFallback.saveLocalDraftOperation({
        request: makeRequest({ id: 23 }),
        userId: 7,
        catalogInspection: makeCatalog('CUMPLE'),
        nowIso: '2026-12-18T11:05:00.000Z',
      });
      expect(op2.operation.clientOperationId).toMatch(/^draft-\d+-[a-z0-9]+$/);

      await storeFallback.updateOperation({
        ...op2.operation,
        status: 'CONFLICTO',
        conflictReason: 'Versión obsoleta',
      });
      const refreshed = await storeFallback.saveDownloadedVisit(makeRequest({ id: 23 }), 7);
      expect(refreshed.syncState).toBe('CONFLICTO');
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: originalCrypto,
      });
    }
  });
});
