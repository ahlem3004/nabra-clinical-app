/**
 * NABRA — unified reports controller (Phase 2.2-E).
 *
 * Routes (registered ONLY when UNIFIED_CLINICAL_WORKFLOW_ENABLED === 'true'
 * — the shared fail-closed flag of the unified clinical module):
 *   POST /api/assessments/:assessmentId/reports/unified-draft  ORTHOPHONIST
 *   GET  /api/patients/:patientId/reports/history              patient-access
 *
 * Draft creation is a clinical act (assembling the clinical record) —
 * ORTHOPHONIST-only, consistent with the other unified clinical writes.
 * Finalization reuses the shared report finalize contract
 * (POST /api/reports/:reportId/finalize — clinician conclusion required,
 * frozen forever); historical legacy reports stay readable via the same
 * GET /api/reports/:reportId endpoint, verbatim, never reinterpreted.
 */
import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../../common/guards/clinic-role.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../../../common/decorators/current-user.decorator.js';
import { UnifiedReportsService } from './unified-reports.service.js';

@Controller('api')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class UnifiedReportsController {
  constructor(private readonly unifiedReports: UnifiedReportsService) {}

  @Post('assessments/:assessmentId/reports/unified-draft')
  @Roles('ORTHOPHONIST')
  createDraft(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.unifiedReports.createUnifiedDraft(session, assessmentId);
  }

  @Get('patients/:patientId/reports/history')
  history(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
  ) {
    return this.unifiedReports.getHistory(session, patientId);
  }
}
