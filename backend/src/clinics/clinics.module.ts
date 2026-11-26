import { Module } from '@nestjs/common';
import {
  ClinicsController,
  ClinicInvitationsController,
  InvitationsController,
} from './clinics.controller.js';
import { ClinicsService } from './clinics.service.js';

@Module({
  controllers: [
    ClinicsController,
    ClinicInvitationsController,
    InvitationsController,
  ],
  providers: [ClinicsService],
  exports: [ClinicsService],
})
export class ClinicsModule {}
