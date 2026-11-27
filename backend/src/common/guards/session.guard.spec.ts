import { describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { SessionGuard } from './session.guard.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

/**
 * P2b clinic-context session guard tests (synthetic data only):
 * global suspension enforcement, activeClinicId-based membership resolution,
 * and ACTIVE clinic enforcement — with identical generic errors for every
 * context failure (no state oracle).
 */

function makeCtx(req: Partial<Request>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

function reqWithCookie(): Partial<Request> {
  return { headers: { cookie: 'sid=raw-token-value' } } as unknown as Partial<Request>;
}

function sessionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'session-1',
    userId: 'user-1',
    activeClinicId: 'clinic-1',
    user: {
      status: 'ACTIVE',
      memberships: [
        {
          id: 'membership-1',
          clinicId: 'clinic-1',
          role: 'OWNER',
          status: 'ACTIVE',
          clinic: { status: 'ACTIVE' },
        },
      ],
    },
    ...overrides,
  };
}

function makeDb(session: Record<string, unknown> | null) {
  return {
    userSession: { findFirst: vi.fn().mockResolvedValue(session) },
  } as unknown as PrismaService;
}

const GUARD_MSG = 'Session expired or invalid';
const CTX_MSG = 'No active clinic context';

describe('SessionGuard — token & session validity (unchanged behavior)', () => {
  it('rejects a missing token (401, not authenticated)', async () => {
    const guard = new SessionGuard(makeDb(null));
    await expect(guard.canActivate(makeCtx({ headers: {} } as Partial<Request>))).rejects.toThrow(
      'Not authenticated',
    );
  });

  it('rejects an unknown/revoked/expired session (401)', async () => {
    const guard = new SessionGuard(makeDb(null));
    await expect(guard.canActivate(makeCtx(reqWithCookie()))).rejects.toThrow(GUARD_MSG);
  });

  it('accepts a Bearer token as before (cookie precedence preserved)', async () => {
    const guard = new SessionGuard(makeDb(sessionRow()));
    const req = { headers: { authorization: 'Bearer raw-token-value' } } as unknown as Partial<Request>;
    await expect(guard.canActivate(makeCtx(req))).resolves.toBe(true);
  });
});

describe('SessionGuard — global user suspension (P2b)', () => {
  it('rejects a suspended user even with a valid, unexpired, unrevoked token', async () => {
    const db = makeDb(sessionRow({ user: { status: 'SUSPENDED', memberships: [] } }));
    const guard = new SessionGuard(db);
    const req = reqWithCookie();

    await expect(guard.canActivate(makeCtx(req))).rejects.toThrow(GUARD_MSG);
    // No clinic payload may be attached for a suspended user.
    expect((req as Record<string, unknown>).session).toBeUndefined();
  });

  it('uses the identical generic error as an invalid session (no account oracle)', async () => {
    const invalid = new SessionGuard(makeDb(null));
    const suspended = new SessionGuard(
      makeDb(sessionRow({ user: { status: 'SUSPENDED', memberships: [] } })),
    );
    await expect(invalid.canActivate(makeCtx(reqWithCookie()))).rejects.toThrow(GUARD_MSG);
    await expect(suspended.canActivate(makeCtx(reqWithCookie()))).rejects.toThrow(GUARD_MSG);
  });
});

describe('SessionGuard — activeClinicId-based clinic context (P2b)', () => {
  it('resolves the membership the session selected, never memberships[0]', async () => {
    const db = makeDb(
      sessionRow({
        activeClinicId: 'clinic-2',
        user: {
          status: 'ACTIVE',
          memberships: [
            {
              id: 'membership-1',
              clinicId: 'clinic-1',
              role: 'ASSISTANT',
              status: 'ACTIVE',
              clinic: { status: 'ACTIVE' },
            },
            {
              id: 'membership-2',
              clinicId: 'clinic-2',
              role: 'ADMIN',
              status: 'ACTIVE',
              clinic: { status: 'ACTIVE' },
            },
          ],
        },
      }),
    );
    const guard = new SessionGuard(db);
    const req = reqWithCookie();

    await expect(guard.canActivate(makeCtx(req))).resolves.toBe(true);
    // The payload is clinic-2's membership (role ADMIN) — the selected
    // clinic — not the first (arbitrary) membership.
    expect((req as Record<string, unknown>).session).toEqual({
      userId: 'user-1',
      membershipId: 'membership-2',
      clinicId: 'clinic-2',
      role: 'ADMIN',
      sessionId: 'session-1',
    });
  });

  it('rejects a session with no activeClinicId (401, no context)', async () => {
    const guard = new SessionGuard(makeDb(sessionRow({ activeClinicId: null })));
    await expect(guard.canActivate(makeCtx(reqWithCookie()))).rejects.toThrow(CTX_MSG);
  });

  it('rejects a stale activeClinicId with no matching ACTIVE membership', async () => {
    const db = makeDb(
      sessionRow({
        activeClinicId: 'clinic-gone',
        user: {
          status: 'ACTIVE',
          memberships: [
            {
              id: 'membership-1',
              clinicId: 'clinic-1',
              role: 'OWNER',
              status: 'ACTIVE',
              clinic: { status: 'ACTIVE' },
            },
          ],
        },
      }),
    );
    const guard = new SessionGuard(db);
    await expect(guard.canActivate(makeCtx(reqWithCookie()))).rejects.toThrow(CTX_MSG);
  });

  it('rejects when the membership is ACTIVE but its clinic is SUSPENDED', async () => {
    const db = makeDb(
      sessionRow({
        user: {
          status: 'ACTIVE',
          memberships: [
            {
              id: 'membership-1',
              clinicId: 'clinic-1',
              role: 'OWNER',
              status: 'ACTIVE',
              clinic: { status: 'SUSPENDED' },
            },
          ],
        },
      }),
    );
    const guard = new SessionGuard(db);
    await expect(guard.canActivate(makeCtx(reqWithCookie()))).rejects.toThrow(CTX_MSG);
  });

  it('uses the same generic error for missing, stale, and clinic-suspended contexts (no oracle)', async () => {
    const missing = new SessionGuard(makeDb(sessionRow({ activeClinicId: null })));
    const stale = new SessionGuard(
      makeDb(
        sessionRow({
          activeClinicId: 'clinic-gone',
          user: { status: 'ACTIVE', memberships: [] },
        }),
      ),
    );
    const suspendedClinic = new SessionGuard(
      makeDb(
        sessionRow({
          user: {
            status: 'ACTIVE',
            memberships: [
              {
                id: 'membership-1',
                clinicId: 'clinic-1',
                role: 'OWNER',
                status: 'ACTIVE',
                clinic: { status: 'SUSPENDED' },
              },
            ],
          },
        }),
      ),
    );
    for (const guard of [missing, stale, suspendedClinic]) {
      await expect(guard.canActivate(makeCtx(reqWithCookie()))).rejects.toThrow(CTX_MSG);
    }
  });

  it('happy path attaches the full clinic payload (userId, membershipId, clinicId, role, sessionId)', async () => {
    const guard = new SessionGuard(makeDb(sessionRow()));
    const req = reqWithCookie();

    await expect(guard.canActivate(makeCtx(req))).resolves.toBe(true);
    expect((req as Record<string, unknown>).session).toEqual({
      userId: 'user-1',
      membershipId: 'membership-1',
      clinicId: 'clinic-1',
      role: 'OWNER',
      sessionId: 'session-1',
    });
  });
});
