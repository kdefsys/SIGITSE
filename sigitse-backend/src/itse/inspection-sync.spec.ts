import { RequestStatus } from '@prisma/client';
import { evaluateSyncPreconditions } from './inspection-sync';

describe('inspection-sync pure rules (HU-021, HU-022, HU-023 · SRS §3.5.13)', () => {
  it('returns NOT_FOUND when caller is neither current nor historical inspector', () => {
    expect(
      evaluateSyncPreconditions({
        isCurrentInspector: false,
        hasHistoricalVisit: false,
        requestStatus: RequestStatus.EN_REVISION,
        inspectionRespondedAt: null,
        activeVisitId: 10,
        submittedVisitId: 10,
        baseRevision: 0,
        currentRevision: 0,
      }),
    ).toEqual({ kind: 'NOT_FOUND' });
  });

  it('returns TERMINAL_FORBIDDEN for APROBADO or RECHAZADO even with historical visit', () => {
    expect(
      evaluateSyncPreconditions({
        isCurrentInspector: false,
        hasHistoricalVisit: true,
        requestStatus: RequestStatus.APROBADO,
        inspectionRespondedAt: new Date('2026-12-17T10:00:00.000Z'),
        activeVisitId: null,
        submittedVisitId: 10,
        baseRevision: 0,
        currentRevision: 1,
      }),
    ).toEqual({ kind: 'TERMINAL_FORBIDDEN' });
  });

  it('quarantines conflict when reassigned (historical visit), visit changed, already finalized, or stale revision', () => {
    const reassigned = evaluateSyncPreconditions({
      isCurrentInspector: false,
      hasHistoricalVisit: true,
      requestStatus: RequestStatus.EN_REVISION,
      inspectionRespondedAt: null,
      activeVisitId: 11,
      submittedVisitId: 10,
      baseRevision: 0,
      currentRevision: 0,
    });
    expect(reassigned.kind).toBe('CONFLICT');

    const canceledOrReplacedVisit = evaluateSyncPreconditions({
      isCurrentInspector: true,
      hasHistoricalVisit: true,
      requestStatus: RequestStatus.EN_REVISION,
      inspectionRespondedAt: null,
      activeVisitId: 12,
      submittedVisitId: 10,
      baseRevision: 1,
      currentRevision: 1,
    });
    expect(canceledOrReplacedVisit.kind).toBe('CONFLICT');

    const alreadyFinalized = evaluateSyncPreconditions({
      isCurrentInspector: true,
      hasHistoricalVisit: true,
      requestStatus: RequestStatus.OBSERVADO,
      inspectionRespondedAt: new Date('2026-12-17T12:00:00.000Z'),
      activeVisitId: null,
      submittedVisitId: 10,
      baseRevision: 1,
      currentRevision: 1,
    });
    expect(alreadyFinalized.kind).toBe('CONFLICT');

    const staleRevision = evaluateSyncPreconditions({
      isCurrentInspector: true,
      hasHistoricalVisit: true,
      requestStatus: RequestStatus.EN_REVISION,
      inspectionRespondedAt: null,
      activeVisitId: 10,
      submittedVisitId: 10,
      baseRevision: 1,
      currentRevision: 2,
    });
    expect(staleRevision.kind).toBe('CONFLICT');
  });

  it('allows APPLY when current inspector matches active visit and revision', () => {
    expect(
      evaluateSyncPreconditions({
        isCurrentInspector: true,
        hasHistoricalVisit: true,
        requestStatus: RequestStatus.EN_REVISION,
        inspectionRespondedAt: null,
        activeVisitId: 10,
        submittedVisitId: 10,
        baseRevision: 2,
        currentRevision: 2,
      }),
    ).toEqual({ kind: 'APPLY' });
  });
});
