import { Role, type User } from '../types';

export const AUTH_EXPIRED_EVENT = 'sigitse:auth-expired';
export const TOKEN_STORAGE_KEY = 'token';
export const USER_STORAGE_KEY = 'user';

const VALID_ROLES = new Set<string>(Object.values(Role));

type StorageReader = Pick<Storage, 'getItem' | 'removeItem'>;

function isValidStoredUser(value: unknown): value is User {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'number' &&
    Number.isFinite(candidate.id) &&
    typeof candidate.name === 'string' &&
    typeof candidate.email === 'string' &&
    candidate.email.trim().length > 0 &&
    typeof candidate.role === 'string' &&
    VALID_ROLES.has(candidate.role)
  );
}

export function clearStoredSession(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(TOKEN_STORAGE_KEY);
    storage.removeItem(USER_STORAGE_KEY);
  } catch {
    // ignore storage access errors
  }
}

export function getSessionStorage(): Storage {
  return window.sessionStorage;
}

export function clearLegacyLocalSession(): void {
  if (typeof window === 'undefined') return;
  try {
    clearStoredSession(window.localStorage);
  } catch {
    // ignore storage access errors
  }
}

export function readStoredSession(
  storage: StorageReader,
): { token: string | null; user: User | null } {
  try {
    const token = storage.getItem(TOKEN_STORAGE_KEY);
    const rawUser = storage.getItem(USER_STORAGE_KEY);

    if (!token || !token.trim() || !rawUser) {
      if (token || rawUser) {
        clearStoredSession(storage);
      }
      return { token: null, user: null };
    }

    const parsed: unknown = JSON.parse(rawUser);
    if (!isValidStoredUser(parsed)) {
      clearStoredSession(storage);
      return { token: null, user: null };
    }

    return { token, user: parsed };
  } catch {
    clearStoredSession(storage);
    return { token: null, user: null };
  }
}
