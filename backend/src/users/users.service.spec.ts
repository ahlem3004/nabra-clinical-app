import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { UsersService } from './users.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * P2b clinic-switching tests (synthetic data only): conditional update
 * scoped to the current session, ACTIVE membership + ACTIVE clinic gating,
 * uniform 403 for unavailable targets, audit without secrets.
 */

const authUser = { userId: 'user-1', sessionId: 'session-1' };

function makeService(opts: { membership?: Record<string, unknown> | null; updatedCount?: number } = {}) {
  const membershipFindFirst = vi.fn().mockResolvedValue(
    opts.membership === undefined
      ? { id: 'membership-9', clinicId: 'clinic-9' }
      : (opts.membership ?? null),
  );
  const sessionUpdateMany = vi
    .fn()
    .mockResolvedValue({ count: opts.updatedCount ?? 1 });
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const prisma = {
    clinicMembership: { findFirst: membershipFindFirst },
    userSession: { updateMany: sessionUpdateMany },
  } as unknown as PrismaService;
  return { service: new UsersService(prisma, audit as never), membershipFindFirst, sessionUpdateMany, audit };
}

describe('UsersService.switchActiveClinic — P2b', () => {
  it('switches only the CURRENT session to an ACTIVE membership in an ACTIVE clinic, and audits it', async () => {
    const { service, membershipFindFirst, sessionUpdateMany, audit } = makeService();

    const result = await service.switchActiveClinic(authUser, { targetClinicId: 'clinic-9' } as never);

    expect(result).toEqual({ activeClinicId: 'clinic-9', membershipId: 'membership-9' });
    // Eligibility query: ACTIVE membership in the ACTIVE target clinic.
    expect(membershipFindFirst.mock.calls[0][0]).toMatchObject({
      where: {
        userId: 'user-1',
        status: 'ACTIVE',
        clinic: { id: 'clinic-9', status: 'ACTIVE' },
      },
    });
    // Conditional update scoped to THIS session row only (live, unrevoked).
    expect(sessionUpdateMany.mock.calls[0][0]).toMatchObject({
      where: {
        id: 'session-1',
        userId: 'user-1',
        revokedAt: null,
        expiresAt: { gt: expect.any(Date) },
      },
      data: { activeClinicId: 'clinic-9' },
    });
    // Audit: identifiers only — never tokens or secrets.
    expect(audit.record).toHaveBeenCalledOnce();
    const auditInput = audit.record.mock.calls[0][0] as Record<string, unknown>;
    expect(auditInput.action).toBe('CLINIC_SWITCH');
    expect(auditInput.resourceType).toBe('UserSession');
    expect(auditInput.resourceId).toBe('session-1');
    expect(auditInput.metadata).toEqual({ toClinicId: 'clinic-9' });
    expect(JSON.stringify(auditInput)).not.toMatch(/token|hash/i);
  });

  it('rejects an unavailable target (unknown clinic, SUSPENDED clinic, or no ACTIVE membership) with the same generic 403 — without touching the session', async () => {
    for (const membership of [null]) {
      const { service, sessionUpdateMany, audit } = makeService({ membership });
      await expect(
        service.switchActiveClinic(authUser, { targetClinicId: 'clinic-x' } as never),
      ).rejects.toThrow('Clinic is not available');
      await expect(
        service.switchActiveClinic(authUser, { targetClinicId: 'clinic-x' } as never),
      ).rejects.toThrow(ForbiddenException);
      // No eligibility → no session mutation and no audit.
      expect(sessionUpdateMany).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    }
  });

  it('refuses to resurrect a dead session: conditional update count 0 → generic 401, no audit', async () => {
    const { service, audit } = makeService({ updatedCount: 0 });

    await expect(
      service.switchActiveClinic(authUser, { targetClinicId: 'clinic-9' } as never),
    ).rejects.toThrow(UnauthorizedException);
    await expect(
      service.switchActiveClinic(authUser, { targetClinicId: 'clinic-9' } as never),
    ).rejects.toThrow('Session expired or invalid');
    expect(audit.record).not.toHaveBeenCalled();
  });
});
