import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { UpdatePreferencesDto } from './dto/update-preferences.dto.js';
import { SwitchActiveClinicDto } from './dto/switch-active-clinic.dto.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Authentication-only profile read (P2b): works without a clinic
   *  context; lists ALL ACTIVE memberships so the client can switch. */
  async getMe(authUser: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: authUser.userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
        preference: true,
        memberships: {
          where: { status: 'ACTIVE' },
          include: {
            clinic: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * P2b: switch the CURRENT session's active clinic. Authentication-only
   * (the route re-establishes clinic context, so it cannot require one).
   *
   * Requirements enforced here:
   *  - the target clinic must exist and be ACTIVE;
   *  - the authenticated user must hold an ACTIVE membership in it;
   *  - only THIS session row is updated, via a conditional update scoped to
   *    the live session (not revoked, not expired) — stale-session races
   *    and other sessions of the same user are never affected;
   *  - the switch is audited with identifiers only (no tokens or secrets).
   *
   * Any unavailable target (unknown clinic, suspended clinic, no ACTIVE
   * membership) yields the SAME generic 403 — the response cannot be used
   * to probe clinic or membership state.
   */
  async switchActiveClinic(user: AuthenticatedUser, dto: SwitchActiveClinicDto) {
    const membership = await this.prisma.clinicMembership.findFirst({
      where: {
        userId: user.userId,
        status: 'ACTIVE',
        clinic: { id: dto.targetClinicId, status: 'ACTIVE' },
      },
      select: { id: true, clinicId: true },
    });
    if (!membership) {
      throw new ForbiddenException('Clinic is not available');
    }

    const updated = await this.prisma.userSession.updateMany({
      where: {
        id: user.sessionId,
        userId: user.userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { activeClinicId: dto.targetClinicId },
    });
    if (updated.count === 0) {
      // The session died (logged out, revoked, or expired) between
      // authentication and this update — do not resurrect it.
      throw new UnauthorizedException('Session expired or invalid');
    }

    await this.audit.record({
      actorUserId: user.userId,
      actorMembershipId: membership.id,
      clinicId: dto.targetClinicId,
      action: 'CLINIC_SWITCH',
      resourceType: 'UserSession',
      resourceId: user.sessionId,
      metadata: { toClinicId: dto.targetClinicId },
    });

    return { activeClinicId: dto.targetClinicId, membershipId: membership.id };
  }

  async updatePreferences(session: SessionPayload, dto: UpdatePreferencesDto) {
    const existing = await this.prisma.userPreference.findUnique({
      where: { userId: session.userId },
    });

    const data = {
      ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
      ...(dto.appearance !== undefined ? { appearance: dto.appearance } : {}),
      ...(dto.highContrast !== undefined
        ? { highContrast: dto.highContrast }
        : {}),
      ...(dto.microphoneConsentRequired !== undefined
        ? { microphoneConsentRequired: dto.microphoneConsentRequired }
        : {}),
      ...(dto.exportBackup !== undefined ? { exportBackup: dto.exportBackup } : {}),
      ...(dto.notifications !== undefined
        ? { notifications: dto.notifications }
        : {}),
    };

    if (existing) {
      return this.prisma.userPreference.update({
        where: { userId: session.userId },
        data,
      });
    }
    return this.prisma.userPreference.create({
      data: { userId: session.userId, ...data },
    });
  }
}
