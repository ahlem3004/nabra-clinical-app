import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { ClinicRole, InvitationStatus, MembershipStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import {
  CreateInvitationDto,
  UpdateClinicDto,
  UpdateMembershipDto,
} from './dto/clinic.dto.js';
import { ListInvitationsDto } from './dto/list-invitations.dto.js';
import { canGrantRole, canManageMembership } from './role-rank.js';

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

    // Role hierarchy: OWNER may invite ADMIN/ORTHOPHONIST/ASSISTANT; ADMIN may
    // invite ORTHOPHONIST/ASSISTANT only. OWNER is never grantable here —
    // ownership moves exclusively through the ownership-transfer endpoint.
    if (!canGrantRole(session.role, dto.role)) {
      throw new ForbiddenException('You cannot grant this role');
    }

    // Existing members (ACTIVE or SUSPENDED) are managed via membership
    // endpoints; a suspended membership may only be reactivated by an
    // explicit administrator action — never through an invitation.
    const existing = await this.prisma.clinicMembership.findFirst({
      where: { clinicId: session.clinicId, user: { email } },
    });
    if (existing) {
      throw new ConflictException('A member with this email already exists');
    }

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    const invitation = await this.prisma.$transaction(async (tx) => {
      // Transaction-level advisory lock keyed on (clinic, normalized email):
      // concurrent creations for the same pair serialize on this lock and the
      // loser re-checks after the winner commits. The pre-check above is only
      // a friendly fast path — THIS lock is the concurrency guarantee.
      // The ::text cast is REQUIRED with the @prisma/adapter-pg driver
      // adapter, which cannot deserialize the void result column of
      // pg_advisory_xact_lock (P2010 UnsupportedNativeDataType{type:'void'});
      // verified on PostgreSQL 17.4 that the cast returns a supported string
      // column and the lock itself is unchanged (same function, same key,
      // transaction scope proven via pg_try_advisory_xact_lock).
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`nabra:invitation:${session.clinicId}:${email}`}))::text AS locked`;

      const pending = await tx.invitation.findFirst({
        where: { clinicId: session.clinicId, email, status: 'PENDING' },
      });
      if (pending) {
        throw new ConflictException(
          'A pending invitation for this email already exists',
        );
      }

      const created = await tx.invitation.create({
        data: {
          clinicId: session.clinicId,
          invitedByMembershipId: session.membershipId,
          email,
          role: dto.role,
          tokenHash,
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        },
      });

      // Audit INSIDE the transaction: the invitation and its audit record
      // commit or roll back together. Metadata carries the normalized email
      // and role only — never the raw token or its hash.
      await this.audit.recordFor(
        session,
        'INVITATION_CREATE',
        'Invitation',
        created.id,
        { email, role: dto.role },
        tx,
      );

      return created;
    });

    return { invitation, token: rawToken };
  }

  /**
   * P2c: clinic-scoped invitation listing (OWNER/ADMIN only — enforced by the
   * route's ClinicRoleGuard). NEVER returns tokenHash or token material.
   * Expiry is presented COMPUTED (a PENDING row past its expiresAt reads as
   * EXPIRED) without mutating rows during reads; acceptance independently
   * rejects expired invitations (400), so a stale row can never be consumed
   * regardless of presentation. Filter + offset/limit pagination are bounded.
   */
  async listInvitations(session: SessionPayload, query: ListInvitationsDto) {
    const limit = query.limit ?? 20;
    const offset = query.offset ?? 0;
    const where: { clinicId: string; status?: InvitationStatus } = {
      clinicId: session.clinicId,
    };
    if (query.status) where.status = query.status;

    const [rows, total] = await Promise.all([
      this.prisma.invitation.findMany({
        where,
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          expiresAt: true,
          acceptedAt: true,
          invitedByMembershipId: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.invitation.count({ where }),
    ]);

    const now = Date.now();
    return {
      total,
      limit,
      offset,
      invitations: rows.map((row) => ({
        ...row,
        status:
          row.status === 'PENDING' && row.expiresAt.getTime() <= now
            ? InvitationStatus.EXPIRED
            : row.status,
      })),
    };
  }

  /**
   * P2c: revoke a PENDING invitation (OWNER/ADMIN). The invitation's ROLE
   * determines authorization, mirroring creation: an actor may only revoke
   * invitations for roles it could itself grant (canGrantRole), so an ADMIN
   * can never revoke an OWNER-created invitation for a role above its grant
   * authority — and OWNER invitations are unrevokable here by design.
   *
   * Cross-clinic targets are indistinguishable from unknown ids (404).
   * The conditional updateMany requires status PENDING at commit time, so a
   * concurrently accepted invitation cannot be revoked afterwards (loser
   * gets 409 and no audit). The INVITATION_REVOKE audit is written inside
   * the same transaction (atomic pairing); metadata carries email + role
   * only — never token material.
   */
  async revokeInvitation(session: SessionPayload, invitationId: string) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
    });
    if (!invitation || invitation.clinicId !== session.clinicId) {
      throw new NotFoundException('Invitation not found');
    }
    if (!canGrantRole(session.role, invitation.role)) {
      throw new ForbiddenException('You cannot revoke this invitation');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.invitation.updateMany({
        where: { id: invitation.id, clinicId: session.clinicId, status: 'PENDING' },
        data: { status: 'REVOKED' },
      });
      if (updated.count === 0) {
        throw new ConflictException('Invitation is no longer pending');
      }

      await this.audit.recordFor(
        session,
        'INVITATION_REVOKE',
        'Invitation',
        invitation.id,
        { email: invitation.email, role: invitation.role },
        tx,
      );

      return {
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          status: 'REVOKED' as const,
          expiresAt: invitation.expiresAt,
          acceptedAt: invitation.acceptedAt,
          invitedByMembershipId: invitation.invitedByMembershipId,
          createdAt: invitation.createdAt,
        },
      };
    });
  }

  /** P2b: authentication-only route — the invitation itself defines the
   *  clinic, so acceptance requires no pre-existing clinic context. Only
   *  the authenticated user id is used (the invited email must match the
   *  account, and the new membership is created for that user). */
  async acceptInvitation(session: { userId: string }, rawToken: string) {
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash },
    });
    if (!invitation) throw new BadRequestException('Invalid invitation token');
    if (invitation.status !== 'PENDING')
      throw new ConflictException('Invitation is no longer pending');
    if (invitation.expiresAt.getTime() <= Date.now())
      throw new BadRequestException('Invitation has expired');

    // The invitation can only be accepted by the account that owns the
    // invited email: possession of a token alone grants nothing.
    const user = await this.prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, email: true },
    });
    if (
      !user ||
      user.email.trim().toLowerCase() !== invitation.email.trim().toLowerCase()
    ) {
      throw new ForbiddenException(
        'Invitation was issued for a different account',
      );
    }

    // Acceptance never modifies an existing membership: ACTIVE members keep
    // their role; SUSPENDED members are reactivated only by an explicit
    // administrator action (never through invitation acceptance).
    const existingMembership = await this.prisma.clinicMembership.findUnique({
      where: {
        clinicId_userId: { clinicId: invitation.clinicId, userId: user.id },
      },
    });
    if (existingMembership?.status === 'ACTIVE') {
      throw new ConflictException('Already an active member of this clinic');
    }
    if (existingMembership?.status === MembershipStatus.SUSPENDED) {
      throw new ConflictException(
        'Membership is suspended; ask a clinic administrator to reactivate it',
      );
    }

    const now = new Date();
    const membership = await this.prisma.$transaction(async (tx) => {
      // Atomic single-use consumption: the conditional update requires the
      // invitation to be PENDING and unexpired at commit time, so concurrent
      // acceptances cannot both succeed.
      const consumed = await tx.invitation.updateMany({
        where: { id: invitation.id, status: 'PENDING', expiresAt: { gt: now } },
        data: { status: 'ACCEPTED', acceptedAt: now },
      });
      if (consumed.count === 0) {
        throw new ConflictException('Invitation is no longer pending');
      }

      const created = await tx.clinicMembership.create({
        data: {
          clinicId: invitation.clinicId,
          userId: user.id,
          role: invitation.role,
          status: 'ACTIVE',
        },
      });

      // Audit INSIDE the transaction: consumption, membership creation, and
      // the audit record commit or roll back together. Metadata carries the
      // granted role only — never the token or its hash.
      await this.audit.record({
        tx,
        clinicId: invitation.clinicId,
        actorUserId: user.id,
        actorMembershipId: created.id,
        action: 'INVITATION_ACCEPT',
        resourceType: 'Invitation',
        resourceId: invitation.id,
        metadata: { role: invitation.role },
      });

      return created;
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

    // Reject a completely empty update: a no-op PATCH must never write
    // nothing and still record a meaningless MEMBERSHIP_UPDATE audit event.
    if (dto.role === undefined && dto.status === undefined) {
      throw new BadRequestException(
        'At least one of role or status must be provided',
      );
    }

    // Role hierarchy: an actor may only manage members strictly below their
    // own rank (OWNER → ADMIN/ORTHOPHONIST/ASSISTANT, ADMIN →
    // ORTHOPHONIST/ASSISTANT). This blocks ADMIN→OWNER targets, OWNER↔OWNER
    // management, and self-modification (equal rank is not strictly below).
    if (!canManageMembership(session.role, target.role)) {
      throw new ForbiddenException('You cannot modify this membership');
    }

    const data: Record<string, ClinicRole | MembershipStatus> = {};
    if (dto.role !== undefined) {
      // Granting a role follows the same hierarchy as invitations; OWNER is
      // never grantable here (ownership transfer is the only path).
      if (!canGrantRole(session.role, dto.role)) {
        throw new ForbiddenException('You cannot grant this role');
      }
      data.role = dto.role;
    }
    if (dto.status !== undefined) data.status = dto.status;

    // P2e: the last-active-OWNER guard, the state change, and the audit run
    // INSIDE one transaction. The change itself is a CONDITIONAL update
    // (requires the row to still have the pre-checked role AND status), so a
    // concurrent membership change loses deterministically (409) instead of
    // writing a stale decision — and the audit can never commit without the
    // change (or vice versa).
    const demotingLastOwner =
      target.role === 'OWNER' &&
      target.status === 'ACTIVE' &&
      ((dto.role !== undefined && dto.role !== 'OWNER') ||
        (dto.status !== undefined && dto.status !== 'ACTIVE'));

    const membership = await this.prisma.$transaction(async (tx) => {
      if (demotingLastOwner) {
        // Defense in depth — the hierarchy rules above already make OWNER
        // demotion unreachable through this endpoint.
        const ownerCount = await tx.clinicMembership.count({
          where: { clinicId: session.clinicId, role: 'OWNER', status: 'ACTIVE' },
        });
        if (ownerCount <= 1) {
          throw new BadRequestException(
            'Cannot demote or suspend the last active owner',
          );
        }
      }

      const updated = await tx.clinicMembership.updateMany({
        where: {
          id: target.id,
          clinicId: session.clinicId,
          role: target.role,
          status: target.status,
        },
        data,
      });
      if (updated.count === 0) {
        throw new ConflictException(
          'Membership changed concurrently; please retry',
        );
      }

      const current = await tx.clinicMembership.findUniqueOrThrow({
        where: { id_clinicId: { id: target.id, clinicId: session.clinicId } },
      });

      await this.audit.recordFor(
        session,
        'MEMBERSHIP_UPDATE',
        'ClinicMembership',
        current.id,
        data as Record<string, unknown>,
        tx,
      );

      return current;
    });
    return membership;
  }

  /**
   * Dedicated ownership-transfer endpoint (OWNER only; never reachable via
   * ordinary membership PATCHes or invitations). Atomic: inside one
   * transaction the target is promoted to OWNER FIRST (conditioned on the
   * target still being ACTIVE), then the initiating OWNER steps down to
   * ADMIN (conditioned on the initiator still being an ACTIVE OWNER, so a
   * concurrent transfer loses and rolls back entirely). Exactly one audit
   * event records the transfer, written inside the same transaction so it
   * commits or rolls back with the transfer itself.
   */
  async transferOwnership(
    session: SessionPayload,
    targetMembershipId: string,
  ) {
    const target = await this.prisma.clinicMembership.findUnique({
      where: {
        id_clinicId: { id: targetMembershipId, clinicId: session.clinicId },
      },
    });
    if (!target) throw new NotFoundException('Membership not found');
    if (target.userId === session.userId) {
      throw new BadRequestException('Cannot transfer ownership to yourself');
    }
    if (target.status !== 'ACTIVE') {
      throw new BadRequestException('Target member must be active');
    }
    if (target.role === 'OWNER') {
      throw new BadRequestException('Target member is already an owner');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Promote the target FIRST — but only if the target is STILL an
      //    ACTIVE member: a concurrent suspension must never end up as a
      //    suspended OWNER.
      const promoted = await tx.clinicMembership.updateMany({
        where: { id: target.id, status: 'ACTIVE' },
        data: { role: 'OWNER' },
      });
      if (promoted.count !== 1) {
        throw new ConflictException('Target member is no longer active');
      }

      // 2. Demote the initiator SECOND — but only if the initiating
      //    membership is STILL an ACTIVE OWNER: a concurrent transfer from
      //    the same owner already consumed it, so this whole transaction
      //    (including the promotion above) must roll back.
      const demoted = await tx.clinicMembership.updateMany({
        where: { id: session.membershipId, role: 'OWNER', status: 'ACTIVE' },
        data: { role: 'ADMIN' },
      });
      if (demoted.count !== 1) {
        throw new ConflictException(
          'You are no longer the active owner of this clinic',
        );
      }

      // Defensive invariant: promote-first guarantees at least one ACTIVE
      // OWNER; abort the transaction if that ever fails to hold.
      const ownerCount = await tx.clinicMembership.count({
        where: { clinicId: session.clinicId, role: 'OWNER', status: 'ACTIVE' },
      });
      if (ownerCount < 1) {
        throw new Error(
          'Ownership transfer invariant violated: no ACTIVE OWNER remains',
        );
      }

      const newOwner = await tx.clinicMembership.findUnique({
        where: { id: target.id },
      });
      const previousOwner = await tx.clinicMembership.findUnique({
        where: { id: session.membershipId },
      });
      if (!newOwner || !previousOwner) {
        throw new Error(
          'Ownership transfer invariant violated: membership rows missing',
        );
      }

      // Audit INSIDE the transaction: the transfer and its single audit
      // record commit or roll back together. Membership IDs only — no
      // tokens or other secrets.
      await this.audit.recordFor(
        session,
        'OWNERSHIP_TRANSFER',
        'Clinic',
        session.clinicId,
        { fromMembershipId: session.membershipId, toMembershipId: target.id },
        tx,
      );

      return { newOwner, previousOwner };
    });

    return { previousOwner: result.previousOwner, newOwner: result.newOwner };
  }

  async listAuditLogs(session: SessionPayload, limit = 50) {
    return this.prisma.auditLog.findMany({
      where: { clinicId: session.clinicId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }
}
