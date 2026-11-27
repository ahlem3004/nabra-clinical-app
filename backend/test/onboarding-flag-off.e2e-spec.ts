/**
 * P2d E2E (part 3/3) — feature-flag OFF surface (the SHIPPED default).
 *
 * Proves the fail-closed contract at the HTTP level: with NO onboarding env
 * vars set, the AppModule boots WITHOUT the OnboardingModule — both routes
 * answer 404 (unregistered), and the rest of the app is unaffected. This is
 * the approval requirement "feature flag must default OFF with env-validated
 * enablement" verified against the real HTTP stack.
 *
 * FRESH ISOLATED PostgreSQL database; synthetic data only; skips without
 * DATABASE_URL. NOTE: no onboarding env vars are set in this file ON PURPOSE.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MockMailer } from '../src/mail/mock-mailer.js';
import { MAILER_PORT } from '../src/mail/mailer.port.js';
import type { AppModule as AppModuleType } from '../src/app.module.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const BOOTSTRAP_TOKEN = 'e2e-bootstrap-token-0123456789abcdef';

describeDb('P2d onboarding verification (e2e 3/3: flag OFF → routes unregistered)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    // The feature flag is NOT set — the shipped default. Any leftovers from
    // the environment are explicitly removed (defensive; vitest isolates
    // per-file environments anyway).
    delete process.env.ONBOARDING_VERIFICATION_ENABLED;
    delete process.env.ONBOARDING_DELIVERY_ADAPTER;
    delete process.env.ONBOARDING_ACTION_URL_BASE;
    process.env.BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;

    const { AppModule } = (await import('../src/app.module.js')) as {
      AppModule: typeof AppModuleType;
    };
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  }, 60_000);

  afterAll(async () => {
    await app.close();
    delete process.env.BOOTSTRAP_TOKEN;
  });

  it('POST /api/onboarding/start is UNREGISTERED (404) when the flag is off', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/onboarding/start')
      .send({ invitationToken: 'x'.repeat(64) });
    expect(res.status).toBe(404);
  });

  it('POST /api/onboarding/complete is UNREGISTERED (404) when the flag is off', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/onboarding/complete')
      .send({
        verificationToken: 'x'.repeat(64),
        password: 'synthetic-invitee-password',
        firstName: 'Flag',
        lastName: 'Off',
      });
    expect(res.status).toBe(404);
  });

  it('no OnboardingVerification rows can exist (module never registered; app healthy)', async () => {
    // The rest of the app still works (auth surface reachable).
    const status = await request(app.getHttpServer()).get('/api/auth/status');
    expect([200, 401]).toContain(status.status);

    // The mailer is still bound (MockMailer via MAILER_PORT) — nothing else
    // broke — and no mail was sent (nothing could have triggered it).
    const mailer = app.get<MockMailer>(MAILER_PORT);
    expect(mailer.getSent()).toHaveLength(0);

    // And the table, though migrated, has zero rows — the flow never ran.
    const prisma = app.get(PrismaService);
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM "OnboardingVerification"`;
    expect(rows[0].n).toBe(0);
  });
});
