/**
 * NABRA — 12-stage fiche controller (Phase 2.2-C).
 *
 * Assessment-scoped routes (registered ONLY when
 * UNIFIED_CLINICAL_WORKFLOW_ENABLED === 'true' — the shared fail-closed flag
 * of the unified clinical module). No standalone fiche lifecycle exists: the
 * fiche lives strictly inside the assessment lifecycle.
 *
 * Roles (conservative default pending D-8): writes (drafts, completion,
 * termination, reopening) are ORTHOPHONIST-only — the fiche is a clinical
 * examination record; reads follow assessment access (assignment-based for
 * clinical roles, clinicwide for OWNER/ADMIN, who get administrative read
 * access but never clinical approval rights).
 */
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../../common/guards/clinic-role.guard.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../../../common/decorators/current-user.decorator.js';
import { IsObject } from 'class-validator';
import { FicheService } from './fiche.service.js';

export class SaveStageDraftDto {
  @IsObject()
  responses!: Record<string, unknown>;
}

@Controller('api/assessments/:assessmentId/fiche')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class FicheController {
  constructor(private readonly fiche: FicheService) {}

  /** Fiche content structure (12 stages, verbatim, pending items flagged). */
  @Get('content')
  getContent() {
    return this.fiche.getFicheContent();
  }

  /** The assessment's fiche (lazily created on first access). */
  @Get()
  getFiche(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.fiche.getFiche(session, assessmentId);
  }

  @Put('stages/:stageNo')
  @Roles('ORTHOPHONIST')
  saveStage(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('stageNo', ParseIntPipe) stageNo: number,
    @Body() dto: SaveStageDraftDto,
  ) {
    return this.fiche.saveStageDraft(session, assessmentId, stageNo, dto.responses);
  }

  @Post('stages/:stageNo/complete')
  @Roles('ORTHOPHONIST')
  completeStage(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('stageNo', ParseIntPipe) stageNo: number,
  ) {
    return this.fiche.markStageCompleted(session, assessmentId, stageNo);
  }

  @Post('terminate')
  @Roles('ORTHOPHONIST')
  terminate(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.fiche.terminate(session, assessmentId);
  }

  @Post('reopen')
  @Roles('ORTHOPHONIST')
  reopen(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.fiche.reopen(session, assessmentId);
  }
}
