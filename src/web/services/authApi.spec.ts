import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ApiError, setUnauthorizedHandler } from './api';
import { authApi, deriveSession, isUnauthorizedError, type MeResponse } from './authApi';

/**
 * P2h auth-layer tests: cookie-based session flow, the global 401 hook, and
 * pure session derivation. fetch is stubbed; no DOM/component rendering
 * (documented gap — no DOM test runner is installed).
 */

const me: MeResponse = {
  id: 'user-1',
  email: 'dr@nabra.test',
  firstName: 'Amina',
  lastName: 'B',
  status: 'ACTIVE',
  memberships: [
    { id: 'm-1', clinicId: 'clinic-1', role: 'ADMIN', clinic: { id: 'clinic-1', name: 'Clinic One', slug: 'clinic-one' } },
    { id: 'm-2', clinicId: 'clinic-2', role: 'ASSISTANT', clinic: { id: 'clinic-2', name: 'Clinic Two', slug: null } },
  ],
};

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('deriveSession (pure)', () => {
  it('maps the /users/me payload and the probed clinic context', () => {
    const session = deriveSession(me, 'clinic-2');
    expect(session).toEqual({
      userId: 'user-1',
      email: 'dr@nabra.test',
      firstName: 'Amina',
      lastName: 'B',
      memberships: me.memberships,
      activeClinicId: 'clinic-2',
    });
  });

  it('keeps activeClinicId null when no usable clinic context exists (clinical screens stay gated)', () => {
    expect(deriveSession(me, null).activeClinicId).toBeNull();
  });
});

describe('isUnauthorizedError (pure)', () => {
  it('classifies 401 ApiErrors only', () => {
    expect(isUnauthorizedError(new ApiError('x', 401))).toBe(true);
    expect(isUnauthorizedError(new ApiError('x', 403))).toBe(false);
    expect(isUnauthorizedError(new Error('x'))).toBe(false);
  });
});

describe('authApi over the shared cookie client', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(200, {})),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setUnauthorizedHandler(null);
  });

  it('login posts JSON credentials with cookies included', async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse(200, { id: 'user-1', email: 'dr@nabra.test', firstName: 'A', lastName: 'B' }),
    );
    await authApi.login('dr@nabra.test', 'synthetic-password-123');
    const [url, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe('/api/auth/login');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(JSON.parse(init.body)).toEqual({
      email: 'dr@nabra.test',
      password: 'synthetic-password-123',
    });
  });

  it('switchClinic posts only the target clinic id (never a role — escalation is structurally impossible)', async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse(201, { activeClinicId: 'clinic-2', membershipId: 'm-2' }),
    );
    await authApi.switchClinic('clinic-2');
    const [url, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe('/api/users/me/active-clinic');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ targetClinicId: 'clinic-2' });
  });

  it('logout posts (204 path) — never DELETE', async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      new Response(null, { status: 204 }),
    );
    const result = await authApi.logout();
    expect(result).toBeUndefined();
    const [url, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe('/api/auth/logout');
    expect(init.method).toBe('POST');
  });

  it('fires the registered 401 handler for session rejections on authenticated routes', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse(401, { message: 'No active clinic context' }),
    );
    await expect(authApi.me()).rejects.toMatchObject({ status: 401 });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does NOT fire the 401 handler for the login endpoint itself (expected credential rejection)', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse(401, { message: 'Invalid credentials' }),
    );
    await expect(authApi.login('x@y.z', 'wrong-password-123')).rejects.toMatchObject({
      status: 401,
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not fire the handler on 403 (authorization stays visible to the caller)', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse(403, { message: 'Clinic is not available' }),
    );
    await expect(authApi.switchClinic('clinic-x')).rejects.toMatchObject({ status: 403 });
    expect(handler).not.toHaveBeenCalled();
  });
});
