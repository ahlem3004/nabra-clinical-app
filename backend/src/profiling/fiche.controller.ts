import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { FicheService } from './fiche.service.js';
import { CreateFicheDto, SaveStageDto } from './dto/fiche.dto.js';

/**
 * The ORIGINAL 12-stage orthophonie fiche API (independent from the existing
 * 8-domain assessment module; nothing existing is modified). Draft saving,
 * resumption, completion and retrieval per spec Phase 11.
 */
@Controller('api/fiche')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class FicheController {
  constructor(private readonly fiche: FicheService) {}

  @Get('content')
  getContent() {
    return this.fiche.getContent();
  }

  @Post('evaluations')
  create(@CurrentUser() session: SessionPayload, @Body() dto: CreateFicheDto) {
    return this.fiche.create(session, dto);
  }

  @Get('evaluations')
  list(@CurrentUser() session: SessionPayload, @Query('patientId') patientId: string) {
    return this.fiche.list(session, patientId);
  }

  @Get('evaluations/:ficheId')
  get(@CurrentUser() session: SessionPayload, @Param('ficheId') ficheId: string) {
    return this.fiche.get(session, ficheId);
  }

  @Put('evaluations/:ficheId/stages/:stageNo')
  saveStage(
    @CurrentUser() session: SessionPayload,
    @Param('ficheId') ficheId: string,
    @Param('stageNo') stageNo: string,
    @Body() dto: SaveStageDto,
  ) {
    const no = Number(stageNo);
    if (!Number.isInteger(no) || no < 1 || no > 12) {
      return Promise.reject(new Error('stageNo must be an integer between 1 and 12'));
    }
    return this.fiche.saveStage(session, ficheId, no, dto);
  }

  @Post('evaluations/:ficheId/complete')
  complete(@CurrentUser() session: SessionPayload, @Param('ficheId') ficheId: string) {
    return this.fiche.complete(session, ficheId);
  }
}
