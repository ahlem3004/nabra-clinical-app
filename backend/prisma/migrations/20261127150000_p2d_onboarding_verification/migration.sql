-- P2d (APPROVED EXECUTION SCOPE): one-time email-verification challenges for
-- invitation onboarding. History-preserving: challenges are consumed or
-- superseded, NEVER deleted. This migration is hand-written and reviewed; it
-- is applied exclusively via `prisma migrate deploy` (never migrate dev /
-- db push / migrate diff — see docs/migration-proposal-p2d.md §4b and risk R17).
--
-- RAW-SQL-OWNED OBJECTS in this migration (invisible to the Prisma schema DSL):
--   - OnboardingVerification_invitationId_pending_key (partial unique index)
--   - OnboardingVerification_status_timestamps_chk (composite CHECK)
--   - OnboardingVerification_expiry_chk (CHECK)
-- Presence is verified by the post-migration catalog gate (§4c) and the
-- onboarding e2e invariant probes.

CREATE TYPE "OnboardingVerificationStatus" AS ENUM ('PENDING', 'CONSUMED', 'SUPERSEDED');

CREATE TABLE "OnboardingVerification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invitationId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "OnboardingVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "supersededAt" TIMESTAMPTZ(3),

    CONSTRAINT "OnboardingVerification_pkey" PRIMARY KEY ("id")
);

-- Hash-only lookup (raw tokens are never stored — same discipline as
-- Invitation.tokenHash and UserSession.tokenHash).
CREATE UNIQUE INDEX "OnboardingVerification_tokenHash_key" ON "OnboardingVerification"("tokenHash");

-- At most one LIVE (PENDING) challenge per invitation. NOT expressible in the
-- Prisma schema DSL (prisma/prisma#6974); created here and owned by this
-- migration. This — not delete-and-replace — is what makes "one current
-- challenge" hold under concurrency.
CREATE UNIQUE INDEX "OnboardingVerification_invitationId_pending_key"
    ON "OnboardingVerification"("invitationId") WHERE "status" = 'PENDING';

-- Re-issue throttle counting (all statuses) + per-invitation history queries.
CREATE INDEX "OnboardingVerification_invitationId_issuedAt_idx"
    ON "OnboardingVerification"("invitationId", "issuedAt");

-- Lazy-expiry scans / retention queries.
CREATE INDEX "OnboardingVerification_expiresAt_idx" ON "OnboardingVerification"("expiresAt");

-- State-space invariants (P2d §7b): status/timestamp mutual exclusivity,
-- terminal-timestamp monotonicity, and the expiry floor.
ALTER TABLE "OnboardingVerification" ADD CONSTRAINT "OnboardingVerification_status_timestamps_chk" CHECK (
    (status = 'PENDING'
        AND "consumedAt" IS NULL
        AND "supersededAt" IS NULL)
 OR (status = 'CONSUMED'
        AND "consumedAt" IS NOT NULL
        AND "supersededAt" IS NULL
        AND "consumedAt" >= "issuedAt")
 OR (status = 'SUPERSEDED'
        AND "supersededAt" IS NOT NULL
        AND "consumedAt" IS NULL
        AND "supersededAt" >= "issuedAt")
);

ALTER TABLE "OnboardingVerification" ADD CONSTRAINT "OnboardingVerification_expiry_chk" CHECK ("expiresAt" > "issuedAt");

-- Add foreign key last (standard Prisma migration shape):
ALTER TABLE "OnboardingVerification" ADD CONSTRAINT "OnboardingVerification_invitationId_fkey"
    FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
