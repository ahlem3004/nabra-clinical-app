/**
 * P2b session-security e2e (real PostgreSQL; skips without DATABASE_URL).
 *
 * Covers: global suspension enforcement on existing sessions, strict
 * activeClinicId-based clinic context, authentication-only routes usable
 * without a clinic context (logout, GET me, active-clinic switching),
 * conditional session-scoped clinic switching, login requiring an ACTIVE
 * membership in an ACTIVE clinic (no dead sessions), and templates routes
 * requiring clinic context while template DATA remains the approved GLOBAL
 * shared library (deferred-isolation limitation, decision A).
 *
 * Logins are performed through AuthService directly (real argon2, no HTTP
 * login) to avoid the login rate-limit tiers interfering with assertions.
 * Synthetic data only. Sequential execution / one fresh database per file.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as argon2 from 'argon2';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const PASSWORD = 'synthetic-password-123';

describeDb('session security & clinic context (e2e, real PostgreSQL, P2b)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: AuthService;
  const suffix = `${Date.now()}`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    auth = app.get(AuthService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function makeClinic(name: string, status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE') {
    return prisma.clinic.create({
      data: { name, slug: `${name}-${suffix}-${Math.random().toString(36).slice(2, 8)}`.toLowerCase(), status },
    });
  }

  async function makeUser(email: string, status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE') {
    return prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash(PASSWORD),
        firstName: 'Session',
        lastName: 'E2e',
        status,
      },
    });
  }

  async function makeMembership(
    clinicId: string,
    userId: string,
    role: 'OWNER' | 'ADMIN' | 'ORTHOPHONIST' | 'ASSISTANT' = 'ADMIN',
    status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
  ) {
    return prisma.clinicMembership.create({ data: { clinicId, userId, role, status } });
  }

  /** Real login (argon2 verify) → { rawToken, sessionId }. */
  async function login(email: string) {
    const result = await auth.login({ email, password: PASSWORD });
    return { rawToken: result.rawToken, sessionId: result.sessionId };
  }

  const get = (token: string, url: string) =>
    request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`);
  const post = (token: string, url: string, body?: object) =>
    request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${token}`).send(body ?? {});

  it('a globally suspended user cannot use an existing session on ANY route (clinic-scoped or auth-only)', async () => {
    const clinic = await makeClinic(`p2b-susp-clinic-${suffix}`);
    const user = await makeUser(`p2b-suspended-${suffix}@nabra.test`);
    await makeMembership(clinic.id, user.id, 'OWNER');
    const { rawToken } = await login(user.email);

    await expect(get(rawToken, '/api/auth/me')).resolves.toMatchObject({ status: 200 });

    await prisma.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });

    // Clinic-scoped routes: rejected.
    await expect(get(rawToken, '/api/clinics/current')).resolves.toMatchObject({ status: 401 });
    // Authentication-only routes: rejected too — suspension terminates all use.
    await expect(get(rawToken, '/api/auth/me')).resolves.toMatchObject({ status: 401 });
    await expect(get(rawToken, '/api/users/me')).resolves.toMatchObject({ status: 401 });
    await expect(
      post(rawToken, '/api/users/me/active-clinic', { targetClinicId: clinic.id }),
    ).resolves.toMatchObject({ status: 401 });

    // Every rejection is the generic session error (no account-state oracle).
    const res = await get(rawToken, '/api/auth/me');
    expect(res.body.message).toBe('Session expired or invalid');
  });

  it('auth-only routes remain usable without a valid clinic context, and switching re-establishes it', async () => {
    const clinicA = await makeClinic(`p2b-orphan-a-${suffix}`);
    const clinicB = await makeClinic(`p2b-orphan-b-${suffix}`);
    const user = await makeUser(`p2b-orphan-${suffix}@nabra.test`);
    const membershipA = await makeMembership(clinicA.id, user.id, 'ADMIN');
    await makeMembership(clinicB.id, user.id, 'ASSISTANT');
    const { rawToken, sessionId } = await login(user.email);

    // Context valid initially…
    await expect(get(rawToken, '/api/clinics/current')).resolves.toMatchObject({ status: 200 });

    // …then the membership behind the session's activeClinicId is suspended.
    await prisma.clinicMembership.update({
      where: { id: membershipA.id },
      data: { status: 'SUSPENDED' },
    });

    // Clinic-scoped route: rejected (stale context).
    const stale = await get(rawToken, '/api/clinics/current');
    expect(stale.status).toBe(401);
    expect(stale.body.message).toBe('No active clinic context');

    // Authentication-only routes still work: logout-adjacent /me reads and
    // the switching endpoint that (re)establishes context.
    await expect(get(rawToken, '/api/users/me')).resolves.toMatchObject({ status: 200 });
    await expect(get(rawToken, '/api/auth/me')).resolves.toMatchObject({ status: 200 });

    // Switch to clinic B (ACTIVE membership there) → context restored.
    await expect(
      post(rawToken, '/api/users/me/active-clinic', { targetClinicId: clinicB.id }),
    ).resolves.toMatchObject({ status: 201, body: { activeClinicId: clinicB.id } });

    const current = await get(rawToken, '/api/clinics/current');
    expect(current.status).toBe(200);
    expect(current.body.clinic.id).toBe(clinicB.id);

    // The switch was audited with identifiers only.
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'CLINIC_SWITCH', resourceId: sessionId },
    });
    expect(audit).toBeTruthy();
    expect(JSON.stringify(audit?.metadata)).not.toMatch(/token/i);
  });

  it('clinic switching succeeds only for an ACTIVE membership in an ACTIVE clinic and touches only the current session', async () => {
    const clinicA = await makeClinic(`p2b-switch-a-${suffix}`);
    const clinicB = await makeClinic(`p2b-switch-b-${suffix}`);
    const clinicSuspended = await makeClinic(`p2b-switch-susp-${suffix}`, 'SUSPENDED');
    const clinicNoMembership = await makeClinic(`p2b-switch-foreign-${suffix}`);
    const user = await makeUser(`p2b-switch-${suffix}@nabra.test`);
    await makeMembership(clinicA.id, user.id, 'ADMIN');
    await makeMembership(clinicB.id, user.id, 'ADMIN');
    await makeMembership(clinicSuspended.id, user.id, 'ADMIN'); // clinic suspended
    const otherUser = await makeUser(`p2b-switch-other-${suffix}@nabra.test`);
    await makeMembership(clinicNoMembership.id, otherUser.id, 'ADMIN'); // no membership for `user`

    // Two independent sessions for the same user, both scoped to clinic A.
    const first = await login(user.email);
    const second = await login(user.email);

    // Unavailable targets: identical generic 403.
    for (const target of [clinicSuspended.id, clinicNoMembership.id]) {
      const res = await post(first.rawToken, '/api/users/me/active-clinic', {
        targetClinicId: target,
      });
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Clinic is not available');
    }
    const unknown = await post(first.rawToken, '/api/users/me/active-clinic', {
      targetClinicId: '11111111-1111-4111-8111-111111111111',
    });
    expect(unknown.status).toBe(403);

    // Happy path on session ONE only.
    await expect(
      post(first.rawToken, '/api/users/me/active-clinic', { targetClinicId: clinicB.id }),
    ).resolves.toMatchObject({ status: 201 }); // POST default 201 (no @HttpCode override)

    const [sessionOne, sessionTwo] = await Promise.all([
      prisma.userSession.findUniqueOrThrow({ where: { id: first.sessionId } }),
      prisma.userSession.findUniqueOrThrow({ where: { id: second.sessionId } }),
    ]);
    expect(sessionOne.activeClinicId).toBe(clinicB.id); // current session moved
    expect(sessionTwo.activeClinicId).toBe(clinicA.id); // other session untouched
  });

  it('multi-clinic users remain scoped to the session clinic; login selects the first eligible membership', async () => {
    const clinicA = await makeClinic(`p2b-scope-a-${suffix}`);
    const clinicB = await makeClinic(`p2b-scope-b-${suffix}`);
    const user = await makeUser(`p2b-scope-${suffix}@nabra.test`);
    await makeMembership(clinicA.id, user.id, 'ADMIN'); // created first → login default
    await makeMembership(clinicB.id, user.id, 'ADMIN');

    const { rawToken } = await login(user.email);

    const current = await get(rawToken, '/api/clinics/current');
    expect(current.status).toBe(200);
    expect(current.body.clinic.id).toBe(clinicA.id); // NOT an arbitrary membership

    // Members listing (clinic-scoped route) only sees the selected clinic.
    const members = await get(rawToken, '/api/clinics/current/members');
    expect(members.status).toBe(200);
    for (const row of members.body as Array<{ clinicId: string }>) {
      expect(row.clinicId).toBe(clinicA.id);
    }

    // Switch to B → scoped there.
    await expect(
      post(rawToken, '/api/users/me/active-clinic', { targetClinicId: clinicB.id }),
    ).resolves.toMatchObject({ status: 201 });
    const switched = await get(rawToken, '/api/clinics/current');
    expect(switched.body.clinic.id).toBe(clinicB.id);
  });

  it('login with no ACTIVE membership in an ACTIVE clinic creates NO session and NO login audit', async () => {
    // (a) user with no membership at all.
    const lonely = await makeUser(`p2b-nomember-${suffix}@nabra.test`);
    // (b) user whose only membership is SUSPENDED.
    const suspendedMember = await makeUser(`p2b-suspmember-${suffix}@nabra.test`);
    const c1 = await makeClinic(`p2b-dead-a-${suffix}`);
    await makeMembership(c1.id, suspendedMember.id, 'ADMIN', 'SUSPENDED');
    // (c) user with an ACTIVE membership in a SUSPENDED clinic.
    const suspendedClinicUser = await makeUser(`p2b-suspclinic-${suffix}@nabra.test`);
    const c2 = await makeClinic(`p2b-dead-b-${suffix}`, 'SUSPENDED');
    await makeMembership(c2.id, suspendedClinicUser.id, 'ADMIN');

    for (const email of [
      lonely.email,
      suspendedMember.email,
      suspendedClinicUser.email,
    ]) {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email, password: PASSWORD });
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid credentials'); // generic, uniform
    }

    for (const user of [lonely, suspendedMember, suspendedClinicUser]) {
      const sessions = await prisma.userSession.count({ where: { userId: user.id } });
      expect(sessions).toBe(0); // no dead sessions
      const audits = await prisma.auditLog.count({
        where: { actorUserId: user.id, action: 'LOGIN' },
      });
      expect(audits).toBe(0); // no successful-login audit for a failed login
    }
  });

  it('templates routes require clinic context, while template DATA remains the global shared library (deferred isolation)', async () => {
    const clinicA = await makeClinic(`p2b-tpl-a-${suffix}`);
    const clinicB = await makeClinic(`p2b-tpl-b-${suffix}`);
    const userA = await makeUser(`p2b-tpl-a-${suffix}@nabra.test`);
    const userB = await makeUser(`p2b-tpl-b-${suffix}@nabra.test`);
    await makeMembership(clinicA.id, userA.id, 'ADMIN');
    await makeMembership(clinicB.id, userB.id, 'ADMIN');
    const tokenA = (await login(userA.email)).rawToken;
    const tokenB = (await login(userB.email)).rawToken;

    // Clinic A creates a template through the API (clinic context required).
    const created = await post(tokenA, '/api/templates', {
      code: `P2B-${suffix}`,
      name: 'Shared Screen',
    });
    expect(created.status).toBe(201);

    // GLOBAL LIBRARY (decision A): clinic B sees it too — this is the
    // documented deferred-isolation limitation, not a bug.
    const listB = await get(tokenB, '/api/templates');
    expect(listB.status).toBe(200);
    expect(
      (listB.body as Array<{ code: string }>).some((t) => t.code === `P2B-${suffix}`),
    ).toBe(true);

    // Version reads likewise resolve globally.
    const templateId = (created.body as { id: string }).id;
    await expect(
      post(tokenB, `/api/templates/${templateId}/versions`, {
        version: 1,
        definition: { tasks: [] },
      }),
    ).resolves.toMatchObject({ status: 201 });
    await expect(get(tokenB, `/api/templates/${templateId}/versions`)).resolves.toMatchObject({
      status: 200,
    });

    // A session whose clinic context is invalid is rejected on templates
    // routes (clinic-context guard), even though the data itself is global.
    await prisma.clinicMembership.updateMany({
      where: { clinicId: clinicA.id, userId: userA.id },
      data: { status: 'SUSPENDED' },
    });
    await expect(get(tokenA, '/api/templates')).resolves.toMatchObject({ status: 401 });
  });
});
