import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Request & { session?: SessionPayload }>();
    return req.session;
  },
);

export interface SessionPayload {
  userId: string;
  membershipId: string;
  clinicId: string;
  role: string;
  sessionId: string;
}

/**
 * Payload produced by AuthenticatedUserGuard (P2b) for routes that do not
 * require a clinic context (logout, GET me, active-clinic switching,
 * invitation acceptance). Deliberately carries no membership, clinic, or
 * role — handlers must not assume a clinic context.
 */
export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
}
