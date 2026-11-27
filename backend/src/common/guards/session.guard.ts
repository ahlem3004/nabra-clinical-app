import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { session?: unknown }>();
    const rawToken: string | undefined =
      this.extractCookie(req, 'sid') ?? this.extractBearer(req);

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
              take: 1,
            },
          },
        },
      },
    });

    if (!session) throw new UnauthorizedException('Session expired or invalid');

    const membership = session.user.memberships[0];
    if (!membership) throw new UnauthorizedException('No active clinic membership');

    (req as unknown as Record<string, unknown>)['session'] = {
      userId: session.userId,
      membershipId: membership.id,
      clinicId: membership.clinicId,
      role: membership.role,
      sessionId: session.id,
    };

    return true;
  }

  private extractCookie(req: Request, name: string): string | undefined {
    const header = req.headers.cookie ?? '';
    for (const part of header.split(';')) {
      const [key, ...rest] = part.trim().split('=');
      if (key?.trim() === name) return rest.join('=');
    }
    return undefined;
  }

  private extractBearer(req: Request): string | undefined {
    const auth = req.headers.authorization ?? '';
    if (auth.startsWith('Bearer ')) return auth.slice(7);
    return undefined;
  }
}
