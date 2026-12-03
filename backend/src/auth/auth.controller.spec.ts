import { describe, expect, it, vi, afterEach } from 'vitest';
import { ForbiddenException, ConflictException } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';

/**
 * Controller-level tests for the BOOTSTRAP_TOKEN gate on
 * POST /api/auth/bootstrap-owner. The AuthService is mocked; decorators do
 * not run on direct invocation, so gating logic is exercised directly.
 */

const VALID_TOKEN = 't'.repeat(48);

function makeController() {
  const bootstrapOwner = vi.fn().mockResolvedValue({ userId: 'u1', clinicId: 'c1' });
  const registerOwner = vi.fn().mockResolvedValue({
    rawToken: 'a'.repeat(64),
    sessionId: 's1',
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    user: { id: 'u1', email: 'owner@example.com', firstName: 'A', lastName: 'B' },
    clinicId: 'c1',
  });
  const login = vi.fn().mockResolvedValue({
    rawToken: 'b'.repeat(64),
    sessionId: 's2',
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    user: { id: 'u1', email: 'owner@example.com', firstName: 'A', lastName: 'B' },
  });
  const me = vi.fn().mockResolvedValue({
    id: 'u1',
    email: 'owner@example.com',
    firstName: 'A',
    lastName: 'B',
    memberships: [],
  });
  const controller = new AuthController({ bootstrapOwner, registerOwner, login, me } as unknown as AuthService);
  return { controller, bootstrapOwner, registerOwner, login, me };
}

