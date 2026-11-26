import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { PatientsService } from './patients.service.js';
import {
  CreateAssignmentDto,
  CreateContactDto,
  CreateConsentDto,
  CreatePatientDto,
  UpdatePatientDto,
  WithdrawConsentDto,
} from './dto/patient.dto.js';

@Controller('api/patients')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  list(
    @CurrentUser() session: SessionPayload,
    @Query('query') query?: string,
    @Query('status') status?: string,
  ) {
    return this.patients.list(session, query, status);
  }

  @Post()
  create(@CurrentUser() session: SessionPayload, @Body() dto: CreatePatientDto) {
    return this.patients.create(session, dto);
  }

  @Get(':patientId')
  get(@CurrentUser() session: SessionPayload, @Param('patientId') patientId: string) {
    return this.patients.get(session, patientId);
  }

  @Patch(':patientId')
  update(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patients.update(session, patientId, dto);
  }

  @Post(':patientId/contacts')
  addContact(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: CreateContactDto,
  ) {
    return this.patients.addContact(session, patientId, dto);
  }

  @Post(':patientId/assignments')
  assign(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: CreateAssignmentDto,
  ) {
    return this.patients.assign(session, patientId, dto);
  }

  @Delete(':patientId/assignments/:assignmentId')
  @Roles('OWNER', 'ADMIN')
  endAssignment(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Param('assignmentId') assignmentId: string,
  ) {
    return this.patients.endAssignment(session, patientId, assignmentId);
  }

  @Get(':patientId/consents')
  listConsents(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
  ) {
    return this.patients.listConsents(session, patientId);
  }

  @Post(':patientId/consents')
  grantConsent(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: CreateConsentDto,
  ) {
    return this.patients.grantConsent(session, patientId, dto);
  }

  @Post(':patientId/consents/:consentId/withdraw')
  withdrawConsent(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Param('consentId') consentId: string,
    @Body() dto: WithdrawConsentDto,
  ) {
    return this.patients.withdrawConsent(
      session,
      patientId,
      consentId,
      dto.reason,
    );
  }

  @Get(':patientId/history')
  history(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
  ) {
    return this.patients.history(session, patientId);
  }
}
