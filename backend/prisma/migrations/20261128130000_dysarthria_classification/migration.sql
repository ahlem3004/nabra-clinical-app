-- Phase 2: dysarthria classification (decision support, orthophoniste-in-the-loop).
-- ONE additive migration: new enum + new table only; no existing table, column
-- or row is touched. JSONB snapshots keep an auditable record of (a) the exact
-- findings the engine saw, (b) the engine suggestion + its algorithm version,
-- and (c) the clinician's final decision, which the engine can never overwrite.

CREATE TYPE "DecisionStatus" AS ENUM ('DRAFT', 'CONFIRMED');

CREATE TABLE "DysarthriaClassification" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "findings" JSONB NOT NULL,
    "engineSuggestion" JSONB,
    "engineAlgorithmVersion" TEXT,
    "clinicianDecision" JSONB,
    "decisionStatus" "DecisionStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmedByMembershipId" UUID,
    "confirmedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DysarthriaClassification_pkey" PRIMARY KEY ("id")
);

-- One classification row per assessment.
CREATE UNIQUE INDEX "DysarthriaClassification_assessmentId_key" ON "DysarthriaClassification"("assessmentId");

CREATE INDEX "DysarthriaClassification_clinicId_decisionStatus_idx" ON "DysarthriaClassification"("clinicId", "decisionStatus");

ALTER TABLE "DysarthriaClassification" ADD CONSTRAINT "DysarthriaClassification_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;
