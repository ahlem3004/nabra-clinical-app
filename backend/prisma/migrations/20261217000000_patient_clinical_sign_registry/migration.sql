-- Phase 2.2-B — Patient clinical-sign registry (unified workflow foundation).
--
-- Additive migration implementing the approved two-layer registry:
--   * PatientClinicalSignObservation — append-only, immutable event log
--     (STATUS_OBSERVED / STATUS_CORRECTION / CONFIRMED / VALIDATION_CLEARED)
--     with explicit linkage references and a per-sign deterministic
--     sequence (clinicId, patientId, signDefinitionId, eventSeq).
--   * PatientClinicalSign — current-state projection, unique per
--     (clinicId, patientId, signDefinitionId), transactionally maintained
--     from the log and rebuildable from it (the log is the source of truth).
--
-- Safety properties:
--   * Purely additive: no existing table, column, enum or row is modified.
--   * Events carry no deletion path (RESTRICT cascades); the seeder/API
--     never updates events.
--   * No activation or clinical conclusion is created here; clinic-scoped
--     correspondence activation (Phase 2.2-A table) stays untouched.
--   * No backfill: existing legacy clinical data is NOT converted
--     (CLINICIAN_IMPORT origin exists for a future, explicitly authorized,
--     audited import assistant — D-2, not implemented in this phase).

DO $$ BEGIN
  CREATE TYPE "ClinicalSignStatus" AS ENUM (
    'PRESENT',
    'ABSENT_AFTER_ASSESSMENT',
    'NOT_EVALUATED',
    'UNKNOWN'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ClinicalSignEventType" AS ENUM (
    'STATUS_OBSERVED',
    'STATUS_CORRECTION',
    'CONFIRMED',
    'VALIDATION_CLEARED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ClinicalSignObservationOrigin" AS ENUM (
    'ASSESSMENT_TASK',
    'ASSESSMENT_OBSERVATION',
    'FICHE_STAGE',
    'DIRECT_ENTRY',
    'CLINICIAN_IMPORT'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Current-state projection (one row per clinic/patient/sign) ------------

CREATE TABLE IF NOT EXISTS "PatientClinicalSign" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "signDefinitionId" UUID NOT NULL,
    "currentStatus" "ClinicalSignStatus",
    "statusAsOf" TIMESTAMPTZ(3),
    "lastEventSeq" INTEGER NOT NULL DEFAULT 0,
    "lastStatusEventSeq" INTEGER,
    "lastConfirmedEventId" UUID,
    "lastConfirmedByMembershipId" UUID,
    "lastConfirmedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PatientClinicalSign_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PatientClinicalSign_clinicId_patientId_signDefinitionId_key"
    ON "PatientClinicalSign"("clinicId", "patientId", "signDefinitionId");

CREATE INDEX IF NOT EXISTS "PatientClinicalSign_clinicId_patientId_idx"
    ON "PatientClinicalSign"("clinicId", "patientId");

-- Immutable observation event log ---------------------------------------

CREATE TABLE IF NOT EXISTS "PatientClinicalSignObservation" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "signDefinitionId" UUID NOT NULL,
    "eventType" "ClinicalSignEventType" NOT NULL,
    "observedStatus" "ClinicalSignStatus",
    "sourcesObservation" TEXT[] NOT NULL,
    "originType" "ClinicalSignObservationOrigin" NOT NULL,
    "originRef" VARCHAR(160),
    "documentedByMembershipId" UUID NOT NULL,
    "documentedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "eventSeq" INTEGER NOT NULL,
    "supersedesEventId" UUID,
    "confirmsEventId" UUID,
    "clearsEventId" UUID,
    "reasonEventId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PatientClinicalSignObservation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PatientClinicalSignObservation_clinicId_patientId_signDefinitionId_eventSeq_key"
    ON "PatientClinicalSignObservation"("clinicId", "patientId", "signDefinitionId", "eventSeq");

CREATE INDEX IF NOT EXISTS "PatientClinicalSignObservation_clinicId_patientId_signDefinitionId_idx"
    ON "PatientClinicalSignObservation"("clinicId", "patientId", "signDefinitionId");

CREATE INDEX IF NOT EXISTS "PatientClinicalSignObservation_clinicId_patientId_eventType_idx"
    ON "PatientClinicalSignObservation"("clinicId", "patientId", "eventType");

-- Foreign keys ------------------------------------------------------------

ALTER TABLE "PatientClinicalSign" ADD CONSTRAINT "PatientClinicalSign_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSign" ADD CONSTRAINT "PatientClinicalSign_signDefinitionId_fkey" FOREIGN KEY ("signDefinitionId") REFERENCES "ClinicalSignDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSign" ADD CONSTRAINT "PatientClinicalSign_lastConfirmedByMembershipId_clinicId_fkey" FOREIGN KEY ("lastConfirmedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSignObservation" ADD CONSTRAINT "PatientClinicalSignObservation_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSignObservation" ADD CONSTRAINT "PatientClinicalSignObservation_signDefinitionId_fkey" FOREIGN KEY ("signDefinitionId") REFERENCES "ClinicalSignDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSignObservation" ADD CONSTRAINT "PatientClinicalSignObservation_documentedByMembershipId_clinicId_fkey" FOREIGN KEY ("documentedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSignObservation" ADD CONSTRAINT "PatientClinicalSignObservation_supersedesEventId_fkey" FOREIGN KEY ("supersedesEventId") REFERENCES "PatientClinicalSignObservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSignObservation" ADD CONSTRAINT "PatientClinicalSignObservation_confirmsEventId_fkey" FOREIGN KEY ("confirmsEventId") REFERENCES "PatientClinicalSignObservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSignObservation" ADD CONSTRAINT "PatientClinicalSignObservation_clearsEventId_fkey" FOREIGN KEY ("clearsEventId") REFERENCES "PatientClinicalSignObservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PatientClinicalSignObservation" ADD CONSTRAINT "PatientClinicalSignObservation_reasonEventId_fkey" FOREIGN KEY ("reasonEventId") REFERENCES "PatientClinicalSignObservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
