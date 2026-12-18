// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { RequestStatus, type ItseRequest } from '../types';
import { AssignInspectorModal } from './AssignInspectorModal';

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

function makeAssignableRequest(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 40,
    title: 'Zapatería Lima',
    expedienteNumber: 'EXP-2026-000040',
    status: RequestStatus.PENDIENTE,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    startedAt: '2026-12-01T10:00:00.000Z',
    dueAt: '2026-12-28T00:00:00.000Z',
    applicantName: 'Rosa Díaz',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. 1',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: 'rosa@sigitse.pe',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Zapatería Lima SAC',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. La Marina 800',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Calzado',
    establishmentOpeningHours: '09:00-20:00',
    establishmentArea: 70,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    riskLevel: 'BAJO',
    ...overrides,
  };
}

describe('AssignInspectorModal', () => {
  const getMock = vi.mocked(api.get);
  const patchMock = vi.mocked(api.patch);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('preselects lowest-load inspector, loads schedule slots, and submits visit schedule', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    const onClose = vi.fn();

    getMock.mockImplementation(async (url: string) => {
      if (url === '/itse/inspectors') {
        return {
          data: [
            { id: 7, name: 'Inspector Uno', email: 'i1@sigitse.pe', activeAssignments: 1 },
            { id: 8, name: 'Inspector Dos', email: 'i2@sigitse.pe', activeAssignments: 4 },
          ],
        };
      }
      return { data: [] };
    });
    patchMock.mockResolvedValueOnce({ data: {} });

    render(
      <AssignInspectorModal
        request={makeAssignableRequest()}
        isOpen
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Inspector Uno \(1 expediente activo\)/)).toBeInTheDocument();
    });

    const select = screen.getByLabelText(/Inspector disponible/i) as HTMLSelectElement;
    expect(select.value).toBe('7');

    await user.click(screen.getByRole('button', { name: 'Confirmar asignación y agenda' }));

    await waitFor(() => {
      expect(patchMock).toHaveBeenCalledWith(
        '/itse/40/assign-inspector',
        expect.objectContaining({
          inspectorId: 7,
          startTime: '09:00',
          endTime: '10:30',
          visitType: 'INICIAL',
        }),
      );
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('requires justification notes when rescheduling an existing EN_REVISION visit', async () => {
    getMock.mockResolvedValue({ data: [{ id: 7, name: 'Inspector Uno', email: 'i1@sigitse.pe', activeAssignments: 1 }] });

    render(
      <AssignInspectorModal
        request={makeAssignableRequest({
          status: RequestStatus.EN_REVISION,
          inspectorId: 7,
        })}
        isOpen
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Confirmar reprogramación' })).not.toBeDisabled();
    });

    const form = document.getElementById('assign-inspector-form') as HTMLFormElement;
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Indica el motivo de la reprogramación o reasignación de visita.',
    );
    expect(patchMock).not.toHaveBeenCalled();
  });

  it('shows loading indicators and avoids empty-state flashes while inspectors or schedule requests are pending', async () => {
    getMock.mockImplementation(() => new Promise(() => {}));

    render(
      <AssignInspectorModal
        request={makeAssignableRequest({
          status: RequestStatus.EN_REVISION,
          inspectorId: 7,
        })}
        isOpen
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    expect(screen.getByText('Cargando inspectores...')).toBeInTheDocument();
    expect(screen.getByText('Consultando agenda...')).toBeInTheDocument();
    expect(
      screen.queryByText('No hay inspectores registrados en el sistema.'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('Sin otras visitas programadas en esta fecha.'),
    ).not.toBeInTheDocument();
  });
});
