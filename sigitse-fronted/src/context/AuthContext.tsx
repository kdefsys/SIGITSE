import React, { useCallback, useEffect, useState } from 'react';
import { AuthContext } from './auth-context';
import {
  AUTH_EXPIRED_EVENT,
  clearLegacyLocalSession,
  clearStoredSession,
  getSessionStorage,
  readStoredSession,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from './auth-storage';
import type { User } from '../types';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [initialSession] = useState(() => {
    clearLegacyLocalSession();
    return readStoredSession(getSessionStorage());
  });
  const [token, setToken] = useState<string | null>(initialSession.token);
  const [user, setUser] = useState<User | null>(initialSession.user);

  const login = useCallback((newToken: string, newUser: User) => {
    clearLegacyLocalSession();
    const storage = getSessionStorage();
    storage.setItem(TOKEN_STORAGE_KEY, newToken);
    storage.setItem(USER_STORAGE_KEY, JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  }, []);

  const logout = useCallback(() => {
    clearStoredSession(getSessionStorage());
    clearLegacyLocalSession();
    setToken(null);
    setUser(null);
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    getSessionStorage().setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
  }, []);

  useEffect(() => {
    const handleExpired = () => {
      logout();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    };
  }, [logout]);

  return (
    <AuthContext.Provider value={{ user, token, login, updateUser, logout, isAuthenticated: Boolean(token && user) }}>
      {children}
    </AuthContext.Provider>
  );
};
