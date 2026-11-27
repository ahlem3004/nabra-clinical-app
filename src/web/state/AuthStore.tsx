import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { setUnauthorizedHandler } from '../services/api';
import {
  authApi,
  deriveSession,
  isUnauthorizedError,
  type AuthSession,
} from '../services/authApi';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  /** null = unknown yet; false = session valid but clinic context unusable. */
  clinicContextValid: boolean | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  switchClinic: (clinicId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * P2h session store. Cookie-based only: restore() relies on the browser
 * automatically sending the `sid` cookie, then probes the clinic context.
 * A global 401 hook (registered once) drops the UI back to the login screen
 * on session expiry/revocation/suspension — no polling, no token storage.
 */
export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<AuthSession | null>(null);
  const [clinicContextValid, setClinicContextValid] = useState<boolean | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    setUnauthorizedHandler(() => {
      // Any authenticated 401 — session expired, revoked, or user suspended.
      setSession(null);
      setClinicContextValid(null);
      setStatus('anonymous');
    });
    return () => {
      mounted.current = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const me = await authApi.me();
      let activeClinicId: string | null = null;
      let contextValid = false;
      try {
        const current = await authApi.currentClinic();
        activeClinicId = current.clinic.id;
        contextValid = true;
      } catch (error) {
        if (!isUnauthorizedError(error)) {
          // Authenticated but the clinic context is unusable (never selected,
          // stale membership, suspended clinic) — the user must pick one.
          contextValid = false;
        } else {
          throw error;
        }
      }
      if (!mounted.current) return;
      setSession(deriveSession(me, activeClinicId));
      setClinicContextValid(contextValid);
      setStatus('authenticated');
    } catch {
      if (!mounted.current) return;
      setSession(null);
      setClinicContextValid(null);
      setStatus('anonymous');
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      await authApi.login(email, password);
      await loadSession();
    },
    [loadSession],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setSession(null);
      setClinicContextValid(null);
      setStatus('anonymous');
    }
  }, []);

  const switchClinic = useCallback(async (clinicId: string) => {
    await authApi.switchClinic(clinicId);
    setSession((prev) =>
      prev ? { ...prev, activeClinicId: clinicId } : prev,
    );
    setClinicContextValid(true);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, session, clinicContextValid, login, logout, switchClinic, refresh: loadSession }),
    [status, session, clinicContextValid, login, logout, switchClinic, loadSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Tolerant accessor for shared chrome (shell) that also renders in demo mode. */
export function useAuthOptional(): AuthContextValue | null {
  return useContext(AuthContext);
}
