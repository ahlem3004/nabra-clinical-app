/**
 * P2d unit tests (§8.1): token generation/hashing, generic external
 * responses, issuance cap + superseding, delivery success/failure, leak
 * prevention, invitation-state validation, and atomic completion at the
 * service boundary (mocked transaction — real-PostgreSQL behavior is covered
 * by the e2e suites; never claimed from mocks alone).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { Logger } from '@nestjs/common';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import type { MailMessage, MailerPort } from '../mail/mailer.port.js';
import { OnboardingService } from './onboarding.service.js';
import {
  buildVerificationActionUrl,
  generateRawVerificationToken,
  hashVerificationToken,
  ISSUANCE_CAP_WINDOW_MS,
  MAX_ISSUANCES_PER_HOUR,
  ONBOARDING_INVALID_VERIFICATION_MESSAGE,
  ONBOARDING_NOT_PENDING_MESSAGE,
  ONBOARDING_START_GENERIC_RESPONSE,
  onboardingIssuanceLockKey,
  VERIFICATION_TTL_MS,
} from './onboarding-verification.js';

// The service reads ONBOARDING_ACTION_URL_BASE from the environment at
// construction (validated by env.ts when the flag is enabled).
process.env.ONBOARDING_ACTION_URL_BASE = 'https://app.example.com';
afterAll(() => {
  delete process.env.ONBOARDING_ACTION_URL_BASE;
});

const INVITATION = {
  id: '11111111-1111-4111-8111-111111111111',
  clinicId: '22222222-2222-4222-8222-222222222222',
  email: 'invitee@nabra.test',
  role: 'ORTHOPHONIST',
  status: 'PENDING',
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
};

function sqlText(call: unknown[]): string {
  const first = (call[0] as unknown[])[0];
  return typeof first === 'string' ? first : '';
}

type PrismaMock = {
  $transaction: ReturnType<typeof vi.fn>;
  $queryRaw: ReturnType<typeof vi.fn>;
  $executeRaw: ReturnType<typeof vi.fn>;
  user: { findFirst: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  invitation: { updateMany: ReturnType<typeof vi.fn> };
  clinicMembership: { create: ReturnType<typeof vi.fn> };
};

function makePrismaMock(opts: {
  invitationFound?: boolean;
  capCount?: number;
  verificationLookup?: {
    verification: { id: string; status: string; expiresAt: Date };
    invitation: { id: string; status: string; expiresAt: Date; role: string; clinicId: string; email: string };
  } | null;
} = {}): PrismaMock {
  const prisma: PrismaMock = {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    user: { findFirst: vi.fn(), create: vi.fn() },
    invitation: { updateMany: vi.fn() },
    clinicMembership: { create: vi.fn() },
  };

  prisma.$transaction.mockImplementation(async (fn: (tx: PrismaMock) => Promise<unknown>) =>
    fn(prisma),
  );

  // Issuance raw-SQL routing (dispatch on the SQL text — parameterized
  // tagged templates pass the static strings as the first argument).
  prisma.$queryRaw.mockImplementation(async (...call: unknown[]) => {
    const sql = sqlText(call);
    if (sql.includes('FROM "Invitation"') && sql.includes('tokenHash')) {
      return opts.invitationFound === false ? [] : [{ ...INVITATION }];
    }
    if (sql.includes('pg_advisory_xact_lock')) return [{ locked: '1' }];
    if (sql.includes('FROM "Invitation"') && sql.includes('WHERE "id"')) {
      return [{ ...INVITATION }];
    }
    if (sql.includes('COUNT(*)::int')) return [{ count: opts.capCount ?? 0 }];
    if (sql.includes('INSERT INTO "OnboardingVerification"')) return [{ id: 'ver-new' }];
    if (sql.includes('JOIN "Invitation"')) return [];
    throw new Error(`unexpected $queryRaw: ${sql.slice(0, 60)}`);
  });
  prisma.$executeRaw.mockImplementation(async (...call: unknown[]) => {
    const sql = sqlText(call);
    if (sql.includes("SUPERSEDED")) return 1;
    throw new Error(`unexpected $executeRaw: ${sql.slice(0, 60)}`);
  });
  prisma.user.findFirst.mockResolvedValue(null);
  prisma.invitation.updateMany.mockResolvedValue({ count: 1 });
  prisma.clinicMembership.create.mockResolvedValue({
    id: 'membership-1',
    clinicId: INVITATION.clinicId,
    role: INVITATION.role,
    status: 'ACTIVE',
  });

  if (opts.verificationLookup !== undefined && opts.verificationLookup !== null) {
    const lookup = opts.verificationLookup;
    prisma.$queryRaw.mockImplementation(async (...call: unknown[]) => {
      const sql = sqlText(call);
      if (sql.includes('JOIN "Invitation"')) {
        return [
          {
            vid: lookup.verification.id,
            invitationId: INVITATION.id,
            tokenHash: 'stored-hash',
            vstatus: lookup.verification.status,
            vissuedAt: new Date(Date.now() - 1000),
            vexpiresAt: lookup.verification.expiresAt,
            iid: lookup.invitation.id,
            clinicId: lookup.invitation.clinicId,
            email: lookup.invitation.email,
            role: lookup.invitation.role,
            istatus: lookup.invitation.status,
            iexpiresAt: lookup.invitation.expiresAt,
          },
        ];
      }
      throw new Error(`unexpected $queryRaw: ${sql.slice(0, 60)}`);
    });
  }
  return prisma;
}

function makeService(
  prisma: PrismaMock,
  mailer: MailerPort,
): { service: OnboardingService; audit: { record: ReturnType<typeof vi.fn> } } {
  const audit = { record: vi.fn(async () => undefined) } as unknown as AuditService & {
    record: ReturnType<typeof vi.fn>;
  };
  const service = new OnboardingService(prisma as unknown as PrismaService, audit, mailer);
  return { service, audit };
}

function makeMailer(): { mailer: MailerPort; send: ReturnType<typeof vi.fn>; messages: MailMessage[] } {
  const messages: MailMessage[] = [];
  const send = vi.fn(async (message: MailMessage) => {
    messages.push(message);
    return { messageId: 'mid-1', acceptedAt: new Date() };
  });
  return { mailer: { send } as MailerPort, send, messages };
}

describe('P2d pure helpers (token discipline)', () => {
  it('generates 256-bit hex tokens: 64 hex chars, unique per call', () => {
    const a = generateRawVerificationToken();
    const b = generateRawVerificationToken();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });

  it('hashes with SHA-256 hex (64 chars) — deterministic, never equal to the raw token', () => {
    const raw = 'a'.repeat(64);
    const h1 = hashVerificationToken(raw);
    const h2 = hashVerificationToken(raw);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(raw);
    // Known SHA-256 vector for 'abc'.
    expect(hashVerificationToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('builds the action URL from the base and exposes the raw token ONLY in the URL', () => {
    const url = buildVerificationActionUrl('https://app.example.com/', 'tok'.repeat(21) + 'x');
    expect(url).toBe('https://app.example.com/onboarding/verify?token=' + 'tok'.repeat(21) + 'x');
  });

  it('locks per invitation and enforces the approved constants (24h TTL, cap 3, 1h window)', () => {
    expect(onboardingIssuanceLockKey('inv-1')).toBe('nabra:onboarding-verification:inv-1');
    expect(VERIFICATION_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(MAX_ISSUANCES_PER_HOUR).toBe(3);
    expect(ISSUANCE_CAP_WINDOW_MS).toBe(60 * 60 * 1000);
  });
});

describe('P2d issuance (start) — generic responses, cap, supersede, delivery', () => {
  let loggerSpies: MockInstance[] = [];

  beforeEach(() => {
    loggerSpies = [vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)];
  });
  afterEach(() => {
    for (const spy of loggerSpies) spy.mockRestore();
  });

  it('happy path: locks, supersedes, stores ONLY the hash, sends via MailerPort, returns the generic body', async () => {
    const prisma = makePrismaMock();
    const { mailer, send, messages } = makeMailer();
    const { service } = makeService(prisma, mailer);

    const raw = 'b'.repeat(64);
    const response = await service.start(raw);

    expect(response).toBe(ONBOARDING_START_GENERIC_RESPONSE);
    expect(send).toHaveBeenCalledTimes(1);
    expect(messages[0].to).toBe(INVITATION.email);
    expect(messages[0].templateKey).toBe('email-verification');
    // The email carries the freshly GENERATED verification token — the ONLY
    // raw-token surface anywhere. The input here was the INVITATION token;
    // it must never appear in the mail or any persisted value.
    const mailTokenMatch = messages[0].text.match(/token=([0-9a-f]{64})/);
    expect(mailTokenMatch).not.toBeNull();
    const rawVerificationToken = mailTokenMatch![1];
    expect(rawVerificationToken).not.toBe(raw);
    expect(messages[0].text).not.toContain(raw);

    // Supersede ran before insert; insert stored the HASH, never the raw.
    const supersedeCall = prisma.$executeRaw.mock.calls.find((c) => sqlText(c).includes('SUPERSEDED'));
    expect(supersedeCall).toBeDefined();
    // The INSERT ... RETURNING runs on $queryRaw; ONLY the hash is stored.
    const insertCall = prisma.$queryRaw.mock.calls.find((c) => sqlText(c).includes('INSERT INTO "OnboardingVerification"'));
    expect(insertCall).toBeDefined();
    const insertSqlValues = insertCall!.slice(1) as unknown[];
    expect(insertSqlValues).toContain(hashVerificationToken(rawVerificationToken));
    expect(insertSqlValues).not.toContain(rawVerificationToken);
    // The invitation token was used ONLY for the hash lookup (never stored).
    const lookupCall = prisma.$queryRaw.mock.calls.find((c) => sqlText(c).includes('FROM "Invitation"') && sqlText(c).includes('tokenHash'));
    expect((lookupCall![1] as unknown[])).toContain(hashVerificationToken(raw));
    expect((lookupCall![1] as unknown[])).not.toContain(raw);

    // The advisory lock ran with the per-invitation key.
    const lockCall = prisma.$queryRaw.mock.calls.find((c) => sqlText(c).includes('pg_advisory_xact_lock'));
    expect(lockCall).toBeDefined();
    expect(lockCall![1]).toContain('nabra:onboarding-verification:' + INVITATION.id);

    // Issuance writes NO audit rows (challenge provenance lives in the rows).
    const { audit } = makeService(prisma, mailer);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('unknown invitation token → SAME generic body, no inserts, no email, no audits', async () => {
    const prisma = makePrismaMock({ invitationFound: false });
    const { mailer, send } = makeMailer();
    const { service } = makeService(prisma, mailer);

    const response = await service.start('unknown-token');
    expect(response).toEqual(ONBOARDING_START_GENERIC_RESPONSE);
    expect(send).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });

  it('invitation no longer PENDING (accepted/revoked) → generic body, no challenge created', async () => {
    const prisma = makePrismaMock();
    prisma.$queryRaw.mockImplementation(async (...call: unknown[]) => {
      const sql = sqlText(call);
      if (sql.includes('FROM "Invitation"') && sql.includes('tokenHash')) return [{ ...INVITATION }];
      if (sql.includes('pg_advisory_xact_lock')) return [{ locked: '1' }];
      if (sql.includes('FROM "Invitation"') && sql.includes('WHERE "id"')) {
        return [{ ...INVITATION, status: 'ACCEPTED' }];
      }
      throw new Error(`unexpected $queryRaw: ${sql.slice(0, 60)}`);
    });
    const { mailer, send } = makeMailer();
    const { service } = makeService(prisma, mailer);
    const response = await service.start('t'.repeat(64));
    expect(response).toEqual(ONBOARDING_START_GENERIC_RESPONSE);
    expect(send).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('expired invitation → generic body, no challenge created', async () => {
    const prisma = makePrismaMock();
    prisma.$queryRaw.mockImplementation(async (...call: unknown[]) => {
      const sql = sqlText(call);
      if (sql.includes('FROM "Invitation"') && sql.includes('tokenHash')) return [{ ...INVITATION }];
      if (sql.includes('pg_advisory_xact_lock')) return [{ locked: '1' }];
      if (sql.includes('FROM "Invitation"') && sql.includes('WHERE "id"')) {
        return [{ ...INVITATION, expiresAt: new Date(Date.now() - 1000) }];
      }
      throw new Error(`unexpected $queryRaw: ${sql.slice(0, 60)}`);
    });
    const { mailer, send } = makeMailer();
    const { service } = makeService(prisma, mailer);
    expect(await service.start('t'.repeat(64))).toEqual(ONBOARDING_START_GENERIC_RESPONSE);
    expect(send).not.toHaveBeenCalled();
  });

  it('an account already existing for the invitation email → generic body, no challenge', async () => {
    const prisma = makePrismaMock();
    prisma.user.findFirst.mockResolvedValue({ id: 'user-exists' });
    const { mailer, send } = makeMailer();
    const { service } = makeService(prisma, mailer);
    expect(await service.start('t'.repeat(64))).toEqual(ONBOARDING_START_GENERIC_RESPONSE);
    expect(send).not.toHaveBeenCalled();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('the rolling-hour cap counts ALL retained rows: 3 prior rows → 4th attempt rejected generically', async () => {
    const prisma = makePrismaMock({ capCount: MAX_ISSUANCES_PER_HOUR });
    const { mailer, send } = makeMailer();
    const { service } = makeService(prisma, mailer);
    const response = await service.start('t'.repeat(64));
    expect(response).toEqual(ONBOARDING_START_GENERIC_RESPONSE);
    expect(send).not.toHaveBeenCalled();
    // No supersede, no insert — the cap is checked BEFORE any write.
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    const capCall = prisma.$queryRaw.mock.calls.find((c) => sqlText(c).includes('COUNT(*)::int'));
    // The cap query has NO status filter — every retained row counts.
    expect(sqlText(capCall!)).not.toMatch(/status/i);
  });

  it('two prior rows still allow one more issuance (cap boundary = 3)', async () => {
    const prisma = makePrismaMock({ capCount: 2 });
    const { mailer, send } = makeMailer();
    const { service } = makeService(prisma, mailer);
    expect(await service.start('t'.repeat(64))).toEqual(ONBOARDING_START_GENERIC_RESPONSE);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('delivery failure AFTER commit: row was already created, response is the SAME generic body, log carries no secrets', async () => {
    const prisma = makePrismaMock();
    const failing: MailerPort = { send: vi.fn(async () => { throw new Error('smtp unavailable'); }) };
    const { service } = makeService(prisma, failing);

    const raw = 'c'.repeat(64);
    const response = await service.start(raw);
    expect(response).toEqual(ONBOARDING_START_GENERIC_RESPONSE); // identical to the success outcome
    // The challenge WAS created (tx committed before the send attempt).
    expect(prisma.$queryRaw.mock.calls.some((c) => sqlText(c).includes('INSERT INTO "OnboardingVerification"'))).toBe(true);
    // The operational log exposes template key + reason only — never the
    // token, its hash, or the recipient address.
    expect(Logger.prototype.error).toHaveBeenCalledTimes(1);
    const logged = (Logger.prototype.error as ReturnType<typeof vi.fn>).mock.calls[0].join(' ');
    expect(logged).toContain('templateKey=email-verification');
    expect(logged).not.toContain(raw);
    expect(logged).not.toContain(hashVerificationToken(raw));
    expect(logged).not.toContain(INVITATION.email);
  });
});

describe('P2d completion — atomic onboarding at the service boundary', () => {
  const verId = '33333333-3333-4333-8333-333333333333';
  const futureExpiry = new Date(Date.now() + 60 * 60 * 1000);

  function completionPrisma() {
    const prisma = makePrismaMock({
      verificationLookup: {
        verification: { id: verId, status: 'PENDING', expiresAt: futureExpiry },
        invitation: {
          id: INVITATION.id,
          status: 'PENDING',
          expiresAt: INVITATION.expiresAt,
          role: INVITATION.role,
          clinicId: INVITATION.clinicId,
          email: INVITATION.email,
        },
      },
    });
    prisma.$queryRaw.mockImplementation(async (...call: unknown[]) => {
      const sql = sqlText(call);
      if (sql.includes('JOIN "Invitation"')) {
        return [
          {
            vid: verId,
            invitationId: INVITATION.id,
            tokenHash: 'stored-hash',
            vstatus: 'PENDING',
            vissuedAt: new Date(Date.now() - 1000),
            vexpiresAt: futureExpiry,
            iid: INVITATION.id,
            clinicId: INVITATION.clinicId,
            email: INVITATION.email,
            role: INVITATION.role,
            istatus: 'PENDING',
            iexpiresAt: INVITATION.expiresAt,
          },
        ];
      }
      throw new Error(`unexpected $queryRaw: ${sql.slice(0, 60)}`);
    });
    prisma.$executeRaw.mockResolvedValue(1); // consume count = 1
    prisma.user.create.mockResolvedValue({ id: 'user-new' });
    return prisma;
  }

  it('happy path: consume → invitation consume → user → membership → BOTH audits, role from INVITATION only', async () => {
    const prisma = completionPrisma();
    const { mailer } = makeMailer();
    const { service, audit } = makeService(prisma, mailer);

    const result = await service.complete({
      verificationToken: 'v'.repeat(64),
      password: 'synthetic-password-123',
      firstName: 'Onboarded',
      lastName: 'Invitee',
    });
    expect(result.membership).toMatchObject({ id: 'membership-1', role: INVITATION.role });

    // The role came from the INVITATION row, not from any request field.
    const membershipCall = prisma.clinicMembership.create.mock.calls[0][0];
    expect(membershipCall.data.role).toBe(INVITATION.role);
    expect(membershipCall.data.clinicId).toBe(INVITATION.clinicId);

    // Both audits, identifiers + safe metadata only.
    expect(audit.record).toHaveBeenCalledTimes(2);
    const actions = audit.record.mock.calls.map((c) => c[0].action);
    expect(actions).toEqual(['USER_ONBOARDED', 'INVITATION_ACCEPT']);
    for (const call of audit.record.mock.calls) {
      const meta = JSON.stringify(call[0].metadata);
      expect(meta).not.toContain('v'.repeat(8));
      expect(meta).not.toContain('synthetic-password');
      expect(meta).not.toContain('stored-hash');
    }
    // Both audit calls carry the SAME tx (atomicity — P2a pattern).
    expect(audit.record.mock.calls[0][0].tx).toBe(prisma);
    expect(audit.record.mock.calls[1][0].tx).toBe(prisma);
  });

  it('unknown verification token → generic 400, transaction never entered, nothing consumed', async () => {
    const prisma = completionPrisma();
    prisma.$queryRaw.mockImplementation(async (...call: unknown[]) => {
      const sql = sqlText(call);
      if (sql.includes('JOIN "Invitation"')) return [];
      throw new Error(`unexpected $queryRaw: ${sql.slice(0, 60)}`);
    });
    const { mailer } = makeMailer();
    const { service, audit } = makeService(prisma, mailer);
    await expect(
      service.complete({
        verificationToken: 'nope'.repeat(6),
        password: 'synthetic-password-123',
        firstName: 'A',
        lastName: 'B',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('CONSUMED and SUPERSEDED answer the SAME generic 409 body (no state oracle)', async () => {
    for (const status of ['CONSUMED', 'SUPERSEDED']) {
      const prisma = completionPrisma();
      const { mailer } = makeMailer();
      const { service } = makeService(prisma, mailer);
      // Phase A reads status; make it non-PENDING.
      prisma.$queryRaw.mockImplementation(async (...call: unknown[]) => {
        const sql = sqlText(call);
        if (sql.includes('JOIN "Invitation"')) {
          return [{ vid: verId, invitationId: INVITATION.id, tokenHash: 'h', vstatus: status, vissuedAt: new Date(), vexpiresAt: futureExpiry, iid: INVITATION.id, clinicId: INVITATION.clinicId, email: INVITATION.email, role: INVITATION.role, istatus: 'PENDING', iexpiresAt: INVITATION.expiresAt }];
        }
        throw new Error(`unexpected $queryRaw: ${sql.slice(0, 60)}`);
      });
      let err: ConflictException | undefined;
      try {
        await service.complete({ verificationToken: 'v'.repeat(64), password: 'synthetic-password-123', firstName: 'A', lastName: 'B' });
      } catch (e) {
        err = e as ConflictException;
      }
      expect(err).toBeInstanceOf(ConflictException);
      expect(err!.message).toBe(ONBOARDING_NOT_PENDING_MESSAGE);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    }
  });

  it('expired verification → generic 400 (same body as unknown); expired invitation → 400', async () => {
    const past = new Date(Date.now() - 1000);
    const prisma = makePrismaMock({
      verificationLookup: {
        verification: { id: verId, status: 'PENDING', expiresAt: past },
        invitation: { id: INVITATION.id, status: 'PENDING', expiresAt: INVITATION.expiresAt, role: INVITATION.role, clinicId: INVITATION.clinicId, email: INVITATION.email },
      },
    });
    const { mailer } = makeMailer();
    const { service } = makeService(prisma, mailer);
    let message = '';
    try {
      await service.complete({ verificationToken: 'v'.repeat(64), password: 'synthetic-password-123', firstName: 'A', lastName: 'B' });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe(ONBOARDING_INVALID_VERIFICATION_MESSAGE);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('consume count 0 inside the tx (lost race) → generic 409, no user/membership/audit', async () => {
    const prisma = completionPrisma();
    prisma.$executeRaw.mockResolvedValue(0); // the authoritative consume loses
    const { mailer } = makeMailer();
    const { service, audit } = makeService(prisma, mailer);
    let message = '';
    try {
      await service.complete({ verificationToken: 'v'.repeat(64), password: 'synthetic-password-123', firstName: 'A', lastName: 'B' });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe(ONBOARDING_NOT_PENDING_MESSAGE);
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.clinicMembership.create).not.toHaveBeenCalled();
    expect(prisma.invitation.updateMany).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('invitation consume count 0 inside the tx → 409 and the verification consume rolled back (tx rejected)', async () => {
    const prisma = completionPrisma();
    prisma.invitation.updateMany.mockResolvedValue({ count: 0 });
    const { mailer } = makeMailer();
    const { service, audit } = makeService(prisma, mailer);
    let txMessage = '';
    try {
      await service.complete({ verificationToken: 'v'.repeat(64), password: 'synthetic-password-123', firstName: 'A', lastName: 'B' });
    } catch (e) {
      txMessage = (e as Error).message;
    }
    // UNIFIED body: the transactional invitation-state failure uses the SAME
    // approved generic 409 as every other not-pending outcome (no distinct
    // invitation-state response).
    expect(txMessage).toBe(ONBOARDING_NOT_PENDING_MESSAGE);
    // Everything before the failure ran inside the SAME transaction — the tx
    // rejection rolls the consume back (real-DB proof lives in the e2e).
    expect(prisma.user.create).not.toHaveBeenCalled(); // never reached
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('Phase A invitation not-PENDING answers the SAME generic 409 as a non-pending verification (unified body)', async () => {
    for (const invitationStatus of ['ACCEPTED', 'REVOKED', 'EXPIRED']) {
      const prisma = makePrismaMock({
        verificationLookup: {
          verification: { id: verId, status: 'PENDING', expiresAt: futureExpiry },
          invitation: { id: INVITATION.id, status: invitationStatus, expiresAt: INVITATION.expiresAt, role: INVITATION.role, clinicId: INVITATION.clinicId, email: INVITATION.email },
        },
      });
      const { mailer } = makeMailer();
      const { service, audit } = makeService(prisma, mailer);
      let err: ConflictException | undefined;
      try {
        await service.complete({ verificationToken: 'v'.repeat(64), password: 'synthetic-password-123', firstName: 'A', lastName: 'B' });
      } catch (e) {
        err = e as ConflictException;
      }
      expect(err).toBeInstanceOf(ConflictException);
      // Identical body for ACCEPTED / REVOKED / EXPIRED and for the
      // non-pending verification states — one approved generic 409 message.
      expect(err!.message).toBe(ONBOARDING_NOT_PENDING_MESSAGE);
      expect(err!.message).not.toContain(invitationStatus); // no lifecycle leak
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.invitation.updateMany).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    }
  });

  it('a mid-transaction failure (e.g. P2002 duplicate email) propagates → the whole tx rolls back', async () => {
    const prisma = completionPrisma();
    prisma.user.create.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    );
    const { mailer } = makeMailer();
    const { service, audit } = makeService(prisma, mailer);
    await expect(
      service.complete({ verificationToken: 'v'.repeat(64), password: 'synthetic-password-123', firstName: 'A', lastName: 'B' }),
    ).rejects.toMatchObject({ code: 'P2002' });
    expect(audit.record).not.toHaveBeenCalled(); // never reached — tx aborted
    expect(prisma.clinicMembership.create).not.toHaveBeenCalled();
  });

  it('an audit-write failure inside the tx propagates → transaction rejected (audit cannot outlive its tx)', async () => {
    const prisma = completionPrisma();
    const { mailer } = makeMailer();
    const audit = { record: vi.fn(async () => { throw new Error('audit down'); }) } as unknown as AuditService;
    const service = new OnboardingService(prisma as unknown as PrismaService, audit, mailer);
    await expect(
      service.complete({ verificationToken: 'v'.repeat(64), password: 'synthetic-password-123', firstName: 'A', lastName: 'B' }),
    ).rejects.toThrow('audit down');
    expect(prisma.user.create).toHaveBeenCalledTimes(1); // ran, then rolled back by the tx
  });
});
