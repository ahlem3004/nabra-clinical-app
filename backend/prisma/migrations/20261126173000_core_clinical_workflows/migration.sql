-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SexType" AS ENUM ('FEMALE', 'MALE', 'UNSPECIFIED');

-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM ('DATA_PROCESSING', 'AUDIO_RECORDING');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('GRANTED', 'WITHDRAWN', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'NOT_PERFORMED', 'IMPOSSIBLE');

-- CreateEnum
CREATE TYPE "ResponseState" AS ENUM ('ANSWERED', 'NOT_EVALUATED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "SignStatus" AS ENUM ('OBSERVED', 'ABSENT_AFTER_ASSESSMENT', 'NOT_EVALUATED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'FINALIZED');

-- CreateEnum
CREATE TYPE "TherapySessionStatus" AS ENUM ('RECORDED', 'ARCHIVED');

-- AlterTable Clinic
ALTER TABLE "Clinic" ADD COLUMN "slug" TEXT,
ADD COLUMN "address" TEXT,
ADD COLUMN "phone" TEXT;
CREATE UNIQUE INDEX "Clinic_slug_key" ON "Clinic"("slug");

-- AlterTable Patient
ALTER TABLE "Patient" ADD COLUMN "patientCode" VARCHAR(40),
ADD COLUMN "sex" "SexType" NOT NULL DEFAULT 'UNSPECIFIED',
ADD COLUMN "phone" TEXT,
ADD COLUMN "email" TEXT,
ADD COLUMN "address" TEXT,
ADD COLUMN "consultReason" TEXT,
ADD COLUMN "referralReason" TEXT,
ADD COLUMN "medicalHistory" TEXT,
ADD COLUMN "priorConditions" TEXT,
ADD COLUMN "medications" TEXT,
ADD COLUMN "neurologicalHistory" TEXT,
ADD COLUMN "knownDiagnosis" TEXT,
ADD COLUMN "knownLesionLocation" TEXT,
ADD COLUMN "knownCause" TEXT,
ADD COLUMN "specialistNotes" TEXT;
CREATE UNIQUE INDEX "Patient_clinicId_patientCode_key" ON "Patient"("clinicId", "patientCode");

-- CreateTable UserSession
CREATE TABLE "UserSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "activeClinicId" UUID,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserSession_tokenHash_key" ON "UserSession"("tokenHash");
CREATE INDEX "UserSession_userId_revokedAt_idx" ON "UserSession"("userId", "revokedAt");
CREATE INDEX "UserSession_expiresAt_idx" ON "UserSession"("expiresAt");
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable UserPreference
CREATE TABLE "UserPreference" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "locale" VARCHAR(8) NOT NULL DEFAULT 'ar',
    "appearance" VARCHAR(16) NOT NULL DEFAULT 'light',
    "highContrast" BOOLEAN NOT NULL DEFAULT false,
    "microphoneConsentRequired" BOOLEAN NOT NULL DEFAULT true,
    "exportBackup" BOOLEAN NOT NULL DEFAULT false,
    "notifications" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "UserPreference_userId_key" ON "UserPreference"("userId");
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable ClinicSetting
CREATE TABLE "ClinicSetting" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ClinicSetting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClinicSetting_clinicId_key" ON "ClinicSetting"("clinicId");
ALTER TABLE "ClinicSetting" ADD CONSTRAINT "ClinicSetting_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable Invitation
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "invitedByMembershipId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "ClinicRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");
CREATE INDEX "Invitation_clinicId_status_idx" ON "Invitation"("clinicId", "status");
CREATE INDEX "Invitation_email_status_idx" ON "Invitation"("email", "status");
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_invitedByMembershipId_clinicId_fkey" FOREIGN KEY ("invitedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable PatientContact
CREATE TABLE "PatientContact" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "contactName" TEXT NOT NULL,
    "relationship" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    CONSTRAINT "PatientContact_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PatientContact_clinicId_patientId_idx" ON "PatientContact"("clinicId", "patientId");
