import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { ClinicalService } from './clinical.service.js';
import { UpdateComparisonDto, UpdateSeverityDto } from './dto/clinical.dto.js';

@Controller('api/assessments/:assessmentId')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ClinicalController {
  constructor(private readonly clinical: ClinicalService) {}

  @Get('comparison')
  getComparison(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.clinical.getComparison(session, assessmentId);
  }

  @Put('comparison')
  saveComparison(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: UpdateComparisonDto,
  ) {
    return this.clinical.saveComparison(session, assessmentId, dto);
  }

  @Get('severity')
  getSeverity(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.clinical.getSeverity(session, assessmentId);
  }

  @Put('severity')
  saveSeverity(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: UpdateSeverityDto,
  ) {
    return this.clinical.saveSeverity(session, assessmentId, dto);
  }
}
