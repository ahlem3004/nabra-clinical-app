import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { FindingsService } from './findings.service.js';
import {
  CreateObservationDto,
  CreateSignDto,
  UpdateObservationDto,
  UpdateSignDto,
} from './dto/findings.dto.js';

@Controller('api/assessments/:assessmentId')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class FindingsController {
  constructor(private readonly findings: FindingsService) {}

  @Get('signs')
  listSigns(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.findings.listSigns(session, assessmentId);
  }

  @Post('signs')
  createSign(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: CreateSignDto,
  ) {
    return this.findings.createSign(session, assessmentId, dto);
  }

  @Patch('signs/:signId')
  updateSign(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('signId') signId: string,
    @Body() dto: UpdateSignDto,
  ) {
    return this.findings.updateSign(session, assessmentId, signId, dto);
  }

  @Delete('signs/:signId')
  deleteSign(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('signId') signId: string,
  ) {
    return this.findings.deleteSign(session, assessmentId, signId);
  }

  @Get('observations')
  listObservations(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.findings.listObservations(session, assessmentId);
  }

  @Post('observations')
  createObservation(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: CreateObservationDto,
  ) {
    return this.findings.createObservation(session, assessmentId, dto);
  }

  @Patch('observations/:observationId')
  updateObservation(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('observationId') observationId: string,
    @Body() dto: UpdateObservationDto,
  ) {
    return this.findings.updateObservation(session, assessmentId, observationId, dto);
  }

  @Delete('observations/:observationId')
  deleteObservation(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('observationId') observationId: string,
  ) {
    return this.findings.deleteObservation(session, assessmentId, observationId);
  }
}
