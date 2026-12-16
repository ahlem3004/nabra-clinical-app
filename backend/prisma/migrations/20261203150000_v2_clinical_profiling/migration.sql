-- V2 Clinical Profiling (Cahier des charges V2.0) — ADDITIVE migration.
-- Creates the unified clinical-signs dictionary, dysarthria types,
-- documented correspondences, patient sign registry, profiling rules,
-- profiling results, validation history and the original 12-stage fiche
-- tables. No existing table is altered. Dictionary/type/correspondence/rule
-- seeds are applied at runtime by the profiling module from the single
-- source of truth (backend/src/profiling/clinical-dictionary.ts), idempotently.
-- Status values are enforced at the application layer (DTO validation).

CREATE TABLE "SourceScientifique" (
    "id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "citation" TEXT NOT NULL,
    "url" TEXT,
    "annee" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SourceScientifique_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SourceScientifique_key_key" ON "SourceScientifique"("key");

CREATE TABLE "TypeDysarthrie" (
    "id" UUID NOT NULL,
    "typeId" VARCHAR(8) NOT NULL,
    "nomFr" VARCHAR(160) NOT NULL,
    "nomAr" VARCHAR(160) NOT NULL,
    "descriptionFr" TEXT,
    "descriptionAr" TEXT,
    "deriveDeCombinaisons" BOOLEAN NOT NULL DEFAULT false,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TypeDysarthrie_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TypeDysarthrie_typeId_key" ON "TypeDysarthrie"("typeId");

CREATE TABLE "SigneClinique" (
    "id" UUID NOT NULL,
    "signId" VARCHAR(16) NOT NULL,
    "categorie" VARCHAR(8) NOT NULL,
    "nomFr" VARCHAR(200) NOT NULL,
    "nomAr" TEXT,
    "definitionFr" TEXT,
    "definitionAr" TEXT,
    "typeObservation" VARCHAR(32) NOT NULL,
    "referenceId" TEXT,
    "statutValidation" VARCHAR(32) NOT NULL DEFAULT 'PENDING_VALIDATION',
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SigneClinique_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SigneClinique_signId_key" ON "SigneClinique"("signId");
CREATE INDEX "SigneClinique_categorie_idx" ON "SigneClinique"("categorie");

CREATE TABLE "CorrespondanceSigneType" (
    "id" UUID NOT NULL,
    "signId" VARCHAR(16) NOT NULL,
    "typeId" VARCHAR(8) NOT NULL,
    "natureAssociation" VARCHAR(32) NOT NULL DEFAULT 'documentee',
    "justification" TEXT,
    "referenceKey" VARCHAR(64) NOT NULL,
    "statutValidation" VARCHAR(32) NOT NULL DEFAULT 'PENDING_VALIDATION',
    "version" INTEGER NOT NULL DEFAULT 1,
    "valideParMembershipId" UUID,
    "valideAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrespondanceSigneType_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CorrespondanceSigneType_signId_typeId_key" ON "CorrespondanceSigneType"("signId", "typeId");
CREATE INDEX "CorrespondanceSigneType_typeId_statutValidation_idx" ON "CorrespondanceSigneType"("typeId", "statutValidation");

CREATE TABLE "PatientSigne" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "signId" VARCHAR(16) NOT NULL,
    "statutClinique" VARCHAR(16) NOT NULL,
    "localisation" TEXT,
    "lateralite" TEXT,
    "temporalite" TEXT,
    "contexte" TEXT,
    "sourcesObservation" JSONB NOT NULL DEFAULT '[]',
    "commentaire" TEXT,
    "dateObservation" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valideParMembershipId" UUID,
    "valideAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PatientSigne_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PatientSigne_clinicId_patientId_signId_key" ON "PatientSigne"("clinicId", "patientId", "signId");
CREATE INDEX "PatientSigne_clinicId_patientId_idx" ON "PatientSigne"("clinicId", "patientId");

CREATE TABLE "RegleProfilage" (
    "id" UUID NOT NULL,
    "typeId" VARCHAR(8) NOT NULL,
    "signesRequis" JSONB NOT NULL DEFAULT '[]',
    "signesCompatibles" JSONB NOT NULL DEFAULT '[]',
    "signesContradictoires" JSONB NOT NULL DEFAULT '[]',
    "conditionsCliniques" JSONB NOT NULL DEFAULT '{}',
    "referenceKey" VARCHAR(64) NOT NULL,
    "statutValidation" VARCHAR(32) NOT NULL DEFAULT 'PENDING_VALIDATION',
    "versionRegle" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegleProfilage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RegleProfilage_typeId_versionRegle_key" ON "RegleProfilage"("typeId", "versionRegle");

CREATE TABLE "ResultatProfilage" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "ficheEvaluationId" UUID,
    "typePropose" VARCHAR(8),
    "justification" JSONB NOT NULL,
    "signesSoutenant" JSONB NOT NULL DEFAULT '[]',
    "signesContradictoires" JSONB NOT NULL DEFAULT '[]',
    "donneesManquantes" JSONB NOT NULL DEFAULT '[]',
    "statutProfil" VARCHAR(16) NOT NULL DEFAULT 'PROPOSE',
    "typeFinal" VARCHAR(8),
    "commentaire" TEXT,
    "orthophonisteMembershipId" UUID NOT NULL,
    "engineAlgorithmVersion" TEXT,
    "dateProfilage" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResultatProfilage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ResultatProfilage_clinicId_patientId_dateProfilage_idx" ON "ResultatProfilage"("clinicId", "patientId", "dateProfilage");

CREATE TABLE "HistoriqueValidation" (
    "id" UUID NOT NULL,
    "clinicId" UUID,
    "entityType" VARCHAR(48) NOT NULL,
    "entityId" VARCHAR(64) NOT NULL,
    "action" VARCHAR(48) NOT NULL,
    "fromStatut" VARCHAR(32),
    "toStatut" VARCHAR(32),
    "actorMembershipId" UUID,
    "actorUserId" UUID,
    "commentaire" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoriqueValidation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HistoriqueValidation_entityType_entityId_idx" ON "HistoriqueValidation"("entityType", "entityId");

CREATE TABLE "FicheEvaluation" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "clinicianMembershipId" UUID NOT NULL,
    "statut" VARCHAR(16) NOT NULL DEFAULT 'BROUILLON',
    "dateEvaluation" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FicheEvaluation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FicheEvaluation_clinicId_patientId_dateEvaluation_idx" ON "FicheEvaluation"("clinicId", "patientId", "dateEvaluation");

CREATE TABLE "FicheStageReponse" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "ficheId" UUID NOT NULL,
    "stageNo" INTEGER NOT NULL,
    "stageKey" VARCHAR(48) NOT NULL,
    "responses" JSONB NOT NULL DEFAULT '{}',
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FicheStageReponse_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FicheStageReponse_ficheId_stageNo_key" ON "FicheStageReponse"("ficheId", "stageNo");
CREATE INDEX "FicheStageReponse_clinicId_ficheId_idx" ON "FicheStageReponse"("clinicId", "ficheId");

-- Foreign keys (Restrict by default — clinical reference data is never
-- silently removed; stage responses cascade with their fiche).
ALTER TABLE "CorrespondanceSigneType" ADD CONSTRAINT "CorrespondanceSigneType_signId_fkey" FOREIGN KEY ("signId") REFERENCES "SigneClinique"("signId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CorrespondanceSigneType" ADD CONSTRAINT "CorrespondanceSigneType_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "TypeDysarthrie"("typeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RegleProfilage" ADD CONSTRAINT "RegleProfilage_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "TypeDysarthrie"("typeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FicheStageReponse" ADD CONSTRAINT "FicheStageReponse_ficheId_fkey" FOREIGN KEY ("ficheId") REFERENCES "FicheEvaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
