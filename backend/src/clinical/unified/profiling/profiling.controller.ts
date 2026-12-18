/**
 * NABRA — profiling controller (Phase 2.2-D).
 *
 * Routes (registered ONLY when UNIFIED_CLINICAL_WORKFLOW_ENABLED === 'true'
 * — the shared fail-closed flag of the unified clinical module):
 *   POST /api/patients/:patientId/profiling/run           ORTHOPHONIST only
 *   GET  /api/patients/:patientId/profiling               patient-access read
 *   GET  /api/patients/:patientId/profiling/:resultId     patient-access read
 *   POST /api/patients/:patientId/profiling/:resultId/decision  ORTHOPHONIST
 *
 * The engine inputs are COLLECTED SERVER-SIDE from the registry (confirmed-
 * PRESENT current evidence) and the clinic's activated correspondences; the
 * output is persisted as an immutable PROPOSAL. A proposal is decision
 * support only — never a diagnosis; the orthophoniste's separate, single,
 * final decision is the only clinical conclusion.
 */
import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../../common/guards/clinic-role.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../../../common/decorators/current-user.decorator.js';
import { RegistryService } from '../registry.service.js';
import { ProfilingService } from './profiling.service.js';
import { ProfilingDecisionDto } from './profiling.dto.js';

@Controller('api/patients/:patientId/profiling')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ProfilingController {
  constructor(
    private readonly registry: RegistryService,
    private readonly profiling: ProfilingService,
  ) {}

  @Post('run')
  @Roles('ORTHOPHONIST')
  async run(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
  ) {
    // Inputs are collected from the clinic's own data server-side; the
    // request body carries no engine input at all (nothing can be injected
    // or fabricated by the client).
    const evidence = await this.registry.collectProfilingEvidence(session, patientId);
    const activatedTypes = await this.registry.collectActivatedTypes(session);
    return this.profiling.computeAndPersist({ session, patientId, evidence, activatedTypes });
  }

  @Get()
  list(@CurrentUser() session: SessionPayload, @Param('patientId') patientId: string) {
    return this.profiling.listResults(session, patientId);
  }

  @Get(':resultId')
  get(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Param('resultId') resultId: string,
  ) {
    void patientId;
    return this.profiling.getResult(session, resultId);
  }

  @Post(':resultId/decision')
  @Roles('ORTHOPHONIST')
  decide(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Param('resultId') resultId: string,
    @Body() dto: ProfilingDecisionDto,
  ) {
    void patientId;
    return this.profiling.decide(
      session,
      resultId,
      dto.decision,
      dto.decidedTypeCode ?? null,
      dto.comment ?? null,
    );
  }
}
