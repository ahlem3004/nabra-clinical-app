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

describe('authApi.status / authApi.bootstrapOwner (auth-gate completion)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('status() GETs /auth/status and reports the one-shot bootstrap state', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(200, { bootstrapped: false }));
    await expect(authApi.status()).resolves.toEqual({ bootstrapped: false });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toContain('/auth/status');
    expect((init as RequestInit).method).toBeUndefined(); // GET default
  });

  it('bootstrapOwner() POSTs the DTO-shaped payload with the X-Bootstrap-Token header', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(201, { id: 'user-1', email: 'dr@nabra.test' }));
    await expect(
      authApi.bootstrapOwner(
        { email: 'dr@nabra.test', password: 'p'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'Clinic' },
        'bootstrap-token-value',
      ),
    ).resolves.toEqual({ id: 'user-1', email: 'dr@nabra.test' });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).toContain('/auth/bootstrap-owner');
    expect((init as RequestInit).method).toBe('POST');
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers['X-Bootstrap-Token']).toBe('bootstrap-token-value');
    const body = JSON.parse(String((init as RequestInit).body));
    expect(body).toEqual({
      email: 'dr@nabra.test',
      password: 'p'.repeat(12),
      firstName: 'A',
      lastName: 'B',
      clinicName: 'Clinic',
    });
  });

  it('bootstrapOwner() surfaces the backend 403 without inventing distinctions', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(403, { message: 'Bootstrap is not available' }));
    await expect(
      authApi.bootstrapOwner(
        { email: 'dr@nabra.test', password: 'p'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'Clinic' },
        'wrong-token',
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('bootstrapOwner() surfaces the permanent 409 once an owner exists', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonResponse(409, { message: 'Owner already exists' }));
    await expect(
      authApi.bootstrapOwner(
        { email: 'dr@nabra.test', password: 'p'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'Clinic' },
        'bootstrap-token-value',
      ),
    ).rejects.toMatchObject({ status: 409 });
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

  it('stores X-Session-Token from login/register for mobile Bearer fallback and clears on logout/401', async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 'user-1', email: 'dr@nabra.test', firstName: 'A', lastName: 'B' }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-Session-Token': 'mobile-fallback-token-123',
            },
          },
        ),
      )
      .mockResolvedValueOnce(jsonResponse(200, { id: 'user-1', email: 'dr@nabra.test', firstName: 'A', lastName: 'B', status: 'ACTIVE', memberships: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse(200, { bootstrapped: true }));

    await authApi.login('dr@nabra.test', 'synthetic-password-123');
    await authApi.me();
    const [, meInit] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[1];
    expect((meInit.headers as Record<string, string>).Authorization).toBe(
      'Bearer mobile-fallback-token-123',
    );

    await authApi.logout();
    await authApi.status();
    const [, statusInit] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[3];
    expect((statusInit.headers as Record<string, string>).Authorization).toBeUndefined();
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
