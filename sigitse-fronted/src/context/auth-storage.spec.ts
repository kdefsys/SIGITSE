import { describe, expect, it } from 'vitest';
import { Role } from '../types';
import {
  clearLegacyLocalSession,
  clearStoredSession,
  readStoredSession,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from './auth-storage';

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

describe('auth-storage', () => {
  it('returns valid token and user when stored payload matches contract', () => {
    const validUser = {
      id: 2,
      name: 'Funcionario',
      email: 'funcionario@example.com',
      role: Role.FUNCIONARIO,
    };
    const storage = makeMemoryStorage({
      [TOKEN_STORAGE_KEY]: 'jwt.token.value',
      [USER_STORAGE_KEY]: JSON.stringify(validUser),
    });

    expect(readStoredSession(storage)).toEqual({
      token: 'jwt.token.value',
      user: validUser,
    });
  });

  it('clears storage and falls back to null when JSON is corrupt or user shape is invalid', () => {
    const corrupt = makeMemoryStorage({
      [TOKEN_STORAGE_KEY]: 'jwt.token.value',
      [USER_STORAGE_KEY]: '{not-valid-json',
    });
    expect(readStoredSession(corrupt)).toEqual({ token: null, user: null });
    expect(corrupt.dump()).toEqual({});

    const badRole = makeMemoryStorage({
      [TOKEN_STORAGE_KEY]: 'jwt.token.value',
      [USER_STORAGE_KEY]: JSON.stringify({
        id: 2,
        name: 'X',
        email: 'x@example.com',
        role: 'UNKNOWN_ROLE',
      }),
    });
    expect(readStoredSession(badRole)).toEqual({ token: null, user: null });
    expect(badRole.dump()).toEqual({});

    const missingUser = makeMemoryStorage({
      [TOKEN_STORAGE_KEY]: 'jwt.token.value',
    });
    expect(readStoredSession(missingUser)).toEqual({ token: null, user: null });
    expect(missingUser.dump()).toEqual({});
  });

  it('ignores storage exceptions gracefully in clearStoredSession and clearLegacyLocalSession', () => {
    expect(() =>
      clearStoredSession({
        removeItem: () => {
          throw new Error('blocked');
        },
      }),
    ).not.toThrow();

    const removedKeys: string[] = [];
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          removeItem: (key: string) => removedKeys.push(key),
        },
      },
    });
    try {
      clearLegacyLocalSession();
      expect(removedKeys).toEqual([TOKEN_STORAGE_KEY, USER_STORAGE_KEY]);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: originalWindow,
      });
    }
  });
});
