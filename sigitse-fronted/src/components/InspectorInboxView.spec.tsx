// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestStatus, type ItseRequest } from '../types';
import { InspectorInboxView } from './InspectorInboxView';

function makeInspectorRequest(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 21,
    title: 'Taller Eléctrico Norte',
    expedienteNumber: 'EXP-2026-000021',
    status: RequestStatus.EN_REVISION,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    startedAt: '2026-12-02T10:00:00.000Z',
    dueAt: '2026-12-30T00:00:00.000Z',
    applicantName: 'Carlos Ruiz',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. 1',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: 'carlos@sigitse.pe',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Taller Ruiz SAC',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Jr. Progreso 210',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Taller',
    establishmentOpeningHours: '08:00-18:00',
    establishmentArea: 110,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    riskLevel: 'MEDIO',
    activeVisit: {
      id: 90,
      itseRequestId: 21,
      inspectorId: 7,
      visitType: 'INICIAL',
      status: 'PROGRAMADA',
      scheduledDate: '2026-12-20',
      startTime: '09:00',
      endTime: '10:30',
      address: 'Jr. Progreso 210',
      notes: null,
      cancelReason: null,
      originVisitId: null,
      createdAt: '2026-12-10T09:00:00.000Z',
      inspector: { id: 7, name: 'Inspector Uno', email: 'i1@sigitse.pe' },
    },
    ...overrides,
  };
}

describe('InspectorInboxView', () => {
  afterEach(() => {
    cleanup();
  });

  const noop = () => {};

  it('shows offline badges/sync buttons and blocks report generation while sync conflicts exist', async () => {
    const user = userEvent.setup();
    const onInspect = vi.fn();
    const onSyncRequest = vi.fn();
    const onDownloadOffline = vi.fn();

    const inspectReq = makeInspectorRequest({ id: 21 });
    const conflictedReportReq = makeInspectorRequest({
      id: 22,
      title: 'Local Con Conflicto',
      inspectionRespondedAt: '2026-12-12T10:00:00.000Z',
      inspectionResult: 'CONFORME',
      pendingSyncConflictsCount: 1,
    });

    render(
      <InspectorInboxView
        requests={[inspectReq, conflictedReportReq]}
        loading={false}
        error=""
        generatingReportId={null}
        isOnline
        offlineRecords={{
          21: {
            requestId: 21,
            userId: 7,
            downloadedAt: '2026-12-18T10:00:00.000Z',
            closedAt: null,
            request: inspectReq,
            syncState: 'PENDIENTE',
            lastLocalSavedAt: '2026-12-18T10:05:00.000Z',
            lastError: null,
          },
        }}
        offlineOpsByRequest={{
          21: [
            {
              clientOperationId: 'op-1',
              requestId: 21,
              userId: 7,
              visitId: 90,
              baseRevision: 1,
              operationType: 'SAVE_DRAFT',
              status: 'PENDIENTE',
              clientRecordedAt: '2026-12-18T10:05:00.000Z',
            },
          ],
        }}
        onDownloadOffline={onDownloadOffline}
        onSyncRequest={onSyncRequest}
        onRetry={noop}
        onInspect={onInspect}
        onVerifyLifting={noop}
        onGenerateReport={noop}
        onViewDetail={noop}
      />,
    );

    expect(screen.getAllByText('Disponible offline').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Pendiente de sync \(1\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Conflicto de sincronización').length).toBeGreaterThan(0);

    // Report generation button is disabled when conflicts remain
    const reportBtns = screen.getAllByRole('button', { name: 'Generar informe' });
    expect(reportBtns[0]).toBeDisabled();

    await user.click(screen.getAllByRole('button', { name: 'Continuar inspección' })[0]);
    expect(onInspect).toHaveBeenCalledWith(21);

    await user.click(screen.getAllByRole('button', { name: /Sincronizar \(1\)/ })[0]);
    expect(onSyncRequest).toHaveBeenCalledWith(21);
  });

  it('renders loading panel without fake zero filter tabs or empty inbox message', () => {
    render(
      <InspectorInboxView
        requests={[]}
        loading
        error=""
        generatingReportId={null}
        onRetry={noop}
        onInspect={noop}
        onVerifyLifting={noop}
        onGenerateReport={noop}
        onViewDetail={noop}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Cargando inspecciones asignadas...');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByText('No hay inspecciones asignadas')).not.toBeInTheDocument();
  });
});
