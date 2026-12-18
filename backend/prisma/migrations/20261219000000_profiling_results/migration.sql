-- Phase 2.2-D — D01–D07 profiling proposals and clinical decisions.
--
-- Additive migration implementing the approved decision-support model:
--   * ProfilingResult — immutable proposal snapshot (evidence used, activated
--     correspondences considered, transparent matched/missing lists, engine
--     version, requiresClinicalReview=true). No scores, no thresholds, no
--     minimum-evidence/category-diversity rules (pending clinical validation).
--   * ProfilingDecision — the orthophoniste's single, final clinical decision
--     (resultId UNIQUE = one decision per result; further attempts refused).
--
-- Safety properties:
--   * Purely additive; no legacy structure touched; no rows created here.
--   * Proposals are never clinically active: consumption by any future
--     reporting phase must distinguish proposal (requiresClinicalReview)
--     from clinician-approved decision.

DO $$ BEGIN
  CREATE TYPE "ProfilingDecisionType" AS ENUM ('VALIDATED', 'MODIFIED', 'REFUSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ProfilingResult" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "engineVersion" VARCHAR(40) NOT NULL,
    "evidenceSnapshot" JSONB NOT NULL,
    "activatedTypesSnapshot" JSONB NOT NULL,
    "proposals" JSONB NOT NULL,
    "blockedReason" TEXT,
    "requiresClinicalReview" BOOLEAN NOT NULL DEFAULT true,
    "computedByMembershipId" UUID NOT NULL,
    "computedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProfilingResult_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProfilingResult_clinicId_patientId_idx"
    ON "ProfilingResult"("clinicId", "patientId");

CREATE TABLE IF NOT EXISTS "ProfilingDecision" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "resultId" UUID NOT NULL,
    "decision" "ProfilingDecisionType" NOT NULL,
    "decidedTypeCode" VARCHAR(8),
    "comment" TEXT,
    "decidedByMembershipId" UUID NOT NULL,
    "decidedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProfilingDecision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProfilingDecision_resultId_key" ON "ProfilingDecision"("resultId");

CREATE INDEX IF NOT EXISTS "ProfilingDecision_clinicId_idx" ON "ProfilingDecision"("clinicId");

-- Foreign keys ------------------------------------------------------------

ALTER TABLE "ProfilingResult" ADD CONSTRAINT "ProfilingResult_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProfilingResult" ADD CONSTRAINT "ProfilingResult_computedByMembershipId_clinicId_fkey" FOREIGN KEY ("computedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProfilingDecision" ADD CONSTRAINT "ProfilingDecision_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "ProfilingResult"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProfilingDecision" ADD CONSTRAINT "ProfilingDecision_decidedByMembershipId_clinicId_fkey" FOREIGN KEY ("decidedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
