import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { CommonModule } from './common/common.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { ClinicsModule } from './clinics/clinics.module.js';
import { PatientsModule } from './patients/patients.module.js';
import { AssessmentsModule } from './assessments/assessments.module.js';
import { FindingsModule } from './findings/findings.module.js';
import { ClinicalModule } from './clinical/clinical.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { TherapyModule } from './therapy/therapy.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { AudioModule } from './audio/audio.module.js';
import { TemplatesModule } from './templates/templates.module.js';
import { HealthModule } from './health/health.module.js';
import { MailModule } from './mail/mail.module.js';
import { OnboardingModule } from './onboarding/onboarding.module.js';
import { UnifiedClinicalModule } from './clinical/unified/unified.module.js';
import { readUnifiedClinicalWorkflowConfig } from './config/env.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';
import {
  hasObserveCredentials,
  readOnboardingVerificationConfig,
  readThrottleGlobalPerMin,
} from './config/env.js';
import {
  authAccountSkipIf,
  authAccountTracker,
  authIpSkipIf,
  AUTH_ACCOUNT_LIMIT,
  AUTH_ACCOUNT_TTL_MS,
  AUTH_IP_LOGIN_LIMIT,
  AUTH_IP_LOGIN_TTL_MS,
  THROTTLE_ERROR_MESSAGE,
} from './auth/throttle.helpers.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

// Telemetry is enabled ONLY when both Observe credentials are present. The
// module is omitted entirely otherwise: placeholder credentials are never
// used, and an unlinked app sends no telemetry (see AGENTS.md — link via
// `npx @nestjs/observe link`).
const observeImports = hasObserveCredentials()
  ? [
      ObserveModule.forRoot({
        appKey: process.env.OBSERVE_APP_KEY!.trim(),
        appSecret: process.env.OBSERVE_APP_SECRET!.trim(),
        serviceId: 'backend',
      }),
    ]
  : [];

// P2d: onboarding routes are REGISTERED ONLY when the feature flag is enabled
// with a valid delivery-adapter configuration (config/env.ts — fail closed,
// disabled by default). In a default deployment the /api/onboarding/* routes
// do not exist at all.
const onboardingImports = readOnboardingVerificationConfig() ? [OnboardingModule] : [];

// Phase 2.2-B: unified clinical workflow routes are REGISTERED ONLY when the
// feature flag is enabled (config/env.ts — fail closed, disabled by default).
// In a default deployment the /api/patients/:id/clinical-signs routes do not
// exist at all; enabling the flag never validates clinical content or
// activates correspondences (clinical gates stay enforced).
const unifiedClinicalImports = readUnifiedClinicalWorkflowConfig()
  ? [UnifiedClinicalModule]
  : [];

@Module({
  imports: [
    PrismaModule,
    CommonModule,
    AuthModule,
    UsersModule,
    ClinicsModule,
    PatientsModule,
    AssessmentsModule,
    FindingsModule,
    ClinicalModule,
    ReportsModule,
    TherapyModule,
    NotificationsModule,
    AudioModule,
    TemplatesModule,
    HealthModule,
    MailModule,
    ...onboardingImports,
    ...unifiedClinicalImports,
    ScheduleModule.forRoot(),
    // Rate limiting — three independent NAMED throttlers. Object form is
    // required for `errorMessage` to be honored. TTL values are milliseconds.
    ThrottlerModule.forRoot({
      throttlers: [
        {
          // Global abuse backstop on every route, tracker = normalized client
          // IP (guard default). Sized above a clinic sharing one public egress
          // IP (~10 staff at peak) — see THROTTLE_GLOBAL_PER_MIN.
          name: 'default',
          ttl: 60_000,
          limit: readThrottleGlobalPerMin(),
        },
        {
          // Auth endpoints only (login + bootstrap-owner), per client IP.
          // bootstrap-owner overrides limit/ttl via route metadata.
          name: 'auth-ip',
          ttl: AUTH_IP_LOGIN_TTL_MS,
          limit: AUTH_IP_LOGIN_LIMIT,
          skipIf: authIpSkipIf,
        },
        {
          // Login only, per (normalized IP + normalized email) pair — its own
          // tracker function, so it can never collide with the IP-only tier.
          name: 'auth-account',
          ttl: AUTH_ACCOUNT_TTL_MS,
          limit: AUTH_ACCOUNT_LIMIT,
          skipIf: authAccountSkipIf,
          getTracker: (req) => authAccountTracker(req),
        },
      ],
      errorMessage: THROTTLE_ERROR_MESSAGE,
    }),
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    // Registered only when both OBSERVE_APP_KEY and OBSERVE_APP_SECRET are
    // configured; never with placeholder credentials.
    ...observeImports,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Exactly ONE global rate-limit guard instance evaluates all three named
    // throttlers per request — no duplicate global guards.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
