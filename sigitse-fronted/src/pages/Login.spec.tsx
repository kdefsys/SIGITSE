// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { AuthContext } from '../context/auth-context';
import { Role } from '../types';
import { Login } from './Login';

vi.mock('../api/axios', () => ({
  default: {
    post: vi.fn(),
  },
}));

describe('Login page', () => {
  const loginMock = vi.fn();
  const postMock = vi.mocked(api.post);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  function renderLogin() {
    return render(
      <AuthContext.Provider
        value={{
          user: null,
          token: null,
          login: loginMock,
          updateUser: vi.fn(),
          logout: vi.fn(),
          isAuthenticated: false,
        }}
      >
        <Login />
      </AuthContext.Provider>,
    );
  }

  it('switches from home to login mode, submits credentials, and calls AuthContext login', async () => {
    const user = userEvent.setup();
    postMock.mockResolvedValueOnce({
      data: {
        token: { access_token: 'jwt-123' },
        user: {
          id: 9,
          name: 'Funcionario',
          email: 'func@sigitse.pe',
          role: Role.FUNCIONARIO,
        },
      },
    });

    renderLogin();
    await user.click(screen.getAllByRole('button', { name: 'Iniciar sesión' })[0]);

    await user.type(screen.getByLabelText(/Correo electrónico/i), 'func@sigitse.pe');
    await user.type(screen.getByLabelText(/Contraseña/i), 'SigitseDemo2026!');

    const form = screen.getByLabelText(/Correo electrónico/i).closest('form') as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith('/auth/login', {
        email: 'func@sigitse.pe',
        password: 'SigitseDemo2026!',
      });
    });
    expect(loginMock).toHaveBeenCalledWith('jwt-123', {
      id: 9,
      name: 'Funcionario',
      email: 'func@sigitse.pe',
      role: Role.FUNCIONARIO,
    });
  });

  it('validates password mismatch in register mode and surfaces backend error messages on failure', async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getAllByRole('button', { name: 'Crear cuenta' })[0]);
    await user.type(screen.getByLabelText(/Nombre completo/i), 'Ana Pérez');
    await user.type(screen.getByLabelText(/N\.° de documento/i), '44556677');
    await user.type(screen.getByLabelText(/Domicilio/i), 'Av. Lima 100');
    await user.type(screen.getByLabelText(/^Teléfono/i), '999888777');
    await user.type(screen.getByLabelText(/Correo electrónico/i), 'ana@sigitse.pe');
    await user.type(screen.getByLabelText(/^Contraseña/i), 'ClaveSegura2026!');
    await user.type(screen.getByLabelText(/Confirmar contraseña/i), 'OtraClave2026!');

    const form = screen.getByLabelText(/Correo electrónico/i).closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent('Las contraseñas no coinciden.');
    expect(postMock).not.toHaveBeenCalled();

    // Fix confirm password and test API error propagation
    await user.clear(screen.getByLabelText(/Confirmar contraseña/i));
    await user.type(screen.getByLabelText(/Confirmar contraseña/i), 'ClaveSegura2026!');
    const axiosErr = new AxiosError('Conflict', '409', undefined, undefined, {
      data: { message: 'El correo ya está registrado' },
      status: 409,
      statusText: 'Conflict',
      headers: {},
      config: {} as never,
    });
    postMock.mockRejectedValueOnce(axiosErr);

    fireEvent.submit(form);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('El correo ya está registrado');
    });
  });
});