ALTER TABLE "PatientContact" ADD CONSTRAINT "PatientContact_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable Consent
CREATE TABLE "Consent" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "recordedByMembershipId" UUID NOT NULL,
    "consentType" "ConsentType" NOT NULL,
    "status" "ConsentStatus" NOT NULL DEFAULT 'GRANTED',
    "grantedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3),
    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Consent_clinicId_patientId_consentType_status_idx" ON "Consent"("clinicId", "patientId", "consentType", "status");
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_recordedByMembershipId_clinicId_fkey" FOREIGN KEY ("recordedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable Assessment
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "clinicianMembershipId" UUID NOT NULL,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "assessmentDate" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),
    "generalNotes" TEXT,
    "conclusion" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Assessment_id_clinicId_key" ON "Assessment"("id", "clinicId");
CREATE INDEX "Assessment_clinicId_patientId_assessmentDate_idx" ON "Assessment"("clinicId", "patientId", "assessmentDate");
CREATE INDEX "Assessment_clinicId_clinicianMembershipId_status_idx" ON "Assessment"("clinicId", "clinicianMembershipId", "status");
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_clinicianMembershipId_clinicId_fkey" FOREIGN KEY ("clinicianMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable AssessmentDomain
CREATE TABLE "AssessmentDomain" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "domainCode" VARCHAR(48) NOT NULL,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "AssessmentDomain_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessmentDomain_assessmentId_domainCode_key" ON "AssessmentDomain"("assessmentId", "domainCode");
CREATE INDEX "AssessmentDomain_clinicId_assessmentId_idx" ON "AssessmentDomain"("clinicId", "assessmentId");
ALTER TABLE "AssessmentDomain" ADD CONSTRAINT "AssessmentDomain_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable AssessmentTask
CREATE TABLE "AssessmentTask" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "domainId" UUID NOT NULL,
    "taskCode" VARCHAR(64) NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "measurements" JSONB NOT NULL DEFAULT '{}',
    "notes" TEXT,
    "performedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "AssessmentTask_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessmentTask_domainId_taskCode_key" ON "AssessmentTask"("domainId", "taskCode");
CREATE INDEX "AssessmentTask_clinicId_domainId_idx" ON "AssessmentTask"("clinicId", "domainId");
ALTER TABLE "AssessmentTask" ADD CONSTRAINT "AssessmentTask_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "AssessmentDomain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable QuestionnaireResponse
CREATE TABLE "QuestionnaireResponse" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "questionId" VARCHAR(64) NOT NULL,
    "answerValue" TEXT,
    "responseState" "ResponseState" NOT NULL DEFAULT 'ANSWERED',
    "answeredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuestionnaireResponse_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "QuestionnaireResponse_assessmentId_questionId_key" ON "QuestionnaireResponse"("assessmentId", "questionId");
CREATE INDEX "QuestionnaireResponse_clinicId_assessmentId_idx" ON "QuestionnaireResponse"("clinicId", "assessmentId");
ALTER TABLE "QuestionnaireResponse" ADD CONSTRAINT "QuestionnaireResponse_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable ClinicalSign
CREATE TABLE "ClinicalSign" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "taskId" UUID,
    "domainCode" VARCHAR(48) NOT NULL,
    "signCode" VARCHAR(64) NOT NULL,
    "status" "SignStatus" NOT NULL DEFAULT 'OBSERVED',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ClinicalSign_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ClinicalSign_clinicId_assessmentId_domainCode_idx" ON "ClinicalSign"("clinicId", "assessmentId", "domainCode");
ALTER TABLE "ClinicalSign" ADD CONSTRAINT "ClinicalSign_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClinicalSign" ADD CONSTRAINT "ClinicalSign_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "AssessmentTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable ClinicalObservation
CREATE TABLE "ClinicalObservation" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "taskId" UUID,
    "domainCode" VARCHAR(48) NOT NULL,
    "observation" TEXT NOT NULL,
    "observedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClinicalObservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ClinicalObservation_clinicId_assessmentId_domainCode_idx" ON "ClinicalObservation"("clinicId", "assessmentId", "domainCode");
