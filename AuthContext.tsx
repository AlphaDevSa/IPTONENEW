import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  whatsappNumber: string;
  role: 'admin' | 'affiliate';
  isActive: boolean;
  emailVerified: boolean;
  isPrimaryAdmin?: boolean;
}

interface SignUpDetails {
  name: string;
  lastName: string;
  whatsappNumber: string;
  email: string;
  password: string;
}

export type WelcomeEmailStatus = 'sent' | 'not_configured' | 'no_template' | 'failed';

export interface RegistrationResult {
  user: AuthUser;
  welcomeEmailStatus: WelcomeEmailStatus;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoaded: boolean;
  refresh: () => Promise<AuthUser | null>;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (details: SignUpDetails) => Promise<RegistrationResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function authRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload as T;
}

export const AuthProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const result = await authRequest<{ user: AuthUser }>('/api/auth/me');
      setUser(result.user);
      return result.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await authRequest<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (details: SignUpDetails) => {
    const result = await authRequest<RegistrationResult>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(details),
    });
    setUser(result.user);
    return result;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, isLoaded, refresh, login, register, logout }), [
    user, isLoaded, refresh, login, register, logout,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
