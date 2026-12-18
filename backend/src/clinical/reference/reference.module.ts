import { Module } from '@nestjs/common';
import { ReferenceCatalogueController } from './reference-catalogue.controller.js';
import { ReferenceCatalogueService } from './reference-catalogue.service.js';

/**
 * Phase 2.2-A — reference data layer for the future unified clinical system
 * (65 signs / D01–D07 / 70 proposed correspondences).
 *
 * Phase 2.2-A decision updated in Phase 2.3 (owner testing): the catalogue
 * gained a strictly READ-ONLY controller so the owner can inspect every
 * sign/type/correspondence with its pending status. There is still no write
 * endpoint, no activation endpoint, and no clinical workflow attached.
 */
@Module({
  controllers: [ReferenceCatalogueController],
  providers: [ReferenceCatalogueService],
  exports: [ReferenceCatalogueService],
})
export class ReferenceModule {}
