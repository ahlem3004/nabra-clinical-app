/**
 * P2d — onboarding module. Imported into AppModule ONLY when the feature
 * flag is enabled with a valid delivery-adapter configuration, so the routes
 * do not exist at all in a default (disabled) deployment — the feature cannot
 * become active without explicit configuration (config/env.ts, fail closed).
 */
import { Module } from '@nestjs/common';
import { CommonModule } from '../common/common.module.js';
import { OnboardingController } from './onboarding.controller.js';
import { OnboardingService } from './onboarding.service.js';

@Module({
  imports: [CommonModule],
  controllers: [OnboardingController],
  providers: [OnboardingService],
})
export class OnboardingModule {}
