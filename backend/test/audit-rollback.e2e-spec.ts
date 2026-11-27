/**
 * R3 — Audit Rollback Fault-Injection E2E (approved final semantics).
 *
 * Proves on REAL PostgreSQL that audit writes participating in a business
 * transaction are rolled back atomically with the business writes when the
 * audit write fails: the real audit INSERT executes inside the transaction
 * (via a test-only AuditService subclass that delegates to super and then
 * throws — the DI override pattern verified against @nestjs/testing v12),
 * and the transaction abort removes EVERYTHING.
 *
 * Approved semantics (final clarification):
 *   - TC6 = S-3: first audit INSERT succeeds inside the tx; the SECOND audit
 *     call is attempted (observed by the subclass) and fails BEFORE its real
 *     INSERT (subclass throws without delegating).
 *   - TC7 = S-4: both audit INSERTs execute inside the tx; failure injected
 *     after the second INSERT.
 *   - Baselines are captured pre-operation (invitation-scoped B1/B2 for P2d);
 *     the generated user id is recovered ONLY from the subclass's verified
 *     capture (observed+inserted), never guessed.
 *   - Every flow: rejection → baseline-equality audit counts → business-row
 *     snapshots unchanged → DB usable → retry with the REAL AuditService
 *     succeeds → exactly one audit row per (action, resourceId) beyond the
 *     baseline.
 *
 * Isolation: ONE fresh CREATE-only synthetic database for this file
 * (r3_audit_<epoch>, local embedded PostgreSQL), sequential. Never nabra_db,
 * never Oracle, no migration command, no production-code change (the failing
 * subclass is file-local). Non-atomic flows (R18/R19 findings) are
 * deliberately NOT covered — R3 proves the atomic pairs only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { Inject, Injectable, INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import argon2 from 'argon2';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { ClinicsService } from '../src/clinics/clinics.service.js';
import { OnboardingService } from '../src/onboarding/onboarding.service.js';
import { MockMailer } from '../src/mail/mock-mailer.js';
import { MAILER_PORT } from '../src/mail/mailer.port.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const BOOTSTRAP_TOKEN = 'e2e-bootstrap-token-0123456789abcdef';
const ACTION_BASE = 'https://app.example.test';
const AUDIT_FAIL_REASON = 'synthetic audit failure (R3 probe)';

type AuditRecordInput = Parameters<AuditService['record']>[0];
type AuditScope = { resourceId?: string; metadataInvitationId?: string; metadataEmail?: string };

/** Failure modes (approved semantics):
 *  - 'always': every record() call delegates (real INSERT) and then throws —
 *    used for the five single-audit flows (the real INSERT runs inside the tx
 *    and is rolled back).
 *  - 'at-audit-2-before-insert' (TC6 / S-3): call #1 delegates + inserts and
 *    does NOT throw; call #2 is observed and throws BEFORE its real INSERT.
 *  - 'after-audit-2' (TC7 / S-4): call #1 delegates + inserts without
 *    throwing; call #2 delegates (real INSERT #2) and throws AFTER it. */
type FailMode = 'always' | 'at-audit-2-before-insert' | 'after-audit-2';
let activeFailMode: FailMode = 'always';

interface AuditCaptureEntry {
  action: string;
  resourceId: string;
  /** The subclass's record() was invoked with this call. */
  observed: boolean;
  /** super.record() completed — the REAL audit INSERT was issued inside the tx. */
  inserted: boolean;
  /** Thrown before delegating (real INSERT never issued). */
  threwBeforeInsert?: boolean;
}

/** File-local test seam (approved Approach A). @Injectable() + explicit
 *  @Inject(PrismaService) make constructor DI resolvable regardless of
 *  emitted paramtypes metadata (bare subclasses would not be). */
