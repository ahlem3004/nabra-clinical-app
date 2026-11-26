-- NABRA: Add audio/DSP, assessment templates and therapy notes (additive).
-- Adds the models documented in docs/uml/erd.mmd that were not yet migrated.

-- CreateEnum
CREATE TYPE "AudioStatus" AS ENUM ('UPLOADING', 'READY', 'PROCESSING', 'COMPLETED', 'FAILED', 'DELETED');

-- CreateEnum
CREATE TYPE "DspJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DspQualityStatus" AS ENUM ('PENDING', 'QUALITY_OK', 'LOW_QUALITY', 'FAILED');

-- AlterTable Assessment: optional template version reference
ALTER TABLE "Assessment" ADD COLUMN "templateVersionId" UUID;

-- AlterTable Consent: composite uniqueness to support same-clinic FKs
CREATE UNIQUE INDEX "Consent_id_clinicId_key" ON "Consent"("id", "clinicId");

-- CreateTable AssessmentTemplate
CREATE TABLE "AssessmentTemplate" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "AssessmentTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessmentTemplate_code_key" ON "AssessmentTemplate"("code");

-- CreateTable AssessmentTemplateVersion
CREATE TABLE "AssessmentTemplateVersion" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "definition" JSONB NOT NULL DEFAULT '{}',
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "AssessmentTemplateVersion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessmentTemplateVersion_templateId_version_key" ON "AssessmentTemplateVersion"("templateId", "version");
CREATE INDEX "AssessmentTemplateVersion_templateId_published_idx" ON "AssessmentTemplateVersion"("templateId", "published");
ALTER TABLE "AssessmentTemplateVersion" ADD CONSTRAINT "AssessmentTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "AssessmentTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable AudioRecording
CREATE TABLE "AudioRecording" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "taskId" UUID,
    "consentId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" VARCHAR(64) NOT NULL,
    "fileSizeBytes" BIGINT NOT NULL,
    "durationMs" INTEGER,
    "status" "AudioStatus" NOT NULL DEFAULT 'UPLOADING',
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "AudioRecording_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AudioRecording_storageKey_key" ON "AudioRecording"("storageKey");
CREATE UNIQUE INDEX "AudioRecording_id_clinicId_key" ON "AudioRecording"("id", "clinicId");
CREATE INDEX "AudioRecording_clinicId_assessmentId_idx" ON "AudioRecording"("clinicId", "assessmentId");
CREATE INDEX "AudioRecording_clinicId_status_idx" ON "AudioRecording"("clinicId", "status");
ALTER TABLE "AudioRecording" ADD CONSTRAINT "AudioRecording_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AudioRecording" ADD CONSTRAINT "AudioRecording_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "AssessmentTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AudioRecording" ADD CONSTRAINT "AudioRecording_consentId_clinicId_fkey" FOREIGN KEY ("consentId", "clinicId") REFERENCES "Consent"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable DspJob
CREATE TABLE "DspJob" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "audioRecordingId" UUID NOT NULL,
    "status" "DspJobStatus" NOT NULL DEFAULT 'PENDING',
    "algorithmVersion" TEXT,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DspJob_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DspJob_clinicId_status_createdAt_idx" ON "DspJob"("clinicId", "status", "createdAt");
CREATE INDEX "DspJob_audioRecordingId_idx" ON "DspJob"("audioRecordingId");
ALTER TABLE "DspJob" ADD CONSTRAINT "DspJob_audioRecordingId_clinicId_fkey" FOREIGN KEY ("audioRecordingId", "clinicId") REFERENCES "AudioRecording"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable DspResult
CREATE TABLE "DspResult" (
    "id" UUID NOT NULL,
    "dspJobId" UUID NOT NULL,
    "qualityStatus" "DspQualityStatus" NOT NULL DEFAULT 'PENDING',
    "resultMetadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DspResult_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DspResult_dspJobId_key" ON "DspResult"("dspJobId");
ALTER TABLE "DspResult" ADD CONSTRAINT "DspResult_dspJobId_fkey" FOREIGN KEY ("dspJobId") REFERENCES "DspJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable DspMeasurement
CREATE TABLE "DspMeasurement" (
    "id" UUID NOT NULL,
    "dspResultId" UUID NOT NULL,
    "metricCode" VARCHAR(64) NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" VARCHAR(32) NOT NULL,
    "timeStartMs" INTEGER,
    "timeEndMs" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DspMeasurement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DspMeasurement_dspResultId_idx" ON "DspMeasurement"("dspResultId");
ALTER TABLE "DspMeasurement" ADD CONSTRAINT "DspMeasurement_dspResultId_fkey" FOREIGN KEY ("dspResultId") REFERENCES "DspResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable TherapyNote
CREATE TABLE "TherapyNote" (
    "id" UUID NOT NULL,
    "therapySessionId" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TherapyNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TherapyNote_therapySessionId_idx" ON "TherapyNote"("therapySessionId");
ALTER TABLE "TherapyNote" ADD CONSTRAINT "TherapyNote_therapySessionId_fkey" FOREIGN KEY ("therapySessionId") REFERENCES "TherapySession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable Assessment: template version FK
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "AssessmentTemplateVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
