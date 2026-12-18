// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { RequestStatus, type ItseRequest } from '../types';
import { ReviewModal } from './ReviewModal';

vi.mock('../api/axios', () => ({
  default: {
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

function makeReviewRequest(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 50,
    title: 'Clínica Dental',
    expedienteNumber: 'EXP-2026-000050',
    status: RequestStatus.EN_REVISION,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['SALUD'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    startedAt: '2026-12-02T10:00:00.000Z',
    dueAt: '2026-12-30T00:00:00.000Z',
    applicantName: 'Mario Silva',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. 1',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: 'mario@sigitse.pe',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Clínica Silva SAC',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. Universitaria 300',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Odontología',
    establishmentOpeningHours: '08:00-20:00',
    establishmentArea: 95,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    riskLevel: 'MEDIO',
    inspectorId: 7,
    inspector: { id: 7, name: 'Inspector Uno', email: 'i1@sigitse.pe' },
    inspectionRespondedAt: '2026-12-10T10:00:00.000Z',
    inspectionResult: 'CON_OBSERVACIONES',
    inspectionObservation: 'Falta señalización en pasadizo.',
    inspectionCatalog: {
      catalogVersion: 'CAT-ITSE-POST-2018',
      preChecks: { riskMatchesEstablishment: true, establishmentImplemented: true },
      items: [
        {
          code: 'K52',
          status: 'NO_CUMPLE',
          detail: 'Señalización de evacuación faltante.',
          noPhotoReason: null,
        },
      ],
      outcome: {
        applicantConformity: 'CONFORME',
        deliveryReceiptStatus: 'ENTREGADO',
        deliveryReceiptNote: null,
        panelNoPhotoReason: null,
        compliesRelevantSafety: true,
        hasMinorObservations: true,
      },
    },
    ...overrides,
  };
}

describe('ReviewModal', () => {
  const patchMock = vi.mocked(api.patch);
  const postMock = vi.mocked(api.post);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('prevents approval when inspection has observations and submits OBSERVADO with lifting days', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    const onClose = vi.fn();
    patchMock.mockResolvedValueOnce({ data: {} });

    render(
      <ReviewModal
        request={makeReviewRequest()}
        isOpen
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    );

    const actionSelect = screen.getByLabelText(/Dictamen de la revisión/i) as HTMLSelectElement;
    expect(actionSelect.value).toBe(RequestStatus.OBSERVADO);
    expect(
      screen.queryByRole('option', { name: /Aprobar y emitir certificado/i }),
    ).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/Plazo de levantamiento de observaciones/i),
      '3',
    );
    await user.click(screen.getByRole('button', { name: 'Emitir dictamen' }));

    await waitFor(() => {
      expect(patchMock).toHaveBeenCalledWith(
        '/itse/50/review',
        expect.objectContaining({
          action: RequestStatus.OBSERVADO,
          liftingBusinessDays: 3,
        }),
      );
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('requires at least one category and observation note when rejecting, and supports generating technical report before approval', async () => {
    const user = userEvent.setup();
    const conformeReq = makeReviewRequest({
      inspectionResult: 'CONFORME',
      inspectionObservation: '',
      inspectionCatalog: {
        catalogVersion: 'CAT-ITSE-POST-2018',
        preChecks: { riskMatchesEstablishment: true, establishmentImplemented: true },
        items: [{ code: 'K01', status: 'CUMPLE', detail: null, noPhotoReason: null }],
        outcome: {
          applicantConformity: 'CONFORME',
          deliveryReceiptStatus: 'ENTREGADO',
          deliveryReceiptNote: null,
          panelNoPhotoReason: null,
          compliesRelevantSafety: true,
          hasMinorObservations: false,
        },
      },
    });
    postMock.mockResolvedValueOnce({
      data: {
        ...conformeReq,
        latestTechnicalReport: {
          id: 9,
          reportNumber: 'INF-2026-9',
          version: 1,
          snapshotHash: 'hash',
          photoCount: 1,
          generatedAt: '2026-12-18T10:00:00.000Z',
          generatedBy: 'Inspector Uno',
        },
      },
    });

    render(
      <ReviewModal
        request={conformeReq}
        isOpen
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Generar informe técnico' }));
    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('/itse/50/technical-report');
    });
    expect(screen.getByText(/INF-2026-9/)).toBeInTheDocument();

    // Switch to RECHAZADO without categories to test guard
    await user.selectOptions(
      screen.getByLabelText(/Dictamen de la revisión/i),
      RequestStatus.RECHAZADO,
    );
    const form = document.getElementById('review-modal-form') as HTMLFormElement;
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Selecciona al menos una categoría observada.',
    );
  });
});
