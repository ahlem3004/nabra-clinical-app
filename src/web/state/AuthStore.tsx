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
import { clearSessionBearerToken, setUnauthorizedHandler } from '../services/api';
import {
  authApi,
  deriveSession,
  isUnauthorizedError,
  type AuthSession,
} from '../services/authApi';

export class SessionEstablishError extends Error {
  constructor(message = 'Session could not be established') {
    super(message);
    this.name = 'SessionEstablishError';
  }
}

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: AuthStatus;
  session: AuthSession | null;
  /** null = unknown yet; false = session valid but clinic context unusable. */
  clinicContextValid: boolean | null;
  /** True when GET /auth/status reports the initial owner bootstrap is still
   *  open (no owner exists yet) — the auth gate shows the bootstrap screen
   *  instead of the login form. Stays false when the status probe fails. */
  bootstrapRequired: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Public owner self-registration: POST /auth/register-owner (the backend
   *  sets the same session cookie as login) followed by a session reload, so
   *  the gate renders the authenticated app inside the NEW clinic. */
  registerOwner: (payload: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    clinicName: string;
  }) => Promise<void>;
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
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    setUnauthorizedHandler(() => {
      // Any authenticated 401 — session expired, revoked, or user suspended.
      clearSessionBearerToken();
      setSession(null);
      setClinicContextValid(null);
      setStatus('anonymous');
    });
    return () => {
      mounted.current = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  // One-shot bootstrap probe (initial owner setup): consulted when the
  // session restore lands anonymous. Tolerant — a failed status probe keeps
  // the normal login screen (fail closed to login, never to setup).
  const checkBootstrap = useCallback(async () => {
    try {
      const statusResponse = await authApi.status();
      if (mounted.current) setBootstrapRequired(!statusResponse.bootstrapped);
    } catch {
      if (mounted.current) setBootstrapRequired(false);
    }
  }, []);

  const loadSession = useCallback(async ({ throwOnError = false }: { throwOnError?: boolean } = {}) => {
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
    } catch (error) {
      if (!mounted.current) return;
      clearSessionBearerToken();
      setSession(null);
      setClinicContextValid(null);
      setStatus('anonymous');
      void checkBootstrap();
      if (throwOnError) {
        throw new SessionEstablishError(
          error instanceof Error ? error.message : 'Session verification failed',
        );
      }
    }
  }, [checkBootstrap]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      await authApi.login(email, password);
      await loadSession({ throwOnError: true });
    },
    [loadSession],
  );

  const registerOwner = useCallback(
    async (payload: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      clinicName: string;
    }) => {
      await authApi.registerOwner(payload);
      // The backend logged the new owner in (cookie + Bearer header fallback);
      // reload the session and surface an explicit error if verification fails.
      await loadSession({ throwOnError: true });
    },
    [loadSession],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearSessionBearerToken();
      setSession(null);
      setClinicContextValid(null);
      setStatus('anonymous');
      void checkBootstrap();
    }
  }, [checkBootstrap]);

  const switchClinic = useCallback(async (clinicId: string) => {
    await authApi.switchClinic(clinicId);
    setSession((prev) =>
      prev ? { ...prev, activeClinicId: clinicId } : prev,
    );
    setClinicContextValid(true);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, session, clinicContextValid, bootstrapRequired, login, registerOwner, logout, switchClinic, refresh: loadSession }),
    [status, session, clinicContextValid, bootstrapRequired, login, registerOwner, logout, switchClinic, loadSession],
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
