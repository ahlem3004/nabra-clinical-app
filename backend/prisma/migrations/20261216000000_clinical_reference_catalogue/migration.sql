-- Phase 2.2-A — Clinical reference catalogue (global reference data ONLY).
--
-- Additive migration: creates the global, clinic-independent reference
-- definitions for the future unified clinical system (65 sign definitions,
-- 7 clinical type definitions D01–D07, 70 proposed sign→type
-- correspondences) plus the clinic-scoped validation/activation records.
--
-- Safety properties:
--   * Additive only: no existing table, column, enum, row or legacy (42-sign
--     classification) structure is modified or dropped.
--   * Global definitions have NO clinicId: they are never duplicated per
--     clinic; clinic-specific decisions live in
--     "ClinicalTypeCorrespondenceActivation" (unique per clinic +
--     correspondence) and are created only by an explicit clinical act in a
--     later phase — never by this migration or by seeding.
--   * Every seeded correspondence row defaults to
--     'PENDING_CLINICAL_VALIDATION'; nothing is clinically active merely by
--     existing.

-- Enums ----------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE "ReferenceValidationStatus" AS ENUM (
    'PENDING_CLINICAL_VALIDATION',
    'VALIDATED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SignCategory" AS ENUM ('RESP', 'PHO', 'REZ', 'ART', 'PRO', 'NEU');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SignObservationType" AS ENUM ('PERCEPTUEL', 'PHYSIQUE_NEUROMOTEUR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CorrespondenceNature" AS ENUM ('DOCUMENTEE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Provenance of imported reference content -----------------------------

CREATE TABLE IF NOT EXISTS "ReferenceSource" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "citation" TEXT NOT NULL,
    "url" TEXT,
    "annee" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReferenceSource_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ReferenceSource_key_key" ON "ReferenceSource"("key");

-- Global sign definitions (65) -----------------------------------------

CREATE TABLE IF NOT EXISTS "ClinicalSignDefinition" (
    "id" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "category" "SignCategory" NOT NULL,
    "nomFr" VARCHAR(200) NOT NULL,
    "nomAr" TEXT,
    "definitionFr" TEXT,
    "definitionAr" TEXT,
    "observationType" "SignObservationType" NOT NULL,
    "validationStatus" "ReferenceValidationStatus" NOT NULL DEFAULT 'PENDING_CLINICAL_VALIDATION',
    "sourceKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClinicalSignDefinition_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClinicalSignDefinition_code_key" ON "ClinicalSignDefinition"("code");

CREATE INDEX IF NOT EXISTS "ClinicalSignDefinition_category_idx" ON "ClinicalSignDefinition"("category");

-- Global clinical type definitions (7, D01–D07) ------------------------

CREATE TABLE IF NOT EXISTS "ClinicalTypeDefinition" (
    "id" UUID NOT NULL,
    "code" VARCHAR(8) NOT NULL,
    "nomFr" VARCHAR(200) NOT NULL,
    "nomAr" TEXT,
    "descriptionFr" TEXT,
    "descriptionAr" TEXT,
    "derivesFromCombinations" BOOLEAN NOT NULL DEFAULT false,
    "validationStatus" "ReferenceValidationStatus" NOT NULL DEFAULT 'PENDING_CLINICAL_VALIDATION',
    "sourceKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClinicalTypeDefinition_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClinicalTypeDefinition_code_key" ON "ClinicalTypeDefinition"("code");

-- Proposed sign→type correspondences (70, global definitions) ----------

CREATE TABLE IF NOT EXISTS "ClinicalSignTypeCorrespondence" (
    "id" UUID NOT NULL,
    "signDefinitionId" UUID NOT NULL,
    "typeDefinitionId" UUID NOT NULL,
    "nature" "CorrespondenceNature" NOT NULL DEFAULT 'DOCUMENTEE',
    "justification" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "validationStatus" "ReferenceValidationStatus" NOT NULL DEFAULT 'PENDING_CLINICAL_VALIDATION',
    "sourceKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClinicalSignTypeCorrespondence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClinicalSignTypeCorrespondence_signDefinitionId_typeDefinitionId_key"
    ON "ClinicalSignTypeCorrespondence"("signDefinitionId", "typeDefinitionId");

CREATE INDEX IF NOT EXISTS "ClinicalSignTypeCorrespondence_typeDefinitionId_idx"
    ON "ClinicalSignTypeCorrespondence"("typeDefinitionId");

-- Clinic-scoped validation / activation decisions ----------------------
-- No rows are created here: a decision is a clinical act performed by a
-- clinic in a later phase (never by migration or seeding).

CREATE TABLE IF NOT EXISTS "ClinicalTypeCorrespondenceActivation" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "correspondenceId" UUID NOT NULL,
    "status" "ReferenceValidationStatus" NOT NULL,
    "activatedAt" TIMESTAMPTZ(3),
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClinicalTypeCorrespondenceActivation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClinicalTypeCorrespondenceActivation_clinicId_correspondenceId_key"
    ON "ClinicalTypeCorrespondenceActivation"("clinicId", "correspondenceId");

CREATE INDEX IF NOT EXISTS "ClinicalTypeCorrespondenceActivation_clinicId_idx"
    ON "ClinicalTypeCorrespondenceActivation"("clinicId");

-- Foreign keys ----------------------------------------------------------

ALTER TABLE "ClinicalSignDefinition" ADD CONSTRAINT "ClinicalSignDefinition_sourceKey_fkey" FOREIGN KEY ("sourceKey") REFERENCES "ReferenceSource"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalTypeDefinition" ADD CONSTRAINT "ClinicalTypeDefinition_sourceKey_fkey" FOREIGN KEY ("sourceKey") REFERENCES "ReferenceSource"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalSignTypeCorrespondence" ADD CONSTRAINT "ClinicalSignTypeCorrespondence_signDefinitionId_fkey" FOREIGN KEY ("signDefinitionId") REFERENCES "ClinicalSignDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalSignTypeCorrespondence" ADD CONSTRAINT "ClinicalSignTypeCorrespondence_typeDefinitionId_fkey" FOREIGN KEY ("typeDefinitionId") REFERENCES "ClinicalTypeDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalSignTypeCorrespondence" ADD CONSTRAINT "ClinicalSignTypeCorrespondence_sourceKey_fkey" FOREIGN KEY ("sourceKey") REFERENCES "ReferenceSource"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ClinicalTypeCorrespondenceActivation" ADD CONSTRAINT "ClinicalTypeCorrespondenceActivation_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ClinicalTypeCorrespondenceActivation" ADD CONSTRAINT "ClinicalTypeCorrespondenceActivation_correspondenceId_fkey" FOREIGN KEY ("correspondenceId") REFERENCES "ClinicalSignTypeCorrespondence"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
