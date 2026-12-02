/**
 * Public owner self-registration e2e (real PostgreSQL, fresh DB per file).
 *
 * Proves over REAL HTTP + REAL database:
 *  - POST /api/auth/register-owner (public, no token) creates an independent
 *    User + Clinic + ACTIVE OWNER membership and logs the new owner in
 *    (sid cookie; /api/auth/me + /api/clinics/current reflect the new clinic).
 *  - The stored password is an Argon2 hash, and the owner can log in
 *    normally with the same credentials afterwards.
 *  - Clinic isolation: two self-registered owners see ONLY their own clinic
 *    data (patient created by A is 404/absent for B).
 *  - Duplicate email → friendly 409, and the failed attempt leaves NO
 *    partial rows (atomic rollback proven by the absence of the attempt's
 *    fresh clinic name).
 *  - /api/auth/status flips to bootstrapped after the FIRST self-registration
 *    (gate shows login, one-shot bootstrap refuses afterwards) — the
 *    bootstrap endpoint itself is untouched (409 with a valid token).
 *  - Rate limit: the 4th registration attempt from the same IP → 429 with
 *    Retry-After (3/hour, bootstrap-tier strictness).
 *
 * NOTE: the supertest harness does NOT run main.ts, so the global
 * ValidationPipe is not active here — invalid-input/forbidden-field
 * rejection is proven at pipe-parity level in
 * src/auth/register-owner.dto.spec.ts instead (same decorators + options).
 *
 * Run:
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:54331/<fresh_db> \
 *     npx vitest run --config ./vitest.config.e2e.ts test/owner-self-registration.e2e-spec.ts
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { THROTTLE_ERROR_MESSAGE } from '../src/auth/throttle.helpers.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const E2E_BOOTSTRAP_TOKEN = 'e2e-registration-token-0123456789abcdef';

const OWNER_A = {
  email: 'self-owner-a@nabra.test',
  password: 'owner-a-password-123456',
  firstName: 'Amina',
  lastName: 'First',
  clinicName: `Self Registration Clinic A ${Date.now()}`,
};

const OWNER_B = {
  email: 'self-owner-b@nabra.test',
  password: 'owner-b-password-654321',
  firstName: 'Bilal',
  lastName: 'Second',
  clinicName: `Self Registration Clinic B ${Date.now()}`,
};

function extractSid(setCookie: string[] | undefined): string | null {
  if (!setCookie || setCookie.length === 0) return null;
  const raw = setCookie.find((c) => c.startsWith('sid='));
  if (!raw) return null;
  return raw.split(';')[0].slice('sid='.length);
}

describeDb('owner self-registration (e2e, real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sidA: string | null;
  let sidB: string | null;

  beforeAll(async () => {
    process.env.BOOTSTRAP_TOKEN = E2E_BOOTSTRAP_TOKEN;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  }, 60000);

  afterAll(async () => {
    await app.close();
    delete process.env.BOOTSTRAP_TOKEN;
  });

  it('fresh deployment: /auth/status reports bootstrap still open (no owner yet)', async () => {
    const res = await request(app.getHttpServer()).get('/api/auth/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bootstrapped: false });
  });

  it('owner A self-registers: 201 + session cookie + independent OWNER membership', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register-owner')
      .send(OWNER_A);
    expect(res.status).toBe(201);
    // Login-shaped body: no token, no hash, no internals.
    expect(res.body).toEqual({
      id: expect.any(String),
      email: OWNER_A.email,
      firstName: OWNER_A.firstName,
      lastName: OWNER_A.lastName,
    });
    expect(JSON.stringify(res.body)).not.toContain('password');
    expect(JSON.stringify(res.body)).not.toContain('token');

    const sid = extractSid(res.headers['set-cookie'] as unknown as string[]);
    expect(sid).toBeTruthy();
    sidA = sid;

    // Session resolves to exactly ONE membership: OWNER in the new clinic.
    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `sid=${sid}`);
    expect(me.status).toBe(200);
    expect(me.body.memberships).toHaveLength(1);
    expect(me.body.memberships[0]).toMatchObject({
      role: 'OWNER',
      status: 'ACTIVE',
      clinic: { name: OWNER_A.clinicName },
    });

    // Clinic context is usable immediately (dashboard opens on the new clinic).
    const current = await request(app.getHttpServer())
      .get('/api/clinics/current')
      .set('Cookie', `sid=${sid}`);
    expect(current.status).toBe(200);
    expect(current.body.clinic.name).toBe(OWNER_A.clinicName);

    // The user row exists with an Argon2 hash (never plaintext, never the raw password).
    const user = await prisma.user.findUnique({ where: { email: OWNER_A.email } });
    expect(user).not.toBeNull();
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user!.passwordHash).not.toContain(OWNER_A.password);
  });

  it('audit trail: OWNER_SELF_REGISTERED recorded for the new clinic', async () => {
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'OWNER_SELF_REGISTERED', actorUser: { email: OWNER_A.email } },
    });
    expect(audit).not.toBeNull();
    expect(audit!.resourceType).toBe('Clinic');
  });

  it('owner A can log in normally with the same credentials (existing flow unchanged)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: OWNER_A.email, password: OWNER_A.password });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: OWNER_A.email });
  });

  it('frontend session probe: GET /api/users/me persists the REGISTRATION session (401 without it)', async () => {
    // Negative control: the endpoint is authentication-only (guard rejects).
    const unauth = await request(app.getHttpServer()).get('/api/users/me');
    expect(unauth.status).toBe(401);
    // The exact probe the Vercel frontend runs after registration
    // (AuthStore.registerOwner → loadSession): the registration cookie must
    // resolve a full authenticated profile, or the fresh owner stays stuck
    // on the registration screen (the production SameSite=Strict incident).
    const me = await request(app.getHttpServer())
      .get('/api/users/me')
      .set('Cookie', `sid=${sidA}`);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: OWNER_A.email, status: 'ACTIVE' });
    expect(me.body.memberships).toHaveLength(1);
    expect(me.body.memberships[0]).toMatchObject({
      role: 'OWNER',
      status: 'ACTIVE',
      clinic: { name: OWNER_A.clinicName },
    });
  });

  it('frontend session probe: GET /api/users/me persists the LOGIN session cookie too', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: OWNER_A.email, password: OWNER_A.password });
    expect(login.status).toBe(200);
    const sidLogin = extractSid(login.headers['set-cookie'] as unknown as string[]);
    expect(sidLogin).toBeTruthy();
    const me = await request(app.getHttpServer())
      .get('/api/users/me')
      .set('Cookie', `sid=${sidLogin}`);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: OWNER_A.email });
    expect(me.body.memberships).toHaveLength(1);
  });

  it('owner A creates a patient in their own clinic', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Cookie', `sid=${sidA}`)
      .send({ firstName: 'Ali', lastName: 'Patient', sex: 'MALE' });
    expect(res.status).toBe(201);
  });

  it('owner B self-registers into their OWN clinic (no membership in A\'s clinic)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register-owner')
      .send(OWNER_B);
    expect(res.status).toBe(201);
    sidB = extractSid(res.headers['set-cookie'] as unknown as string[]);
    expect(sidB).toBeTruthy();

    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `sid=${sidB}`);
    expect(me.status).toBe(200);
    expect(me.body.memberships).toHaveLength(1);
    expect(me.body.memberships[0]).toMatchObject({
      role: 'OWNER',
      status: 'ACTIVE',
      clinic: { name: OWNER_B.clinicName },
    });
    // Never a membership in clinic A.
    expect(JSON.stringify(me.body.memberships)).not.toContain(OWNER_A.clinicName);
  });

  it('clinic isolation: owner B sees zero patients and cannot reach owner A\'s data', async () => {
    const listB = await request(app.getHttpServer())
      .get('/api/patients')
      .set('Cookie', `sid=${sidB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.items).toHaveLength(0);

    const listA = await request(app.getHttpServer())
      .get('/api/patients')
      .set('Cookie', `sid=${sidA}`);
    expect(listA.status).toBe(200);
    expect(listA.body.items.length).toBeGreaterThan(0);
    const aPatientId = listA.body.items[0].id as string;

    const crossRead = await request(app.getHttpServer())
      .get(`/api/patients/${aPatientId}`)
      .set('Cookie', `sid=${sidB}`);
    expect([403, 404]).toContain(crossRead.status);

    // Every membership created by self-registration is OWNER (no other role
    // can ever appear, whatever a client sends).
    const memberships = await prisma.clinicMembership.findMany({
      where: { user: { email: { in: [OWNER_A.email, OWNER_B.email] } } },
    });
    expect(memberships).toHaveLength(2);
    for (const membership of memberships) {
      expect(membership.role).toBe('OWNER');
      expect(membership.status).toBe('ACTIVE');
    }
  });

  it('duplicate email → friendly 409 and NO partial writes (atomic rollback)', async () => {
    const freshClinicName = `Rollback Must Not Persist ${Date.now()}`;
    const res = await request(app.getHttpServer())
      .post('/api/auth/register-owner')
      .send({
        email: OWNER_A.email, // already registered above
        password: 'another-password-123456',
        firstName: 'Duplicate',
        lastName: 'Attempt',
        clinicName: freshClinicName,
      });
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('already exists');
    expect(res.body.message).not.toMatch(/P2002|Unique|constraint/i);

    // Rollback proof: the attempt's fresh clinic must NOT exist, and no
    // Duplicate/Attempt user either (the transaction rolled back as a unit).
    const clinic = await prisma.clinic.findFirst({ where: { name: freshClinicName } });
    expect(clinic).toBeNull();
    const ghost = await prisma.user.findFirst({ where: { firstName: 'Duplicate', lastName: 'Attempt' } });
    expect(ghost).toBeNull();
  });

  it('after the first self-registration /auth/status reports bootstrapped; one-shot bootstrap refuses (unchanged endpoint)', async () => {
    const status = await request(app.getHttpServer()).get('/api/auth/status');
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ bootstrapped: true });

    // The bootstrap endpoint itself is untouched: valid token, but an owner
    // (via either path) exists → permanent 409, exactly as after an operator
    // bootstrap.
    const bootstrap = await request(app.getHttpServer())
      .post('/api/auth/bootstrap-owner')
      .set('X-Bootstrap-Token', E2E_BOOTSTRAP_TOKEN)
      .send({
        email: 'late-operator@nabra.test',
        password: 'operator-password-123',
        firstName: 'Late',
        lastName: 'Operator',
        clinicName: `Late Bootstrap ${Date.now()}`,
      });
    expect(bootstrap.status).toBe(409);
    expect(bootstrap.body.message).toBe('Initial owner already registered');
  });

  it('rate limit: the 4th registration attempt from this IP → 429 with Retry-After (3/hour)', async () => {
    // Three registration attempts were consumed above (A, B, duplicate).
    const res = await request(app.getHttpServer())
      .post('/api/auth/register-owner')
      .send({
        email: 'fourth-attempt@nabra.test',
        password: 'fourth-attempt-password',
        firstName: 'Four',
        lastName: 'Th',
        clinicName: `Fourth Attempt ${Date.now()}`,
      });
    expect(res.status).toBe(429);
    expect(res.body.message).toBe(THROTTLE_ERROR_MESSAGE);
    const retryAfter = Object.keys(res.headers).find((h) => h.startsWith('retry-after'));
    expect(retryAfter).toBeDefined();
  });
});
