import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as authService from '../services/authService';
import type { ApiResult, AuthUser } from '../services/authService';
import { processQueue } from '../services/syncService';
import { beginAccountSession, endAccountSession } from '../services/importLocalService';
import { cacheProfile } from '../services/profileService';

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut' | 'unavailable';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login(email: string, password: string): Promise<ApiResult<unknown>>;
  signup(email: string, password: string, displayName?: string): Promise<ApiResult<{ signedIn: boolean }>>;
  logout(): Promise<void>;
  refresh(): Promise<void>;
}

/** Without a provider (tests, prerender) the app behaves as signed-out, local-only. */
const DEFAULT: AuthContextValue = {
  status: 'signedOut',
  user: null,
  login: async () => ({ ok: false, code: 'unavailable', message: authService.ACCOUNTS_UNAVAILABLE_MESSAGE }),
  signup: async () => ({ ok: false, code: 'unavailable', message: authService.ACCOUNTS_UNAVAILABLE_MESSAGE }),
  logout: async () => undefined,
  refresh: async () => undefined,
};

const AuthContext = createContext<AuthContextValue>(DEFAULT);

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  const refresh = useCallback(async () => {
    const res = await authService.me();
    if (res.ok) {
      setUser(res.data.user);
      setStatus('signedIn');
      cacheProfile({ userId: res.data.user.id, displayName: res.data.user.displayName ?? '', phone: res.data.user.phone ?? '' });
    } else {
      setUser(null);
      // Only a real "not signed in" answer forgets the account; being offline keeps the cached name for SOS.
      if (res.code === 'unauthenticated' || res.code === 'unavailable') cacheProfile(null);
      // Network errors keep local-only mode usable; 503 means the backend has no database.
      setStatus(res.code === 'unavailable' ? 'unavailable' : 'signedOut');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Signing in resumes the offline queue (it sends nothing while signed out).
  // Data that was on the device before this account existed here is held back until the user confirms the import.
  const userId = user?.id;
  useEffect(() => {
    if (status === 'signedIn' && userId) {
      void beginAccountSession(userId)
        .catch(() => undefined)
        .then(() => processQueue({ force: true }))
        .catch(() => undefined);
    } else if (status !== 'loading') {
      endAccountSession();
    }
  }, [status, userId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      refresh,
      async login(email, password) {
        const res = await authService.login(email, password);
        if (res.ok) {
          setUser(res.data.user);
          setStatus('signedIn');
          cacheProfile({ userId: res.data.user.id, displayName: res.data.user.displayName ?? '', phone: res.data.user.phone ?? '' });
        } else if (res.code === 'unavailable') setStatus('unavailable');
        return res;
      },
      async signup(email, password, displayName) {
        const res = await authService.signup(email, password, displayName);
        if (!res.ok) {
          if (res.code === 'unavailable') setStatus('unavailable');
          return res;
        }
        // The server answers identically for new and existing emails; only a new account gets a session.
        const current = await authService.me();
        if (current.ok) {
          setUser(current.data.user);
          setStatus('signedIn');
          cacheProfile({ userId: current.data.user.id, displayName: current.data.user.displayName ?? '', phone: current.data.user.phone ?? '' });
        }
        return { ok: true, data: { signedIn: current.ok } };
      },
      async logout() {
        await authService.logout();
        cacheProfile(null);
        setUser(null);
        setStatus('signedOut');
      },
    }),
    [status, user, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
