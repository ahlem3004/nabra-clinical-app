import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import { extractSessionToken } from './session-token.js';

/**
 * Clinic-context session guard (P2b semantics).
 *
 * Authenticates the session token AND resolves the session's selected clinic
 * context. Enforces:
 *  - a globally SUSPENDED user can no longer use an existing session (401,
 *    identical to any invalid session — no account oracle);
 *  - the membership is resolved from the session's `activeClinicId` — never
 *    an arbitrary first membership;
 *  - the resolved membership must be ACTIVE and its clinic must be ACTIVE;
 *    missing, stale, or clinic-suspended contexts all reject with the same
 *    generic 401 ('No active clinic context'), so the response cannot be
 *    used to probe clinic or membership state.
 *
 * Routes that must work WITHOUT a clinic context use AuthenticatedUserGuard
 * instead (logout, GET me, POST /api/users/me/active-clinic, invitation
 * acceptance). All clinical and clinic-scoped routes keep this guard (with
 * ClinicRoleGuard where roles apply).
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { session?: unknown }>();
    const rawToken = extractSessionToken(req);

    if (!rawToken) throw new UnauthorizedException('Not authenticated');

    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    const session = await this.prisma.userSession.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        user: {
          include: {
            memberships: {
              where: { status: 'ACTIVE' },
              include: { clinic: { select: { status: true } } },
            },
          },
        },
      },
    });

    if (!session) throw new UnauthorizedException('Session expired or invalid');

    // P2b: global suspension terminates ALL session use. The error is
    // identical to any invalid session — no account-state oracle.
    if (session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Session expired or invalid');
    }

    // P2b: resolve the membership the session selected (activeClinicId).
    // A missing activeClinicId (never selected), a stale one (membership no
    // longer ACTIVE), or an ACTIVE membership whose clinic is SUSPENDED all
    // produce the identical rejection — no context-state oracle.
    const membership = session.user.memberships.find(
      (m) => m.clinicId === session.activeClinicId && m.clinic.status === 'ACTIVE',
    );
    if (!session.activeClinicId || !membership) {
      throw new UnauthorizedException('No active clinic context');
    }

    (req as unknown as Record<string, unknown>)['session'] = {
      userId: session.userId,
      membershipId: membership.id,
      clinicId: session.activeClinicId,
      role: membership.role,
      sessionId: session.id,
    };

    return true;
  }
}
