import { createHash, timingSafeEqual } from 'crypto';

/**
 * Deployment-time gating for POST /api/auth/bootstrap-owner.
 *
 * BOOTSTRAP_TOKEN is an optional operator secret:
 *   - unset/empty  → bootstrap is DISABLED (fail closed);
 *   - set          → requests must carry the exact value in the
 *                    X-Bootstrap-Token header to reach the service.
 *
 * Secrecy contract: neither the expected value nor the candidate is ever
 * logged or included in an error/response; only a boolean verdict escapes.
 */

export const BOOTSTRAP_TOKEN_HEADER = 'x-bootstrap-token';

/** True when no token is configured — bootstrap must fail closed. */
export function isBootstrapGated(env: NodeJS.ProcessEnv = process.env): boolean {
  return !env.BOOTSTRAP_TOKEN?.trim();
}

/**
 * Constant-time comparison of the candidate header value against the
 * configured token. Both sides are SHA-256 digested first, so the comparison
 * always happens on two 32-byte buffers (timingSafeEqual throws on length
 * mismatch — hashing removes that failure mode entirely) and the raw token
 * lengths are never leaked through timing.
 */
export function verifyBootstrapToken(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const candidateDigest = createHash('sha256')
    .update(candidate.trim(), 'utf8')
    .digest();
  const expectedDigest = createHash('sha256')
    .update(expected.trim(), 'utf8')
    .digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}

/**
 * Single generic rejection used for EVERY failure mode (no token configured,
 * header missing, header wrong). Callers must not distinguish between them.
 */
export function bootstrapRejectedReason(): string {
  return 'Bootstrap is not available';
}
