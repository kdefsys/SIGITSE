// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider } from './AuthContext';
import { useAuth } from './auth-context';
import {
  AUTH_EXPIRED_EVENT,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from './auth-storage';
import { Role } from '../types';

function AuthProbe() {
  const { user, token, isAuthenticated, login, updateUser, logout } = useAuth();
  return (
    <div>
      <span data-testid="auth-state">{isAuthenticated ? 'AUTH' : 'ANON'}</span>
      <span data-testid="user-name">{user?.name ?? 'NONE'}</span>
      <span data-testid="token-val">{token ?? 'NONE'}</span>
      <button
        type="button"
        onClick={() =>
          login('jwt-token-1', {
            id: 5,
            name: 'Ana Pérez',
            email: 'ana@sigitse.pe',
            role: Role.ADMINISTRADO,
          })
        }
      >
        Entrar
      </button>
      <button
        type="button"
        onClick={() =>
          updateUser({
            id: 5,
            name: 'Ana María Pérez',
            email: 'ana@sigitse.pe',
            role: Role.ADMINISTRADO,
          })
        }
      >
        Actualizar
      </button>
      <button type="button" onClick={logout}>
        Salir
      </button>
    </div>
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('clears legacy localStorage session on boot and manages login, profile updates, and logout', () => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, 'legacy-token');
    window.localStorage.setItem(USER_STORAGE_KEY, '{"id":1}');

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('auth-state')).toHaveTextContent('ANON');

    act(() => {
      screen.getByText('Entrar').click();
    });
    expect(screen.getByTestId('auth-state')).toHaveTextContent('AUTH');
    expect(screen.getByTestId('user-name')).toHaveTextContent('Ana Pérez');
    expect(window.sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('jwt-token-1');

    act(() => {
      screen.getByText('Actualizar').click();
    });
    expect(screen.getByTestId('user-name')).toHaveTextContent('Ana María Pérez');

    act(() => {
      screen.getByText('Salir').click();
    });
    expect(screen.getByTestId('auth-state')).toHaveTextContent('ANON');
    expect(window.sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('logs out automatically when AUTH_EXPIRED_EVENT is dispatched', () => {
    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    act(() => {
      screen.getByText('Entrar').click();
    });
    expect(screen.getByTestId('auth-state')).toHaveTextContent('AUTH');

    act(() => {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    });
    expect(screen.getByTestId('auth-state')).toHaveTextContent('ANON');
  });
});
