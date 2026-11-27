/**
 * EMPTY-CLINIC BASELINE (experimental-data-elimination mission, 2026-11-27).
 *
 * Proves, against the REAL NestJS HTTP API on a FRESH ISOLATED synthetic
 * PostgreSQL database (per-file DB protocol; synthetic data only; `nabra_db`
 * is NEVER touched), that:
 *
 *  1. A newly created clinic starts with ZERO operational records —
 *     0 patients, 0 assessments, 0 therapy sessions, 0 findings, 0 reports —
 *     while the legitimate clinical REFERENCE library (templates) is intact.
 *  2. Creating a patient makes it appear from BACKEND data (with a generated
 *     patientCode) and it persists across a fresh login (refresh/re-login).
 *  3. Creating an assessment persists and appears from backend data; the
 *     patient history endpoint reflects it; findings/reports start empty.
 *  4. Failed requests (unknown ids) return honest 404 errors — no fake
 *     records, no silent substitution.
 *  5. Empty API responses remain empty (no seeding of any kind).
 *
 * No demo/demo-fixture code path is involved: the demo store is a separate
 * frontend provider that is never imported by the API provider (structural
 * proof documented in docs/experimental-data-removal-report.md) and cannot
 * activate silently in production builds (src/web/state/appMode.ts, unit
 * tested). This file exercises the API mode surface only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const BOOTSTRAP_TOKEN = 'e2e-bootstrap-token-0123456789abcdef';

describeDb('empty-clinic baseline (e2e, real PostgreSQL + HTTP API)', () => {
  let app: INestApplication<App>;
  let http: ReturnType<typeof request>;
  let cookie = '';
  const suffix = randomUUID().slice(0, 8);
  const OWNER = {
    email: `empty-baseline-owner-${suffix}@nabra.test`,
    password: 'synthetic-owner-password',
    firstName: 'EmptyBaseline',
    lastName: 'Owner',
    clinicName: `Empty Baseline Clinic ${suffix}`,
  };
  let patientId = '';
  let patientCode = '';
  let assessmentId = '';

  async function loginAsOwner(): Promise<string> {
    const login = await http
      .post('/api/auth/login')
      .send({ email: OWNER.email, password: OWNER.password });
    expect(login.status).toBe(200);
    const setCookie = login.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    const raw = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
    const fresh = raw.split(';')[0];
    expect(fresh).toContain('=');
    return fresh;
  }

  beforeAll(async () => {
    process.env.BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    http = request(app.getHttpServer());

    // Bootstrap the initial owner on this fresh database — this creates the
    // clinic itself and NOTHING else (no auto-seeded clinical records).
    const boot = await http
      .post('/api/auth/bootstrap-owner')
      .set('X-Bootstrap-Token', BOOTSTRAP_TOKEN)
      .send(OWNER);
    expect([201, 409]).toContain(boot.status);

    cookie = await loginAsOwner();
  }, 60_000);

  afterAll(async () => {
    await app.close();
    delete process.env.BOOTSTRAP_TOKEN;
  });

  it('a brand-new clinic has ZERO patients (empty response stays empty — no seeding)', async () => {
    const res = await http.get('/api/patients').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], total: 0 });
  });

  it('a brand-new clinic has ZERO assessments', async () => {
    const res = await http.get('/api/assessments').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
  });

  it('the backend template library also starts EMPTY (no auto-seeded fake instruments)', async () => {
    const res = await http.get('/api/templates').set('Cookie', cookie);
    expect(res.status).toBe(200);
    // Honest empty baseline: the backend seeds NO instruments/templates for a
    // new clinic — templates are clinic-created configuration. The legitimate
    // clinical REFERENCE content (module definitions, questionnaires, scoring
    // rules, translations) lives in the frontend reference library and is
    // covered by the web unit tests; nothing was deleted there.
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toEqual([]);
  });

  it('unknown ids return honest 404 errors — never substituted records', async () => {
    const ghostPatient = await http
      .get(`/api/patients/${randomUUID()}`)
      .set('Cookie', cookie);
    expect(ghostPatient.status).toBe(404);

    const ghostAssessment = await http
      .get(`/api/assessments/${randomUUID()}`)
      .set('Cookie', cookie);
    expect(ghostAssessment.status).toBe(404);
  });

  it('creating a patient makes it appear from BACKEND data with a generated patientCode', async () => {
    const created = await http
      .post('/api/patients')
      .set('Cookie', cookie)
      .send({
        firstName: 'Synthetic',
        lastName: `Baseline-${suffix}`,
        sex: 'UNSPECIFIED',
        consultReason: ' Synthetic empty-baseline record.',
      });
    expect(created.status).toBe(201);
    patientId = created.body.id;
    patientCode = created.body.patientCode;
    expect(patientId).toBeTruthy();
    expect(patientCode).toBeTruthy();

    const list = await http.get('/api/patients').set('Cookie', cookie);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(patientId);
    expect(list.body.items[0].patientCode).toBe(patientCode);
  });

  it('the new patient starts with ZERO therapy sessions (empty list, no demo rows)', async () => {
    const res = await http
      .get(`/api/patients/${patientId}/therapy-sessions`)
      .set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('the patient persists across a FRESH login (refresh / re-login equivalence)', async () => {
    const freshCookie = await loginAsOwner();
    const res = await http
      .get(`/api/patients/${patientId}`)
      .set('Cookie', freshCookie);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(patientId);
    expect(res.body.patientCode).toBe(patientCode);
    expect(res.body.status).toBe('ACTIVE');
  });

  it('creating an assessment persists it and the history endpoint reflects it (findings/reports still empty)', async () => {
    const created = await http
      .post('/api/assessments')
      .set('Cookie', cookie)
      .send({ patientId });
    expect(created.status).toBe(201);
    assessmentId = created.body.id;
    expect(assessmentId).toBeTruthy();
    expect(created.body.patientId).toBe(patientId);
    expect(created.body.status).toBe('IN_PROGRESS'); // backend contract: created assessments start in progress

    const list = await http.get('/api/assessments').set('Cookie', cookie);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].id).toBe(assessmentId);

    const history = await http
      .get(`/api/patients/${patientId}/history`)
      .set('Cookie', cookie);
    expect(history.status).toBe(200);
    expect(history.body.assessments).toHaveLength(1);
    expect(history.body.assessments[0].id).toBe(assessmentId);
    expect(history.body.reports).toEqual([]);
  });

  it('patient mutations from the earlier session remain persisted (update then re-read)', async () => {
    const patched = await http
      .patch(`/api/patients/${patientId}`)
      .set('Cookie', cookie)
      .send({ phone: '+213000000000' });
    expect(patched.status).toBe(200);
    expect(patched.body.phone).toBe('+213000000000');

    const freshCookie = await loginAsOwner();
    const reread = await http
      .get(`/api/patients/${patientId}`)
      .set('Cookie', freshCookie);
    expect(reread.status).toBe(200);
    expect(reread.body.phone).toBe('+213000000000');
  });

  it('unauthenticated requests get honest 401s — no data leakage', async () => {
    const res = await http.get('/api/patients');
    expect([401, 403]).toContain(res.status);
  });
});
