import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { ReportsService } from './reports.service.js';
import { FinalizeReportDto } from './dto/report.dto.js';

@Controller('api/assessments/:assessmentId')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ReportDraftController {
  constructor(private readonly reports: ReportsService) {}

  @Post('reports/draft')
  createDraft(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.reports.createDraft(session, assessmentId);
  }
}

@Controller('api/reports')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get(':reportId')
  getReport(
    @CurrentUser() session: SessionPayload,
    @Param('reportId') reportId: string,
  ) {
    return this.reports.getReport(session, reportId);
  }

  @Post(':reportId/finalize')
  finalize(
    @CurrentUser() session: SessionPayload,
    @Param('reportId') reportId: string,
    @Body() dto: FinalizeReportDto,
  ) {
    return this.reports.finalize(session, reportId, dto);
  }
}
