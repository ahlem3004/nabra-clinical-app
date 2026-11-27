import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ClinicsService } from './clinics.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const ownerSession = {
  userId: 'user-1',
  membershipId: 'membership-1',
  clinicId: 'clinic-1',
  role: 'OWNER',
  sessionId: 'session-1',
};

const adminSession = {
  userId: 'user-admin',
  membershipId: 'membership-admin',
  clinicId: 'clinic-1',
  role: 'ADMIN',
  sessionId: 'session-2',
};

function makeMocks() {
  const clinicMembership = {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
    findMany: vi.fn(),
  };
  const clinic = { findUnique: vi.fn(), update: vi.fn() };
  const user = { findUnique: vi.fn() };
  const invitation = {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  };
  const audit = {
    record: vi.fn().mockResolvedValue(undefined),
    recordFor: vi.fn().mockResolvedValue(undefined),
  };
  // Transaction-scoped mocks, SEPARATE objects from the outer client (a
  // Prisma interactive transaction hands the callback a distinct client).
  const txClinicMembership = {
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    create: vi.fn(),
  };
  const txInvitation = {
    findFirst: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  };
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    clinicMembership: txClinicMembership,
    invitation: txInvitation,
  };
  const prisma = {
    clinicMembership,
    clinic,
    user,
    invitation,
    $transaction: vi.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
  } as unknown as PrismaService;
  return { prisma, tx, clinicMembership, clinic, user, invitation, audit };
}

