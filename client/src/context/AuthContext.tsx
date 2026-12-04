import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, tokenStore } from '../lib/api';
import { connectSocket } from '../lib/socket';
import type { User } from '../lib/types';

interface Session {
  token: string;
  user: User;
}

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  login: (email: string, password: string, role?: User['role']) => Promise<User>;
  register: (kind: 'patient' | 'doctor', data: Record<string, unknown>) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  // Restore the session on page load
  useEffect(() => {
    const token = tokenStore.get();
    connectSocket(token);
    if (!token) {
      setReady(true);
      return;
    }
    api
      .get<{ user: User }>('/auth/me')
      .then((r) => setUser(r.user))
      .catch(() => {
        tokenStore.clear();
        connectSocket(null);
      })
      .finally(() => setReady(true));
  }, []);

  const startSession = useCallback((s: Session) => {
    tokenStore.set(s.token);
    connectSocket(s.token);
    setUser(s.user);
    return s.user;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      login: async (email, password, role) => startSession(await api.post<Session>('/auth/login', { email, password, role })),
      register: async (kind, data) => startSession(await api.post<Session>(kind === 'doctor' ? '/auth/register-doctor' : '/auth/register', data)),
      logout: () => {
        tokenStore.clear();
        connectSocket(null);
        setUser(null);
      },
    }),
    [user, ready, startSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Where each role lands after signing in */
export function homeFor(user: User | null) {
  if (!user) return '/';
  if (user.role === 'doctor') return '/doctor';
  if (user.role === 'secretary') return '/reception';
  return '/appointments';
}
