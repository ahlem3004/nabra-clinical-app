import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../common/guards/clinic-role.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../../common/decorators/current-user.decorator.js';
import { ClassificationService } from './classification.service.js';
import {
  ReopenClassificationDto,
  RecordDecisionDto,
  SaveFindingsDto,
} from './dto/classification.dto.js';

/**
 * Dysarthria classification (Phase 2) — decision support with the
 * orthophoniste as final authority. Clinic scoping and assessment
 * access/write rules are enforced in the service via the shared
 * access helpers, exactly like the other clinical endpoints.
 */
@Controller('api/assessments/:assessmentId/dysarthria-classification')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ClassificationController {
  constructor(private readonly classification: ClassificationService) {}

  @Get()
  getState(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.classification.getState(session, assessmentId);
  }

  @Put('findings')
  @Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')
  saveFindings(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: SaveFindingsDto,
  ) {
    return this.classification.saveFindings(session, assessmentId, dto);
  }

  @Post('analyze')
  @Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')
  analyze(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.classification.analyze(session, assessmentId);
  }

  @Post('decision')
  @Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')
  recordDecision(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: RecordDecisionDto,
  ) {
    return this.classification.recordDecision(session, assessmentId, dto);
  }

  @Post('reopen')
  @Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')
  reopen(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: ReopenClassificationDto,
  ) {
    return this.classification.reopen(session, assessmentId, dto);
  }
}
