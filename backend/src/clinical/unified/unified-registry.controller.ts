/**
 * NABRA — Unified clinical workflow controller (Phase 2.2-B).
 *
 * Registered ONLY when UNIFIED_CLINICAL_WORKFLOW_ENABLED === 'true'
 * (config/env.ts, fail closed) — in a default deployment these routes do not
 * exist at all, so the new workflow is inaccessible for clinical use until
 * explicitly enabled by the deployment owner (Phase 2.2-B authorization:
 * build the workflow; keep it gated until validation/activation gates are
 * satisfied and the cutover is authorized).
 *
 * Role model (conservative default pending D-8 final sign-off):
 *   - Registry writes (observe / correct) and confirmations: ORTHOPHONIST
 *     only — confirmations and documentation of clinical findings are
 *     clinical acts; no clinical privilege is inferred from technical roles.
 *   - Reads: any authenticated clinic member WITH patient access
 *     (assignment-based for clinical roles; clinicwide for OWNER/ADMIN).
 *     OWNER/ADMIN have administrative read access, never clinical approval
 *     rights.
 *   - Clinic isolation + patient assignment enforced in the service via
 *     patientAccessWhere on every operation.
 */
import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../common/guards/clinic-role.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../../common/decorators/current-user.decorator.js';
import { RegistryService } from './registry.service.js';
import { ConfirmSignDto, CorrectSignDto, ObserveSignDto } from './registry.dto.js';

@Controller('api/patients/:patientId/clinical-signs')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class UnifiedRegistryController {
  constructor(private readonly registry: RegistryService) {}

  @Get()
  getRegistry(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
  ) {
    return this.registry.getRegistry(session, patientId);
  }

  @Get(':signCode/timeline')
  getTimeline(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Param('signCode') signCode: string,
  ) {
    return this.registry.getTimeline(session, patientId, signCode);
  }

  @Post('observations')
  @Roles('ORTHOPHONIST')
  observe(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: ObserveSignDto,
  ) {
    return this.registry.observe(session, patientId, dto);
  }

  @Post('corrections')
  @Roles('ORTHOPHONIST')
  correct(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: CorrectSignDto,
  ) {
    return this.registry.correct(session, patientId, dto);
  }

  @Post('confirmations')
  @Roles('ORTHOPHONIST')
  confirm(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: ConfirmSignDto,
  ) {
    return this.registry.confirm(session, patientId, dto.confirmsEventId);
  }
}
