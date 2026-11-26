import {
  Body,
  Controller,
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
import { ClinicsService } from './clinics.service.js';
import {
  CreateInvitationDto,
  UpdateClinicDto,
  UpdateMembershipDto,
} from './dto/clinic.dto.js';

@Controller('api/clinics')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ClinicsController {
  constructor(private readonly clinics: ClinicsService) {}

  @Get('current')
  getCurrent(@CurrentUser() session: SessionPayload) {
    return this.clinics.getCurrent(session);
  }

  @Patch('current')
  @Roles('OWNER', 'ADMIN')
  updateCurrent(
    @CurrentUser() session: SessionPayload,
    @Body() dto: UpdateClinicDto,
  ) {
    return this.clinics.updateCurrent(session, dto);
  }

  @Get('current/members')
  @Roles('OWNER', 'ADMIN')
  listMembers(@CurrentUser() session: SessionPayload) {
    return this.clinics.listMembers(session);
  }

  @Patch('current/members/:membershipId')
  @Roles('OWNER', 'ADMIN')
  updateMembership(
    @CurrentUser() session: SessionPayload,
    @Param('membershipId') membershipId: string,
    @Body() dto: UpdateMembershipDto,
  ) {
    return this.clinics.updateMembership(session, membershipId, dto);
  }

  @Get('current/audit-logs')
  @Roles('OWNER', 'ADMIN')
  listAuditLogs(
    @CurrentUser() session: SessionPayload,
    @Query('limit') limit?: string,
  ) {
    return this.clinics.listAuditLogs(session, limit ? Number(limit) : 50);
  }
}

@Controller('api/clinics/current')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class ClinicInvitationsController {
  constructor(private readonly clinics: ClinicsService) {}

  @Post('invitations')
  @Roles('OWNER', 'ADMIN')
  createInvitation(
    @CurrentUser() session: SessionPayload,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.clinics.createInvitation(session, dto);
  }
}

@Controller('api/invitations')
export class InvitationsController {
  constructor(private readonly clinics: ClinicsService) {}

  @Post('accept')
  @UseGuards(SessionGuard)
  accept(@CurrentUser() session: SessionPayload, @Body() body: { token: string }) {
    return this.clinics.acceptInvitation(session, body.token);
  }
}
