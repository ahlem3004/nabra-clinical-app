-- Add-Patient intake sections 2-4: structured, additive, nullable columns.
-- The existing free-text columns (consultReason, medicalHistory, ...) stay
-- the source for "Autre(s)" details and ALL legacy data — nothing is
-- migrated, reinterpreted, or removed. Purely additive; safe on any database
-- state; existing rows simply read NULL for the new columns.

ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "consultReasonOptions" JSONB;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "medicalConditions" JSONB;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "symptomOnsetDate" DATE;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "medicalEvaluation" TEXT;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "medicalExams" TEXT;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "imagingModalities" JSONB;
ALTER TABLE "Patient" ADD COLUMN IF NOT EXISTS "imagingReport" TEXT;
