/**
 * P2d — onboarding routes. Registered ONLY when the feature flag is enabled
 * with a valid delivery-adapter configuration (see config/env.ts — fail
 * closed; disabled by default). Both routes are unauthenticated by design
 * (the invitee has no account yet) and are covered by the `auth-ip` rate
 * limit family (throttle.helpers) + the in-code ≤3-issuances/hour cap.
 *
 * Neither route ever returns token material, hashes, or account-existence
 * information (§7 privacy contract).
 */
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { OnboardingService } from './onboarding.service.js';
import { CompleteOnboardingDto, StartOnboardingDto } from './dto/onboarding.dto.js';
import { ONBOARDING_START_GENERIC_RESPONSE } from './onboarding-verification.js';

@Controller('api/onboarding')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  /** Issue / re-issue the verification challenge. Always 202 with ONE
   *  generic body regardless of outcome. */
  @Post('start')
  @HttpCode(HttpStatus.ACCEPTED)
  async start(@Body() dto: StartOnboardingDto) {
    await this.onboarding.start(dto.invitationToken);
    return ONBOARDING_START_GENERIC_RESPONSE;
  }

  /** Complete onboarding: consume verification + invitation, create the
   *  user + membership, write both audits — one atomic transaction. */
  @Post('complete')
  complete(@Body() dto: CompleteOnboardingDto) {
    return this.onboarding.complete(dto);
  }
}
