import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { ClinicRole, MembershipStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import {
  CreateInvitationDto,
  UpdateClinicDto,
  UpdateMembershipDto,
} from './dto/clinic.dto.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class ClinicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getCurrent(session: SessionPayload) {
    const clinic = await this.prisma.clinic.findUnique({
      where: { id: session.clinicId },
      include: { setting: true },
    });
    if (!clinic) throw new NotFoundException('Clinic not found');
    const membership = await this.prisma.clinicMembership.findUnique({
      where: { id_clinicId: { id: session.membershipId, clinicId: session.clinicId } },
    });
    return { clinic, settings: clinic.setting?.settings ?? {}, membership };
  }

  async updateCurrent(session: SessionPayload, dto: UpdateClinicDto) {
    const data: Record<string, string> = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.phone !== undefined) data.phone = dto.phone;

    const clinic = await this.prisma.clinic.update({
      where: { id: session.clinicId },
      data,
      include: { setting: true },
    });
    await this.audit.recordFor(
      session,
      'CLINIC_UPDATE',
      'Clinic',
      clinic.id,
      { fields: Object.keys(data) },
    );
    return { clinic, settings: clinic.setting?.settings ?? {} };
  }

  async listMembers(session: SessionPayload) {
    return this.prisma.clinicMembership.findMany({
      where: { clinicId: session.clinicId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createInvitation(session: SessionPayload, dto: CreateInvitationDto) {
    const email = dto.email.trim().toLowerCase();

    const existing = await this.prisma.clinicMembership.findFirst({
      where: { clinicId: session.clinicId, user: { email } },
    });
    if (existing) {
      throw new ConflictException('A member with this email already exists');
    }

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    const invitation = await this.prisma.invitation.create({
      data: {
        clinicId: session.clinicId,
        invitedByMembershipId: session.membershipId,
        email,
        role: dto.role,
        tokenHash,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    });

    await this.audit.recordFor(
      session,
      'INVITATION_CREATE',
      'Invitation',
      invitation.id,
      { email, role: dto.role },
    );

    return { invitation, token: rawToken };
  }

  async acceptInvitation(session: SessionPayload, rawToken: string) {
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash },
    });
    if (!invitation) throw new BadRequestException('Invalid invitation token');
    if (invitation.status !== 'PENDING')
      throw new ConflictException('Invitation is no longer pending');
    if (invitation.expiresAt.getTime() <= Date.now())
      throw new BadRequestException('Invitation has expired');

    const user = await this.prisma.user.findUnique({
      where: { email: invitation.email },
    });
    if (!user) throw new BadRequestException('No user account for this email');

    const membership = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.clinicMembership.findUnique({
        where: {
          clinicId_userId: { clinicId: invitation.clinicId, userId: user.id },
        },
      });
      const created = existing
        ? await tx.clinicMembership.update({
            where: { id: existing.id },
            data: { role: invitation.role, status: 'ACTIVE' },
          })
        : await tx.clinicMembership.create({
            data: {
              clinicId: invitation.clinicId,
              userId: user.id,
              role: invitation.role,
              status: 'ACTIVE',
            },
          });

      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      });
      return created;
    });

    await this.audit.record({
      clinicId: invitation.clinicId,
      actorUserId: user.id,
      actorMembershipId: membership.id,
      action: 'INVITATION_ACCEPT',
      resourceType: 'Invitation',
      resourceId: invitation.id,
      metadata: { role: invitation.role },
    });

    return { membership };
  }

  async updateMembership(
    session: SessionPayload,
    membershipId: string,
    dto: UpdateMembershipDto,
  ) {
    const target = await this.prisma.clinicMembership.findUnique({
      where: { id_clinicId: { id: membershipId, clinicId: session.clinicId } },
    });
    if (!target) throw new NotFoundException('Membership not found');

    const data: Record<string, ClinicRole | MembershipStatus> = {};
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.status !== undefined) data.status = dto.status;

    // Guard: do not remove the last active OWNER of the clinic.
    const demotingLastOwner =
      target.role === 'OWNER' &&
      target.status === 'ACTIVE' &&
      ((dto.role !== undefined && dto.role !== 'OWNER') ||
        (dto.status !== undefined && dto.status !== 'ACTIVE'));
    if (demotingLastOwner) {
      const ownerCount = await this.prisma.clinicMembership.count({
        where: {
          clinicId: session.clinicId,
          role: 'OWNER',
          status: 'ACTIVE',
        },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException(
          'Cannot demote or suspend the last active owner',
        );
      }
    }

    const membership = await this.prisma.clinicMembership.update({
      where: { id: target.id },
      data,
    });
    await this.audit.recordFor(
      session,
      'MEMBERSHIP_UPDATE',
      'ClinicMembership',
      membership.id,
      data as Record<string, unknown>,
    );
    return membership;
  }

  async listAuditLogs(session: SessionPayload, limit = 50) {
    return this.prisma.auditLog.findMany({
      where: { clinicId: session.clinicId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }
}