describe('AuthController.registerOwner — public self-registration', () => {
  it('calls the service with the validated DTO and sets the same session cookie as login', async () => {
    const { controller, registerOwner } = makeController();
    const cookie = vi.fn();
    const clearCookie = vi.fn();
    const setHeader = vi.fn();
    const res = { cookie, clearCookie, setHeader } as unknown as { cookie: unknown; clearCookie: unknown; setHeader: unknown } & Record<string, unknown>;

    const body = await controller.registerOwner(
      { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' },
      res as never,
    );

    expect(registerOwner).toHaveBeenCalledOnce();
    expect(body).toMatchObject({ id: 'u1', email: 'owner@example.com', firstName: 'A', lastName: 'B' });
    // The response NEVER contains a token; the raw session token goes into
    // the httpOnly cookie (and X-Session-Token fallback header for cross-site mobile browsers).
    expect(JSON.stringify(body)).not.toContain('a'.repeat(64));
    expect(setHeader).toHaveBeenCalledWith('X-Session-Token', 'a'.repeat(64));
    const cookieCall = (cookie as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(cookieCall[0]).toBe('sid');
    expect(cookieCall[1]).toBe('a'.repeat(64));
    expect(cookieCall[2]).toMatchObject({ httpOnly: true, path: '/' });
    void clearCookie;
  });

  it('development cookies: SameSite=Lax without Secure (same-origin dev server)', async () => {
    const { controller } = makeController();
    const cookie = vi.fn();
    const res = { cookie, clearCookie: vi.fn() } as never;
    await controller.registerOwner(
      { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' },
      res,
    );
    // vitest runs with NODE_ENV=test → IS_PROD false → the lax/dev branch.
    expect(cookie.mock.calls[0][2]).toMatchObject({ sameSite: 'lax', secure: false, httpOnly: true });
  });
});

describe('AuthController.login — session cookie flags', () => {
  it('sets the httpOnly sid cookie with the DEV flags (SameSite=Lax, no Secure)', async () => {
    const { controller, login } = makeController();
    const cookie = vi.fn();
    const res = { cookie, clearCookie: vi.fn() } as never;
    const body = await controller.login({ email: 'owner@example.com', password: 'x'.repeat(12) }, res);
    expect(login).toHaveBeenCalledOnce();
    expect(body).toMatchObject({ id: 'u1', email: 'owner@example.com' });
    const cookieCall = cookie.mock.calls[0];
    expect(cookieCall[0]).toBe('sid');
    expect(cookieCall[1]).toBe('b'.repeat(64));
    expect(cookieCall[2]).toMatchObject({ httpOnly: true, path: '/', sameSite: 'lax', secure: false });
    // The raw token never leaks into the body.
    expect(JSON.stringify(body)).not.toContain('b'.repeat(64));
  });
});

describe('AuthController cookie flags in PRODUCTION (cross-site vercel.app ↔ onrender.com)', () => {
  /**
   * Regression for the production auth incident: the frontend (vercel.app) and
   * API (onrender.com) are DIFFERENT sites, so a SameSite=Strict session
   * cookie is stored but WITHHELD on every cross-site request — the
   * post-registration session probe (GET /api/users/me) ran without the
   * cookie and 401'd, leaving the fresh owner stuck on the registration
   * screen. The login path was already None (a7da206); registration had been
   * missed. BOTH paths must set SameSite=None + Secure + HttpOnly when
   * NODE_ENV=production. IS_PROD is computed at module load, so the prod
   * behavior is exercised through a fresh module import under a forced env.
   */
  it('register-owner AND login set SameSite=None; Secure; HttpOnly cookies', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    vi.resetModules();
    try {
      const { AuthController: ProdController } = await import('./auth.controller.js');
      const registerOwner = vi.fn().mockResolvedValue({
        rawToken: 'a'.repeat(64),
        sessionId: 's1',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        user: { id: 'u1', email: 'owner@example.com', firstName: 'A', lastName: 'B' },
        clinicId: 'c1',
      });
      const login = vi.fn().mockResolvedValue({
        rawToken: 'b'.repeat(64),
        sessionId: 's2',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        user: { id: 'u1', email: 'owner@example.com', firstName: 'A', lastName: 'B' },
      });
      const controller = new ProdController({ registerOwner, login } as unknown as AuthService);

      const registerCookie = vi.fn();
      await controller.registerOwner(
        { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' },
        { cookie: registerCookie, clearCookie: vi.fn() } as never,
      );
      const loginCookie = vi.fn();
      await controller.login({ email: 'owner@example.com', password: 'x'.repeat(12) }, { cookie: loginCookie, clearCookie: vi.fn() } as never);

      // Registration cookie must now MATCH the login cookie exactly:
      expect(registerCookie.mock.calls[0][2]).toMatchObject({ httpOnly: true, secure: true, sameSite: 'none', path: '/' });
      expect(loginCookie.mock.calls[0][2]).toMatchObject({ httpOnly: true, secure: true, sameSite: 'none', path: '/' });
    } finally {
      process.env.NODE_ENV = previous;
      vi.resetModules();
    }
  });
});

describe('AuthController.me — authenticated profile delegation', () => {
  it('delegates to the service with the authenticated user id (read-only)', async () => {
    const { controller, me } = makeController();
    const body = await controller.me({ userId: 'u1', sessionId: 's1' } as never);
    expect(me).toHaveBeenCalledWith('u1');
    expect(body).toMatchObject({ id: 'u1', email: 'owner@example.com' });
  });
});

describe('AuthController.bootstrapOwner — token gating', () => {
  const original = process.env.BOOTSTRAP_TOKEN;

  afterEach(() => {
    if (original === undefined) delete process.env.BOOTSTRAP_TOKEN;
    else process.env.BOOTSTRAP_TOKEN = original;
  });

  it('fails closed with the generic 403 when no token is configured (bootstrap disabled)', async () => {
    delete process.env.BOOTSTRAP_TOKEN;
    const { controller, bootstrapOwner } = makeController();
    const dto = { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' };

    const error = await controller.bootstrapOwner(dto, VALID_TOKEN).catch((e) => e);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.getResponse()).toMatchObject({ message: 'Bootstrap is not available' });
    // No service call, no DB access.
    expect(bootstrapOwner).not.toHaveBeenCalled();
  });

  it('rejects a missing header with the same generic 403', async () => {
    process.env.BOOTSTRAP_TOKEN = VALID_TOKEN;
    const { controller, bootstrapOwner } = makeController();
    const dto = { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' };

    const error = await controller.bootstrapOwner(dto, undefined).catch((e) => e);

    expect(error).toBeInstanceOf(ForbiddenException);
    expect(error.getResponse()).toMatchObject({ message: 'Bootstrap is not available' });
    expect(bootstrapOwner).not.toHaveBeenCalled();
  });

  it('rejects a wrong header with the same generic 403 (identical to disabled mode)', async () => {
    process.env.BOOTSTRAP_TOKEN = VALID_TOKEN;
    const { controller } = makeController();
    const dto = { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' };

    const wrongToken = await controller.bootstrapOwner(dto, 'w'.repeat(48)).catch((e) => e);
    const disabled = await (async () => {
      delete process.env.BOOTSTRAP_TOKEN;
      return controller.bootstrapOwner(dto, VALID_TOKEN).catch((e) => e);
    })();

    expect(JSON.parse(JSON.stringify(wrongToken.getResponse()))).toEqual(
      JSON.parse(JSON.stringify(disabled.getResponse())),
    );
  });

  it('accepts the correct token and delegates to the service', async () => {
    process.env.BOOTSTRAP_TOKEN = VALID_TOKEN;
    const { controller, bootstrapOwner } = makeController();
    const dto = { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' };

    const result = await controller.bootstrapOwner(dto, VALID_TOKEN);

    expect(result).toEqual({ userId: 'u1', clinicId: 'c1' });
    expect(bootstrapOwner).toHaveBeenCalledOnce();
    // The token value must never be forwarded to the service layer.
    expect(bootstrapOwner.mock.calls[0][1]).toBeUndefined();
  });

  it('surfaces the permanent bootstrap-state refusal (409) even with a valid token', async () => {
    process.env.BOOTSTRAP_TOKEN = VALID_TOKEN;
    const bootstrapOwner = vi.fn().mockRejectedValue(new ConflictException('Initial owner already registered'));
    const controller = new AuthController({ bootstrapOwner } as unknown as AuthService);
    const dto = { email: 'owner@example.com', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', clinicName: 'C' };

    const error = await controller.bootstrapOwner(dto, VALID_TOKEN).catch((e) => e);

    // Defense in depth: BootstrapState rows are permanent, so a leaked token
    // cannot re-open bootstrap on an already-bootstrapped deployment.
    expect(error).toBeInstanceOf(ConflictException);
  });
});
