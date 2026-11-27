/**
 * P2d: pure onboarding-verification helpers. NOTHING here touches the
 * database, the network, or logs. The raw token is a 256-bit random value
 * (crypto.randomBytes(32), hex — 64 chars); ONLY its SHA-256 hash is ever
 * persisted. Raw tokens never enter audit metadata, HTTP responses, or logs.
 */

import { createHash, randomBytes } from 'crypto';

/** 24h verification challenge lifetime (P2d approved design). */
export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

/** Max issuance attempts per invitation per rolling hour (ALL statuses count:
 *  PENDING, CONSUMED, SUPERSEDED, expired — retained rows ARE the counter). */
export const MAX_ISSUANCES_PER_HOUR = 3;

/** Rolling window for the issuance cap. */
export const ISSUANCE_CAP_WINDOW_MS = 60 * 60 * 1000;

/** One generic response body for EVERY /api/onboarding/start outcome
 *  (success, unknown/expired/revoked invitation token, existing account,
 *  over-cap, delivery failure) — a zero-oracle external surface. */
export const ONBOARDING_START_GENERIC_RESPONSE = Object.freeze({
  status: 'received',
});

/** One generic 400 family message for unknown/expired verification tokens. */
export const ONBOARDING_INVALID_VERIFICATION_MESSAGE =
  'Invalid or expired verification.';

/** One generic 409 family message for consumed/superseded verification
 *  tokens (identical body for both states — no state oracle). */
export const ONBOARDING_NOT_PENDING_MESSAGE =
  'Verification is no longer pending.';

/** Generates a 256-bit raw verification token (hex-encoded). Never persisted
 *  anywhere — only its hash (below) is stored. */
export function generateRawVerificationToken(): string {
  return randomBytes(32).toString('hex');
}

/** SHA-256 of a raw token — the ONLY representation ever persisted. Same
 *  discipline as Invitation.tokenHash and UserSession.tokenHash. */
export function hashVerificationToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/** Builds the single-use verification action URL. The RAW token is part of
 *  the URL passed to the mailer ONLY (never logged, never stored, never
 *  returned in a response). */
export function buildVerificationActionUrl(baseUrl: string, rawToken: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  return `${trimmed}/onboarding/verify?token=${rawToken}`;
}

/** Per-invitation advisory-lock key (transaction-scoped lock serializing
 *  concurrent issuances for the same invitation). */
export function onboardingIssuanceLockKey(invitationId: string): string {
  return `nabra:onboarding-verification:${invitationId}`;
}
