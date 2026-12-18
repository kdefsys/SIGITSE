// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestStatus, type ItseRequest } from '../types';
import { CitizenRequestsView } from './CitizenRequestsView';

function makeCitizenRequest(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 12,
    title: 'Bodega San Miguel',
    status: RequestStatus.PENDIENTE_PAGO,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    startedAt: null,
    dueAt: null,
    applicantName: 'Ana Pérez',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. 1',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: 'ana@sigitse.pe',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Bodega San Miguel SAC',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. La Marina 400',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Bodega',
    establishmentOpeningHours: '08:00-20:00',
    establishmentArea: 60,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    riskLevel: 'BAJO',
    procedureCode: 'SIG_ITSE_B',
    ...overrides,
  };
}

describe('CitizenRequestsView', () => {
  afterEach(() => {
    cleanup();
  });

  const noop = () => {};

  it('renders loading, error retry, and empty states properly', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onNewDraft = vi.fn();

    const { rerender } = render(
      <CitizenRequestsView
        requests={[]}
        loading
        error=""
        onRetry={onRetry}
        onNewDraft={onNewDraft}
        onViewDetail={noop}
        onCompleteSubmission={noop}
        onRespondDocumentRequirement={noop}
        onSubsanate={noop}
      />,
    );
    expect(screen.getByText('Cargando tus solicitudes ITSE...')).toBeInTheDocument();

    rerender(
      <CitizenRequestsView
        requests={[]}
        loading={false}
        error="Error de red temporal"
        onRetry={onRetry}
        onNewDraft={onNewDraft}
        onViewDetail={noop}
        onCompleteSubmission={noop}
        onRespondDocumentRequirement={noop}
        onSubsanate={noop}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Error de red temporal');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <CitizenRequestsView
        requests={[]}
        loading={false}
        error=""
        onRetry={onRetry}
        onNewDraft={onNewDraft}
        onViewDetail={noop}
        onCompleteSubmission={noop}
        onRespondDocumentRequirement={noop}
        onSubsanate={noop}
      />,
    );
    expect(screen.getByText('Aún no tienes solicitudes enviadas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Crear primera solicitud/i }));
    expect(onNewDraft).toHaveBeenCalledTimes(1);
  });

  it('renders citizen cards with state-appropriate primary actions', async () => {
    const user = userEvent.setup();
    const onCompleteSubmission = vi.fn();
    const onSubsanate = vi.fn();
    const onViewDetail = vi.fn();

    const pendingPay = makeCitizenRequest({ id: 12, status: RequestStatus.PENDIENTE_PAGO });
    const observed = makeCitizenRequest({
      id: 15,
      title: 'Cafetería Central',
      status: RequestStatus.OBSERVADO,
      dueAt: '2026-12-28T00:00:00.000Z',
    });

    render(
      <CitizenRequestsView
        requests={[pendingPay, observed]}
        loading={false}
        error=""
        onRetry={noop}
        onNewDraft={noop}
        onViewDetail={onViewDetail}
        onCompleteSubmission={onCompleteSubmission}
        onRespondDocumentRequirement={noop}
        onSubsanate={onSubsanate}
      />,
    );

    expect(screen.getByText('Bodega San Miguel')).toBeInTheDocument();
    expect(screen.getByText('Cafetería Central')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Pagar y presentar/i }));
    expect(onCompleteSubmission).toHaveBeenCalledWith(pendingPay);

    await user.click(screen.getByRole('button', { name: /Subsanar observaciones/i }));
    expect(onSubsanate).toHaveBeenCalledWith(observed);

    await user.click(screen.getAllByRole('button', { name: /Ver detalle/i })[0]);
    expect(onViewDetail).toHaveBeenCalledWith(12);
  });
});
