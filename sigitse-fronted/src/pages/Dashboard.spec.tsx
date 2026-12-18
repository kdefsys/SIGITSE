// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { AuthContext } from '../context/auth-context';
import { Role, type User } from '../types';
import { Dashboard } from './Dashboard';

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

function renderDashboard(user: User) {
  return render(
    <AuthContext.Provider
      value={{
        user,
        token: 'jwt-test-token',
        login: vi.fn(),
        updateUser: vi.fn(),
        logout: vi.fn(),
        isAuthenticated: true,
      }}
    >
      <Dashboard />
    </AuthContext.Provider>,
  );
}

describe('Dashboard loading and race-condition guards', () => {
  const getMock = vi.mocked(api.get);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows loading state for ADMIN while /admin/users is pending and avoids flashing empty users message', async () => {
    let resolveUsers!: (val: { data: unknown[] }) => void;
    const usersPromise = new Promise<{ data: unknown[] }>((resolve) => {
      resolveUsers = resolve;
    });

    getMock.mockImplementation(async (url: string) => {
      if (url === '/users/me') {
        return {
          data: {
            id: 1,
            name: 'Admin Demo',
            email: 'admin.demo@sigitse.pe',
            documentType: 'DNI',
            documentNumber: '11223344',
            address: 'Av. 1',
            phone: '+51999000111',
            phoneCountry: 'PE',
          },
        };
      }
      if (url === '/admin/users') {
        return usersPromise;
      }
      return { data: [] };
    });

    renderDashboard({
      id: 1,
      name: 'Admin Demo',
      email: 'admin.demo@sigitse.pe',
      role: Role.ADMIN,
    });

    expect(screen.getByText('Cargando usuarios...')).toBeInTheDocument();
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(screen.queryByText('No hay usuarios registrados.')).not.toBeInTheDocument();

    resolveUsers({
      data: [
        {
          id: 1,
          name: 'Admin Demo',
          email: 'admin.demo@sigitse.pe',
          role: Role.ADMIN,
          createdAt: '2026-12-17T00:00:00.000Z',
        },
      ],
    });

    await waitFor(() => {
      expect(screen.getByText('1 usuarios')).toBeInTheDocument();
    });
    expect(screen.getAllByText('Admin Demo').length).toBeGreaterThan(0);
  });

  it('shows loading state instead of empty queue flash when FUNCIONARIO clicks Reintentar', async () => {
    const user = userEvent.setup();
    let itseCalls = 0;
    let resolveRetry!: (val: { data: unknown[] }) => void;

    getMock.mockImplementation(async (url: string) => {
      if (url === '/users/me') {
        return {
          data: {
            id: 2,
            name: 'Funcionario Demo',
            email: 'funcionario.demo@sigitse.pe',
            documentType: 'DNI',
            documentNumber: '22334455',
            address: 'Av. Municipal',
            phone: '+51999000222',
            phoneCountry: 'PE',
          },
        };
      }
      if (url === '/itse') {
        itseCalls += 1;
        if (itseCalls === 1) {
          throw new Error('Network error');
        }
        return new Promise((resolve) => {
          resolveRetry = resolve;
        });
      }
      return { data: [] };
    });

    renderDashboard({
      id: 2,
      name: 'Funcionario Demo',
      email: 'funcionario.demo@sigitse.pe',
      role: Role.FUNCIONARIO,
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(screen.getByRole('status')).toHaveTextContent('Cargando bandeja de expedientes...');
    expect(screen.queryByText('No hay expedientes en cola')).not.toBeInTheDocument();

    resolveRetry({ data: [] });

    await waitFor(() => {
      expect(screen.getByText('No hay expedientes en cola')).toBeInTheDocument();
    });
  });

  it('shows profile loading indicator while /users/me is pending and mounts prefilled MyProfile once resolved', async () => {
    const user = userEvent.setup();
    let resolveProfile!: (val: { data: unknown }) => void;
    const profilePromise = new Promise<{ data: unknown }>((resolve) => {
      resolveProfile = resolve;
    });

    getMock.mockImplementation(async (url: string) => {
      if (url === '/users/me') {
        return profilePromise;
      }
      return { data: [] };
    });

    renderDashboard({
      id: 3,
      name: 'Administrado Demo',
      email: 'administrado.demo@sigitse.pe',
      role: Role.ADMINISTRADO,
    });

    await user.click(screen.getByRole('button', { name: 'Mi cuenta' }));
    expect(screen.getByRole('status')).toHaveTextContent('Cargando datos de tu cuenta...');
    expect(screen.queryByLabelText(/Nombre completo/i)).not.toBeInTheDocument();

    resolveProfile({
      data: {
        id: 3,
        name: 'Administrado Demo Verificado',
        email: 'administrado.demo@sigitse.pe',
        documentType: 'DNI',
        documentNumber: '87654321',
        address: 'Av. La Marina 500',
        phone: '+51988777666',
        phoneCountry: 'PE',
      },
    });

    await waitFor(() => {
      expect(screen.getByLabelText(/Nombre completo/i)).toHaveValue(
        'Administrado Demo Verificado',
      );
    });
    expect(screen.getByLabelText(/Número de documento/i)).toHaveValue('87654321');
  });
});
