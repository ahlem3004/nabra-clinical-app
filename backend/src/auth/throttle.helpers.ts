import { normalizeIp } from '@nestjs/throttler';
import type { ExecutionContext } from '@nestjs/common';

/**
 * Rate-limit configuration shared by ThrottlerModule (app.module.ts) and the
 * @Throttle() route decorators in auth.controller.ts.
 *
 * Three independent NAMED throttlers (each gets its own storage record and
 * key — the guard's generateKey prefixes every key with the throttler name,
 * so trackers of different throttlers can never collide):
 *
 *  - `default`      global abuse backstop, tracker = normalized client IP,
 *                   limit from THROTTLE_GLOBAL_PER_MIN (default 300/min).
 *  - `auth-ip`      auth endpoints only (skipIf below), tracker = the guard's
 *                   default normalized-IP tracker, 10/min per IP; bootstrap
 *                   and owner self-registration override this to 3/hour via
 *                   route metadata.
 *  - `auth-account` login only (skipIf below), tracker = normalized IP +
 *                   normalized email, 5 per 15 minutes per (IP, email) pair.
 */

export const AUTH_IP_LOGIN_LIMIT = 10;
export const AUTH_IP_LOGIN_TTL_MS = 60_000;

export const AUTH_ACCOUNT_LIMIT = 5;
export const AUTH_ACCOUNT_TTL_MS = 15 * 60_000;

export const AUTH_IP_BOOTSTRAP_LIMIT = 3;
export const AUTH_IP_BOOTSTRAP_TTL_MS = 60 * 60_000;

// Public owner self-registration: same strictness as bootstrap (3/hour per
// IP) — it creates real clinics and must not be floodable.
export const AUTH_IP_REGISTER_LIMIT = 3;
export const AUTH_IP_REGISTER_TTL_MS = 60 * 60_000;

export const REGISTER_OWNER_PATH = '/api/auth/register-owner';

// P2d: onboarding endpoints join the auth-ip family (per-invitation abuse
// backstop is enforced IN-CODE via the ≤3-issuances/hour cap; the IP tier
// guards against blind flooding). Same suffixed Retry-After behavior.
export const ONBOARDING_START_PATH = '/api/onboarding/start';
export const ONBOARDING_COMPLETE_PATH = '/api/onboarding/complete';

export const LOGIN_PATH = '/api/auth/login';
export const BOOTSTRAP_OWNER_PATH = '/api/auth/bootstrap-owner';

export const THROTTLE_ERROR_MESSAGE = 'Too many requests. Please try again later.';

/** True when the request targets one of the rate-limited auth endpoints. */
export function isAuthIpPath(path: string): boolean {
  return isAuthIpPathNormalized(normalizePathForMatching(path));
}

/** True when the request targets the login endpoint (IP+email tier). */
export function isLoginPath(path: string): boolean {
  return normalizePathForMatching(path) === LOGIN_PATH;
}

/**
 * Strips trailing slash(es) for ROUTE MATCHING ONLY — the request URL is
 * never modified. Express 5 matches both `/api/auth/login` and
 * `/api/auth/login/` to the same handler, so the throttler scope must treat
 * them identically; without this, the trailing-slash form would bypass the
 * auth rate-limit tiers. Leading/double slashes are left untouched (those
 * variants 404 and never reach a handler).
 */
export function normalizePathForMatching(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

function isAuthIpPathNormalized(normalized: string): boolean {
  return (
    normalized === LOGIN_PATH ||
    normalized === BOOTSTRAP_OWNER_PATH ||
    normalized === REGISTER_OWNER_PATH ||
    normalized === ONBOARDING_START_PATH ||
    normalized === ONBOARDING_COMPLETE_PATH
  );
}

export const authIpSkipIf = (context: ExecutionContext): boolean =>
  !isAuthIpPath(context.switchToHttp().getRequest().path);

export const authAccountSkipIf = (context: ExecutionContext): boolean =>
  !isLoginPath(context.switchToHttp().getRequest().path);

/**
 * Tracker for the `auth-account` throttler: normalized client IP + normalized
 * email. Email normalization mirrors LoginDto's @Transform exactly
 * (trim + lowercase, auth/dto/login.dto.ts:9-12) so the throttler key and the
 * validated credential always agree. Guards run before validation pipes, so
 * the raw body value is normalized here.
 */
export function authAccountTracker(req: Record<string, unknown>): string {
  const ip = normalizeIp(typeof req.ip === 'string' ? req.ip : '', 64);
  const rawEmail = (req.body as Record<string, unknown> | undefined)?.email;
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  return `${ip}|${email}`;
}
