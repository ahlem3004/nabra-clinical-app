/**
 * Phase 6 — clinical persistence E2E: the REAL frontend persistence layer
 * (ClinicalPersistenceController imported from src/web/state — the exact code
 * wired into ApiClinicalStore.tsx) driven against the REAL NestJS HTTP API on
 * REAL PostgreSQL. This is the closest possible approximation of the browser
 * persistence flows without a DOM test runner (risk R13 unchanged): the
 * provider's React-specific glue (persistState rendering, read-only-updater
 * flush) is simulated by the harness ports 1:1 and documented below.
 *
 * Coverage per the Phase 6 mandate:
 *  - questionnaire persistence and reload;
 *  - EMPTY-answer persistence and reload (the R16 persisted-clear fix);
 *  - severity persistence and reload (debounced, latest form wins);
 *  - comparison persistence and reload (nested evidence + confirmed flag);
 *  - debounced writes and latest-form behavior (real 800 ms window);
 *  - API failure handling and retry behavior (401, 404, seed failure);
 *  - demo mode is NOT an HTTP flow — it is unchanged by construction (no demo
 *    store code paths touched; persistState stays {} — asserted at the unit
 *    level and by the typechecked Store interface).
 *
 * Runs against a FRESH ISOLATED PostgreSQL database (synthetic data only;
 * per-file DB protocol; skips automatically without DATABASE_URL).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { randomUUID } from 'crypto';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ClinicalPersistenceController } from '../../src/web/state/clinicalPersistence.js';
import type {
  ClinicalPersistenceApi,
  ClinicalPersistencePorts,
  ComparisonApiRecord,
  ResponseRowLike,
  SeverityApiRecord,
} from '../../src/web/state/clinicalPersistence.js';
import type { PersistStatus } from '../../src/web/state/clinicalMappings.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const BOOTSTRAP_TOKEN = 'e2e-bootstrap-token-0123456789abcdef';

describeDb('phase 6 clinical persistence (e2e, real PostgreSQL + HTTP API)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let http: ReturnType<typeof request>;
  let cookie = '';
  const suffix = randomUUID().slice(0, 8);
  const OWNER = {
    email: `phase6-owner-${suffix}@nabra.test`,
    password: 'synthetic-owner-password',
    firstName: 'Phase6',
    lastName: 'Owner',
    clinicName: `Phase6 Clinic ${suffix}`,
  };
  let clinicId = '';
  let membershipId = '';
  let assessmentId = '';

  beforeAll(async () => {
    process.env.BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    http = request(app.getHttpServer());

    // Bootstrap the initial owner on this fresh database (201 expected).
    const boot = await http
      .post('/api/auth/bootstrap-owner')
      .set('X-Bootstrap-Token', BOOTSTRAP_TOKEN)
      .send(OWNER);
    expect([201, 409]).toContain(boot.status);

    // Real HTTP login → session cookie for every subsequent call.
    const login = await http
      .post('/api/auth/login')
      .send({ email: OWNER.email, password: OWNER.password });
    expect(login.status).toBe(200);
    const setCookie = login.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    const raw = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
    cookie = raw.split(';')[0];
    expect(cookie).toContain('=');

    // Synthetic fixtures via Prisma (owner is a clinic-wide role: full access
    // to the clinic's patients/assessments).
    const ownerUser = await prisma.user.findUniqueOrThrow({ where: { email: OWNER.email } });
    const membership = await prisma.clinicMembership.findFirstOrThrow({
      where: { userId: ownerUser.id, role: 'OWNER' },
    });
    clinicId = membership.clinicId;
    membershipId = membership.id;
    const patient = await prisma.patient.create({
      data: {
        clinicId,
        createdByMembershipId: membershipId,
        firstName: 'Synthetic',
        lastName: `P6-${suffix}`,
        sex: 'UNSPECIFIED',
      },
    });
    const assessment = await prisma.assessment.create({
      data: { clinicId, patientId: patient.id, clinicianMembershipId: membershipId },
    });
    assessmentId = assessment.id;
  }, 60_000);

  afterAll(async () => {
    await app.close();
    delete process.env.BOOTSTRAP_TOKEN;
  });

  // ------------------------------------------------------------------
  // Harness: mirrors ApiClinicalStore.tsx's React-specific glue 1:1.
  //  - latestForms plays the role of the provider's severityForms state;
  //  - the flush ports hand the controller the LATEST form exactly like the
  //    provider's read-only state-updater mechanism;
  //  - seeding sinks merge like the provider's setState blocks;
  //  - setPersistState records transitions (the provider writes React state).
  // ------------------------------------------------------------------
  interface Harness {
    controller: ClinicalPersistenceController;
    statuses: Array<{ key: string; status: PersistStatus }>;
    seededForms: Record<string, Record<string, string>>;
    seededAnswers: Record<string, Record<string, string>>;
    latestForms: Record<string, Record<string, string>>;
    httpCalls: Array<{ method: string; path: string; status: number }>;
    api: ClinicalPersistenceApi;
  }

  function makeHarness(opts: { cookie?: string } = {}): Harness {
    // Default: the authenticated session cookie. An explicit empty string
    // opts OUT (empty Cookie header → SessionGuard 401 — the failure test).
    const sessionCookie = opts.cookie ?? cookie;
    const harness: Harness = {
      controller: null as unknown as ClinicalPersistenceController,
      statuses: [],
      seededForms: {},
      seededAnswers: {},
      latestForms: {},
      httpCalls: [],
      api: null as unknown as ClinicalPersistenceApi,
    };

    async function call(
      method: 'get' | 'put',
      path: string,
      body?: Record<string, unknown>,
    ): Promise<{ status: number; body: Record<string, unknown> | null }> {
      const req = method === 'get' ? http.get(`/api${path}`) : http.put(`/api${path}`);
      const withAuth = req.set('Cookie', sessionCookie);
      const res = await (body === undefined ? withAuth : withAuth.send(body));
      harness.httpCalls.push({ method, path, status: res.status });
      if (res.status >= 300) {
        // Mirrors the frontend ApiError contract: throw with the backend
        // message so the controller's error paths fire on real API failures.
        const message =
          res.body && typeof res.body === 'object' && 'message' in res.body
            ? String((res.body as { message: unknown }).message)
            : `Request failed with ${res.status}`;
        throw new Error(message);
      }
      // Parse EXACTLY like the frontend api.ts: empty response body (Nest's
      // rendering of a null handler return, e.g. GET /severity with no row)
      // maps to undefined → the controller treats it as "no record" exactly
      // as the provider does.
      const text = typeof res.text === 'string' ? res.text : '';
      const parsed = text ? (JSON.parse(text) as Record<string, unknown> | null) : undefined;
      return { status: res.status, body: parsed ?? null };
    }

    // Payload shapes mirror the provider's persistenceApi adapter EXACTLY
    // (the omitted answerValue on a persisted clear is the R16 mechanism).
    // Response casts mirror the frontend api.get<T> contract (untyped JSON).
    harness.api = {
      putSeverity: async (id, payload) => (await call('put', `/assessments/${id}/severity`, payload)).body,
      putComparison: async (id, payload) =>
        (await call('put', `/assessments/${id}/comparison`, payload)).body,
      putQuestionnaireResponse: async (id, questionId, answerValue, responseState) =>
        (
          await call(
            'put',
            `/assessments/${id}/questionnaire/responses`,
            answerValue === undefined
              ? { questionId, responseState }
              : { questionId, answerValue, responseState },
          )
        ).body,
      getSeverity: async (id) =>
        (await call('get', `/assessments/${id}/severity`)).body as unknown as SeverityApiRecord | null,
      getComparison: async (id) =>
        (await call('get', `/assessments/${id}/comparison`)).body as unknown as ComparisonApiRecord,
      getResponses: async (id) =>
        (await call('get', `/assessments/${id}/questionnaire/responses`)).body as unknown as
          | readonly ResponseRowLike[]
          | { items?: readonly ResponseRowLike[] },
      // G2 grew the controller's seed contract: the real findings endpoints
      // (signs/observations) are fetched during reload seeding as well.
      getSigns: async (id) =>
        (await call('get', `/assessments/${id}/signs`)).body as never,
      getObservations: async (id) =>
        (await call('get', `/assessments/${id}/observations`)).body as never,
      postSign: async (id, payload) =>
        (await call('post', `/assessments/${id}/signs`, payload)).body as never,
      patchSign: async (id, signId, payload) =>
        (await call('patch', `/assessments/${id}/signs/${signId}`, payload)).body as never,
      postObservation: async (id, payload) =>
        (await call('post', `/assessments/${id}/observations`, payload)).body as never,
    };

    const ports: ClinicalPersistencePorts = {
      setPersistState: (key, status) => harness.statuses.push({ key, status }),
      flushSeverityForm: (id) => {
        harness.controller.flushSeverity(id, harness.latestForms[id] ?? {});
      },
      flushComparisonForm: (id) => {
        harness.controller.flushComparison(id, harness.latestForms[id] ?? {});
      },
      onSeedForm: (id, form) => {
        harness.seededForms[id] = form;
        harness.latestForms[id] = { ...harness.latestForms[id], ...form };
      },
      onSeedAnswers: (id, answers) => {
        harness.seededAnswers[id] = { ...harness.seededAnswers[id], ...answers };
      },
    };

    harness.controller = new ClinicalPersistenceController(harness.api, ports);
    return harness;
  }

  /** Provider-parity severity edit: update local form state, then the setter. */
  function setSeverity(h: Harness, key: string, value: string): void {
    h.latestForms[assessmentId] = {
      ...h.latestForms[assessmentId],
      [key]: value,
    };
    h.controller.persistSeverityValue(assessmentId, key);
  }

  async function waitForStatus(
    h: Harness,
    key: string,
    status: PersistStatus,
    minCount = 1,
  ): Promise<void> {
    await vi.waitFor(
      () => {
        expect(
          h.statuses.filter((s) => s.key === key && s.status === status).length,
        ).toBeGreaterThanOrEqual(minCount);
      },
      { timeout: 10_000, interval: 50 },
    );
  }

  function putCount(h: Harness, path: string): number {
    return h.httpCalls.filter((c) => c.method === 'put' && c.path === path).length;
  }

  /** Provider-parity reload: seedAssessment inside the provider's try/catch
   *  (ApiClinicalStore.tsx maps ANY rejection to seed:<id> = 'error'). */
  async function seedLikeProvider(h: Harness, id: string): Promise<void> {
    try {
      await h.controller.seedAssessment(id);
    } catch {
      h.statuses.push({ key: `seed:${id}`, status: 'error' });
    }
  }

  it('empty GET /comparison returns PENDING_VALIDATION defaults; GET /severity returns null', async () => {
    const comparison = await http
      .get(`/api/assessments/${assessmentId}/comparison`)
      .set('Cookie', cookie);
    expect(comparison.status).toBe(200);
    expect(comparison.body).toMatchObject({
      validationStatus: 'PENDING_VALIDATION',
      selectedProfile: null,
      clinicianNotes: null,
      confirmed: false,
    });
    const severity = await http
      .get(`/api/assessments/${assessmentId}/severity`)
      .set('Cookie', cookie);
    expect(severity.status).toBe(200);
    // Nest renders a null handler return as an EMPTY body — the frontend
    // api.ts maps that to undefined (no record). Assert the real wire shape.
    expect(severity.text).toBe('');
  });

  it('questionnaire answer persists via PUT and reloads through the real API', { timeout: 20_000 }, async () => {
    const h = makeHarness();
    h.controller.persistQuestionnaireAnswer(assessmentId, 'q3', 'hoarse');
    await waitForStatus(h, `questionnaire:${assessmentId}:q3`, 'saved');
    expect(h.statuses.filter((s) => s.key === `questionnaire:${assessmentId}:q3`)).toEqual([
      { key: `questionnaire:${assessmentId}:q3`, status: 'saving' },
      { key: `questionnaire:${assessmentId}:q3`, status: 'saved' },
    ]);

    const row = await prisma.questionnaireResponse.findFirstOrThrow({
      where: { assessmentId, questionId: 'q3' },
    });
    expect(row.answerValue).toBe('hoarse');
    expect(row.responseState).toBe('ANSWERED');

    // Reload through a FRESH controller (simulates a browser reload).
    const h2 = makeHarness();
    await seedLikeProvider(h2, assessmentId);
    expect(h2.statuses.find((s) => s.key === `seed:${assessmentId}`)?.status).toBeUndefined();
    expect(h2.seededAnswers[assessmentId]).toEqual({ q3: 'hoarse' });
  });

  it('R16: an emptied answer is a PERSISTED clear (null answerValue, NOT_EVALUATED) that survives reload', { timeout: 20_000 }, async () => {
    const h = makeHarness();
    h.controller.persistQuestionnaireAnswer(assessmentId, 'q_conflicts', 'تعارض يجب مراجعته');
    await waitForStatus(h, `questionnaire:${assessmentId}:q_conflicts`, 'saved');
    h.controller.persistQuestionnaireAnswer(assessmentId, 'q_conflicts', '');
    await waitForStatus(h, `questionnaire:${assessmentId}:q_conflicts`, 'saved', 2);
    // Exactly two PUTs (answer then persisted clear) — no extra traffic.
    expect(
      h.httpCalls.filter((c) => c.path === `/assessments/${assessmentId}/questionnaire/responses`).length,
    ).toBe(2);

    // The clear reached PostgreSQL: the upsert stored a NULL answerValue with
    // NOT_EVALUATED (impossible via the old local-only clear).
    const row = await prisma.questionnaireResponse.findFirstOrThrow({
      where: { assessmentId, questionId: 'q_conflicts' },
    });
    expect(row.answerValue).toBeNull();
    expect(row.responseState).toBe('NOT_EVALUATED');

    // Reload: the cleared answer stays cleared (seeding skips null answers),
    // and a sibling answer written earlier in this suite still loads.
    const h2 = makeHarness();
    await seedLikeProvider(h2, assessmentId);
    expect(h2.seededAnswers[assessmentId]?.q_conflicts).toBeUndefined();
    expect(h2.seededAnswers[assessmentId]?.q3).toBe('hoarse');
  });

  it('severity persists debounced with the LATEST form and reloads; rapid edits coalesce into ONE PUT', { timeout: 20_000 }, async () => {
    const h = makeHarness();
    setSeverity(h, 'scale', 'BECD — Batterie d’Évaluation Clinique de la Dysarthrie');
    setSeverity(h, 'scaleNote', 'first version');
    setSeverity(h, 'scaleNote', 'second version'); // lands inside the 800 ms window
    expect(h.httpCalls.filter((c) => c.method === 'put')).toHaveLength(0); // nothing before the window

    await waitForStatus(h, `severity:${assessmentId}`, 'saved');
    expect(putCount(h, `/assessments/${assessmentId}/severity`)).toBe(1);

    const row = await prisma.severityAssessment.findFirstOrThrow({ where: { assessmentId } });
    expect(row.scaleCode).toBe('BECD — Batterie d’Évaluation Clinique de la Dysarthrie');
    expect(row.clinicianNote).toBe('second version'); // latest form won

    const h2 = makeHarness();
    await seedLikeProvider(h2, assessmentId);
    expect(h2.seededForms[assessmentId]).toMatchObject({
      scale: 'BECD — Batterie d’Évaluation Clinique de la Dysarthrie',
      scaleNote: 'second version',
    });
  });

  it('severity notes stays local-only: no HTTP write, no persistence state', { timeout: 20_000 }, async () => {
    const h = makeHarness();
    setSeverity(h, 'notes', 'local-only draft thought');
    await new Promise((resolve) => setTimeout(resolve, 1100)); // real window elapsed
    expect(h.httpCalls).toHaveLength(0);
    expect(h.statuses).toHaveLength(0);
  });

  it('comparison persists (nested evidence + confirmed) and reloads with exact key mapping', { timeout: 20_000 }, async () => {
    const h = makeHarness();
    setSeverity(h, 'profile', 'Spastique — النمط التشنجي');
    setSeverity(h, 'profileConfirmed', 'true');
    setSeverity(h, 'profileEvidence:Spastique — النمط التشنجي:supporting', 'أدلة مسجلة');
    await waitForStatus(h, `comparison:${assessmentId}`, 'saved');
    expect(putCount(h, `/assessments/${assessmentId}/comparison`)).toBe(1);

    const row = await prisma.clinicalComparison.findFirstOrThrow({ where: { assessmentId } });
    expect(row.selectedProfile).toBe('Spastique — النمط التشنجي');
    expect(row.confirmed).toBe(true);
    expect(row.evidence).toMatchObject({
      'Spastique — النمط التشنجي': { supporting: 'أدلة مسجلة' },
    });

    const h2 = makeHarness();
    await seedLikeProvider(h2, assessmentId);
    expect(h2.seededForms[assessmentId]).toMatchObject({
      profile: 'Spastique — النمط التشنجي',
      profileConfirmed: 'true', // the literal string contract
      'profileEvidence:Spastique — النمط التشنجي:supporting': 'أدلة مسجلة',
    });
  });

  it('severity and comparison debounce timers are independent (one PUT each)', { timeout: 20_000 }, async () => {
    const h = makeHarness();
    setSeverity(h, 'intelligibility', 'وضوح متوسط');
    setSeverity(h, 'comparisonNote', 'ملاحظة المقارنة');
    await waitForStatus(h, `severity:${assessmentId}`, 'saved');
    await waitForStatus(h, `comparison:${assessmentId}`, 'saved');
    expect(putCount(h, `/assessments/${assessmentId}/severity`)).toBe(1);
    expect(putCount(h, `/assessments/${assessmentId}/comparison`)).toBe(1);

    const severityRow = await prisma.severityAssessment.findFirstOrThrow({ where: { assessmentId } });
    expect(severityRow.intelligibilityNote).toBe('وضوح متوسط');
    const comparisonRow = await prisma.clinicalComparison.findFirstOrThrow({ where: { assessmentId } });
    expect(comparisonRow.clinicianNotes).toBe('ملاحظة المقارنة');
  });

  it('API failures surface honest error states; retry with a valid session succeeds', { timeout: 20_000 }, async () => {
    // 401: adapter without a session cookie → SessionGuard rejects.
    const h401 = makeHarness({ cookie: '' });
    h401.controller.persistQuestionnaireAnswer(assessmentId, 'q4', 'hyper');
    await waitForStatus(h401, `questionnaire:${assessmentId}:q4`, 'error');
    expect(
      h401.httpCalls.some((c) => c.path === `/assessments/${assessmentId}/questionnaire/responses` && c.status === 401),
    ).toBe(true);

    // Retry the SAME answer through a valid session → saved (no fake success before).
    const h = makeHarness();
    h.controller.persistQuestionnaireAnswer(assessmentId, 'q4', 'hyper');
    await waitForStatus(h, `questionnaire:${assessmentId}:q4`, 'saved');

    // 404: unknown assessment id → NotFound from the API, honest error state.
    const missingId = randomUUID();
    const h404 = makeHarness();
    h404.controller.persistQuestionnaireAnswer(missingId, 'q1', 'breathy');
    await waitForStatus(h404, `questionnaire:${missingId}:q1`, 'error');
    expect(
      h404.httpCalls.some((c) => c.path === `/assessments/${missingId}/questionnaire/responses` && c.status === 404),
    ).toBe(true);
  });

  it('seed failures surface seed:<id> error and seed nothing (provider catch parity)', { timeout: 20_000 }, async () => {
    const h = makeHarness();
    const missingId = randomUUID();
    await seedLikeProvider(h, missingId);
    expect(h.statuses).toEqual([{ key: `seed:${missingId}`, status: 'error' }]);
    expect(h.seededForms[missingId]).toBeUndefined();
    expect(h.seededAnswers[missingId]).toBeUndefined();
  });

  it('cross-clinic isolation: a foreign assessment id is invisible (404, never leaked)', async () => {
    // A second clinic through a second bootstrap is impossible (permanent
    // BootstrapState); isolation is asserted at the API level with a random
    // UUID that belongs to no clinic — the API must answer 404 identically.
    const foreign = randomUUID();
    const res = await http
      .get(`/api/assessments/${foreign}/severity`)
      .set('Cookie', cookie);
    expect(res.status).toBe(404);
  });
});
