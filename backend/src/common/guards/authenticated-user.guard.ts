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
 * Authentication-only guard (P2b): validates the session token and the
 * global user status, but does NOT require or resolve a clinic context.
 *
 * Restricted to routes that genuinely work without a clinic:
 *   - POST /api/auth/logout
 *   - GET  /api/auth/me
 *   - GET  /api/users/me
 *   - POST /api/users/me/active-clinic (the route that (re)establishes the
 *     session's clinic context, so it cannot require one)
 *   - POST /api/invitations/accept (the invitation itself defines the clinic)
 *
 * A globally SUSPENDED user is rejected here too (identical generic 401 —
 * no account oracle): suspension must terminate usable access everywhere,
 * not only on clinic-scoped routes. The handler receives
 * { userId, sessionId } via @CurrentUser(); no membership, clinic, or role
 * is resolved and none may be assumed.
 */
@Injectable()
export class AuthenticatedUserGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { session?: unknown }>();
    const rawToken = extractSessionToken(req);

    if (!rawToken) throw new UnauthorizedException('Not authenticated');

    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    const session = await this.prisma.userSession.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userId: true, user: { select: { status: true } } },
    });

    if (!session || session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Session expired or invalid');
    }

    (req as unknown as Record<string, unknown>)['session'] = {
      userId: session.userId,
      sessionId: session.id,
    };

    return true;
  }
}
