// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { AuthContext } from '../context/auth-context';
import { RequestStatus, Role, type ItseRequest } from '../types';
import { InspectionWorkspaceView } from './InspectionWorkspaceView';
import { RequestDetailView } from './RequestDetailView';
import { VerifyLiftingModal } from './VerifyLiftingModal';

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

function makeRequestDetail(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 71,
    title: 'Cafetería Maranga',
    expedienteNumber: 'EXP-2026-000071',
    status: RequestStatus.EN_REVISION,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    startedAt: '2026-12-02T10:00:00.000Z',
    dueAt: '2026-12-28T00:00:00.000Z',
    applicantName: 'Lucía Paredes',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. La Marina 250',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: 'lucia@sigitse.pe',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Maranga Café SAC',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. Universitaria 320',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Cafetería',
    establishmentOpeningHours: '08:00-21:00',
    establishmentArea: 95,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    riskLevel: 'BAJO',
    procedureCode: 'SIG_ITSE_B',
    documents: [],
    payments: [],
    history: [],
    visits: [],
    inspectionPhotos: [],
    ...overrides,
  };
}

function renderWithAuth(ui: React.ReactElement, role: Role = Role.FUNCIONARIO) {
  return render(
    <AuthContext.Provider
      value={{
        user: {
          id: 7,
          name: 'Operador Demo',
          email: 'op@sigitse.pe',
          role,
        },
        token: 'jwt-test',
        login: vi.fn(),
        updateUser: vi.fn(),
        logout: vi.fn(),
        isAuthenticated: true,
      }}
    >
      {ui}
    </AuthContext.Provider>,
  );
}

describe('Async view loaders and error states', () => {
  const getMock = vi.mocked(api.get);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('RequestDetailView shows loading indicator, handles fetch error, and renders request detail on success', async () => {
    let resolveReq!: (val: { data: ItseRequest }) => void;
    getMock
      .mockImplementationOnce(
        () =>
          new Promise<{ data: ItseRequest }>((resolve) => {
            resolveReq = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('Network down'));

    const { rerender } = renderWithAuth(
      <RequestDetailView requestId={71} onBack={vi.fn()} />,
    );

    expect(screen.getByText('Cargando expediente #71...')).toBeInTheDocument();

    resolveReq({ data: makeRequestDetail() });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Cafetería Maranga' })).toBeInTheDocument();
    });
    expect(screen.getByText(/EXP-2026-000071/)).toBeInTheDocument();

    rerender(
      <AuthContext.Provider
        value={{
          user: { id: 7, name: 'Operador Demo', email: 'op@sigitse.pe', role: Role.FUNCIONARIO },
          token: 'jwt-test',
          login: vi.fn(),
          updateUser: vi.fn(),
          logout: vi.fn(),
          isAuthenticated: true,
        }}
      >
        <RequestDetailView requestId={72} onBack={vi.fn()} />
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'No se pudo cargar el detalle del expediente.',
      );
    });
  });

  it('VerifyLiftingModal shows loading state, surfaces fetch errors with retry, and renders lifting summary', async () => {
    let resolveModal!: (val: { data: ItseRequest }) => void;
    getMock
      .mockImplementationOnce(
        () =>
          new Promise<{ data: ItseRequest }>((resolve) => {
            resolveModal = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('Backend down'));

    const { rerender } = renderWithAuth(
      <VerifyLiftingModal requestId={71} isOpen onClose={vi.fn()} onSuccess={vi.fn()} />,
      Role.INSPECTOR,
    );

    expect(screen.getByText('Cargando información del expediente...')).toBeInTheDocument();
    expect(screen.getByText('Cargando expediente...')).toBeInTheDocument();

    resolveModal({
      data: makeRequestDetail({
        status: RequestStatus.LEVANTAMIENTO_PRESENTADO,
        observationLifting: {
          id: 9,
          status: 'PRESENTADO',
          grantedBusinessDays: 2,
          publishedAt: '2026-12-18T10:00:00.000Z',
          dueAt: '2026-12-22T00:00:00.000Z',
          originVisitId: 5,
          responseNote: 'Se instaló señalización fotoluminiscente.',
          respondedAt: '2026-12-19T12:00:00.000Z',
          isLate: false,
          verificationMode: null,
          verificationStartedAt: null,
          verificationVisitId: null,
          resolutionSummary: null,
          resolvedAt: null,
          items: [
            {
              id: 1,
              itemCode: 'K52',
              itemLabel: 'Señalización de evacuación',
              originalDetail: 'Señalización faltante',
              applicantResponse: 'Instalada en ingreso y pasillo',
              outcome: 'PENDIENTE',
              verificationNote: null,
              verificationMode: null,
              evidenceSummary: null,
              verifiedAt: null,
              createdAt: '2026-12-18T10:00:00.000Z',
            },
          ],
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getByText(/Cafetería Maranga · Evaluación de correcciones/)).toBeInTheDocument();
    });

    rerender(
      <AuthContext.Provider
        value={{
          user: { id: 7, name: 'Inspector Demo', email: 'i@sigitse.pe', role: Role.INSPECTOR },
          token: 'jwt-test',
          login: vi.fn(),
          updateUser: vi.fn(),
          logout: vi.fn(),
          isAuthenticated: true,
        }}
      >
        <VerifyLiftingModal requestId={99} isOpen onClose={vi.fn()} onSuccess={vi.fn()} />
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'No se pudo cargar el detalle del levantamiento.',
      );
    });
  });

  it('InspectionWorkspaceView shows loading state, renders error on failure, and hydrates catalog on success', async () => {
    let resolveWs!: (val: { data: ItseRequest }) => void;
    getMock
      .mockImplementationOnce(
        () =>
          new Promise<{ data: ItseRequest }>((resolve) => {
            resolveWs = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('500'));

    const { rerender } = renderWithAuth(
      <InspectionWorkspaceView requestId={71} onBack={vi.fn()} onCompleted={vi.fn()} />,
      Role.INSPECTOR,
    );

    expect(
      screen.getByText(/Cargando hoja de verificación CAT-ITSE-POST-2018/i),
    ).toBeInTheDocument();

    resolveWs({ data: makeRequestDetail() });
    await waitFor(() => {
      expect(screen.getByText(/Cafetería Maranga/)).toBeInTheDocument();
    });

    rerender(
      <AuthContext.Provider
        value={{
          user: { id: 7, name: 'Inspector Demo', email: 'i@sigitse.pe', role: Role.INSPECTOR },
          token: 'jwt-test',
          login: vi.fn(),
          updateUser: vi.fn(),
          logout: vi.fn(),
          isAuthenticated: true,
        }}
      >
        <InspectionWorkspaceView requestId={88} onBack={vi.fn()} onCompleted={vi.fn()} />
      </AuthContext.Provider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'No se pudo cargar la hoja de inspección.',
      );
    });
  });
});
