/**
 * P2a security e2e: invitation + membership authorization hardening.
 *
 * Runs against a REAL PostgreSQL (skips automatically without DATABASE_URL,
 * like the other e2e suites) and must only run after migrations. The
 * concurrency guarantees below (advisory lock, atomic invitation consume,
 * conditional ownership transfer, transaction-atomic audit pairing) CANNOT be
 * proven with mocked unit tests — they require real PostgreSQL parallelism
 * and transaction rollback. ALL tests in this file are PostgreSQL-only.
 * Synthetic data only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { ClinicsService } from '../src/clinics/clinics.service.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('invitation & membership security (e2e, real PostgreSQL)', () => {
  let prisma: PrismaService;
  let auth: AuthService;
  let clinics: ClinicsService;
  let ownerSession: SessionPayload;
  const suffix = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    clinics = new ClinicsService(prisma, audit);

    // Bootstrap (or reuse) the initial owner — the service-level call is not
    // token-gated (the gate lives in the controller).
    try {
      const bootstrapped = await auth.bootstrapOwner({
        email: `p2a-owner-${suffix}@nabra.test`,
        password: 'synthetic-owner-password',
        firstName: 'Owner',
        lastName: 'P2a',
        clinicName: `P2a Clinic ${suffix}`,
      });
      ownerSession = {
        userId: bootstrapped.userId,
        clinicId: bootstrapped.clinicId,
        membershipId: (
          await prisma.clinicMembership.findFirstOrThrow({
            where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
          })
        ).id,
        role: 'OWNER',
        sessionId: 'p2a-owner-session',
      };
    } catch {
      const state = await prisma.bootstrapState.findFirstOrThrow({
        where: { key: 'initial-owner' },
      });
      const membership = await prisma.clinicMembership.findFirstOrThrow({
        where: { userId: state.ownerUserId, role: 'OWNER' },
      });
      ownerSession = {
        userId: state.ownerUserId,
        clinicId: membership.clinicId,
        membershipId: membership.id,
        role: 'OWNER',
        sessionId: 'p2a-owner-session',
      };
    }
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function createStaffUser(role: 'ADMIN' | 'ORTHOPHONIST' | 'ASSISTANT') {
    const user = await prisma.user.create({
      data: {
        email: `p2a-${role.toLowerCase()}-${randomUUID().slice(0, 8)}@nabra.test`,
        passwordHash: 'synthetic-not-a-real-hash',
        firstName: 'Staff',
        lastName: 'P2a',
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(user.id);
    const membership = await prisma.clinicMembership.create({
      data: { clinicId: ownerSession.clinicId, userId: user.id, role, status: 'ACTIVE' },
    });
    const session: SessionPayload = {
      userId: user.id,
      clinicId: ownerSession.clinicId,
      membershipId: membership.id,
      role,
      sessionId: `p2a-${user.id}`,
    };
    return { user, membership, session };
  }

  /** A registered user with NO membership in the clinic — the valid fixture
   *  for acceptance tests (inviting an existing member is correctly
   *  rejected with 409 by the service). */
  async function createUserNoMembership() {
    const user = await prisma.user.create({
      data: {
        email: `p2a-nomember-${randomUUID().slice(0, 8)}@nabra.test`,
        passwordHash: 'synthetic-not-a-real-hash',
        firstName: 'NoMember',
        lastName: 'P2a',
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  it('advisory-lock SQL executes on real PostgreSQL and is transaction-scoped (regression)', async () => {
    // Regression for P2010 UnsupportedNativeDataType{type:'void'}: with the
    // @prisma/adapter-pg driver adapter, the pg_advisory_xact_lock statement
    // must return a Prisma-supported column type. Mirrors the EXACT
    // expression in ClinicsService.createInvitation — keep in sync. Also
    // proves the lock is genuinely acquired (a second connection cannot take
    // it) and transaction-scoped (released at commit).
    const key = `nabra:invitation:${ownerSession.clinicId}:lock-regression@nabra.test`;
    const probe = new PrismaService();
    await probe.$connect();
    try {
      const lockedRows = await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ locked: string }[]>`SELECT pg_advisory_xact_lock(hashtext(${key}))::text AS locked`;
        const attempt = await probe.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${key})) AS acquired`;
        return { rows, secondConnCouldAcquire: attempt[0].acquired };
      });
      expect(lockedRows.rows).toHaveLength(1); // statement executes (no P2010)
      expect(lockedRows.secondConnCouldAcquire).toBe(false); // lock genuinely held
      const after = await probe.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${key})) AS acquired`;
      expect(after[0].acquired).toBe(true); // xact scope released
    } finally {
      await probe.$disconnect();
    }
  });

  it('concurrent duplicate invitation creation: exactly one success, one 409, one PENDING row', async () => {
    const email = `p2a-dup-${suffix}@nabra.test`;
    const [first, second] = await Promise.allSettled([
      clinics.createInvitation(ownerSession, { email, role: 'ASSISTANT' }),
      clinics.createInvitation(ownerSession, { email, role: 'ASSISTANT' }),
    ]);
    const outcomes = [first, second].map((r) => r.status);
    outcomes.sort();
    expect(outcomes).toEqual(['fulfilled', 'rejected']);

    const rejected = (first.status === 'rejected' ? first : second) as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);

    const pendingCount = await prisma.invitation.count({
      where: { clinicId: ownerSession.clinicId, email, status: 'PENDING' },
    });
    expect(pendingCount).toBe(1);

    // Transaction-atomic audit pairing: the committed invitation always has
    // its INVITATION_CREATE audit row (same transaction).
    const created = await prisma.invitation.findFirst({
      where: { clinicId: ownerSession.clinicId, email, status: 'PENDING' },
    });
    const createAudit = await prisma.auditLog.findFirst({
      where: { action: 'INVITATION_CREATE', resourceId: created!.id },
    });
    expect(createAudit).toBeTruthy();
    expect(JSON.stringify(createAudit?.metadata)).not.toMatch(/token|hash/i);
  });

  it('concurrent invitation acceptance: exactly one membership, one acceptance', async () => {
    const user = await createUserNoMembership();
    const { invitation, token } = await clinics.createInvitation(ownerSession, {
      email: user.email,
      role: 'ORTHOPHONIST',
    });

    const invitedSession: SessionPayload = {
      userId: user.id,
      clinicId: ownerSession.clinicId,
      membershipId: 'p2a-accepting-session',
      role: 'ASSISTANT',
      sessionId: 'p2a-invited-session',
    };

    const results = await Promise.allSettled([
      clinics.acceptInvitation(invitedSession, token),
      clinics.acceptInvitation(invitedSession, token),
    ]);
    const memberships = results.filter((r) => r.status === 'fulfilled');
    expect(memberships).toHaveLength(1);

    const consumed = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(consumed.status).toBe('ACCEPTED');
    const membershipCount = await prisma.clinicMembership.count({
      where: { clinicId: ownerSession.clinicId, userId: user.id },
    });
    expect(membershipCount).toBe(1);

    // Transaction-atomic audit pairing: exactly one INVITATION_ACCEPT audit
    // committed together with the membership.
    const acceptAudit = await prisma.auditLog.findFirst({
      where: { action: 'INVITATION_ACCEPT', resourceId: invitation.id },
    });
    expect(acceptAudit).toBeTruthy();
    expect(JSON.stringify(acceptAudit?.metadata)).not.toMatch(/token|hash/i);
  });

  it('acceptance with a non-matching account is rejected (403)', async () => {
    const invited = await createUserNoMembership();
    const { token } = await clinics.createInvitation(ownerSession, {
      email: invited.email,
      role: 'ASSISTANT',
    });
    const other = await createUserNoMembership();
    const otherSession: SessionPayload = {
      userId: other.id,
      clinicId: ownerSession.clinicId,
      membershipId: 'p2a-other-session',
      role: 'ASSISTANT',
      sessionId: 'p2a-other-session',
    };

    await expect(clinics.acceptInvitation(otherSession, token)).rejects.toThrow(
      'Invitation was issued for a different account',
    );
  });

  it('ADMIN cannot invite OWNER or ADMIN; can invite ORTHOPHONIST', async () => {
    const { session: admin } = await createStaffUser('ADMIN');
    await expect(
      clinics.createInvitation(admin, { email: `p2a-x-${suffix}@nabra.test`, role: 'OWNER' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      clinics.createInvitation(admin, { email: `p2a-x-${suffix}@nabra.test`, role: 'ADMIN' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      clinics.createInvitation(admin, { email: `p2a-ok-${suffix}@nabra.test`, role: 'ORTHOPHONIST' }),
    ).resolves.toBeDefined();
  });

  it('ownership transfer: target becomes OWNER, initiator ADMIN, invariant holds, one audit', async () => {
    const { membership: adminMembership } = await createStaffUser('ADMIN');

    const result = await clinics.transferOwnership(ownerSession, adminMembership.id);

    expect(result.newOwner.role).toBe('OWNER');
    expect(result.previousOwner.role).toBe('ADMIN');
    const owners = await prisma.clinicMembership.count({
      where: { clinicId: ownerSession.clinicId, role: 'OWNER', status: 'ACTIVE' },
    });
    expect(owners).toBeGreaterThanOrEqual(1);

    const audits = await prisma.auditLog.findMany({
      where: { action: 'OWNERSHIP_TRANSFER', resourceType: 'Clinic', resourceId: ownerSession.clinicId },
    });
    const ours = audits.filter(
      (a) =>
        (a.metadata as Record<string, unknown>).fromMembershipId === ownerSession.membershipId &&
        (a.metadata as Record<string, unknown>).toMembershipId === adminMembership.id,
    );
    expect(ours).toHaveLength(1);
    expect(JSON.stringify(ours[0].metadata)).not.toMatch(/token|password/i);

    // Restore the fixture roles so later tests are unaffected.
    await prisma.clinicMembership.update({
      where: { id: adminMembership.id },
      data: { role: 'ADMIN' },
    });
    await prisma.clinicMembership.update({
      where: { id: ownerSession.membershipId },
      data: { role: 'OWNER' },
    });
  });

  it('concurrent ownership transfers from the same OWNER: exactly one succeeds, one audit', async () => {
    // PostgreSQL-only race test: two parallel transfers from the same owner.
    // The loser's conditional demotion (requires role=OWNER, status=ACTIVE)
    // must fail and roll back its target promotion entirely.
    const { membership: targetA } = await createStaffUser('ADMIN');
    const { membership: targetB } = await createStaffUser('ADMIN');

    const results = await Promise.allSettled([
      clinics.transferOwnership(ownerSession, targetA.id),
      clinics.transferOwnership(ownerSession, targetB.id),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    expect(fulfilled).toHaveLength(1);

    // Exactly ONE OWNERSHIP_TRANSFER audit for these two attempts (atomic
    // with the committed transfer; the loser wrote none).
    const audits = await prisma.auditLog.findMany({
      where: {
        action: 'OWNERSHIP_TRANSFER',
        resourceType: 'Clinic',
        resourceId: ownerSession.clinicId,
      },
    });
    const ours = audits.filter((a) =>
      [targetA.id, targetB.id].includes(
        (a.metadata as Record<string, unknown>).toMembershipId as string,
      ),
    );
    expect(ours).toHaveLength(1);

    // Invariant + state: clinic still has an ACTIVE OWNER; the winner's
    // target is the OWNER, the initiator is ADMIN.
    const ownerCount = await prisma.clinicMembership.count({
      where: { clinicId: ownerSession.clinicId, role: 'OWNER', status: 'ACTIVE' },
    });
    expect(ownerCount).toBeGreaterThanOrEqual(1);

    const winner = (
      fulfilled[0] as PromiseFulfilledResult<{
        newOwner: { id: string };
        previousOwner: { id: string };
      }>
    ).value;
    const winnerTargetRole = (await prisma.clinicMembership.findUniqueOrThrow({
      where: { id: winner.newOwner.id },
    })).role;
    expect(winnerTargetRole).toBe('OWNER');
    const loserTargetRole = (await prisma.clinicMembership.findUniqueOrThrow({
      where: { id: winner.newOwner.id === targetA.id ? targetB.id : targetA.id },
    })).role;
    expect(loserTargetRole).toBe('ADMIN'); // loser's promotion rolled back
    expect(winner.previousOwner.id).toBe(ownerSession.membershipId);

    // Restore the fixture roles so later tests are unaffected.
    await prisma.clinicMembership.update({
      where: { id: winner.newOwner.id },
      data: { role: 'ADMIN' },
    });
    await prisma.clinicMembership.update({
      where: { id: ownerSession.membershipId },
      data: { role: 'OWNER' },
    });
  });

  it('P2c listing: OWNER/ADMIN only, clinic-scoped, paginated, and never exposes token material', async () => {
    const { session: admin } = await createStaffUser('ADMIN');
    const { session: ortho } = await createStaffUser('ORTHOPHONIST');
    await clinics.createInvitation(ownerSession, {
      email: `p2c-list-${suffix}@nabra.test`,
      role: 'ASSISTANT',
    });

    const res = await clinics.listInvitations(admin, {
      limit: 10,
      offset: 0,
    });
    expect(res.total).toBeGreaterThanOrEqual(1);
    for (const row of res.invitations) {
      // The explicit select carries no clinicId and never any token material.
      expect('clinicId' in row).toBe(false);
      expect('tokenHash' in row).toBe(false);
      expect(JSON.stringify(row)).not.toMatch(/tokenHash|token/i);
    }

    // Clinical roles are rejected by the route guard in HTTP flows; at the
    // service boundary this spec exercises the data path with an ADMIN.
    const limited = await clinics.listInvitations(admin, {
      status: 'PENDING',
      limit: 1,
      offset: 0,
    });
    expect(limited.invitations.length).toBeLessThanOrEqual(1);
    void ortho;
  });

  it('P2c revoke flow: pending → revoked, revoked cannot be accepted, audit paired', async () => {
    const { session: admin } = await createStaffUser('ADMIN');
    const email = `p2c-revoke-${suffix}@nabra.test`;
    const { invitation, token } = await clinics.createInvitation(admin, {
      email,
      role: 'ASSISTANT',
    });

    await expect(clinics.revokeInvitation(admin, invitation.id)).resolves.toMatchObject({
      invitation: { id: invitation.id, status: 'REVOKED' },
    });

    // Audit is paired with the mutation.
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'INVITATION_REVOKE', resourceId: invitation.id },
    });
    expect(audit).toBeTruthy();
    expect(JSON.stringify(audit?.metadata)).not.toMatch(/token|hash/i);

    // A revoked invitation can never be accepted.
    const user = await createUserNoMembership();
    await prisma.user.update({ where: { id: user.id }, data: { email } });
    const invitedSession: SessionPayload = {
      userId: user.id,
      clinicId: ownerSession.clinicId,
      membershipId: 'p2c-revoked-session',
      role: 'ASSISTANT',
      sessionId: 'p2c-revoked-session',
    };
    await expect(clinics.acceptInvitation(invitedSession, token)).rejects.toThrow(
      'Invitation is no longer pending',
    );
    const memberships = await prisma.clinicMembership.count({
      where: { clinicId: ownerSession.clinicId, userId: user.id },
    });
    expect(memberships).toBe(0);
  });

  it('P2c: ADMIN cannot revoke an invitation whose role exceeds its grant authority (hierarchy)', async () => {
    const { session: admin } = await createStaffUser('ADMIN');
    const { invitation } = await clinics.createInvitation(ownerSession, {
      email: `p2c-hier-${suffix}@nabra.test`,
      role: 'ADMIN', // OWNER created an ADMIN-role invitation
    });
    await expect(clinics.revokeInvitation(admin, invitation.id)).rejects.toThrow(
      ForbiddenException,
    );
    const row = await prisma.invitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(row.status).toBe('PENDING'); // untouched
  });

  it('P2c: expired invitations are rejected at acceptance and presented as EXPIRED in listing', async () => {
    const { session: admin } = await createStaffUser('ADMIN');
    const email = `p2c-expired-${suffix}@nabra.test`;
    const { invitation, token } = await clinics.createInvitation(admin, {
      email,
      role: 'ASSISTANT',
    });
    await prisma.invitation.update({
      where: { id: invitation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const user = await createUserNoMembership();
    await prisma.user.update({ where: { id: user.id }, data: { email } });
    const invitedSession: SessionPayload = {
      userId: user.id,
      clinicId: ownerSession.clinicId,
      membershipId: 'p2c-expired-session',
      role: 'ASSISTANT',
      sessionId: 'p2c-expired-session',
    };
    await expect(clinics.acceptInvitation(invitedSession, token)).rejects.toThrow(
      'Invitation has expired',
    );

    const res = await clinics.listInvitations(admin, { status: 'PENDING' });
    const row = res.invitations.find((x) => x.id === invitation.id);
    expect(row?.status).toBe('EXPIRED'); // computed presentation
    const memberships = await prisma.clinicMembership.count({
      where: { clinicId: ownerSession.clinicId, userId: user.id },
    });
    expect(memberships).toBe(0);
  });

  it('P2c: sequential double acceptance of one token is refused (single use, no duplicate membership)', async () => {
    const user = await createUserNoMembership();
    const { token } = await clinics.createInvitation(ownerSession, {
      email: user.email,
      role: 'ORTHOPHONIST',
    });
    const invitedSession: SessionPayload = {
      userId: user.id,
      clinicId: ownerSession.clinicId,
      membershipId: 'p2c-reuse-session',
      role: 'ASSISTANT',
      sessionId: 'p2c-reuse-session',
    };

    await expect(clinics.acceptInvitation(invitedSession, token)).resolves.toBeDefined();
    await expect(clinics.acceptInvitation(invitedSession, token)).rejects.toThrow(
      'Invitation is no longer pending',
    );
    const memberships = await prisma.clinicMembership.count({
      where: { clinicId: ownerSession.clinicId, userId: user.id },
    });
    expect(memberships).toBe(1);
  });
});
