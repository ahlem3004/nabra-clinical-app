import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { createObserveModule } from '@nestjs/observe';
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
import { AudioModule } from './audio/audio.module.js';
import { TemplatesModule } from './templates/templates.module.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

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
    AudioModule,
    TemplatesModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'backend',
    }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
