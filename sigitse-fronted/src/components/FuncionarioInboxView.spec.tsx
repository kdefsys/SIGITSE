// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestStatus, type ItseRequest } from '../types';
import { FuncionarioInboxView } from './FuncionarioInboxView';

function makeOperatorRequest(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 1,
    title: 'Establecimiento Base',
    status: RequestStatus.POR_CLASIFICAR,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    startedAt: '2026-12-02T10:00:00.000Z',
    dueAt: '2026-12-30T00:00:00.000Z',
    applicantName: 'Ana Pérez',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. 1',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: 'ana@sigitse.pe',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Empresa SAC',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. La Marina 100',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Comercio',
    establishmentOpeningHours: '08:00-20:00',
    establishmentArea: 90,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    ...overrides,
  };
}

describe('FuncionarioInboxView', () => {
  afterEach(() => {
    cleanup();
  });

  const noop = () => {};

  it('filters requests by stage pill and search query and triggers role actions', async () => {
    const user = userEvent.setup();
    const onClassifyRisk = vi.fn();
    const onAssignInspector = vi.fn();
    const onReview = vi.fn();

    const toClassify = makeOperatorRequest({
      id: 10,
      expedienteNumber: 'EXP-2026-000010',
      title: 'Farmacia Norte',
      status: RequestStatus.POR_CLASIFICAR,
    });
    const toAssign = makeOperatorRequest({
      id: 11,
      expedienteNumber: 'EXP-2026-000011',
      title: 'Ferretería Sur',
      status: RequestStatus.PENDIENTE,
      riskLevel: 'BAJO',
    });
    const readyReview = makeOperatorRequest({
      id: 12,
      expedienteNumber: 'EXP-2026-000012',
      title: 'Panadería Sol',
      status: RequestStatus.EN_REVISION,
      riskLevel: 'MEDIO',
      inspectionRespondedAt: '2026-12-10T10:00:00.000Z',
      inspectionResult: 'CONFORME',
      latestTechnicalReport: {
        id: 1,
        reportNumber: 'INF-2026-1',
        version: 1,
        result: 'CONFORME',
        sha256: 'abc',
        photoCount: 2,
        generatedAt: '2026-12-10T11:00:00.000Z',
        generatedBy: { id: 7, name: 'Inspector Uno', email: 'i1@sigitse.pe' },
      },
    });

    render(
      <FuncionarioInboxView
        requests={[toClassify, toAssign, readyReview]}
        loading={false}
        error=""
        onRetry={noop}
        onViewDetail={noop}
        onClassifyRisk={onClassifyRisk}
        onIssueDocumentRequirement={noop}
        onResolveDocumentRequirement={noop}
        onAssignInspector={onAssignInspector}
        onReview={onReview}
      />,
    );

    expect(screen.getAllByText('Farmacia Norte').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ferretería Sur').length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('button', { name: 'Clasificar riesgo' })[0]);
    expect(onClassifyRisk).toHaveBeenCalledWith(toClassify);

    await user.click(screen.getAllByRole('button', { name: 'Asignar inspector' })[0]);
    expect(onAssignInspector).toHaveBeenCalledWith(toAssign);

    await user.click(screen.getAllByRole('button', { name: 'Emitir dictamen' })[0]);
    expect(onReview).toHaveBeenCalledWith(readyReview);

    // Filter by "Por clasificar"
    await user.click(screen.getByRole('tab', { name: /Por clasificar/i }));
    expect(screen.getAllByText('Farmacia Norte').length).toBeGreaterThan(0);
    expect(screen.queryByText('Ferretería Sur')).not.toBeInTheDocument();

    // Search filter clearing match
    await user.type(screen.getByRole('searchbox'), 'Inexistente');
    expect(screen.getByText(/Sin resultados para el filtro actual/i)).toBeInTheDocument();
  });

  it('renders loading panel without fake zero filter tabs or empty queue message', () => {
    render(
      <FuncionarioInboxView
        requests={[]}
        loading
        error=""
        onRetry={noop}
        onViewDetail={noop}
        onClassifyRisk={noop}
        onIssueDocumentRequirement={noop}
        onResolveDocumentRequirement={noop}
        onAssignInspector={noop}
        onReview={noop}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent('Cargando bandeja de expedientes...');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByText('No hay expedientes en cola')).not.toBeInTheDocument();
  });
});
