/**
 * Phase 2.2-B e2e — unified workflow feature flag (HTTP level).
 *
 * Two complementary files cover the flag contract (they cannot share one
 * process because the flag is read at AppModule import time):
 *   1. THIS file runs WITHOUT UNIFIED_CLINICAL_WORKFLOW_ENABLED (the default
 *      battery): the unified routes must NOT exist (404) — the new workflow
 *      is inaccessible for clinical use in a default deployment.
 *   2. test/unified-workflow-flagged.e2e-spec.ts runs WITH the flag set to
 *      'true': routes exist, role restrictions are enforced (OWNER → 403 on
 *      clinical writes), reads follow patient access.
 */
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';

const DATABASE_URL = process.env.DATABASE_URL;
const FLAGGED = process.env.UNIFIED_CLINICAL_WORKFLOW_ENABLED === 'true';
const describeDefault = DATABASE_URL && !FLAGGED ? describe : describe.skip;
const describeFlagged = DATABASE_URL && FLAGGED ? describe : describe.skip;

function extractSid(setCookie: string[] | undefined): string | null {
  if (!setCookie?.length) return null;
  const raw = setCookie.find((c) => c.startsWith('sid='));
  if (!raw) return null;
  return raw.split(';')[0].replace('sid=', '');
}

describeDefault('unified workflow flag OFF (default deployment)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }, 60000);

  afterAll(async () => {
    await app?.close();
  });

  it('does not register the unified registry routes at all (404)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/patients/00000000-0000-0000-0000-000000000000/clinical-signs');
    expect(res.status).toBe(404);
  });

  it('does not register the observation write route (404)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/patients/00000000-0000-0000-0000-000000000000/clinical-signs/observations')
      .send({ signCode: 'RESP001', status: 'PRESENT', originType: 'DIRECT_ENTRY' });
    expect(res.status).toBe(404);
  });
});

describeFlagged('unified workflow flag ON (explicitly enabled deployment)', () => {
  let app: INestApplication;
  let sidCookie: string;
  let patientId = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const suffix = Date.now();
    const register = await request(app.getHttpServer())
      .post('/api/auth/register-owner')
      .send({
        email: `flagged-owner-${suffix}@nabra.test`,
        password: 'owner-password-123456',
        firstName: 'Flagged',
        lastName: 'Owner',
        clinicName: `Flagged Clinic ${suffix}`,
      });
    expect(register.status).toBe(201);
    sidCookie = `sid=${extractSid(register.headers['set-cookie'])}`;

    const patient = await request(app.getHttpServer())
      .post('/api/patients')
      .set('Cookie', sidCookie)
      .send({ firstName: 'Flagged', lastName: 'Patient' });
    expect([201, 409]).toContain(patient.status);
    patientId = patient.body?.id ?? '';
  }, 60000);

  afterAll(async () => {
    await app?.close();
  });

  it('registers the unified registry routes (reads follow patient access)', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/patients/${patientId}/clinical-signs`)
      .set('Cookie', sidCookie);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('patientId', patientId);
    expect(res.body).toHaveProperty('signs');
  });

  it('rejects clinical registry writes from a non-ORTHOPHONIST role (OWNER → 403)', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/patients/${patientId}/clinical-signs/observations`)
      .set('Cookie', sidCookie)
      .send({ signCode: 'RESP001', status: 'PRESENT', originType: 'DIRECT_ENTRY' });
    expect(res.status).toBe(403);
  });

  it('rejects confirmations from a non-ORTHOPHONIST role (OWNER → 403)', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/patients/${patientId}/clinical-signs/confirmations`)
      .set('Cookie', sidCookie)
      .send({ confirmsEventId: '00000000-0000-0000-0000-000000000000' });
    expect(res.status).toBe(403);
  });
});
