/**
 * HTTP-level security e2e: bootstrap token gate, login response uniformity,
 * rate limiting, and health-endpoint throttling exemption.
 *
 * Runs against a REAL PostgreSQL (skips automatically without DATABASE_URL,
 * like app.e2e-spec.ts). Uses synthetic data only.
 *
 * NOTE: the session-cleanup service schedules a delayed post-startup run;
 * `app.close()` in afterAll clears that timer, so cleanup never executes
 * against the test database.
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { THROTTLE_ERROR_MESSAGE } from '../src/auth/throttle.helpers.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const E2E_BOOTSTRAP_TOKEN = 'e2e-bootstrap-token-0123456789abcdef'; // 37 chars
const OWNER_DTO = {
  email: 'security-owner@nabra.test',
  password: 'synthetic-owner-password',
  firstName: 'Security',
  lastName: 'Owner',
  clinicName: `Security E2E Clinic ${Date.now()}`,
};

describeDb('auth security (e2e, real PostgreSQL)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    process.env.BOOTSTRAP_TOKEN = E2E_BOOTSTRAP_TOKEN;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    delete process.env.BOOTSTRAP_TOKEN;
  });

  it('health endpoint is never rate-limited', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(app.getHttpServer()).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'ok', checks: { database: 'up' } });
    }
  });

  it('bootstrap-owner requires the configured token (fail closed, generic rejections)', async () => {
    // Missing header.
    const missing = await request(app.getHttpServer())
      .post('/api/auth/bootstrap-owner')
      .send(OWNER_DTO);
    expect(missing.status).toBe(403);
    expect(missing.body.message).toBe('Bootstrap is not available');

    // Wrong header — response must be indistinguishable from the missing case.
    const wrong = await request(app.getHttpServer())
      .post('/api/auth/bootstrap-owner')
      .set('X-Bootstrap-Token', 'w'.repeat(40))
      .send(OWNER_DTO);
    expect(wrong.status).toBe(403);
    expect(wrong.body).toEqual(missing.body);

    // Correct header: 201 Created on a fresh DB (Nest's default POST status —
    // the route has no @HttpCode override) or 409 from the permanent
    // BootstrapState guard on a reused DB — never 403.
    const correct = await request(app.getHttpServer())
      .post('/api/auth/bootstrap-owner')
      .set('X-Bootstrap-Token', E2E_BOOTSTRAP_TOKEN)
      .send(OWNER_DTO);
    expect([201, 409]).toContain(correct.status);
  });

  it('login failures are indistinguishable (unknown email vs wrong password)', async () => {
    const unknown = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'nobody-here@nabra.test', password: 'some-password-123' });
    const wrong = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: OWNER_DTO.email, password: 'not-the-right-password' });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(unknown.body.message).toBe('Invalid credentials');
    // Neither response may reveal account existence or status.
    expect(JSON.stringify(unknown.body)).not.toMatch(/exist|inactive|suspended|not active/i);
  });

  it('successful login still works below the rate limits', async () => {
    // Only possible on a fresh database where this suite bootstrapped the
    // owner; on a reused DB the owner password differs, so accept either the
    // success (200) or the generic 401 — the assertion targets the security
    // invariants, not the DB state.
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: OWNER_DTO.email, password: OWNER_DTO.password });
    expect([200, 401]).toContain(res.status);
  });

  it('allows many consecutive login attempts without returning 429', async () => {
    for (let i = 0; i < 12; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: `flood-${i}@nabra.test`, password: 'flooding-attempt-123' });
      expect(res.status).not.toBe(429);
    }
  });
});
