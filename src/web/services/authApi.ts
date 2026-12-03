/**
 * P2h: authentication & clinic-context API layer.
 *
 * Thin wrappers over the shared cookie-based fetch client plus PURE session
 * derivation helpers (unit-tested). No credentials ever touch browser
 * storage: the HTTP-only `sid` cookie is the only session carrier.
 */
import { api, ApiError } from './api';

export interface ClinicInfo {
  id: string;
  name: string;
  slug: string | null;
}

export interface MembershipInfo {
  id: string;
  clinicId: string;
  role: string;
  clinic: ClinicInfo;
}

export interface BackendPreference {
  locale?: string;
  appearance?: string;
  highContrast?: boolean;
  microphoneConsentRequired?: boolean;
  exportBackup?: boolean;
  notifications?: boolean;
}

/** Shape of GET /api/users/me (authentication-only; P2b backend contract). */
export interface MeResponse {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  preference?: BackendPreference | null;
  memberships: MembershipInfo[];
}

/**
 * The client-side session view. `activeClinicId` is derived from the
 * backend's clinic-context probe (GET /api/clinics/current): null means the
 * session exists but has NO usable clinic context (never selected, stale
 * membership, or suspended clinic) — clinical screens stay gated until the
 * user picks a clinic.
 */
export interface AuthSession {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  memberships: MembershipInfo[];
  activeClinicId: string | null;
}

/** Pure mapping from the /users/me payload + context probe to a session. */
export function deriveSession(me: MeResponse, activeClinicId: string | null): AuthSession {
  return {
    userId: me.id,
    email: me.email,
    firstName: me.firstName,
    lastName: me.lastName,
    memberships: me.memberships,
    activeClinicId,
  };
}

/** Shape of POST /api/auth/bootstrap-owner (mirrors RegisterInitialOwnerDto). */
export interface RegisterInitialOwnerPayload {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  clinicName: string;
}

/** Shape of GET /api/auth/status (one-shot bootstrap state). */
export interface AuthStatusResponse {
  bootstrapped: boolean;
}

/** True when the failure is a session/context rejection (401 family). */
export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export const authApi = {
  login: (email: string, password: string) =>
    api.post<{ id: string; email: string; firstName: string; lastName: string }>(
      '/auth/login',
      { email, password },
    ),

  /** POST /api/auth/logout — 204 No Content (cookie cleared server-side). */
  logout: () => api.post<void>('/auth/logout'),

  /** GET /api/auth/status — reports whether initial owner bootstrap is still open. */
  status: () => api.get<AuthStatusResponse>('/auth/status'),

  /**
   * POST /api/auth/bootstrap-owner — one-time initial owner creation. The
   * deployment-time BOOTSTRAP_TOKEN travels in the X-Bootstrap-Token header;
   * the backend refuses (403) without/with a wrong token and (409) once an
   * owner exists. The token is NEVER stored or logged by the client.
   */
  bootstrapOwner: (payload: RegisterInitialOwnerPayload, bootstrapToken: string) =>
    api.post<{ id: string; email: string }>('/auth/bootstrap-owner', payload, {
      'X-Bootstrap-Token': bootstrapToken,
    }),

  /**
   * POST /api/auth/register-owner — PUBLIC owner self-registration (no
   * token). The backend creates the independent User + Clinic + OWNER
   * membership and responds with the SAME session cookie as login, so the
   * caller only needs to reload the session afterwards.
   */
  registerOwner: (payload: RegisterInitialOwnerPayload) =>
    api.post<{ id: string; email: string; firstName: string; lastName: string }>(
      '/auth/register-owner',
      payload,
    ),

  /** GET /api/users/me — authentication-only; lists ALL ACTIVE memberships. */
  me: () => api.get<MeResponse>('/users/me'),

  /** GET /api/clinics/current — probes whether the clinic context is usable. */
  currentClinic: () => api.get<{ clinic: ClinicInfo }>('/clinics/current'),

  /** POST /api/users/me/active-clinic — switches THIS session's clinic only. */
  switchClinic: (targetClinicId: string) =>
    api.post<{ activeClinicId: string; membershipId: string }>(
      '/users/me/active-clinic',
      { targetClinicId },
    ),
};
