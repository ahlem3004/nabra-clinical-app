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
import { AuthenticatedUserGuard } from '../common/guards/authenticated-user.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { ClinicsService } from './clinics.service.js';
import {
  CreateInvitationDto,
  UpdateClinicDto,
  UpdateMembershipDto,
} from './dto/clinic.dto.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { ListInvitationsDto } from './dto/list-invitations.dto.js';
import { TransferOwnershipDto } from './dto/transfer-ownership.dto.js';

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

  /** P2c: clinic-scoped invitation listing (OWNER/ADMIN). Responses never
   *  include tokenHash or token material; expired PENDING rows are presented
   *  as EXPIRED (computed). */
  @Get('invitations')
  @Roles('OWNER', 'ADMIN')
  listInvitations(
    @CurrentUser() session: SessionPayload,
    @Query() query: ListInvitationsDto,
  ) {
    return this.clinics.listInvitations(session, query);
  }

  /** P2c: revoke a PENDING invitation (OWNER/ADMIN, role-hierarchy gated by
   *  the invited role). 404 for other-clinic ids; 409 if no longer pending
   *  (including a concurrent acceptance); audit is atomic with the update. */
  @Post('invitations/:invitationId/revoke')
  @Roles('OWNER', 'ADMIN')
  revokeInvitation(
    @CurrentUser() session: SessionPayload,
    @Param('invitationId') invitationId: string,
  ) {
    return this.clinics.revokeInvitation(session, invitationId);
  }

  /**
   * Dedicated ownership-transfer endpoint: OWNER only. Ordinary membership
   * PATCHes and invitation endpoints can never grant OWNER (enforced again
   * in the service); this transaction is the single path to OWNER.
   */
  @Post('ownership/transfer')
  @Roles('OWNER')
  transferOwnership(
    @CurrentUser() session: SessionPayload,
    @Body() dto: TransferOwnershipDto,
  ) {
    return this.clinics.transferOwnership(session, dto.targetMembershipId);
  }
}

@Controller('api/invitations')
export class InvitationsController {
  constructor(private readonly clinics: ClinicsService) {}

  // P2b: authentication-only — the invitation defines the clinic, so no
  // pre-existing clinic context is required to accept.
  @Post('accept')
  @UseGuards(AuthenticatedUserGuard)
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AcceptInvitationDto,
  ) {
    return this.clinics.acceptInvitation(user, dto.token);
  }
}
