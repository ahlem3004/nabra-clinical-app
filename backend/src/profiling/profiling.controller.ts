import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { ProfilingService } from './profiling.service.js';
import {
  AnalyzeDto,
  DecideResultDto,
  SigneDecisionDto,
  UpsertPatientSigneDto,
} from './dto/profiling.dto.js';

/**
 * V2 clinical profiling API (Cahier des charges V2.0):
 *  - unified signs dictionary (selection interface NEVER exposes types here);
 *  - correspondence activation workflow (responsible orthophoniste);
 *  - patient sign registry with dedup, multi-source preservation and the
 *    four mandatory clinical statuses;
 *  - profiling engine invocation + persisted proposals + human validation.
 *
 * Multi-clinic isolation is enforced in the service queries, never only in
 * the frontend; clinical writes are restricted to ORTHOPHONIST / OWNER.
 */
@Controller('api/clinical')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ProfilingController {
  constructor(private readonly profiling: ProfilingService) {}

  @Get('dictionary')
  getDictionary(@CurrentUser() session: SessionPayload) {
    return this.profiling.getDictionary(session);
  }

  @Get('correspondences')
  getCorrespondences(@CurrentUser() session: SessionPayload) {
    return this.profiling.getCorrespondences(session);
  }

  @Roles('OWNER', 'ORTHOPHONIST')
  @Post('correspondences/:id/decision')
  decideCorrespondence(
    @CurrentUser() session: SessionPayload,
    @Param('id') id: string,
    @Body() dto: SigneDecisionDto,
  ) {
    return this.profiling.decideCorrespondence(session, id, dto);
  }

  @Get('patients/:patientId/signes')
  listPatientSignes(@CurrentUser() session: SessionPayload, @Param('patientId') patientId: string) {
    return this.profiling.listPatientSignes(session, patientId);
  }

  @Roles('OWNER', 'ORTHOPHONIST')
  @Put('patients/:patientId/signes')
  upsertPatientSigne(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: UpsertPatientSigneDto,
  ) {
    return this.profiling.upsertPatientSigne(session, patientId, dto);
  }

  @Roles('OWNER', 'ORTHOPHONIST')
  @Post('patients/:patientId/signes/:signId/confirm')
  confirmPatientSigne(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Param('signId') signId: string,
    @Body() dto: { commentaire?: string },
  ) {
    return this.profiling.confirmPatientSigne(session, patientId, signId, dto.commentaire);
  }

  @Roles('OWNER', 'ORTHOPHONIST')
  @Post('patients/:patientId/profiling/analyze')
  analyze(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: AnalyzeDto,
  ) {
    return this.profiling.analyze(session, patientId, dto.ficheEvaluationId);
  }

  @Get('patients/:patientId/profiling/results')
  listResults(@CurrentUser() session: SessionPayload, @Param('patientId') patientId: string) {
    return this.profiling.listResults(session, patientId);
  }

  @Get('profiling/results/:resultId')
  getResult(@CurrentUser() session: SessionPayload, @Param('resultId') resultId: string) {
    return this.profiling.getResult(session, resultId);
  }

  @Roles('OWNER', 'ORTHOPHONIST')
  @Post('profiling/results/:resultId/decision')
  decideResult(
    @CurrentUser() session: SessionPayload,
    @Param('resultId') resultId: string,
    @Body() dto: DecideResultDto,
  ) {
    return this.profiling.decideResult(session, resultId, dto);
  }
}
