import { Module } from '@nestjs/common';
import { CommonModule } from '../../common/common.module.js';
import { RegistryService } from './registry.service.js';
import { UnifiedRegistryController } from './unified-registry.controller.js';
import { FicheService } from './fiche/fiche.service.js';
import { FicheController } from './fiche/fiche.controller.js';
import { ProfilingService } from './profiling/profiling.service.js';
import { ProfilingController } from './profiling/profiling.controller.js';
import { UnifiedReportsService } from './reports/unified-reports.service.js';
import { UnifiedReportsController } from './reports/unified-reports.controller.js';

/**
 * NABRA — Unified clinical workflow module (Phase 2.2-B/C).
 *
 * Imported into AppModule ONLY when UNIFIED_CLINICAL_WORKFLOW_ENABLED ===
 * 'true' (config/env.ts — fail closed, disabled by default), following the
 * repository's feature-flag pattern. In a default deployment the routes do
 * not exist at all: the unified workflow is not clinically active until the
 * deployment owner explicitly enables it (and, for profiling, until the
 * clinic's correspondences are clinically activated).
 *
 * The legacy 42-sign classification workflow is untouched by this module.
 */
@Module({
  imports: [CommonModule],
  controllers: [UnifiedRegistryController, FicheController, ProfilingController, UnifiedReportsController],
  providers: [RegistryService, FicheService, ProfilingService, UnifiedReportsService],
  exports: [RegistryService, FicheService, ProfilingService, UnifiedReportsService],
})
export class UnifiedClinicalModule {}
