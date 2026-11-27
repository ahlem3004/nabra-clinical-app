import type { ClinicRole } from '../generated/prisma/client.js';

/**
 * Explicit role ranking for membership/invitation authorization.
 *
 * Authorization decisions MUST go through the helpers below — never through
 * the enum's declaration order (which carries no semantic guarantee and must
 * not be relied upon as an ordering).
 */
export const ROLE_RANK: Record<ClinicRole, number> = {
  OWNER: 3,
  ADMIN: 2,
  ORTHOPHONIST: 1,
  ASSISTANT: 0,
};

/**
 * Whether `actorRole` may GRANT `role` (invitation creation or a membership
 * role change):
 *  - only governance roles (OWNER/ADMIN) may grant anything at all —
 *    ORTHOPHONIST/ASSISTANT cannot manage memberships;
 *  - a role may only be granted strictly BELOW the actor's own rank, which
 *    forbids ADMIN from granting ADMIN or OWNER, forbids self-promotion, and
 *    forbids granting OWNER anywhere: ownership moves exclusively through the
 *    dedicated ownership-transfer endpoint.
 */
export function canGrantRole(actorRole: string, role: ClinicRole): boolean {
  const actorRank = ROLE_RANK[actorRole as ClinicRole];
  const targetRank = ROLE_RANK[role];
  if (actorRank === undefined || targetRank === undefined) return false;
  return actorRank >= ROLE_RANK.ADMIN && targetRank < actorRank;
}

/**
 * Whether `actorRole` may modify the membership whose CURRENT role is
 * `targetRole` (role and/or status change): strictly-below-rank only. This
 * forbids ADMIN from touching OWNER memberships, self-modification (equal
 * rank), and OWNER↔OWNER management (ownership changes go through the
 * transfer endpoint, never ordinary PATCHes).
 */
export function canManageMembership(actorRole: string, targetRole: string): boolean {
  const actorRank = ROLE_RANK[actorRole as ClinicRole];
  const targetRank = ROLE_RANK[targetRole as ClinicRole];
  if (actorRank === undefined || targetRank === undefined) return false;
  return actorRank >= ROLE_RANK.ADMIN && targetRank < actorRank;
}
