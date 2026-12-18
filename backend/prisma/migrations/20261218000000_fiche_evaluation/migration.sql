-- Phase 2.2-C — 12-stage clinical fiche, strictly dependent on its assessment.
--
-- Additive migration implementing the approved fiche model:
--   * FicheEvaluation — ONE fiche per assessment (FicheEvaluation.assessmentId
--     NOT NULL + unique index on assessmentId); no independent fiche
--     lifecycle exists and none can be created (the unique constraint
--     structurally prevents a second fiche per assessment).
--   * FicheStageRow — per-stage draft answers and honest completion state
--     (unique per fiche+stage; never two rows for one stage).
--
-- Safety properties:
--   * Purely additive: no existing table, column, enum or row is modified.
--   * No legacy (42-sign) structure is touched; no fiche rows are created
--     here — fiches are created by the integrated assessment workflow at
--     runtime, never by migration or seeding.
--   * Clinical history protection: RESTRICT cascades toward assessment and
--     patient (clinical records are not deleted implicitly).

DO $$ BEGIN
  CREATE TYPE "FicheStatus" AS ENUM ('BROUILLON', 'TERMINEE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "FicheEvaluation" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "status" "FicheStatus" NOT NULL DEFAULT 'BROUILLON',
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terminatedAt" TIMESTAMPTZ(3),
    "terminatedByMembershipId" UUID,
    "reopenedAt" TIMESTAMPTZ(3),
    "reopenCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FicheEvaluation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FicheEvaluation_assessmentId_key" ON "FicheEvaluation"("assessmentId");

-- Required by Prisma for the one-to-one Assessment relation (composite side).
CREATE UNIQUE INDEX IF NOT EXISTS "FicheEvaluation_assessmentId_clinicId_key" ON "FicheEvaluation"("assessmentId", "clinicId");

CREATE INDEX IF NOT EXISTS "FicheEvaluation_clinicId_patientId_idx" ON "FicheEvaluation"("clinicId", "patientId");

CREATE TABLE IF NOT EXISTS "FicheStageRow" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "ficheId" UUID NOT NULL,
    "stageNo" INTEGER NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "responses" JSONB,
    "updatedByMembershipId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FicheStageRow_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FicheStageRow_ficheId_stageNo_key" ON "FicheStageRow"("ficheId", "stageNo");

CREATE INDEX IF NOT EXISTS "FicheStageRow_clinicId_ficheId_idx" ON "FicheStageRow"("clinicId", "ficheId");

-- Foreign keys ------------------------------------------------------------

ALTER TABLE "FicheEvaluation" ADD CONSTRAINT "FicheEvaluation_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FicheEvaluation" ADD CONSTRAINT "FicheEvaluation_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FicheEvaluation" ADD CONSTRAINT "FicheEvaluation_terminatedByMembershipId_clinicId_fkey" FOREIGN KEY ("terminatedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "FicheStageRow" ADD CONSTRAINT "FicheStageRow_ficheId_fkey" FOREIGN KEY ("ficheId") REFERENCES "FicheEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FicheStageRow" ADD CONSTRAINT "FicheStageRow_updatedByMembershipId_clinicId_fkey" FOREIGN KEY ("updatedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
