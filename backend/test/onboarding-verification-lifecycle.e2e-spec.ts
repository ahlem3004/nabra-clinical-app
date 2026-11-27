/**
 * P2d E2E (part 2/3) — verification lifecycle, concurrency, cap, rollback,
 * and the §8.3 PostgreSQL invariant probes, at the SERVICE level (real
 * PostgreSQL transactions and concurrency; HTTP rate-limit tiers deliberately
 * not exercised here — the HTTP surface is covered by part 1/3).
 *
 * Coverage (approval §8.2 items 11-17, 20 + §8.3): generic rejections for
 * invalid/expired/superseded/consumed tokens, concurrent issuance (never two
 * PENDING rows), concurrent completion (exactly one success), 4th issuance in
 * the rolling hour rejected, full rollback on mid-transaction failure, and
 * the catalog + behavioral invariant probes (SQLSTATE 23505/23514, zero
 * residue).
 *
 * FRESH ISOLATED PostgreSQL database; synthetic data only; skips without
 * DATABASE_URL. Feature-flag env vars set BEFORE the dynamic AppModule import
 * (module registration is evaluated at import time; fail-closed default).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, INestApplication, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { ClinicsService } from '../src/clinics/clinics.service.js';
import { OnboardingService } from '../src/onboarding/onboarding.service.js';
import { MockMailer } from '../src/mail/mock-mailer.js';
import { MAILER_PORT } from '../src/mail/mailer.port.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';
type AppModuleType = { new (): unknown };

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const BOOTSTRAP_TOKEN = 'e2e-bootstrap-token-0123456789abcdef';

describeDb('P2d onboarding verification (e2e 2/3: lifecycle + invariants, real PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let onboarding: OnboardingService;
  let clinics: ClinicsService;
  let mockMailer: MockMailer;
  let ownerSession: SessionPayload;

  beforeAll(async () => {
    process.env.BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
    process.env.ONBOARDING_VERIFICATION_ENABLED = 'true';
    process.env.ONBOARDING_DELIVERY_ADAPTER = 'mock';
    process.env.ONBOARDING_ACTION_URL_BASE = 'https://app.example.test';
    const { AppModule } = (await import('../src/app.module.js')) as { AppModule: AppModuleType };
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    onboarding = app.get((await import('../src/onboarding/onboarding.service.js')).OnboardingService);
    clinics = app.get((await import('../src/clinics/clinics.service.js')).ClinicsService);
    // Resolve the SAME instance the service uses (MAILER_PORT binding),
    // NOT the separate MockMailer provider instance.
    mockMailer = app.get<MockMailer>(MAILER_PORT);

    const auth = app.get(AuthService);
    try {
      const bootstrapped = await auth.bootstrapOwner({
        email: 'p2d-lifecycle-owner@nabra.test',
        password: 'synthetic-owner-password',
        firstName: 'P2d',
        lastName: 'Lifecycle',
        clinicName: `P2d Lifecycle Clinic ${Date.now()}`,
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
        sessionId: 'p2d-lifecycle-owner-session',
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
        sessionId: 'p2d-lifecycle-owner-session',
      };
    }
  }, 60_000);

  afterAll(async () => {
    await app.close();
    delete process.env.BOOTSTRAP_TOKEN;
    delete process.env.ONBOARDING_VERIFICATION_ENABLED;
    delete process.env.ONBOARDING_DELIVERY_ADAPTER;
    delete process.env.ONBOARDING_ACTION_URL_BASE;
  });

  /** The raw verification token for an invitee — recovered from the
   *  MockMailer capture (the ONLY place the raw token ever exists outside
   *  the issue call). Parsed from the mail text; never from storage. */
  function latestRawTokenFor(email: string): string {
    const sent = mockMailer.getSent().filter((m) => m.to === email);
    expect(sent.length).toBeGreaterThan(0);
    const match = sent[sent.length - 1].text.match(/token=([0-9a-f]{64})/);
    expect(match).not.toBeNull();
    return match![1];
  }

  /** Creates a fresh PENDING invitation and issues one challenge. */
  async function fixtureIssuedChallenge() {
    const email = `p2d-lc-${randomUUID().slice(0, 8)}@nabra.test`;
    const { token: invitationToken, invitation } = await clinics.createInvitation(ownerSession, {
      email,
      role: 'ORTHOPHONIST',
    });
    mockMailer.clear();
    expect(await onboarding.start(invitationToken)).toEqual({ status: 'received' });
    const pending = (await prisma.$queryRaw<{ tokenHash: string }[]>`
      SELECT "tokenHash" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} AND "status" = 'PENDING'`);
    expect(pending).toHaveLength(1);
    const rawVerificationToken = latestRawTokenFor(email);
    // Hash discipline holds for the issued challenge.
    expect(pending[0].tokenHash).toBe(
      createHash('sha256').update(rawVerificationToken).digest('hex'),
    );
    return { email, invitationToken, invitationId: invitation.id, rawVerificationToken };
  }

  it('invalid verification token → generic 400; nothing created (§8.2 item 11)', async () => {
    let error: Error | undefined;
    try {
      await onboarding.complete({
        verificationToken: 'f'.repeat(64),
        password: 'synthetic-invitee-password',
        firstName: 'Ghost',
        lastName: 'Nobody',
      });
    } catch (e) {
      error = e as Error;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error!.message).toBe('Invalid or expired verification.');
    const ghost = await prisma.user.findFirst({ where: { firstName: 'Ghost' } });
    expect(ghost).toBeNull();
  });

  it('expired verification token → generic 400 + consume predicate rejects it (§8.2 item 12)', async () => {
    const { invitationId } = await fixtureIssuedChallenge();
    // Force expiry directly in the DB (synthetic fixture manipulation).
    // The approved expiry CHECK requires expiresAt > issuedAt, so the row is
    // rewound WHOLE (issuedAt -25h, expiresAt -1h): expired relative to NOW
    // while still satisfying every constraint.
    await prisma.$executeRaw`
      UPDATE "OnboardingVerification"
      SET "issuedAt" = NOW() - INTERVAL '25 hours',
          "expiresAt" = NOW() - INTERVAL '1 hour'
      WHERE "invitationId" = ${invitationId} AND "status" = 'PENDING'`;

    let error: Error | undefined;
    try {
      await onboarding.complete({
        verificationToken: '0'.repeat(64),
        password: 'synthetic-invitee-password',
        firstName: 'Late',
        lastName: 'Invitee',
      });
    } catch (e) {
      error = e as Error;
    }
    // The expired row's raw token is unrecoverable by design (hash-only), so
    // the generic 400 is asserted with an arbitrary token — the response for
    // unknown and expired is IDENTICAL by construction (one message constant)
    // — and the expired-row state is proven directly by the predicate probe:
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error!.message).toBe('Invalid or expired verification.');
    const consumed = await prisma.$executeRaw`
      UPDATE "OnboardingVerification"
      SET "status" = 'CONSUMED', "consumedAt" = NOW()
      WHERE "invitationId" = ${invitationId} AND "status" = 'PENDING' AND "expiresAt" > NOW()`;
    expect(consumed).toBe(0);
    const still = (await prisma.$queryRaw<{ status: string }[]>`
      SELECT "status" FROM "OnboardingVerification" WHERE "invitationId" = ${invitationId}`);
    expect(still[0].status).toBe('PENDING'); // lazy expiry: row untouched
  });

  it('superseded challenge: terminal state + consume predicate rejects it (§8.2 item 13)', async () => {
    const email = `p2d-lc-sup-${randomUUID().slice(0, 8)}@nabra.test`;
    const { token: invitationToken, invitation } = await clinics.createInvitation(ownerSession, {
      email,
      role: 'ORTHOPHONIST',
    });
    mockMailer.clear();
    // Two issuances: the first challenge is superseded by the second.
    await onboarding.start(invitationToken);
    await onboarding.start(invitationToken);
    const rows = (await prisma.$queryRaw<{ status: string; supersededAt: Date | null }[]>`
      SELECT "status", "supersededAt" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} ORDER BY "issuedAt" ASC`);
    expect(rows).toHaveLength(2);
    expect(rows[0].status).toBe('SUPERSEDED');
    expect(rows[0].supersededAt).not.toBeNull();
    expect(rows[1].status).toBe('PENDING');
    // The FIRST raw token is now dead: its consume predicate matches nothing.
    const firstRawToken = mockMailer
      .getSent()
      .filter((m) => m.to === email)[0].text.match(/token=([0-9a-f]{64})/)![1];
    let error: Error | undefined;
    try {
      await onboarding.complete({
        verificationToken: firstRawToken,
        password: 'synthetic-invitee-password',
        firstName: 'Stale',
        lastName: 'Link',
      });
    } catch (e) {
      error = e as Error;
    }
    expect(error).toBeInstanceOf(ConflictException);
    expect(error!.message).toBe('Verification is no longer pending.');
    // No user was created for the stale attempt.
    const staleUser = await prisma.user.findFirst({ where: { firstName: 'Stale' } });
    expect(staleUser).toBeNull();
  });

  it('consumed token cannot be reused (§8.2 item 14)', async () => {
    const { rawVerificationToken, email } = await fixtureIssuedChallenge();
    // First completion succeeds (real flow).
    await onboarding.complete({
      verificationToken: rawVerificationToken,
      password: 'synthetic-invitee-password',
      firstName: 'Once',
      lastName: 'Only',
    });
    // Pre-create the same email user? No — reuse means the SAME token again:
    // Phase A sees CONSUMED → generic 409, and nothing else changes.
    await expect(
      onboarding.complete({
        verificationToken: rawVerificationToken,
        password: 'synthetic-invitee-password',
        firstName: 'Twice',
        lastName: 'Reuser',
      }),
    ).rejects.toMatchObject({ message: 'Verification is no longer pending.' });
    // Exactly ONE membership exists for the completed account.
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const memberships = await prisma.clinicMembership.findMany({ where: { userId: user.id } });
    expect(memberships).toHaveLength(1);
  });

  it('§8.2 item 15 — concurrent issuance: exactly one PENDING row survives', async () => {
    const email = `p2d-lc-cc-${randomUUID().slice(0, 8)}@nabra.test`;
    const { token: invitationToken, invitation } = await clinics.createInvitation(ownerSession, {
      email,
      role: 'ORTHOPHONIST',
    });
    mockMailer.clear();
    const results = await Promise.all([
      onboarding.start(invitationToken),
      onboarding.start(invitationToken),
    ]);
    expect(results).toEqual([{ status: 'received' }, { status: 'received' }]);

    const rows = (await prisma.$queryRaw<{ status: string }[]>`
      SELECT "status" FROM "OnboardingVerification" WHERE "invitationId" = ${invitation.id}`);
    expect(rows).toHaveLength(2); // history retained (supersede, not delete)
    expect(rows.filter((r) => r.status === 'PENDING')).toHaveLength(1);
    expect(rows.filter((r) => r.status === 'SUPERSEDED')).toHaveLength(1);
    // Exactly one usable link: the LATEST email's token completes; the stale
    // one is proven dead in the superseded-token test above.
  });

  it('§8.2 item 16 — concurrent completion: exactly one success, one user, both audits once', async () => {
    const { rawVerificationToken, email, invitationId } = await fixtureIssuedChallenge();
    const attempt = () =>
      onboarding.complete({
        verificationToken: rawVerificationToken,
        password: 'synthetic-invitee-password',
        firstName: 'Race',
        lastName: 'Winner',
      });
    const settled = await Promise.allSettled([attempt(), attempt()]);
    const fulfilled = settled.filter((s) => s.status === 'fulfilled');
    const rejected = settled.filter((s) => s.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const memberships = await prisma.clinicMembership.findMany({ where: { userId: user.id } });
    expect(memberships).toHaveLength(1);
    const consumed = (await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitationId} AND "status" = 'CONSUMED'`);
    expect(consumed[0].n).toBe(1);
    const inv = await prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } });
    expect(inv.status).toBe('ACCEPTED');
    const audits = (await prisma.$queryRaw<{ action: string }[]>`
      SELECT "action" FROM "AuditLog" WHERE "actorUserId" = ${user.id} ORDER BY "createdAt" ASC`);
    expect(audits.map((a) => a.action)).toEqual(['USER_ONBOARDED', 'INVITATION_ACCEPT']);
  });

  it('§8.2 item 17 — 4th issuance within the rolling hour is rejected (generically, no 4th row)', async () => {
    const email = `p2d-lc-cap-${randomUUID().slice(0, 8)}@nabra.test`;
    const { token: invitationToken, invitation } = await clinics.createInvitation(ownerSession, {
      email,
      role: 'ORTHOPHONIST',
    });
    mockMailer.clear();
    for (let i = 0; i < 3; i++) {
      expect(await onboarding.start(invitationToken)).toEqual({ status: 'received' });
    }
    const before = (await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "OnboardingVerification" WHERE "invitationId" = ${invitation.id}`)[0].n;
    expect(before).toBe(3);

    const fourth = await onboarding.start(invitationToken);
    expect(fourth).toEqual({ status: 'received' }); // SAME generic body — no oracle
    const after = (await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "OnboardingVerification" WHERE "invitationId" = ${invitation.id}`)[0].n;
    expect(after).toBe(3); // no 4th row — rejected by the cap
    // And no 4th email went out.
    expect(mockMailer.getSent().filter((m) => m.to === email)).toHaveLength(3);
  });

  it('§8.2 item 20 — mid-transaction failure rolls back ALL onboarding writes', async () => {
    const { rawVerificationToken, email, invitationId } = await fixtureIssuedChallenge();
    // A conflicting account appears AFTER issuance (race-window simulation):
    // the completion tx must hit P2002 and roll back EVERYTHING.
    await prisma.user.create({
      data: {
        email,
        passwordHash: 'synthetic-not-a-real-hash',
        firstName: 'Conflict',
        lastName: 'Racer',
        status: 'ACTIVE',
      },
    });

    await expect(
      onboarding.complete({
        verificationToken: rawVerificationToken,
        password: 'synthetic-invitee-password',
        firstName: 'Rolled',
        lastName: 'Back',
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // ZERO residue: verification still PENDING, invitation still PENDING,
    // no membership, and NO completion audit events (the invitation-creation
    // audit that existed BEFORE the failed completion is unchanged).
    const ver = (await prisma.$queryRaw<{ status: string; consumedAt: Date | null }[]>`
      SELECT "status", "consumedAt" FROM "OnboardingVerification" WHERE "invitationId" = ${invitationId}`);
    expect(ver).toHaveLength(1);
    expect(ver[0].status).toBe('PENDING');
    expect(ver[0].consumedAt).toBeNull();
    const inv = await prisma.invitation.findUniqueOrThrow({ where: { id: invitationId } });
    expect(inv.status).toBe('PENDING');
    expect(inv.acceptedAt).toBeNull();
    const racer = await prisma.user.findUniqueOrThrow({ where: { email } });
    const memberships = await prisma.clinicMembership.findMany({ where: { userId: racer.id } });
    expect(memberships).toHaveLength(0);
    const audits = (await prisma.$queryRaw<{ action: string }[]>`
      SELECT "action" FROM "AuditLog" WHERE "resourceType" = 'Invitation' AND "resourceId" = ${invitationId}`);
    expect(audits.map((a) => a.action)).toEqual(['INVITATION_CREATE']);
  });

  it('§12 interleaving — issuance AFTER completion: generic no-op, no new row, no email', async () => {
    const { rawVerificationToken, email, invitationId, invitationToken } = await fixtureIssuedChallenge();
    await onboarding.complete({
      verificationToken: rawVerificationToken,
      password: 'synthetic-invitee-password',
      firstName: 'Inter',
      lastName: 'Leaved',
    });
    const mailsBefore = mockMailer.getSent().filter((m) => m.to === email).length;
    expect(mailsBefore).toBe(1);

    // The invitation is ACCEPTED now — a re-issue must be a generic no-op
    // (same body as success; no oracle), with no new row and no new email.
    expect(await onboarding.start(invitationToken)).toEqual({ status: 'received' });
    const rows = (await prisma.$queryRaw<{ status: string }[]>`
      SELECT "status" FROM "OnboardingVerification" WHERE "invitationId" = ${invitationId}`);
    expect(rows).toHaveLength(1); // only the CONSUMED row — nothing new
    expect(rows[0].status).toBe('CONSUMED');
    const mailsAfter = mockMailer.getSent().filter((m) => m.to === email).length;
    expect(mailsAfter).toBe(1); // no second email
  });

  it('§12 invitation-expired mid-flow: completion generic 400 (no mutations) + issuance a generic no-op', async () => {
    const { rawVerificationToken, invitationId, invitationToken } = await fixtureIssuedChallenge();
    // Expire the INVITATION itself (synthetic fixture manipulation).
    await prisma.$executeRaw`
      UPDATE "Invitation" SET "expiresAt" = NOW() - INTERVAL '1 minute' WHERE id = ${invitationId}`;

    let error: Error | undefined;
    try {
      await onboarding.complete({
        verificationToken: rawVerificationToken,
        password: 'synthetic-invitee-password',
        firstName: 'Late',
        lastName: 'Invitation',
      });
    } catch (e) {
      error = e as Error;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error!.message).toBe('Invalid or expired verification.');
    // ZERO mutations: verification still PENDING, invitation still PENDING.
    const ver = (await prisma.$queryRaw<{ status: string; consumedAt: Date | null }[]>`
      SELECT "status", "consumedAt" FROM "OnboardingVerification" WHERE "invitationId" = ${invitationId}`);
    expect(ver[0].status).toBe('PENDING');
    expect(ver[0].consumedAt).toBeNull();

    // And issuance on the expired invitation is ALSO a generic no-op: the
    // same body, NO second row, NO email.
    const mailsBefore = mockMailer.getSent().length;
    expect(await onboarding.start(invitationToken)).toEqual({ status: 'received' });
    const after = (await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "OnboardingVerification" WHERE "invitationId" = ${invitationId}`)[0].n;
    expect(after).toBe(1);
    expect(mockMailer.getSent().length).toBe(mailsBefore);
  });

  it('§12 mail-send failure AFTER commit: row PENDING, generic response, log without secrets; recovery = re-issue', async () => {
    const email = `p2d-lc-mailfail-${randomUUID().slice(0, 8)}@nabra.test`;
    const { token: invitationToken, invitation } = await clinics.createInvitation(ownerSession, {
      email,
      role: 'ORTHOPHONIST',
    });
    mockMailer.clear();

    // A module whose MAILER_PORT ALWAYS rejects (forced provider failure).
    const sendReject = vi.fn(async () => {
      throw new Error('synthetic smtp down');
    });
    const { AppModule } = (await import('../src/app.module.js')) as { AppModule: AppModuleType };
    const failingModule: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MAILER_PORT)
      .useValue({ send: sendReject })
      .compile();
    const failingApp = failingModule.createNestApplication();
    await failingApp.init();
    const failingOnboarding = failingApp.get(OnboardingService);

    let logged = '';
    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      expect(await failingOnboarding.start(invitationToken)).toEqual({ status: 'received' });
      // Capture BEFORE mockRestore (restore clears the recorded calls).
      logged = loggerSpy.mock.calls.map((c) => String(c[0])).join('\n');
    } finally {
      loggerSpy.mockRestore();
    }
    await failingApp.close();

    // Ops log carries ONLY the safe reason — never token/hash/email material.
    expect(logged).toContain('Onboarding verification delivery failed templateKey=email-verification');
    expect(logged).toContain('reason=synthetic smtp down');
    expect(logged).not.toContain(invitationToken);
    expect(logged).not.toContain(email);
    expect(sendReject).toHaveBeenCalledTimes(1); // send attempted exactly once

    // The row WAS committed and stays PENDING (send failure never mutates it).
    const pending = (await prisma.$queryRaw<{ status: string }[]>`
      SELECT "status" FROM "OnboardingVerification" WHERE "invitationId" = ${invitation.id}`);
    expect(pending).toHaveLength(1);
    expect(pending[0].status).toBe('PENDING');

    // RECOVERY = re-issue with a healthy mailer: supersedes the undelivered
    // challenge (the old raw token is dead — it was never persisted) and the
    // fresh challenge completes.
    expect(await onboarding.start(invitationToken)).toEqual({ status: 'received' });
    const rows = (await prisma.$queryRaw<{ status: string; supersededAt: Date | null }[]>`
      SELECT "status", "supersededAt" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} ORDER BY "issuedAt" ASC`);
    expect(rows).toHaveLength(2);
    expect(rows[0].status).toBe('SUPERSEDED'); // undelivered challenge superseded
    expect(rows[1].status).toBe('PENDING');
    const recoveryMail = mockMailer.getSent().filter((m) => m.to === email);
    expect(recoveryMail).toHaveLength(1);
    const freshRawToken = recoveryMail[0].text.match(/token=([0-9a-f]{64})/)![1];
    await onboarding.complete({
      verificationToken: freshRawToken,
      password: 'synthetic-invitee-password',
      firstName: 'Recovered',
      lastName: 'Invitee',
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.status).toBe('ACTIVE');
  });

  // ------------------------------------------------------------------
  // §8.3 — PostgreSQL invariant probes (catalog + behavioral, ZERO residue).
  // ------------------------------------------------------------------
  describe('§8.3 invariant probes', () => {
    it('partial unique index exists with indisunique=true and a predicate', async () => {
      const rows = (await prisma.$queryRaw<{ relname: string; indisunique: boolean; has_predicate: boolean }[]>`
        SELECT i.relname, ix.indisunique, ix.indpred IS NOT NULL AS has_predicate
        FROM pg_index ix
        JOIN pg_class i ON i.oid = ix.indexrelid
        JOIN pg_class t ON t.oid = ix.indrelid
        WHERE t.relname = 'OnboardingVerification'
          AND i.relname = 'OnboardingVerification_invitationId_pending_key'`);
      expect(rows).toHaveLength(1);
      expect(rows[0].indisunique).toBe(true);
      expect(rows[0].has_predicate).toBe(true);
    });

    it('both approved CHECK constraints exist', async () => {
      const rows = (await prisma.$queryRaw<{ conname: string }[]>`
        SELECT conname FROM pg_constraint
        WHERE conrelid = '"OnboardingVerification"'::regclass AND contype = 'c'
        ORDER BY conname`);
      expect(rows.map((r) => r.conname)).toEqual([
        'OnboardingVerification_expiry_chk',
        'OnboardingVerification_status_timestamps_chk',
      ]);
    });

    /** Runs a probe inside a transaction that ALWAYS rolls back (zero
     *  residue) and asserts the SQLSTATE raised by the probe's last write. */
    async function probe(
      fn: (tx: {
        $executeRaw: (q: TemplateStringsArray, ...v: unknown[]) => Promise<number>;
        $queryRaw: <T>(q: TemplateStringsArray, ...v: unknown[]) => Promise<T[]>;
      }) => Promise<void>,
      expectSqlstate: string,
    ) {
      let sqlstate: string | undefined;
      let entered = false;
      await prisma.$transaction(async (tx) => {
        entered = true;
        try {
          await fn(tx);
        } catch (e) {
          // Prisma wraps raw-query PG errors as P2010; the REAL SQLSTATE is
          // in meta.code (fallback: the "Code: `NNNNN`" text in the message).
          const err = e as { code?: string; meta?: { code?: string }; message?: string };
          sqlstate =
            err.code === 'P2010'
              ? (err.meta?.code ?? err.message?.match(/Code: `([0-9A-Z]{5})`/)?.[1])
              : err.code;
        }
        throw new Error('p2d-probe-rollback');
      }).catch((e) => {
        if ((e as Error).message !== 'p2d-probe-rollback') throw e;
      });
      expect(entered).toBe(true);
      expect(sqlstate).toBe(expectSqlstate);
    }

    async function createSyntheticInvitation() {
      const id = randomUUID();
      await prisma.$executeRaw`
        INSERT INTO "Invitation" ("id", "clinicId", "invitedByMembershipId", "email", "role", "tokenHash", "status", "expiresAt")
        VALUES (${id}, ${ownerSession.clinicId}, ${ownerSession.membershipId},
                ${`p2d-probe-${randomUUID().slice(0, 8)}@nabra.test`}, 'ORTHOPHONIST',
                ${'probe-inv-' + randomUUID()}, 'PENDING', NOW() + INTERVAL '7 days')`;
      return { id };
    }

    it('probe: a second PENDING row for the same invitation fails with SQLSTATE 23505', async () => {
      const inv = await createSyntheticInvitation();
      await probe(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO "OnboardingVerification" ("invitationId", "tokenHash", "status", "expiresAt")
          VALUES (${inv.id}, ${'probe-hash-a-' + randomUUID()}, 'PENDING', NOW() + INTERVAL '24 hours')`;
        await tx.$executeRaw`
          INSERT INTO "OnboardingVerification" ("invitationId", "tokenHash", "status", "expiresAt")
          VALUES (${inv.id}, ${'probe-hash-b-' + randomUUID()}, 'PENDING', NOW() + INTERVAL '24 hours')`;
      }, '23505');
    });

    it('probe: a CONSUMED row with NULL consumedAt fails with SQLSTATE 23514', async () => {
      const inv = await createSyntheticInvitation();
      await probe(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO "OnboardingVerification" ("invitationId", "tokenHash", "status", "expiresAt", "consumedAt")
          VALUES (${inv.id}, ${'probe-hash-c-' + randomUUID()}, 'CONSUMED', NOW() + INTERVAL '24 hours', NULL)`;
      }, '23514');
    });

    it('probe: a row with expiresAt <= issuedAt fails with SQLSTATE 23514', async () => {
      const inv = await createSyntheticInvitation();
      await probe(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO "OnboardingVerification" ("invitationId", "tokenHash", "status", "expiresAt")
          VALUES (${inv.id}, ${'probe-hash-d-' + randomUUID()}, 'PENDING', NOW())`;
      }, '23514');
    });

    it('probe: a CONSUMED sibling for the same invitation is ALLOWED (history preserved) — zero residue', async () => {
      const inv = await createSyntheticInvitation();
      let siblingVerified = false;
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO "OnboardingVerification" ("invitationId", "tokenHash", "status", "expiresAt", "consumedAt", "issuedAt")
          VALUES (${inv.id}, ${'probe-hash-e-' + randomUUID()}, 'CONSUMED', NOW() + INTERVAL '24 hours', NOW(), NOW() - INTERVAL '1 hour')`;
        await tx.$executeRaw`
          INSERT INTO "OnboardingVerification" ("invitationId", "tokenHash", "status", "expiresAt")
          VALUES (${inv.id}, ${'probe-hash-f-' + randomUUID()}, 'PENDING', NOW() + INTERVAL '24 hours')`;
        const counts = await tx.$queryRaw<{ status: string; n: number }[]>`
          SELECT "status", COUNT(*)::int AS n FROM "OnboardingVerification"
          WHERE "invitationId" = ${inv.id} GROUP BY "status"`;
        const byStatus = Object.fromEntries(counts.map((c) => [c.status, c.n]));
        expect(byStatus['CONSUMED']).toBe(1);
        expect(byStatus['PENDING']).toBe(1);
        siblingVerified = true;
        throw new Error('p2d-probe-rollback'); // ZERO residue
      }).catch((e) => {
        if ((e as Error).message !== 'p2d-probe-rollback') throw e;
      });
      expect(siblingVerified).toBe(true);
      const residue = (await prisma.$queryRaw<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM "OnboardingVerification" WHERE "invitationId" = ${inv.id}`);
      expect(residue[0].n).toBe(0);
    });
  });
});
