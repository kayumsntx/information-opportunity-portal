'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { API_BASE_URL, clearAuthTokens, fetchApi, setAuthTokens } from './api';

export interface UserProfile {
  id: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  phone: string | null;
  status: string;
  emailVerified: boolean;
  roles: string[];
  profile: UserProfile | null;
  createdAt: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  phone?: string;
}

interface AuthResponse {
  user: AuthUser;
  tokens: {
    accessToken: string;
    refreshToken: string;
  };
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  hasRole: (role: string) => boolean;
  hasAnyRole: (roles: string[]) => boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getDefaultDashboardPath(roles: string[]): string {
  if (roles.includes('SUPER_ADMIN')) return '/admin';
  if (roles.includes('CATEGORY_AUTHOR')) return '/author/dashboard';
  return '/dashboard';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    await Promise.resolve();
    if (typeof window === 'undefined') {
      setIsLoading(false);
      return null;
    }

    const accessToken = localStorage.getItem('access_token');
    const refreshToken = localStorage.getItem('refresh_token');

    if (!accessToken && !refreshToken) {
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const me = await fetchApi<AuthUser>('/api/v1/auth/me');
      setUser(me);
      return me;
    } catch {
      clearAuthTokens();
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) {
        await refreshUser();
      }
    };
    void init();

    const handleAuthChange = () => {
      const hasToken =
        typeof window !== 'undefined' &&
        (Boolean(localStorage.getItem('access_token')) ||
          Boolean(localStorage.getItem('refresh_token')));
      if (!hasToken) {
        setUser(null);
        setIsLoading(false);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'access_token' || e.key === 'refresh_token') {
        void refreshUser();
      }
    };

    window.addEventListener('auth:changed', handleAuthChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      active = false;
      window.removeEventListener('auth:changed', handleAuthChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const data = await fetchApi<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
    setAuthTokens(data.tokens.accessToken, data.tokens.refreshToken);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<AuthUser> => {
    const data = await fetchApi<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        email: payload.email.trim(),
      }),
    });
    setAuthTokens(data.tokens.accessToken, data.tokens.refreshToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken =
      typeof window !== 'undefined' ? localStorage.getItem('refresh_token') : null;
    try {
      if (refreshToken) {
        await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
      }
    } catch {
      // Best-effort server revocation; always clear local tokens
    } finally {
      clearAuthTokens();
      setUser(null);
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await fetchApi('/api/v1/auth/logout-all', { method: 'POST' });
    } catch {
      // Best-effort server revocation
    } finally {
      clearAuthTokens();
      setUser(null);
    }
  }, []);

  const hasRole = useCallback(
    (role: string) => Boolean(user?.roles?.includes(role)),
    [user],
  );

  const hasAnyRole = useCallback(
    (roles: string[]) => Boolean(user?.roles?.some((r) => roles.includes(r))),
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        hasRole,
        hasAnyRole,
        login,
        register,
        logout,
        logoutAll,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
