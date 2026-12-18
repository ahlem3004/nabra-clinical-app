import { Module } from '@nestjs/common';
import { ReferenceCatalogueService } from './reference-catalogue.service.js';

/**
 * Phase 2.2-A — reference data layer for the future unified clinical system
 * (65 signs / D01–D07 / 70 proposed correspondences).
 *
 * Deliberately NO controllers: the catalogue is reference data only and is
 * not part of any active clinical workflow yet. No HTTP surface, no UI, no
 * legacy (42-sign) workflow interaction in this phase.
 */
@Module({
  providers: [ReferenceCatalogueService],
  exports: [ReferenceCatalogueService],
})
export class ReferenceModule {}
