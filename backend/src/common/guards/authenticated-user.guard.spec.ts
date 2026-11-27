import { describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AuthenticatedUserGuard } from './authenticated-user.guard.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

/**
 * P2b authentication-only guard tests (synthetic data only): validates the
 * token and global user status WITHOUT requiring a clinic context.
 */

function makeCtx(req: Partial<Request>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function makeDb(session: Record<string, unknown> | null) {
  return {
    userSession: { findFirst: vi.fn().mockResolvedValue(session) },
  } as unknown as PrismaService;
}

const GUARD_MSG = 'Session expired or invalid';

describe('AuthenticatedUserGuard — authentication only, no clinic context (P2b)', () => {
  it('rejects a missing token', async () => {
    const guard = new AuthenticatedUserGuard(makeDb(null));
    await expect(
      guard.canActivate(makeCtx({ headers: {} } as unknown as Partial<Request>)),
    ).rejects.toThrow('Not authenticated');
  });

  it('rejects an unknown, revoked, or expired session with the generic 401', async () => {
    const guard = new AuthenticatedUserGuard(makeDb(null));
    await expect(
      guard.canActivate(
        makeCtx({ headers: { cookie: 'sid=raw' } } as unknown as Partial<Request>),
      ),
    ).rejects.toThrow(GUARD_MSG);
  });

  it('rejects a suspended user with the identical generic 401 (no account oracle)', async () => {
    const guard = new AuthenticatedUserGuard(
      makeDb({ id: 'session-1', userId: 'user-1', user: { status: 'SUSPENDED' } }),
    );
    await expect(
      guard.canActivate(
        makeCtx({ headers: { cookie: 'sid=raw' } } as unknown as Partial<Request>),
      ),
    ).rejects.toThrow(GUARD_MSG);
  });

  it('accepts a session WITHOUT any clinic context and attaches only { userId, sessionId }', async () => {
    // Zero memberships, null activeClinicId — still authenticates: logout,
    // /me and active-clinic switching must remain usable.
    const guard = new AuthenticatedUserGuard(
      makeDb({ id: 'session-1', userId: 'user-1', user: { status: 'ACTIVE' } }),
    );
    const req = { headers: { cookie: 'sid=raw' } } as unknown as Partial<Request>;

    await expect(guard.canActivate(makeCtx(req))).resolves.toBe(true);
    expect((req as Record<string, unknown>).session).toEqual({
      userId: 'user-1',
      sessionId: 'session-1',
    });
  });
});
