import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SessionPayload } from './decorators/current-user.decorator.js';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records an audit event.
   *
   * When `tx` is provided, the audit write joins that open Prisma
   * transaction — the business operation and its audit record commit or
   * roll back together, so a committed operation always has exactly one
   * audit record and a failure never leaves an orphaned (or missing) audit
   * entry. Without `tx`, the write runs on the shared Prisma client exactly
   * as before (existing callers are unchanged).
   */
  async record(input: {
    tx?: Prisma.TransactionClient;
    session?: SessionPayload | null;
    clinicId?: string | null;
    actorUserId?: string | null;
    actorMembershipId?: string | null;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const db = input.tx ?? this.prisma;
    await db.auditLog.create({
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

  /** Convenience wrapper for authenticated, clinic-scoped audit entries.
   *  Pass a transaction client as the final argument to make the audit write
   *  atomic with the operation it records. */
  async recordFor(
    session: SessionPayload,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata?: Record<string, unknown>,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    return this.record({
      tx,
      session,
      action,
      resourceType,
      resourceId,
      metadata,
    });
  }
}