ALTER TABLE "ClinicalObservation" ADD CONSTRAINT "ClinicalObservation_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClinicalObservation" ADD CONSTRAINT "ClinicalObservation_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "AssessmentTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable ClinicalComparison
CREATE TABLE "ClinicalComparison" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "validationStatus" VARCHAR(32) NOT NULL DEFAULT 'PENDING_VALIDATION',
    "selectedProfile" TEXT,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "clinicianNotes" TEXT,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ClinicalComparison_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClinicalComparison_assessmentId_key" ON "ClinicalComparison"("assessmentId");
ALTER TABLE "ClinicalComparison" ADD CONSTRAINT "ClinicalComparison_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable SeverityAssessment
CREATE TABLE "SeverityAssessment" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "scaleCode" TEXT,
    "clinicianNote" TEXT,
    "intelligibilityNote" TEXT,
    "functionalImpact" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "SeverityAssessment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SeverityAssessment_assessmentId_key" ON "SeverityAssessment"("assessmentId");
ALTER TABLE "SeverityAssessment" ADD CONSTRAINT "SeverityAssessment_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable ClinicalReport
CREATE TABLE "ClinicalReport" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "finalizedByMembershipId" UUID,
    "version" INTEGER NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "snapshot" JSONB NOT NULL DEFAULT '{}',
    "conclusion" TEXT,
    "recommendations" TEXT,
    "generatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizedAt" TIMESTAMPTZ(3),
    CONSTRAINT "ClinicalReport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClinicalReport_assessmentId_version_key" ON "ClinicalReport"("assessmentId", "version");
CREATE INDEX "ClinicalReport_clinicId_assessmentId_idx" ON "ClinicalReport"("clinicId", "assessmentId");
ALTER TABLE "ClinicalReport" ADD CONSTRAINT "ClinicalReport_assessmentId_clinicId_fkey" FOREIGN KEY ("assessmentId", "clinicId") REFERENCES "Assessment"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClinicalReport" ADD CONSTRAINT "ClinicalReport_finalizedByMembershipId_clinicId_fkey" FOREIGN KEY ("finalizedByMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable TherapySession
CREATE TABLE "TherapySession" (
    "id" UUID NOT NULL,
    "clinicId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "clinicianMembershipId" UUID NOT NULL,
    "sessionDate" TIMESTAMPTZ(3) NOT NULL,
    "durationMinutes" INTEGER,
    "goals" TEXT NOT NULL,
    "exercise" TEXT,
    "repetitions" TEXT,
    "notes" TEXT,
    "followUpDate" DATE,
    "recordingConsent" BOOLEAN NOT NULL DEFAULT false,
    "status" "TherapySessionStatus" NOT NULL DEFAULT 'RECORDED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TherapySession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TherapySession_clinicId_patientId_sessionDate_idx" ON "TherapySession"("clinicId", "patientId", "sessionDate");
ALTER TABLE "TherapySession" ADD CONSTRAINT "TherapySession_patientId_clinicId_fkey" FOREIGN KEY ("patientId", "clinicId") REFERENCES "Patient"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TherapySession" ADD CONSTRAINT "TherapySession_clinicianMembershipId_clinicId_fkey" FOREIGN KEY ("clinicianMembershipId", "clinicId") REFERENCES "ClinicMembership"("id", "clinicId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable AuditLog
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "clinicId" UUID,
    "actorUserId" UUID,
    "actorMembershipId" UUID,
    "action" VARCHAR(80) NOT NULL,
    "resourceType" VARCHAR(64) NOT NULL,
    "resourceId" VARCHAR(128) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_clinicId_resourceType_resourceId_createdAt_idx" ON "AuditLog"("clinicId", "resourceType", "resourceId", "createdAt");
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog"("actorUserId", "createdAt");
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorMembershipId_fkey" FOREIGN KEY ("actorMembershipId") REFERENCES "ClinicMembership"("id") ON DELETE SET NULL ON UPDATE CASCADE;
