import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SessionPayload } from './decorators/current-user.decorator.js';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: {
    session?: SessionPayload | null;
    clinicId?: string | null;
    actorUserId?: string | null;
    actorMembershipId?: string | null;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        clinicId: input.clinicId ?? input.session?.clinicId ?? null,
        actorUserId: input.actorUserId ?? input.session?.userId ?? null,
        actorMembershipId:
          input.actorMembershipId ?? input.session?.membershipId ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  /** Convenience wrapper for authenticated, clinic-scoped audit entries. */
  async recordFor(
    session: SessionPayload,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    return this.record({
      session,
      action,
      resourceType,
      resourceId,
      metadata,
    });
  }
}