@Injectable()
class FailingAuditService extends AuditService {
  readonly capture: AuditCaptureEntry[] = [];
  constructor(@Inject(PrismaService) prisma: PrismaService) {
    super(prisma);
  }
  override async record(input: AuditRecordInput): Promise<void> {
    const entry: AuditCaptureEntry = {
      action: input.action,
      resourceId: input.resourceId,
      observed: true,
      inserted: false,
    };
    this.capture.push(entry);
    if (activeFailMode !== 'always' && this.capture.length === 1) {
      // First audit INSERT succeeds inside the transaction; the operation
      // continues toward the second audit call.
      await super.record(input);
      entry.inserted = true;
      return;
    }
    if (activeFailMode === 'at-audit-2-before-insert' && this.capture.length === 2) {
      entry.threwBeforeInsert = true;
      throw new Error(AUDIT_FAIL_REASON);
    }
    await super.record(input); // REAL audit INSERT on the tx client
    entry.inserted = true;
    throw new Error(AUDIT_FAIL_REASON);
  }
}

/** Passive recorder for the RETRY app: delegates to the real AuditService
 *  (identical behavior) and only observes the calls — used to verify the
 *  retry's generated user id from an observed source. */
@Injectable()
class RecordingAuditService extends AuditService {
  readonly capture: { action: string; resourceId: string }[] = [];
  constructor(@Inject(PrismaService) prisma: PrismaService) {
    super(prisma);
  }
  override async record(input: AuditRecordInput): Promise<void> {
    await super.record(input);
    this.capture.push({ action: input.action, resourceId: input.resourceId });
  }
}


