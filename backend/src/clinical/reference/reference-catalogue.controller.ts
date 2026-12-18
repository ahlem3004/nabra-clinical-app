/**
 * NABRA — reference catalogue read-only HTTP surface (Phase 2.3 owner
 * testing).
 *
 * In Phase 2.2-A this module deliberately had NO controllers: the catalogue
 * was reference data not yet part of any active workflow. Phase 2.3 (owner
 * testing, no clinical authorization) requires the catalogue to be
 * INSPECTABLE: the owner must see the 65 signs, the 7 D01–D07 types, and the
 * 70 proposed correspondences WITH their validation/activation state —
 * clearly labeled pending, never presented as clinically validated.
 *
 * This surface is strictly READ-ONLY. There is still no endpoint anywhere in
 * the system that activates a correspondence (that act remains a gated
 * clinical validation, D-3, out of scope until the owner authorizes it).
 * Every row carries its ReferenceValidationStatus so the UI can label
 * pending content honestly.
 */
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../../common/decorators/current-user.decorator.js';
import { ReferenceCatalogueService } from './reference-catalogue.service.js';

@Controller('api/reference')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ReferenceCatalogueController {
  constructor(private readonly catalogue: ReferenceCatalogueService) {}

  /** All 65 sign definitions, with their pending/validated status. */
  @Get('signs')
  signs(@Query('category') category?: string) {
    return this.catalogue.getSignDefinitions(
      (category as never) || undefined,
    );
  }

  /** All 7 type definitions (D01–D07), with derivesFromCombinations. */
  @Get('types')
  types() {
    return this.catalogue.getTypeDefinitions();
  }

  /**
   * The 70 proposed correspondences with THIS clinic's validation/activation
   * state (rows without an activation were never reviewed by the clinic).
   */
  @Get('correspondences')
  correspondences(@CurrentUser() session: SessionPayload) {
    return this.catalogue.getCorrespondences({ clinicId: session.clinicId });
  }
}
