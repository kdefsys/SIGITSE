// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { RequestStatus, type ItseRequest } from '../types';
import { ClassifyRiskModal } from './ClassifyRiskModal';

vi.mock('../api/axios', () => ({
  default: {
    patch: vi.fn(),
  },
}));

function makeClassifyRequest(): ItseRequest {
  return {
    id: 31,
    title: 'Restaurante El Puerto',
    status: RequestStatus.POR_CLASIFICAR,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    startedAt: null,
    dueAt: null,
    applicantName: 'Luis Torres',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. 1',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: 'luis@sigitse.pe',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'El Puerto EIRL',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. Bertolotto 100',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Restaurante',
    establishmentOpeningHours: '10:00-22:00',
    establishmentArea: 140,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    establishmentRiskDeclaration: {
      version: 'ANITSE_20250528_200',
      criteria: { 'COM-7.1': 'APLICA' },
      additionalFactors: { glpOrFuel: false, boiler: false },
      declarationAccepted: true,
    },
    riskAssessment: {
      fireRisk: 'MEDIO',
      collapseRisk: 'BAJO',
      suggestedRiskLevel: 'MEDIO',
      suggestedProcedureCode: 'SIG_ITSE_M',
      suggestedCriterion: 'Matriz Anexo 3: Comercio 7.1 aplica -> Riesgo Medio.',
      matchedCriteria: [{ code: 'COM-7.1', fire: 'MEDIO', collapse: 'BAJO' }],
      additionalFactorsTriggered: [],
    },
  };
}

describe('ClassifyRiskModal', () => {
  const patchMock = vi.mocked(api.patch);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('prefills Annex 3 risk assessment and submits classification patch', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    const onClose = vi.fn();
    patchMock.mockResolvedValueOnce({ data: {} });

    render(
      <ClassifyRiskModal
        request={makeClassifyRequest()}
        isOpen
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    );

    expect(
      screen.getByText('Cálculo automático de Matriz de Riesgos (Anexo 3)'),
    ).toBeInTheDocument();

    const select = screen.getByLabelText(/Nivel de riesgo resultante/i) as HTMLSelectElement;
    expect(select.value).toBe('MEDIO');

    const criterionInput = screen.getByLabelText(
      /Criterio de la Matriz de Riesgos \/ Sustento/i,
    ) as HTMLTextAreaElement;
    expect(criterionInput.value).toContain('Matriz Anexo 3');

    await user.selectOptions(select, 'BAJO');
    await user.click(screen.getByRole('button', { name: 'Registrar clasificación' }));

    await waitFor(() => {
      expect(patchMock).toHaveBeenCalledWith('/itse/31/classify-risk', {
        riskLevel: 'BAJO',
        criterion: 'Matriz Anexo 3: Comercio 7.1 aplica -> Riesgo Medio.',
      });
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
