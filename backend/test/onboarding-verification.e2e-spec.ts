/**
 * P2d E2E (part 1/3) — HTTP-level happy path against REAL PostgreSQL + the
 * REAL HTTP stack (full AppModule, real validation pipes, real rate limiting,
 * real session cookie auth for the invitation fixture).
 *
 * MANDATE COVERAGE (approval §8.2 items 1-10 + §7): successful issuance via
 * HTTP, delivery through MockMailer, token NEVER in the HTTP response, raw
 * token NEVER stored in PostgreSQL (hash-only), successful onboarding with
 * CONSUMED verification + consumed invitation + created user/membership +
 * BOTH audit events.
 *
 * Runs against a FRESH ISOLATED PostgreSQL database (synthetic data only;
 * per-file DB protocol; skips automatically without DATABASE_URL). The
 * feature flag env vars are set BEFORE the dynamic AppModule import because
 * module registration is evaluated at import time (fail-closed default).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createHash } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MockMailer } from '../src/mail/mock-mailer.js';
import { MAILER_PORT } from '../src/mail/mailer.port.js';
type AppModuleType = { new (): unknown };

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const BOOTSTRAP_TOKEN = 'e2e-bootstrap-token-0123456789abcdef';
const ACTION_BASE = 'https://app.example.test';
const OWNER = {
  email: 'p2d-http-owner@nabra.test',
  password: 'synthetic-owner-password',
  firstName: 'P2d',
  lastName: 'Owner',
  clinicName: `P2d HTTP Clinic ${Date.now()}`,
};
const INVITEE = {
  email: 'p2d-http-invitee@nabra.test',
  role: 'ORTHOPHONIST' as const,
};

describeDb('P2d onboarding verification (e2e 1/3: HTTP happy path, real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mockMailer: MockMailer;
  let http: ReturnType<typeof request>;
  let cookie = '';
  let invitationToken = '';
  let issuedRawVerificationToken = '';

  beforeAll(async () => {
    // Feature-flag env BEFORE the AppModule import — module registration is
    // evaluated at import time (routes registered only when enabled).
    process.env.BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
    process.env.ONBOARDING_VERIFICATION_ENABLED = 'true';
    process.env.ONBOARDING_DELIVERY_ADAPTER = 'mock';
    process.env.ONBOARDING_ACTION_URL_BASE = ACTION_BASE;
    const { AppModule } = (await import('../src/app.module.js')) as {
      AppModule: AppModuleType;
    };
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    // Resolve the SAME instance the service uses (MAILER_PORT binding),
    // NOT the separate MockMailer provider instance.
    mockMailer = app.get<MockMailer>(MAILER_PORT);
    http = request(app.getHttpServer());

    const boot = await http
      .post('/api/auth/bootstrap-owner')
      .set('X-Bootstrap-Token', BOOTSTRAP_TOKEN)
      .send(OWNER);
    expect([201, 409]).toContain(boot.status);
    const login = await http
      .post('/api/auth/login')
      .send({ email: OWNER.email, password: OWNER.password });
    expect(login.status).toBe(200);
    const setCookie = login.headers['set-cookie'];
    cookie = (Array.isArray(setCookie) ? setCookie[0] : String(setCookie)).split(';')[0];

    // Invitation fixture through the REAL HTTP endpoint (OWNER session) —
    // the pre-existing P2b response carries the raw invitation token.
    const inv = await http
      .post('/api/clinics/current/invitations')
      .set('Cookie', cookie)
      .send(INVITEE);
    expect([201, 409]).toContain(inv.status);
    if (inv.status !== 201) {
      // A reused DB — this file's protocol requires a fresh DB; fail loudly.
      throw new Error('invitation fixture could not be created — DB must be fresh');
    }
    invitationToken = inv.body.token as string;
    expect(invitationToken).toMatch(/^[0-9a-f]+$/);
  }, 60_000);

  afterAll(async () => {
    await app.close();
    delete process.env.BOOTSTRAP_TOKEN;
    delete process.env.ONBOARDING_VERIFICATION_ENABLED;
    delete process.env.ONBOARDING_DELIVERY_ADAPTER;
    delete process.env.ONBOARDING_ACTION_URL_BASE;
  });

  it('issues via HTTP: 202 generic response (no token), email delivered via MockMailer, hash-only storage', async () => {
    mockMailer.clear();
    const res = await http.post('/api/onboarding/start').send({ invitationToken });
    expect(res.status).toBe(202);
    // §8.2 item 3 — the token is not in the HTTP response (nor any hash).
    expect(res.body).toEqual({ status: 'received' });
    expect(JSON.stringify(res.body)).not.toContain(invitationToken);

    // §8.2 item 2 — successful delivery through MockMailer.
    const sent = mockMailer.getSent();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(INVITEE.email);
    expect(sent[0].templateKey).toBe('email-verification');
    const urlMatch = sent[0].text.match(/token=([0-9a-f]{64})/);
    expect(urlMatch).not.toBeNull();
    const rawVerificationToken = urlMatch![1];

    // §8.2 items 4+5 — raw token NOT stored; ONLY the hash is stored.
    const rows = (await prisma.$queryRaw<{ tokenHash: string; status: string }[]>`
      SELECT "tokenHash", "status" FROM "OnboardingVerification"
      WHERE "invitationId" = (SELECT id FROM "Invitation" WHERE "tokenHash" = ${createHash('sha256').update(invitationToken).digest('hex')})`);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('PENDING');
    expect(rows[0].tokenHash).toBe(
      createHash('sha256').update(rawVerificationToken).digest('hex'),
    );
    expect(rows[0].tokenHash).not.toBe(rawVerificationToken);
    // The raw verification token appears NOWHERE in the table.
    const leak = (await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "OnboardingVerification" WHERE "tokenHash" = ${rawVerificationToken}`);
    expect(leak[0].n).toBe(0);

    // Keep the token for the completion test below.
    issuedRawVerificationToken = rawVerificationToken;
  });

  it('completes via HTTP: user + membership created, verification CONSUMED, invitation ACCEPTED, both audits', async () => {
    const rawVerificationToken = issuedRawVerificationToken;
    expect(rawVerificationToken).toMatch(/^[0-9a-f]{64}$/);

    const res = await http.post('/api/onboarding/complete').send({
      verificationToken: rawVerificationToken,
      password: 'synthetic-invitee-password',
      firstName: 'Onboarded',
      lastName: 'Invitee',
    });
    expect(res.status).toBe(201);
    // No token/hash/secret material in the completion response.
    const bodyText = JSON.stringify(res.body);
    expect(bodyText).not.toContain(rawVerificationToken);

    // §8.2 item 7 — verification CONSUMED with consumedAt set.
    const ver = (await prisma.$queryRaw<{ status: string; consumedAt: Date | null; supersededAt: Date | null }[]>`
      SELECT "status", "consumedAt", "supersededAt" FROM "OnboardingVerification"
      WHERE "tokenHash" = ${createHash('sha256').update(rawVerificationToken).digest('hex')}`);
    expect(ver).toHaveLength(1);
    expect(ver[0].status).toBe('CONSUMED');
    expect(ver[0].consumedAt).not.toBeNull();
    expect(ver[0].supersededAt).toBeNull();

    // §8.2 item 8 — invitation consumed (ACCEPTED + acceptedAt).
    const inv = await prisma.invitation.findFirstOrThrow({
      where: { email: INVITEE.email, clinicId: (await prisma.clinic.findFirstOrThrow()).id },
    });
    expect(inv.status).toBe('ACCEPTED');
    expect(inv.acceptedAt).not.toBeNull();

    // §8.2 item 9 — user and membership created with the INVITATION's role.
    const user = await prisma.user.findUniqueOrThrow({ where: { email: INVITEE.email } });
    expect(user.status).toBe('ACTIVE');
    const membership = await prisma.clinicMembership.findFirstOrThrow({
      where: { userId: user.id },
    });
    expect(membership.role).toBe(INVITEE.role);
    expect(membership.status).toBe('ACTIVE');
    expect(membership.clinicId).toBe(inv.clinicId);

    // §8.2 item 10 — BOTH audit events written, safe metadata only.
    const audits = (await prisma.$queryRaw<{ action: string; metadata: Record<string, unknown> }[]>`
      SELECT "action", "metadata" FROM "AuditLog"
      WHERE "actorUserId" = ${user.id} ORDER BY "createdAt" ASC`);
    expect(audits.map((a) => a.action)).toEqual(['USER_ONBOARDED', 'INVITATION_ACCEPT']);
    const metaText = JSON.stringify(audits);
    expect(metaText).not.toContain(rawVerificationToken);
    expect(metaText).not.toContain('synthetic-invitee-password');
    expect(audits[0].metadata).toMatchObject({
      invitationId: inv.id,
      role: INVITEE.role,
    });

    // §8.2 item 6 — the onboarded account can actually log in (real Argon2).
    const reLogin = await http
      .post('/api/auth/login')
      .send({ email: INVITEE.email, password: 'synthetic-invitee-password' });
    expect(reLogin.status).toBe(200);
  });
});