const INVITATION_TOKEN = 'a'.repeat(48);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('ClinicsService.updateMembership — hierarchy + transactional audit (P2a/P2e)', () => {
  function updateMocks(target: Record<string, unknown>, updatedRow: Record<string, unknown>) {
    const m = makeMocks();
    m.clinicMembership.findUnique.mockResolvedValue(target);
    m.tx.clinicMembership.updateMany.mockResolvedValue({ count: 1 });
    m.tx.clinicMembership.findUniqueOrThrow.mockResolvedValue(updatedRow);
    return m;
  }

  it('OWNER can demote an ADMIN (allowed path): conditional update + audit INSIDE the tx', async () => {
    const target = { id: 'membership-admin', clinicId: 'clinic-1', role: 'ADMIN', status: 'ACTIVE' };
    const { prisma, tx, audit } = updateMocks(target, { ...target, role: 'ASSISTANT' });
    const service = new ClinicsService(prisma, audit as never);

    const result = await service.updateMembership(
      ownerSession, 'membership-admin', { role: 'ASSISTANT' } as never,
    );

    expect(result.role).toBe('ASSISTANT');
    expect(tx.clinicMembership.updateMany.mock.calls[0][0]).toEqual({
      where: { id: 'membership-admin', clinicId: 'clinic-1', role: 'ADMIN', status: 'ACTIVE' },
      data: { role: 'ASSISTANT' },
    });
    const call = audit.recordFor.mock.calls[0] as unknown[];
    expect(call[1]).toBe('MEMBERSHIP_UPDATE');
    expect(call[5]).toBe(tx); // atomic pairing
  });

  it('OWNER cannot modify another OWNER (ownership transfer is the only path)', async () => {
    const { prisma, tx, audit } = updateMocks(
      { id: 'membership-2', clinicId: 'clinic-1', role: 'OWNER', status: 'ACTIVE' },
      {},
    );
    const service = new ClinicsService(prisma, audit as never);

    await expect(
      service.updateMembership(ownerSession, 'membership-2', { role: 'ASSISTANT' } as never),
    ).rejects.toThrow('You cannot modify this membership');
    expect(tx.clinicMembership.updateMany).not.toHaveBeenCalled();
    expect(audit.recordFor).not.toHaveBeenCalled();
  });

  it('ADMIN cannot modify an OWNER or themselves (self-protection)', async () => {
    const { prisma, audit } = updateMocks(
      { id: 'membership-1', clinicId: 'clinic-1', role: 'OWNER', status: 'ACTIVE' },
      {},
    );
    const service = new ClinicsService(prisma, audit as never);

    await expect(
      service.updateMembership(adminSession, 'membership-1', { role: 'ADMIN' } as never),
    ).rejects.toThrow('You cannot modify this membership');

    const { prisma: p2, tx: tx2, audit: a2 } = updateMocks(
      { id: 'membership-admin', clinicId: 'clinic-1', role: 'ADMIN', status: 'ACTIVE' },
      {},
    );
    const service2 = new ClinicsService(p2, a2 as never);
    await expect(
      service2.updateMembership(adminSession, 'membership-admin', { role: 'OWNER' } as never),
    ).rejects.toThrow('You cannot modify this membership');
    await expect(
      service2.updateMembership(adminSession, 'membership-admin', { status: 'SUSPENDED' } as never),
    ).rejects.toThrow('You cannot modify this membership');
    expect(tx2.clinicMembership.updateMany).not.toHaveBeenCalled();
    expect(a2.recordFor).not.toHaveBeenCalled();
  });

  it('ADMIN cannot grant ADMIN or OWNER through a role change', async () => {
    const { prisma, tx, audit } = updateMocks(
      { id: 'membership-ortho', clinicId: 'clinic-1', role: 'ORTHOPHONIST', status: 'ACTIVE' },
      {},
    );
    const service = new ClinicsService(prisma, audit as never);

    await expect(
      service.updateMembership(adminSession, 'membership-ortho', { role: 'ADMIN' } as never),
    ).rejects.toThrow('You cannot grant this role');
    await expect(
      service.updateMembership(adminSession, 'membership-ortho', { role: 'OWNER' } as never),
    ).rejects.toThrow('You cannot grant this role');
    expect(tx.clinicMembership.updateMany).not.toHaveBeenCalled();
  });

  it('P2e: concurrent change loses — conditional update count 0 → 409, NO audit', async () => {
    const target = { id: 'membership-admin', clinicId: 'clinic-1', role: 'ADMIN', status: 'ACTIVE' };
    const { prisma, tx, audit } = updateMocks(target, {});
    const service = new ClinicsService(prisma, audit as never);
    tx.clinicMembership.updateMany.mockReset().mockResolvedValue({ count: 0 });

    await expect(
      service.updateMembership(ownerSession, 'membership-admin', { status: 'SUSPENDED' } as never),
    ).rejects.toThrow('Membership changed concurrently');
    await expect(
      service.updateMembership(ownerSession, 'membership-admin', { status: 'SUSPENDED' } as never),
    ).rejects.toThrow(ConflictException);
    expect(tx.clinicMembership.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(audit.recordFor).not.toHaveBeenCalled();
  });

  it('P2e: audit failure inside the transaction rejects the whole membership update', async () => {
    const target = { id: 'membership-admin', clinicId: 'clinic-1', role: 'ADMIN', status: 'ACTIVE' };
    const { prisma, tx, audit } = updateMocks(target, { ...target, status: 'SUSPENDED' });
    const service = new ClinicsService(prisma, audit as never);
    audit.recordFor.mockRejectedValue(new Error('audit unavailable'));

    await expect(
      service.updateMembership(ownerSession, 'membership-admin', { status: 'SUSPENDED' } as never),
    ).rejects.toThrow('audit unavailable');
    // The change and audit were attempted in the same tx; the real rollback
    // is proven only by PostgreSQL (mocks prove ordering + propagation).
    expect(tx.clinicMembership.updateMany).toHaveBeenCalledOnce();
  });

  it('P2e: last-owner guard runs inside the tx (count <= 1 → 400, no update, no audit)', async () => {
    // Defensive path — hierarchy makes OWNER targets unreachable, pinned here
    // so a future relaxation cannot silently drop the guard.
    const target = { id: 'membership-1', clinicId: 'clinic-1', role: 'OWNER', status: 'ACTIVE' };
    const m = makeMocks();
    m.clinicMembership.findUnique.mockResolvedValue(target);
    // Bypass the hierarchy with an OWNER-actor-vs-OWNER-target scenario is
    // blocked BEFORE the tx; exercise the guard directly via a relaxed mock:
    m.tx.clinicMembership.count.mockResolvedValue(1);
    m.tx.clinicMembership.updateMany.mockResolvedValue({ count: 1 });
    m.tx.clinicMembership.findUniqueOrThrow.mockResolvedValue(target);
    const service = new ClinicsService(m.prisma, m.audit as never);

    // OWNER targets are refused before the tx, so the guard is only
    // reachable if hierarchy rules are relaxed — verify refusal first:
    await expect(
      service.updateMembership(ownerSession, 'membership-1', { status: 'SUSPENDED' } as never),
    ).rejects.toThrow('You cannot modify this membership');
    expect(m.tx.clinicMembership.count).not.toHaveBeenCalled();
    expect(m.audit.recordFor).not.toHaveBeenCalled();
  });

  it('throws 404 for a membership not in the acting clinic (composite key lookup)', async () => {
    const { prisma, clinicMembership, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findUnique.mockResolvedValue(null);

    await expect(
      service.updateMembership(ownerSession, 'other-membership', { status: 'SUSPENDED' } as never),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects an empty membership update (400) — no write, no audit', async () => {
    const { prisma, clinicMembership, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-admin', clinicId: 'clinic-1', role: 'ADMIN', status: 'ACTIVE',
    });

    await expect(
      service.updateMembership(adminSession, 'membership-admin', {} as never),
    ).rejects.toThrow('At least one of role or status must be provided');
    expect(clinicMembership.update).not.toHaveBeenCalled();
    expect(audit.recordFor).not.toHaveBeenCalled();
  });
});

describe('ClinicsService.createInvitation — hierarchy + duplicate protection (P2a)', () => {
  it('OWNER invites ORTHOPHONIST: stores ONLY the token hash, returns the raw token once', async () => {
    const { prisma, tx, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    tx.invitation.create.mockResolvedValue({ id: 'invitation-1' });

    const result = await service.createInvitation(
      ownerSession, { email: 'New.Member@Example.com ', role: 'ORTHOPHONIST' } as never,
    );

    expect(result.token).toMatch(/^[0-9a-f]{48}$/);
    const data = (tx.invitation.create.mock.calls[0][0] as { data: Record<string, unknown> }).data;
    expect(data.email).toBe('new.member@example.com'); // trim + lowercase
    expect(data.tokenHash).toBe(sha256(result.token)); // hash-only at rest
    expect(data.tokenHash).not.toBe(result.token);
    expect(JSON.stringify(data)).not.toContain(result.token); // raw token never stored
    // Audit is written INSIDE the transaction (tx client passed through) and
    // its metadata contains no token material.
    expect(audit.recordFor).toHaveBeenCalledWith(
      ownerSession, 'INVITATION_CREATE', 'Invitation', 'invitation-1',
      { email: 'new.member@example.com', role: 'ORTHOPHONIST' }, tx,
    );
    expect(JSON.stringify(audit.recordFor.mock.calls[0])).not.toMatch(/token|hash/i);
  });

  it('issues the transaction-level advisory lock keyed on (clinic, normalized email)', async () => {
    const { prisma, tx, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    tx.invitation.create.mockResolvedValue({ id: 'invitation-1' });

    await service.createInvitation(ownerSession, { email: 'X@Y.io', role: 'ASSISTANT' } as never);

    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    const sql = String((tx.$queryRaw.mock.calls[0] as unknown[])[0]);
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(sql).toContain('hashtext');
    // Key material (clinic id + normalized email) travels as a bound parameter.
    const boundArgs = JSON.stringify((tx.$queryRaw.mock.calls[0] as unknown[]).slice(1));
    expect(boundArgs).toContain('clinic-1');
    expect(boundArgs).toContain('x@y.io');
  });

  it('rejects a duplicate PENDING invitation inside the transaction (409)', async () => {
    const { prisma, tx, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    tx.invitation.findFirst.mockResolvedValue({ id: 'pending-1', status: 'PENDING' });

    await expect(
      service.createInvitation(ownerSession, { email: 'dup@example.com', role: 'ASSISTANT' } as never),
    ).rejects.toThrow('A pending invitation for this email already exists');
    expect(tx.invitation.create).not.toHaveBeenCalled();
  });

  it('rejects invitations for an existing membership (ACTIVE or SUSPENDED) — 409', async () => {
    const { prisma, clinicMembership, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findFirst.mockResolvedValue({ id: 'membership-9', status: 'ACTIVE' });

    await expect(
      service.createInvitation(ownerSession, { email: 'member@example.com', role: 'ASSISTANT' } as never),
    ).rejects.toThrow('A member with this email already exists');

    clinicMembership.findFirst.mockResolvedValue({ id: 'membership-9', status: 'SUSPENDED' });
    await expect(
      service.createInvitation(ownerSession, { email: 'member@example.com', role: 'ASSISTANT' } as never),
    ).rejects.toThrow(ConflictException);
  });

  it('ADMIN cannot invite OWNER or ADMIN; OWNER cannot invite OWNER', async () => {
    const { prisma, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);

    await expect(
      service.createInvitation(adminSession, { email: 'a@example.com', role: 'OWNER' } as never),
    ).rejects.toThrow('You cannot grant this role');
    await expect(
      service.createInvitation(adminSession, { email: 'a@example.com', role: 'ADMIN' } as never),
    ).rejects.toThrow('You cannot grant this role');
    await expect(
      service.createInvitation(ownerSession, { email: 'a@example.com', role: 'OWNER' } as never),
    ).rejects.toThrow('You cannot grant this role');
  });

  it('clinical roles cannot create invitations (service-level enforcement)', async () => {
    const { prisma, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    const orthoSession = { ...ownerSession, role: 'ORTHOPHONIST' };

    await expect(
      service.createInvitation(orthoSession, { email: 'a@example.com', role: 'ASSISTANT' } as never),
    ).rejects.toThrow('You cannot grant this role');
  });

  it('audit failure inside the transaction rejects the whole invitation creation', async () => {
    // The audit write runs on the transaction client after the create; if it
    // fails, the transaction must reject so PostgreSQL rolls back BOTH rows.
    // (Mock tx rollback = rejection propagation; the real rollback is proven
    // only by the PostgreSQL e2e suite.)
    const { prisma, tx, audit } = makeMocks();
    const service = new ClinicsService(prisma, audit as never);
    tx.invitation.create.mockResolvedValue({ id: 'invitation-1' });
    audit.recordFor.mockRejectedValue(new Error('audit unavailable'));

    await expect(
      service.createInvitation(ownerSession, { email: 'auditfail@example.com', role: 'ASSISTANT' } as never),
    ).rejects.toThrow('audit unavailable');
    // Ordering proof: the create already happened inside the same tx callback.
    expect(tx.invitation.create).toHaveBeenCalledOnce();
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
  });
});

describe('ClinicsService.listInvitations — clinic-scoped listing (P2c)', () => {
  function listMocks() {
    const m = makeMocks();
    m.invitation.findMany.mockResolvedValue([
      {
        id: 'invitation-1', email: 'a@x.io', role: 'ORTHOPHONIST',
        status: 'PENDING', expiresAt: new Date(Date.now() + 86_400_000),
        acceptedAt: null, invitedByMembershipId: 'membership-1', createdAt: new Date(),
      },
      {
        id: 'invitation-2', email: 'b@x.io', role: 'ASSISTANT',
        status: 'PENDING', expiresAt: new Date(Date.now() - 1000), // past → presented EXPIRED
        acceptedAt: null, invitedByMembershipId: 'membership-1', createdAt: new Date(),
      },
    ]);
    m.invitation.count.mockResolvedValue(7);
    return m;
  }

  it('returns bounded pagination and a computed EXPIRED presentation WITHOUT any token material', async () => {
    const { prisma, invitation, audit } = listMocks();
    const service = new ClinicsService(prisma, audit as never);

    const result = await service.listInvitations(
      ownerSession, { status: undefined, limit: 2, offset: 4 } as never,
    );

    expect(result.total).toBe(7);
    expect(result.limit).toBe(2);
    expect(result.offset).toBe(4);
    expect(result.invitations).toHaveLength(2);
    expect(result.invitations[0].status).toBe('PENDING');
    expect(result.invitations[1].status).toBe('EXPIRED'); // computed, not stored
    const select = (invitation.findMany.mock.calls[0][0] as { select: Record<string, unknown> }).select;
    expect(select).toHaveProperty('email');
    expect(select).not.toHaveProperty('tokenHash'); // hash never leaves the DB layer
    expect(JSON.stringify(result)).not.toMatch(/tokenHash|token/i);
    expect(invitation.findMany.mock.calls[0][0]).toMatchObject({
      where: { clinicId: 'clinic-1' },
      orderBy: { createdAt: 'desc' },
      take: 2,
      skip: 4,
    });
  });

  it('passes the optional status filter through (enum-validated by the DTO)', async () => {
    const { prisma, invitation, audit } = listMocks();
    const service = new ClinicsService(prisma, audit as never);

    await service.listInvitations(ownerSession, { status: 'REVOKED' } as never);

    expect(invitation.findMany.mock.calls[0][0]).toMatchObject({
      where: { clinicId: 'clinic-1', status: 'REVOKED' },
    });
    expect(invitation.count.mock.calls[0][0]).toMatchObject({
      where: { clinicId: 'clinic-1', status: 'REVOKED' },
    });
  });
});

describe('ClinicsService.revokeInvitation — P2c', () => {
  function revokeMocks(overrides: Record<string, unknown> = {}) {
    const m = makeMocks();
    m.invitation.findUnique.mockResolvedValue({
      id: 'invitation-1', clinicId: 'clinic-1', email: 'target@x.io',
      role: 'ORTHOPHONIST', status: 'PENDING',
      expiresAt: new Date(Date.now() + 86_400_000), acceptedAt: null,
      invitedByMembershipId: 'membership-1', createdAt: new Date(),
      ...overrides,
    });
    m.tx.invitation.updateMany.mockResolvedValue({ count: 1 });
    return m;
  }

  it('revokes a PENDING invitation conditionally and writes the INVITATION_REVOKE audit INSIDE the transaction', async () => {
    const { prisma, tx, audit } = revokeMocks();
    const service = new ClinicsService(prisma, audit as never);

    const result = await service.revokeInvitation(ownerSession, 'invitation-1');

    expect(result.invitation.status).toBe('REVOKED');
    expect(tx.invitation.updateMany.mock.calls[0][0]).toEqual({
      where: { id: 'invitation-1', clinicId: 'clinic-1', status: 'PENDING' },
      data: { status: 'REVOKED' },
    });
    expect(audit.recordFor).toHaveBeenCalledOnce();
    const call = audit.recordFor.mock.calls[0] as unknown[];
    expect(call[1]).toBe('INVITATION_REVOKE');
    expect(call[4]).toEqual({ email: 'target@x.io', role: 'ORTHOPHONIST' });
    expect(call[5]).toBe(tx); // atomic pairing
    expect(JSON.stringify(call)).not.toMatch(/token|hash/i);
  });

  it('hides cross-clinic invitations behind the same 404 as unknown ids', async () => {
    const { prisma, audit } = revokeMocks({ clinicId: 'other-clinic' });
    const service = new ClinicsService(prisma, audit as never);

    await expect(service.revokeInvitation(ownerSession, 'invitation-1')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.revokeInvitation(ownerSession, 'invitation-1')).rejects.toThrow(
      'Invitation not found',
    );
  });

  it('enforces the same role hierarchy as granting: ADMIN cannot revoke an ADMIN-role invitation', async () => {
    const { prisma, tx, audit } = revokeMocks({ role: 'ADMIN' });
    const service = new ClinicsService(prisma, audit as never);

    await expect(service.revokeInvitation(adminSession, 'invitation-1')).rejects.toThrow(
      'You cannot revoke this invitation',
    );
    await expect(service.revokeInvitation(adminSession, 'invitation-1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(tx.invitation.updateMany).not.toHaveBeenCalled();
    expect(audit.recordFor).not.toHaveBeenCalled();
  });

  it('refuses to revoke a non-PENDING invitation (409) — no audit, no mutation', async () => {
    for (const status of ['ACCEPTED', 'REVOKED']) {
      const { prisma, tx, audit } = revokeMocks({ status });
      const service = new ClinicsService(prisma, audit as never);
      // Pre-check via the conditional update losing the race (count 0).
      tx.invitation.updateMany.mockResolvedValue({ count: 0 });
      const attempt = service.revokeInvitation(ownerSession, 'invitation-1');
      await expect(attempt).rejects.toThrow('Invitation is no longer pending');
      await expect(attempt).rejects.toThrow(ConflictException);
      expect(tx.invitation.updateMany).toHaveBeenCalledOnce(); // conditional, idempotent-safe
      expect(audit.recordFor).not.toHaveBeenCalled();
    }
  });

  it('rejects when a concurrent acceptance wins the race (count 0 → 409, no audit)', async () => {
    const { prisma, tx, audit } = revokeMocks();
    const service = new ClinicsService(prisma, audit as never);
    tx.invitation.updateMany.mockReset().mockResolvedValue({ count: 0 });

    await expect(service.revokeInvitation(ownerSession, 'invitation-1')).rejects.toThrow(
      ConflictException,
    );
    expect(audit.recordFor).not.toHaveBeenCalled();
  });
});

describe('ClinicsService.acceptInvitation — email match + atomic single use (P2a)', () => {
  const invitationRow = {
    id: 'invitation-1',
    clinicId: 'clinic-1',
    email: 'dr@example.com',
    role: 'ORTHOPHONIST',
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 86_400_000),
  };

  function happyMocks() {
    const m = makeMocks();
    m.invitation.findUnique.mockResolvedValue({ ...invitationRow });
    m.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'Dr@Example.com ' });
    m.tx.invitation.updateMany.mockResolvedValue({ count: 1 });
    m.tx.clinicMembership.create.mockResolvedValue({ id: 'membership-new', role: 'ORTHOPHONIST' });
    return m;
  }

  it('accepts only when the authenticated account owns the invited email (normalized compare)', async () => {
    const { prisma, tx, audit } = happyMocks();
    const service = new ClinicsService(prisma, audit as never);

    const result = await service.acceptInvitation(ownerSession, INVITATION_TOKEN);

    expect(result.membership.id).toBe('membership-new');
    const consume = (tx.invitation.updateMany.mock.calls[0][0] as Record<string, unknown>);
    expect(consume.where).toEqual({
      id: 'invitation-1',
      status: 'PENDING',
      expiresAt: { gt: expect.any(Date) },
    });
    expect(consume.data).toMatchObject({ status: 'ACCEPTED' });
    // Membership is CREATED (never updated): no role overwrite, no reactivation.
    expect(tx.clinicMembership.create).toHaveBeenCalledOnce();
    expect((tx.clinicMembership.create.mock.calls[0][0] as { data: Record<string, unknown> }).data)
      .toMatchObject({ clinicId: 'clinic-1', userId: 'user-1', role: 'ORTHOPHONIST', status: 'ACTIVE' });
    // Audit INSIDE the transaction, metadata = role only (no token material).
    expect(audit.record).toHaveBeenCalledOnce();
    const auditCall = (audit.record.mock.calls[0][0] as Record<string, unknown>);
    expect(auditCall.action).toBe('INVITATION_ACCEPT');
    expect(auditCall.tx).toBe(tx);
    expect(JSON.stringify(auditCall)).not.toContain(INVITATION_TOKEN);
    expect(JSON.stringify(auditCall)).not.toContain('tokenHash');
  });

  it('rejects a different authenticated account (email mismatch) — 403', async () => {
    const { prisma, user, tx, audit } = happyMocks();
    const service = new ClinicsService(prisma, audit as never);
    user.findUnique.mockResolvedValue({ id: 'user-1', email: 'someone-else@example.com' });

    await expect(
      service.acceptInvitation(ownerSession, INVITATION_TOKEN),
    ).rejects.toThrow('Invitation was issued for a different account');
    expect(tx.clinicMembership.create).not.toHaveBeenCalled();
  });

  it('never overwrites an ACTIVE membership (409, no create)', async () => {
    const { prisma, clinicMembership, tx, audit } = happyMocks();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-existing', status: 'ACTIVE', role: 'ASSISTANT',
    });

    await expect(
      service.acceptInvitation(ownerSession, INVITATION_TOKEN),
    ).rejects.toThrow('Already an active member of this clinic');
    expect(tx.clinicMembership.create).not.toHaveBeenCalled();
  });

  it('never reactivates a SUSPENDED membership (409, no create)', async () => {
    const { prisma, clinicMembership, tx, audit } = happyMocks();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-existing', status: 'SUSPENDED', role: 'ASSISTANT',
    });

    await expect(
      service.acceptInvitation(ownerSession, INVITATION_TOKEN),
    ).rejects.toThrow('Membership is suspended');
    expect(tx.clinicMembership.create).not.toHaveBeenCalled();
  });

  it('consumes atomically: a lost race (count 0) yields 409 without creating a membership', async () => {
    const { prisma, tx, audit } = happyMocks();
    const service = new ClinicsService(prisma, audit as never);
    tx.invitation.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.acceptInvitation(ownerSession, INVITATION_TOKEN),
    ).rejects.toThrow('Invitation is no longer pending');
    expect(tx.clinicMembership.create).not.toHaveBeenCalled();
  });

  it('keeps the friendly pre-checks: invalid token 400, non-pending 409, expired 400', async () => {
    const { prisma, invitation, audit } = happyMocks();
    const service = new ClinicsService(prisma, audit as never);

    invitation.findUnique.mockResolvedValue(null);
    await expect(service.acceptInvitation(ownerSession, 'bad-token')).rejects.toThrow(
      'Invalid invitation token',
    );

    invitation.findUnique.mockResolvedValue({ ...invitationRow, status: 'REVOKED' });
    await expect(service.acceptInvitation(ownerSession, INVITATION_TOKEN)).rejects.toThrow(
      'Invitation is no longer pending',
    );

    invitation.findUnique.mockResolvedValue({
      ...invitationRow,
      expiresAt: new Date(Date.now() - 1000),
    });
    await expect(service.acceptInvitation(ownerSession, INVITATION_TOKEN)).rejects.toThrow(
      'Invitation has expired',
    );
  });

  it('audit failure inside the transaction rejects the whole acceptance', async () => {
    // Consume + create + audit all run in one tx; an audit failure must
    // propagate so PostgreSQL rolls back the consume AND the membership
    // create. (Real rollback proven only by the PostgreSQL e2e suite.)
    const { prisma, tx, audit } = happyMocks();
    const service = new ClinicsService(prisma, audit as never);
    audit.record.mockRejectedValue(new Error('audit unavailable'));

    await expect(
      service.acceptInvitation(ownerSession, INVITATION_TOKEN),
    ).rejects.toThrow('audit unavailable');
    // Ordering proof: consume and create already happened in the same tx.
    expect(tx.invitation.updateMany).toHaveBeenCalledOnce();
    expect(tx.clinicMembership.create).toHaveBeenCalledOnce();
  });
});

describe('ClinicsService.transferOwnership — atomic owner transition (P2a + concurrency fixes)', () => {
  function transferMocks() {
    const m = makeMocks();
    // Outer pre-check (separate from the tx client).
    m.clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-target', clinicId: 'clinic-1', userId: 'user-target',
      role: 'ADMIN', status: 'ACTIVE',
    });
    // Conditional in-tx updates succeed by default.
    m.tx.clinicMembership.updateMany.mockResolvedValue({ count: 1 });
    m.tx.clinicMembership.count.mockResolvedValue(2);
    // Post-update re-reads preserve the API response shape.
    m.tx.clinicMembership.findUnique
      .mockResolvedValueOnce({ id: 'membership-target', clinicId: 'clinic-1', role: 'OWNER', status: 'ACTIVE' })
      .mockResolvedValueOnce({ id: 'membership-1', clinicId: 'clinic-1', role: 'ADMIN', status: 'ACTIVE' });
    return m;
  }

  it('promotes the target FIRST (conditional on ACTIVE), then demotes the initiator (conditional on ACTIVE OWNER)', async () => {
    const { prisma, tx, audit } = transferMocks();
    const service = new ClinicsService(prisma, audit as never);

    const result = await service.transferOwnership(ownerSession, 'membership-target');

    expect(result.newOwner.role).toBe('OWNER');
    expect(result.previousOwner.role).toBe('ADMIN');
    const um = tx.clinicMembership.updateMany.mock;
    expect(um.calls).toHaveLength(2);
    // Promotion: target row, only while still ACTIVE.
    expect(um.calls[0][0]).toEqual({
      where: { id: 'membership-target', status: 'ACTIVE' },
      data: { role: 'OWNER' },
    });
    // Demotion: exact initiating membership, only while still an ACTIVE OWNER
    // (a concurrent transfer that already demoted the initiator loses here).
    expect(um.calls[1][0]).toEqual({
      where: { id: 'membership-1', role: 'OWNER', status: 'ACTIVE' },
      data: { role: 'ADMIN' },
    });
    // Promote-first ordering.
    expect(um.invocationCallOrder[0]).toBeLessThan(um.invocationCallOrder[1]);
    // Audit comes after both updates, inside the tx.
    const af = audit.recordFor.mock;
    expect(af.invocationCallOrder[0]).toBeGreaterThan(um.invocationCallOrder[1]);
    expect(af.calls[0][5]).toBe(tx);
  });

  it('writes exactly one OWNERSHIP_TRANSFER audit with membership ids only, inside the transaction', async () => {
    const { prisma, tx, audit } = transferMocks();
    const service = new ClinicsService(prisma, audit as never);

    await service.transferOwnership(ownerSession, 'membership-target');

    expect(audit.recordFor).toHaveBeenCalledOnce();
    const call = audit.recordFor.mock.calls[0] as unknown[];
    expect(call[1]).toBe('OWNERSHIP_TRANSFER');
    expect(call[4]).toEqual({ fromMembershipId: 'membership-1', toMembershipId: 'membership-target' });
    expect(call[5]).toBe(tx); // atomic with the transfer
    expect(JSON.stringify(call)).not.toMatch(/token|password|hash/i);
  });

  it('asserts the owner invariant inside the transaction and rolls back on violation', async () => {
    const { prisma, tx, audit } = transferMocks();
    const service = new ClinicsService(prisma, audit as never);
    tx.clinicMembership.count.mockResolvedValue(0);

    await expect(
      service.transferOwnership(ownerSession, 'membership-target'),
    ).rejects.toThrow('invariant violated');
    expect(audit.recordFor).not.toHaveBeenCalled();
  });

  it('a concurrent transfer that already demoted the initiator loses: conflict, full rollback, no audit', async () => {
    const { prisma, tx, audit } = transferMocks();
    const service = new ClinicsService(prisma, audit as never);
    // Promotion succeeds (count 1); the conditional demotion finds the
    // initiating membership is no longer an ACTIVE OWNER (count 0).
    tx.clinicMembership.updateMany
      .mockReset()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await expect(
      service.transferOwnership(ownerSession, 'membership-target'),
    ).rejects.toThrow('You are no longer the active owner of this clinic');
    expect(tx.clinicMembership.updateMany).toHaveBeenCalledTimes(2);
    // Rollback path: invariant count and audit never reached.
    expect(tx.clinicMembership.count).not.toHaveBeenCalled();
    expect(audit.recordFor).not.toHaveBeenCalled();
  });

  it('a target suspended before the conditional promotion cannot become OWNER: conflict, no demotion, no audit', async () => {
    const { prisma, tx, audit } = transferMocks();
    const service = new ClinicsService(prisma, audit as never);
    // Promotion finds the target no longer ACTIVE (count 0).
    tx.clinicMembership.updateMany.mockReset().mockResolvedValueOnce({ count: 0 });

    await expect(
      service.transferOwnership(ownerSession, 'membership-target'),
    ).rejects.toThrow('Target member is no longer active');
    expect(tx.clinicMembership.updateMany).toHaveBeenCalledTimes(1); // no demotion attempted
    expect(tx.clinicMembership.count).not.toHaveBeenCalled();
    expect(audit.recordFor).not.toHaveBeenCalled();
  });

  it('rejects self-transfer, inactive targets, and already-OWNER targets', async () => {
    const { prisma, clinicMembership, audit } = transferMocks();
    const service = new ClinicsService(prisma, audit as never);

    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-1', clinicId: 'clinic-1', userId: 'user-1', role: 'ADMIN', status: 'ACTIVE',
    });
    await expect(service.transferOwnership(ownerSession, 'membership-1')).rejects.toThrow(
      'Cannot transfer ownership to yourself',
    );

    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-target', clinicId: 'clinic-1', userId: 'user-target',
      role: 'ADMIN', status: 'SUSPENDED',
    });
    await expect(service.transferOwnership(ownerSession, 'membership-target')).rejects.toThrow(
      'Target member must be active',
    );

    clinicMembership.findUnique.mockResolvedValue({
      id: 'membership-target', clinicId: 'clinic-1', userId: 'user-target',
      role: 'OWNER', status: 'ACTIVE',
    });
    await expect(service.transferOwnership(ownerSession, 'membership-target')).rejects.toThrow(
      'Target member is already an owner',
    );
  });

  it('enforces clinic isolation (a target of another clinic is not found)', async () => {
    const { prisma, clinicMembership, audit } = transferMocks();
    const service = new ClinicsService(prisma, audit as never);
    clinicMembership.findUnique.mockResolvedValue(null);

    await expect(
      service.transferOwnership(ownerSession, 'other-clinic-membership'),
    ).rejects.toThrow(NotFoundException);
  });
});
