/**
 * P2e membership-lifecycle e2e (real PostgreSQL; skips without DATABASE_URL).
 *
 * Proves with real state transitions that membership changes take effect
 * IMMEDIATELY for live sessions (per-request role/context resolution),
 * that reactivation restores access, that clinic actors can never change
 * the global User.status, that membership updates are audit-paired, and
 * that role hierarchy/self-protection hold at the HTTP boundary.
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
import { ClinicsService } from '../src/clinics/clinics.service.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const PASSWORD = 'synthetic-password-123';

describeDb('membership lifecycle (e2e, real PostgreSQL, P2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: AuthService;
  let clinics: ClinicsService;
  const suffix = `${Date.now()}`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    auth = app.get(AuthService);
    clinics = app.get(ClinicsService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function makeClinic(name: string) {
    return prisma.clinic.create({
      data: { name, slug: `${name}-${suffix}-${Math.random().toString(36).slice(2, 8)}`.toLowerCase() },
    });
  }

  async function makeUser(email: string) {
    return prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash(PASSWORD),
        firstName: 'Member',
        lastName: 'E2e',
        status: 'ACTIVE',
      },
    });
  }

  async function login(email: string) {
    return (await auth.login({ email, password: PASSWORD })).rawToken;
  }

  const get = (token: string, url: string) =>
    request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`);

  function asSession(
    userId: string,
    membershipId: string,
    clinicId: string,
    role: string,
  ): SessionPayload {
    return { userId, membershipId, clinicId, role, sessionId: `p2e-${membershipId}` };
  }

  it('role changes take effect IMMEDIATELY for live sessions (per-request resolution)', async () => {
    const clinic = await makeClinic(`p2e-role-clinic-${suffix}`);
    const owner = await makeUser(`p2e-role-owner-${suffix}@nabra.test`);
    const admin = await makeUser(`p2e-role-admin-${suffix}@nabra.test`);
    const ownerM = await prisma.clinicMembership.create({
      data: { clinicId: clinic.id, userId: owner.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const adminM = await prisma.clinicMembership.create({
      data: { clinicId: clinic.id, userId: admin.id, role: 'ADMIN', status: 'ACTIVE' },
    });
    const adminToken = await login(admin.email);

    // ADMIN can list members before the change.
    await expect(get(adminToken, '/api/clinics/current/members')).resolves.toMatchObject({
      status: 200,
    });

    // OWNER demotes the live-session ADMIN → next request is already 403.
    await clinics.updateMembership(
      asSession(owner.id, ownerM.id, clinic.id, 'OWNER'),
      adminM.id,
      { role: 'ASSISTANT' },
    );
    const demoted = await get(adminToken, '/api/clinics/current/members');
    expect(demoted.status).toBe(403);

    // The update is audit-paired.
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'MEMBERSHIP_UPDATE', resourceId: adminM.id },
    });
    expect(audit).toBeTruthy();

    // Restore for later tests.
    await prisma.clinicMembership.update({
      where: { id: adminM.id },
      data: { role: 'ADMIN' },
    });
  });

  it('suspension denies clinic access IMMEDIATELY; reactivation restores it; global User.status is untouched; auth-only routes stay usable', async () => {
    const clinicA = await makeClinic(`p2e-susp-a-${suffix}`);
    const clinicB = await makeClinic(`p2e-susp-b-${suffix}`);
    const owner = await makeUser(`p2e-susp-owner-${suffix}@nabra.test`);
    const staff = await makeUser(`p2e-susp-staff-${suffix}@nabra.test`);
    const ownerM = await prisma.clinicMembership.create({
      data: { clinicId: clinicA.id, userId: owner.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const staffA = await prisma.clinicMembership.create({
      data: { clinicId: clinicA.id, userId: staff.id, role: 'ADMIN', status: 'ACTIVE' },
    });
    await prisma.clinicMembership.create({
      data: { clinicId: clinicB.id, userId: staff.id, role: 'ASSISTANT', status: 'ACTIVE' },
    });
    const staffToken = await login(staff.email);

    await expect(get(staffToken, '/api/clinics/current')).resolves.toMatchObject({ status: 200 });

    // Clinic actor suspends the staff membership in the session's clinic.
    await clinics.updateMembership(
      asSession(owner.id, ownerM.id, clinicA.id, 'OWNER'),
      staffA.id,
      { status: 'SUSPENDED' },
    );

    // Immediate denial on the clinic-scoped route (same live session).
    const denied = await get(staffToken, '/api/clinics/current');
    expect(denied.status).toBe(401);
    expect(denied.body.message).toBe('No active clinic context');

    // Authentication-only routes stay usable; the user can switch away.
    await expect(get(staffToken, '/api/users/me')).resolves.toMatchObject({ status: 200 });
    await expect(
      request(app.getHttpServer())
        .post('/api/users/me/active-clinic')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ targetClinicId: clinicB.id }),
    ).resolves.toMatchObject({ status: 201 });
    await expect(get(staffToken, '/api/clinics/current')).resolves.toMatchObject({ status: 200 });
    expect((await get(staffToken, '/api/clinics/current')).body.clinic.id).toBe(clinicB.id);

    // GLOBAL user status was NEVER touched by the clinic-scoped suspension.
    const userRow = await prisma.user.findUniqueOrThrow({ where: { id: staff.id } });
    expect(userRow.status).toBe('ACTIVE');

    // Reactivation restores access when the session context is switched back.
    await clinics.updateMembership(
      asSession(owner.id, ownerM.id, clinicA.id, 'OWNER'),
      staffA.id,
      { status: 'ACTIVE' },
    );
    await expect(
      request(app.getHttpServer())
        .post('/api/users/me/active-clinic')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ targetClinicId: clinicA.id }),
    ).resolves.toMatchObject({ status: 201 });
    await expect(get(staffToken, '/api/clinics/current')).resolves.toMatchObject({ status: 200 });
  });

  it('hierarchy and self-protection hold at the HTTP boundary (403s, no state change)', async () => {
    const clinic = await makeClinic(`p2e-hier-clinic-${suffix}`);
    const owner = await makeUser(`p2e-hier-owner-${suffix}@nabra.test`);
    const admin = await makeUser(`p2e-hier-admin-${suffix}@nabra.test`);
    const ortho = await makeUser(`p2e-hier-ortho-${suffix}@nabra.test`);
    const ownerM = await prisma.clinicMembership.create({
      data: { clinicId: clinic.id, userId: owner.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const adminM = await prisma.clinicMembership.create({
      data: { clinicId: clinic.id, userId: admin.id, role: 'ADMIN', status: 'ACTIVE' },
    });
    await prisma.clinicMembership.create({
      data: { clinicId: clinic.id, userId: ortho.id, role: 'ORTHOPHONIST', status: 'ACTIVE' },
    });
    const ownerToken = await login(owner.email);
    const adminToken = await login(admin.email);
    const patch = (token: string, id: string, body: object) =>
      request(app.getHttpServer())
        .patch(`/api/clinics/current/members/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);

    // ADMIN cannot grant ADMIN/OWNER or modify the OWNER.
    await expect(patch(adminToken, adminM.id, { role: 'OWNER' })).resolves.toMatchObject({
      status: 403,
    });
    await expect(patch(adminToken, ownerM.id, { status: 'SUSPENDED' })).resolves.toMatchObject({
      status: 403,
    });

    // OWNER cannot modify another OWNER (ownership transfer is the only path).
    await expect(patch(ownerToken, ownerM.id, { status: 'SUSPENDED' })).resolves.toMatchObject({
      status: 403,
    });

    // Empty body rejected (400).
    await expect(patch(ownerToken, adminM.id, {})).resolves.toMatchObject({ status: 400 });

    // Nothing changed.
    const rows = await prisma.clinicMembership.findMany({
      where: { clinicId: clinic.id },
    });
    const byId = new Map(rows.map((r) => [r.id, r.role + ':' + r.status]));
    expect(byId.get(ownerM.id)).toBe('OWNER:ACTIVE');
    expect(byId.get(adminM.id)).toBe('ADMIN:ACTIVE');
  });
});