describeDb('R3 audit rollback fault-injection (real PostgreSQL)', () => {
  let appR: INestApplication; // REAL AuditService (passive recording) — fixtures + retries
  let appF: INestApplication; // failing audit app (rebuilt per test with activeFailMode)
  let prisma: PrismaService;
  let recordingAudit: RecordingAuditService;
  let clinics: ClinicsService;
  let onboarding: OnboardingService;
  let mockMailer: MockMailer;
  let ownerSession: SessionPayload;
  let fixtureSeq = 0;

  beforeAll(async () => {
    // Feature-flag env BEFORE the dynamic AppModule import (evaluated once for
    // this process; app R and every app F see the same configuration).
    process.env.BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
    process.env.ONBOARDING_VERIFICATION_ENABLED = 'true';
    process.env.ONBOARDING_DELIVERY_ADAPTER = 'mock';
    process.env.ONBOARDING_ACTION_URL_BASE = ACTION_BASE;
    const { AppModule } = (await import('../src/app.module.js')) as {
      AppModule: { new (): unknown };
    };

    // App R — real audit behavior (passive recording subclass delegates).
    const moduleR: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuditService)
      .useClass(RecordingAuditService)
      .compile();
    appR = moduleR.createNestApplication();
    await appR.init();
    prisma = appR.get(PrismaService);
    recordingAudit = appR.get<RecordingAuditService>(AuditService);
    clinics = appR.get(ClinicsService);
    onboarding = appR.get(OnboardingService);
    mockMailer = appR.get<MockMailer>(MAILER_PORT);

    // Owner fixture through the REAL bootstrap (same pattern as the existing
    // lifecycle e2e files; fallback reads the bootstrap state on reuse).
    const auth = appR.get(AuthService);
    try {
      const bootstrapped = await auth.bootstrapOwner({
        email: 'r3-owner@nabra.test',
        password: 'synthetic-owner-password',
        firstName: 'R3',
        lastName: 'Owner',
        clinicName: `R3 Audit Clinic ${Date.now()}`,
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
        sessionId: 'r3-owner-session',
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
        sessionId: 'r3-owner-session',
      };
    }
  }, 60_000);

  afterAll(async () => {
    await appF?.close();
    await appR.close();
    delete process.env.BOOTSTRAP_TOKEN;
    delete process.env.ONBOARDING_VERIFICATION_ENABLED;
    delete process.env.ONBOARDING_DELIVERY_ADAPTER;
    delete process.env.ONBOARDING_ACTION_URL_BASE;
  });

  /** Builds a fresh failing-audit app for the given mode (no shared state
   *  between tests; each app is closed before the retry in the same test). */
  async function makeFailingApp(mode: FailMode) {
    activeFailMode = mode;
    const { AppModule } = (await import('../src/app.module.js')) as {
      AppModule: { new (): unknown };
    };
    const moduleF: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuditService)
      .useClass(FailingAuditService)
      .compile();
    appF = moduleF.createNestApplication();
    await appF.init();
    return appF.get<FailingAuditService>(AuditService); // the overridden instance
  }

  async function auditCount(action: string, scope: AuditScope): Promise<number> {
    if (scope.resourceId !== undefined) {
      const rows = await prisma.$queryRaw<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM "AuditLog"
        WHERE "action" = ${action} AND "resourceId" = ${scope.resourceId}`;
      return rows[0].n;
    }
    if (scope.metadataInvitationId !== undefined) {
      const rows = await prisma.$queryRaw<{ n: number }[]>`
        SELECT COUNT(*)::int AS n FROM "AuditLog"
        WHERE "action" = ${action} AND "metadata" ->> 'invitationId' = ${scope.metadataInvitationId}`;
      return rows[0].n;
    }
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "AuditLog"
      WHERE "action" = ${action} AND "metadata" ->> 'email' = ${scope.metadataEmail!}`;
    return rows[0].n;
  }

  /** Explicit baseline guard: the fixture-scoped baseline is captured and
   *  reported; a non-zero value is not assumed away (it would mean the
   *  fixture id collides with historical data and the test fails loudly). */
  async function captureBaseline(
    label: string,
    action: string,
    scope: AuditScope,
  ): Promise<number> {
    const n = await auditCount(action, scope);
    expect(n, `${label} baseline must be 0 for a fresh fixture`).toBe(0);
    return n;
  }

  function snapshot<T>(row: T): string {
    return JSON.stringify(row, (_k, v) => (v instanceof Date ? v.toISOString() : v));
  }

  async function expectDbUsable() {
    const rows = await prisma.$queryRaw<{ one: number }[]>`SELECT 1 AS one`;
    expect(rows[0].one).toBe(1);
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1`;
    });
  }

  it('TC1 — invitation creation: real INVITATION_CREATE INSERT rolls back with the invitation', async () => {
    fixtureSeq += 1;
    const email = `r3-tc1-${fixtureSeq}@nabra.test`;
    // Baseline scoped to the fixture email (the tx-minted invitation id is
    // unknown pre-operation; metadata carries the normalized email).
    const baseline = await captureBaseline('TC1 INVITATION_CREATE', 'INVITATION_CREATE', {
      metadataEmail: email,
    });

    const failSvc = await makeFailingApp('always');
    await expect(
      appF.get(ClinicsService).createInvitation(ownerSession, { email, role: 'ASSISTANT' }),
    ).rejects.toThrow(AUDIT_FAIL_REASON);
    const capture = failSvc.capture;
    expect(capture).toHaveLength(1);
    expect(capture[0]).toMatchObject({
      action: 'INVITATION_CREATE',
      resourceId: expect.any(String),
      observed: true,
      inserted: true,
    });
    const attemptedResourceId = capture[0].resourceId;
    await appF.close();

    // Audit baseline equality (nothing committed) — both the invitation-
    // scoped predicate and the tx-minted resource id (absolute zero is
    // legitimate here: the id was minted inside the rolled-back tx).
    expect(await auditCount('INVITATION_CREATE', { metadataEmail: email })).toBe(baseline);
    expect(await auditCount('INVITATION_CREATE', { resourceId: attemptedResourceId })).toBe(0);
    // Business rows unchanged: no invitation row for this email; and the
    // tx-minted id predates nothing (its row was rolled back too).
    const invitations = await prisma.invitation.findMany({
      where: { clinicId: ownerSession.clinicId, email },
    });
    expect(invitations).toHaveLength(0);
    expect(await prisma.invitation.findMany({ where: { id: attemptedResourceId } })).toHaveLength(0);
    await expectDbUsable();

    // Retry with the REAL AuditService succeeds; exactly one audit row beyond
    // the baseline; the committed invitation owns the audit row.
    const retry = await clinics.createInvitation(ownerSession, { email, role: 'ASSISTANT' });
    expect(retry.invitation.status).toBe('PENDING');
    expect(await auditCount('INVITATION_CREATE', { metadataEmail: email })).toBe(baseline + 1);
    expect(
      await auditCount('INVITATION_CREATE', { resourceId: retry.invitation.id }),
    ).toBe(1);
    const retryObserved = recordingAudit.capture.filter(
      (c) => c.action === 'INVITATION_CREATE' && c.resourceId === retry.invitation.id,
    );
    expect(retryObserved).toHaveLength(1); // observed by the passive recorder
  });

  it('TC2 — invitation revocation: real INVITATION_REVOKE INSERT rolls back; invitation stays PENDING', async () => {
    fixtureSeq += 1;
    const { invitation } = await clinics.createInvitation(ownerSession, {
      email: `r3-tc2-${fixtureSeq}@nabra.test`,
      role: 'ASSISTANT',
    });
    const before = await prisma.invitation.findUniqueOrThrow({ where: { id: invitation.id } });
    const baseline = await captureBaseline('TC2 INVITATION_REVOKE', 'INVITATION_REVOKE', {
      resourceId: invitation.id,
    });

    const failSvc = await makeFailingApp('always');
    await expect(
      appF.get(ClinicsService).revokeInvitation(ownerSession, invitation.id),
    ).rejects.toThrow(AUDIT_FAIL_REASON);
    expect(failSvc.capture).toEqual([
      {
        action: 'INVITATION_REVOKE',
        resourceId: invitation.id,
        observed: true,
        inserted: true,
      },
    ]);
    await appF.close();

    expect(await auditCount('INVITATION_REVOKE', { resourceId: invitation.id })).toBe(baseline);
    const after = await prisma.invitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(snapshot(after)).toBe(snapshot(before)); // byte-identical: still PENDING
    await expectDbUsable();

    const retry = await clinics.revokeInvitation(ownerSession, invitation.id);
    expect(retry.invitation.status).toBe('REVOKED');
    expect(await auditCount('INVITATION_REVOKE', { resourceId: invitation.id })).toBe(
      baseline + 1,
    );
  });

  it('TC3 — invitation acceptance: consume + membership + real INVITATION_ACCEPT INSERT all roll back', async () => {
    fixtureSeq += 1;
    const acceptorEmail = `r3-tc3-${fixtureSeq}@nabra.test`;
    const { token, invitation } = await clinics.createInvitation(ownerSession, {
      email: acceptorEmail,
      role: 'ORTHOPHONIST',
    });
    // The acceptor account exists (acceptance requires the invited email's
    // account) but has NO membership in this clinic yet.
    const acceptor = await prisma.user.create({
      data: {
        email: acceptorEmail,
        passwordHash: await argon2.hash('synthetic-acceptor-password'),
        firstName: 'R3',
        lastName: 'Acceptor',
        status: 'ACTIVE',
      },
    });
    const beforeInvitation = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    const baseline = await captureBaseline('TC3 INVITATION_ACCEPT', 'INVITATION_ACCEPT', {
      resourceId: invitation.id,
    });

    const failSvc = await makeFailingApp('always');
    await expect(
      appF.get(ClinicsService).acceptInvitation({ userId: acceptor.id }, token),
    ).rejects.toThrow(AUDIT_FAIL_REASON);
    expect(failSvc.capture).toEqual([
      {
        action: 'INVITATION_ACCEPT',
        resourceId: invitation.id,
        observed: true,
        inserted: true,
      },
    ]);
    await appF.close();

    expect(await auditCount('INVITATION_ACCEPT', { resourceId: invitation.id })).toBe(baseline);
    // Business rows unchanged: invitation still PENDING (consume rolled
    // back), no membership for the acceptor.
    const afterInvitation = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(snapshot(afterInvitation)).toBe(snapshot(beforeInvitation));
    expect(
      await prisma.clinicMembership.findMany({ where: { userId: acceptor.id } }),
    ).toHaveLength(0);
    await expectDbUsable();

    // Retry succeeds end-to-end: consume + membership + audit.
    const retry = await clinics.acceptInvitation({ userId: acceptor.id }, token);
    expect(retry.membership.role).toBe('ORTHOPHONIST');
    const finalInvitation = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(finalInvitation.status).toBe('ACCEPTED');
    expect(finalInvitation.acceptedAt).not.toBeNull();
    expect(
      await prisma.clinicMembership.findMany({ where: { userId: acceptor.id } }),
    ).toHaveLength(1);
    expect(await auditCount('INVITATION_ACCEPT', { resourceId: invitation.id })).toBe(
      baseline + 1,
    );
  });

  it('TC4 — membership update: real MEMBERSHIP_UPDATE INSERT rolls back; role/status unchanged', async () => {
    fixtureSeq += 1;
    const member = await prisma.user.create({
      data: {
        email: `r3-tc4-${fixtureSeq}@nabra.test`,
        passwordHash: await argon2.hash('synthetic-member-password'),
        firstName: 'R3',
        lastName: 'Member',
        status: 'ACTIVE',
      },
    });
    const membership = await prisma.clinicMembership.create({
      data: { clinicId: ownerSession.clinicId, userId: member.id, role: 'ASSISTANT', status: 'ACTIVE' },
    });
    const before = await prisma.clinicMembership.findUniqueOrThrow({
      where: { id_clinicId: { id: membership.id, clinicId: ownerSession.clinicId } },
    });
    const baseline = await captureBaseline('TC4 MEMBERSHIP_UPDATE', 'MEMBERSHIP_UPDATE', {
      resourceId: membership.id,
    });

    const failSvc = await makeFailingApp('always');
    await expect(
      appF.get(ClinicsService).updateMembership(ownerSession, membership.id, {
        role: 'ORTHOPHONIST',
      }),
    ).rejects.toThrow(AUDIT_FAIL_REASON);
    expect(failSvc.capture).toEqual([
      {
        action: 'MEMBERSHIP_UPDATE',
        resourceId: membership.id,
        observed: true,
        inserted: true,
      },
    ]);
    await appF.close();

    expect(await auditCount('MEMBERSHIP_UPDATE', { resourceId: membership.id })).toBe(baseline);
    const after = await prisma.clinicMembership.findUniqueOrThrow({
      where: { id_clinicId: { id: membership.id, clinicId: ownerSession.clinicId } },
    });
    expect(snapshot(after)).toBe(snapshot(before)); // role/status untouched
    await expectDbUsable();

    const retry = await clinics.updateMembership(ownerSession, membership.id, {
      role: 'ORTHOPHONIST',
    });
    expect(retry.role).toBe('ORTHOPHONIST');
    expect(await auditCount('MEMBERSHIP_UPDATE', { resourceId: membership.id })).toBe(
      baseline + 1,
    );
  });

  it('TC5 — ownership transfer: promotion + demotion + real OWNERSHIP_TRANSFER INSERT all roll back', async () => {
    fixtureSeq += 1;
    const targetUser = await prisma.user.create({
      data: {
        email: `r3-tc5-${fixtureSeq}@nabra.test`,
        passwordHash: await argon2.hash('synthetic-target-password'),
        firstName: 'R3',
        lastName: 'Target',
        status: 'ACTIVE',
      },
    });
    const target = await prisma.clinicMembership.create({
      data: { clinicId: ownerSession.clinicId, userId: targetUser.id, role: 'ADMIN', status: 'ACTIVE' },
    });
    const ownerBefore = await prisma.clinicMembership.findUniqueOrThrow({
      where: { id: ownerSession.membershipId },
    });
    const targetBefore = await prisma.clinicMembership.findUniqueOrThrow({
      where: { id: target.id },
    });
    const ownerCountBefore = (
      await prisma.clinicMembership.count({
        where: { clinicId: ownerSession.clinicId, role: 'OWNER', status: 'ACTIVE' },
      })
    );
    const baseline = await captureBaseline('TC5 OWNERSHIP_TRANSFER', 'OWNERSHIP_TRANSFER', {
      resourceId: ownerSession.clinicId,
    });

    const failSvc = await makeFailingApp('always');
    await expect(
      appF.get(ClinicsService).transferOwnership(ownerSession, target.id),
    ).rejects.toThrow(AUDIT_FAIL_REASON);
    expect(failSvc.capture).toEqual([
      {
        action: 'OWNERSHIP_TRANSFER',
        resourceId: ownerSession.clinicId,
        observed: true,
        inserted: true,
      },
    ]);
    await appF.close();

    expect(await auditCount('OWNERSHIP_TRANSFER', { resourceId: ownerSession.clinicId })).toBe(
      baseline,
    );
    // Business rows unchanged: initiator still OWNER, target unchanged,
    // active-owner count unchanged (the promotion rolled back).
    const ownerAfter = await prisma.clinicMembership.findUniqueOrThrow({
      where: { id: ownerSession.membershipId },
    });
    const targetAfter = await prisma.clinicMembership.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(snapshot(ownerAfter)).toBe(snapshot(ownerBefore));
    expect(snapshot(targetAfter)).toBe(snapshot(targetBefore));
    expect(
      await prisma.clinicMembership.count({
        where: { clinicId: ownerSession.clinicId, role: 'OWNER', status: 'ACTIVE' },
      }),
    ).toBe(ownerCountBefore);
    await expectDbUsable();

    const retry = await clinics.transferOwnership(ownerSession, target.id);
    expect(retry.newOwner.id).toBe(target.id);
    expect(
      (await prisma.clinicMembership.findUniqueOrThrow({ where: { id: target.id } })).role,
    ).toBe('OWNER');
    expect(
      (await prisma.clinicMembership.findUniqueOrThrow({ where: { id: ownerSession.membershipId } }))
        .role,
    ).toBe('ADMIN');
    expect(await auditCount('OWNERSHIP_TRANSFER', { resourceId: ownerSession.clinicId })).toBe(
      baseline + 1,
    );
  });

  it('TC6 (S-3) — P2d completion fails BEFORE the second audit INSERT; audit #1 + user + membership + consumes roll back', async () => {
    fixtureSeq += 1;
    const inviteeEmail = `r3-tc6-${fixtureSeq}@nabra.test`;
    const { token, invitation } = await clinics.createInvitation(ownerSession, {
      email: inviteeEmail,
      role: 'ORTHOPHONIST',
    });
    mockMailer.clear();
    expect(await onboarding.start(token)).toEqual({ status: 'received' });
    const mail = mockMailer.getSent().filter((m) => m.to === inviteeEmail);
    expect(mail).toHaveLength(1);
    const rawVerificationToken = mail[0].text.match(/token=([0-9a-f]{64})/)![1];
    // Approved baselines: B1 invitation-scoped USER_ONBOARDED; B2 INVITATION_ACCEPT.
    const b1 = await captureBaseline('TC6 B1 USER_ONBOARDED', 'USER_ONBOARDED', {
      metadataInvitationId: invitation.id,
    });
    const b2 = await captureBaseline('TC6 B2 INVITATION_ACCEPT', 'INVITATION_ACCEPT', {
      resourceId: invitation.id,
    });
    const verificationBefore = (await prisma.$queryRaw<
      { status: string; consumedAt: Date | null }[]
    >`
      SELECT "status", "consumedAt" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} AND "status" = 'PENDING'`)[0];
    const invitationBefore = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });

    const failSvc = await makeFailingApp('at-audit-2-before-insert');
    await expect(
      appF.get(OnboardingService).complete({
        verificationToken: rawVerificationToken,
        password: 'synthetic-invitee-password',
        firstName: 'R3',
        lastName: 'Invitee6',
      }),
    ).rejects.toThrow(AUDIT_FAIL_REASON);
    // EXACT capture semantics for S-3: audit #1 observed AND its real INSERT
    // succeeded inside the tx; audit #2 observed but thrown BEFORE its INSERT.
    expect(failSvc.capture).toEqual([
      { action: 'USER_ONBOARDED', resourceId: expect.any(String), observed: true, inserted: true },
      {
        action: 'INVITATION_ACCEPT',
        resourceId: invitation.id,
        observed: true,
        inserted: false,
        threwBeforeInsert: true,
      },
    ]);
    const attemptedUserId = failSvc.capture[0].resourceId;
    await appF.close();

    // Audit rollback: B1/B2 baselines hold; the tx-generated user id (a uuid
    // minted inside the rolled-back tx) has ZERO rows — absolute zero is
    // legitimate here and is backed by the User-absence proof below.
    expect(
      await auditCount('USER_ONBOARDED', { metadataInvitationId: invitation.id }),
    ).toBe(b1);
    expect(await auditCount('INVITATION_ACCEPT', { resourceId: invitation.id })).toBe(b2);
    expect(await auditCount('USER_ONBOARDED', { resourceId: attemptedUserId })).toBe(0);
    // Business rollback: no user, no membership, verification + invitation
    // consumption rolled back.
    expect(await prisma.user.findMany({ where: { id: attemptedUserId } })).toHaveLength(0);
    expect(await prisma.user.findMany({ where: { email: inviteeEmail } })).toHaveLength(0);
    expect(await prisma.clinicMembership.findMany({ where: { userId: attemptedUserId } })).toHaveLength(0);
    const verificationAfter = (await prisma.$queryRaw<
      { status: string; consumedAt: Date | null }[]
    >`
      SELECT "status", "consumedAt" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} AND "status" = 'PENDING'`)[0];
    expect(verificationAfter).toEqual(verificationBefore); // still PENDING, consumedAt NULL
    const invitationAfter = await prisma.invitation.findUniqueOrThrow({
      where: { id: invitation.id },
    });
    expect(snapshot(invitationAfter)).toBe(snapshot(invitationBefore)); // still PENDING
    await expectDbUsable();

    // Retry with the REAL AuditService: full success; B1+1/B2+1; the retry's
    // generated user id is OBSERVED by the passive recorder and matches the DB.
    const retry = await onboarding.complete({
      verificationToken: rawVerificationToken,
      password: 'synthetic-invitee-password',
      firstName: 'R3',
      lastName: 'Invitee6',
    });
    expect(retry.membership).toMatchObject({ role: 'ORTHOPHONIST' });
    expect(
      await auditCount('USER_ONBOARDED', { metadataInvitationId: invitation.id }),
    ).toBe(b1 + 1);
    expect(await auditCount('INVITATION_ACCEPT', { resourceId: invitation.id })).toBe(b2 + 1);
    const retryUser = await prisma.user.findUniqueOrThrow({ where: { email: inviteeEmail } });
    const retryObserved = recordingAudit.capture.filter(
      (c) => c.action === 'USER_ONBOARDED' && c.resourceId === retryUser.id,
    );
    expect(retryObserved).toHaveLength(1); // retry's generated id, observed source
    const finalVerification = (await prisma.$queryRaw<{ status: string; consumedAt: Date | null }[]>`
      SELECT "status", "consumedAt" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} AND "status" = 'CONSUMED'`);
    expect(finalVerification).toHaveLength(1);
    expect(finalVerification[0].consumedAt).not.toBeNull();
    expect(
      (await prisma.clinicMembership.findMany({ where: { userId: retryUser.id } })),
    ).toHaveLength(1);
  });

  it('TC7 (S-4) — P2d completion fails AFTER the second audit INSERT; BOTH audit rows + all business writes roll back', async () => {
    fixtureSeq += 1;
    const inviteeEmail = `r3-tc7-${fixtureSeq}@nabra.test`;
    const { token, invitation } = await clinics.createInvitation(ownerSession, {
      email: inviteeEmail,
      role: 'ORTHOPHONIST',
    });
    mockMailer.clear();
    expect(await onboarding.start(token)).toEqual({ status: 'received' });
    const rawVerificationToken = mockMailer
      .getSent()
      .filter((m) => m.to === inviteeEmail)[0]
      .text.match(/token=([0-9a-f]{64})/)![1];
    const b1 = await captureBaseline('TC7 B1 USER_ONBOARDED', 'USER_ONBOARDED', {
      metadataInvitationId: invitation.id,
    });
    const b2 = await captureBaseline('TC7 B2 INVITATION_ACCEPT', 'INVITATION_ACCEPT', {
      resourceId: invitation.id,
    });
    const verificationBefore = (await prisma.$queryRaw<
      { status: string; consumedAt: Date | null }[]
    >`
      SELECT "status", "consumedAt" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} AND "status" = 'PENDING'`)[0];

    const failSvc = await makeFailingApp('after-audit-2');
    await expect(
      appF.get(OnboardingService).complete({
        verificationToken: rawVerificationToken,
        password: 'synthetic-invitee-password',
        firstName: 'R3',
        lastName: 'Invitee7',
      }),
    ).rejects.toThrow(AUDIT_FAIL_REASON);
    // EXACT capture semantics for S-4: BOTH audit calls observed AND both
    // real INSERTs succeeded inside the tx; failure injected after #2.
    expect(failSvc.capture).toEqual([
      { action: 'USER_ONBOARDED', resourceId: expect.any(String), observed: true, inserted: true },
      { action: 'INVITATION_ACCEPT', resourceId: invitation.id, observed: true, inserted: true },
    ]);
    const attemptedUserId = failSvc.capture[0].resourceId;
    await appF.close();

    expect(
      await auditCount('USER_ONBOARDED', { metadataInvitationId: invitation.id }),
    ).toBe(b1);
    expect(await auditCount('INVITATION_ACCEPT', { resourceId: invitation.id })).toBe(b2);
    expect(await auditCount('USER_ONBOARDED', { resourceId: attemptedUserId })).toBe(0);
    expect(await auditCount('INVITATION_ACCEPT', { resourceId: attemptedUserId })).toBe(0);
    expect(await prisma.user.findMany({ where: { id: attemptedUserId } })).toHaveLength(0);
    expect(await prisma.user.findMany({ where: { email: inviteeEmail } })).toHaveLength(0);
    const verificationAfter = (await prisma.$queryRaw<
      { status: string; consumedAt: Date | null }[]
    >`
      SELECT "status", "consumedAt" FROM "OnboardingVerification"
      WHERE "invitationId" = ${invitation.id} AND "status" = 'PENDING'`)[0];
    expect(verificationAfter).toEqual(verificationBefore);
    expect(
      (await prisma.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).status,
    ).toBe('PENDING');
    await expectDbUsable();

    const retry = await onboarding.complete({
      verificationToken: rawVerificationToken,
      password: 'synthetic-invitee-password',
      firstName: 'R3',
      lastName: 'Invitee7',
    });
    expect(retry.membership).toMatchObject({ role: 'ORTHOPHONIST' });
    expect(
      await auditCount('USER_ONBOARDED', { metadataInvitationId: invitation.id }),
    ).toBe(b1 + 1);
    expect(await auditCount('INVITATION_ACCEPT', { resourceId: invitation.id })).toBe(b2 + 1);
    const retryUser = await prisma.user.findUniqueOrThrow({ where: { email: inviteeEmail } });
    expect(
      recordingAudit.capture.filter(
        (c) => c.action === 'USER_ONBOARDED' && c.resourceId === retryUser.id,
      ),
    ).toHaveLength(1);
    expect((await prisma.user.findMany({ where: { id: attemptedUserId } }))).toHaveLength(0);
  });

  it('TC8 — the database remains fully usable after every failed transaction', async () => {
    // Explicit usability statement (also asserted per-test): reads, writes
    // through a fresh transaction, and a normal business operation.
    await expectDbUsable();
    const email = `r3-tc8-${randomUUID().slice(0, 8)}@nabra.test`;
    const probe = await clinics.createInvitation(ownerSession, { email, role: 'ASSISTANT' });
    expect(probe.invitation.status).toBe('PENDING');
    const audits = await auditCount('INVITATION_CREATE', { metadataEmail: email });
    expect(audits).toBe(1); // normal audit pairing on a healthy transaction
  });
});
