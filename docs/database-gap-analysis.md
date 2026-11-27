# NABRA — Database & Access-Control Gap Analysis

**Document Status:** Design Review Only — **Do NOT modify `schema.prisma` or run migrations yet.**  
**Classification Legend:** `Implemented & Verified` | `Documented, Not Implemented` | `Proposed Design` | `Pending Confirmation` | `Pending Clinical Validation`

**Inspected Sources:**
- `backend/prisma/schema.prisma` & `backend/prisma/migrations/` (`20261123231654_init_core`, `20261125183815_add_bootstrap_state`) — **Implemented & Verified** (6 models, 6 enums)
- Attached UML Domain Diagram — **Documented, Not Implemented** (24 entities)
- *NABRA Clinical Assessment Specification — Version 1.0*
- Frontend `src/web/state/DemoClinicalStore.tsx` & `src/types/clinical.ts` (in-memory demo only)

---

## 1. Gap Analysis Matrix

| Area / Entity | Prisma Schema (`schema.prisma`) | Attached UML Diagram | Spec v1.0 / Frontend | Status & Action Needed |
|---|---|---|---|---|
| **BootstrapState** | Present (`key`, `ownerUserId`, `completedAt`) | Missing | Needed for initial setup | **Present in DB** — Keep; document in ERD & domain model. |
| **User** | Present (`id`, `email`, `passwordHash`, `firstName`, `lastName`, `status`) | Present | Required | **Present** — Matches. |
| **UserSession** | Missing | Present (`tokenHash`, `expiresAt`, `revokedAt`) | Required for auth | **Missing in DB** — Add `UserSession` for revocable sessions. |
| **UserPreference** | Missing | Present (`language`, `theme`) | Frontend uses `locale`, `appearance`, `highContrast`, `microphoneConsentRequired`, `exportBackup`, `notifications` | **Missing in DB** — Add `UserPreference` aligned with frontend prefs. |
| **Clinic** | Present (`id`, `name`, `status`) | Present (`+slug`, `address`, `phone`) | Multi-clinic support | **Needs Extension** — Add optional `slug` (unique), `address`, `phone`. |
| **ClinicMembership** | Present (`clinicId`, `userId`, `role`, `status`) | Present | Required | **Present** — Matches well (`@@unique([id, clinicId])` enables composite FKs!). |
| **ClinicSetting** | Missing | Present (`settings` JSON) | Clinic-level policies | **Missing in DB** — Add `ClinicSetting` (1:1 with `Clinic`). |
| **Invitation** | Missing | Present (`email`, `role`, `tokenHash`, `expiresAt`) | Invite clinic staff | **Missing in DB** — Add `Invitation` with `status` (`PENDING`, `ACCEPTED`, `REVOKED`, `EXPIRED`). |
| **Patient** | Minimal (`firstName`, `lastName`, `dateOfBirth`, `status`) | Adds `patientCode` | Spec §3 & frontend require `patientCode`, `sex`, `consultReason`, `referralReason`, `medicalHistory`, `priorConditions`, `medications`, `neurologicalHistory`, `knownDiagnosis`, `knownLesionLocation`, `knownCause`, `specialistNotes` | **Needs Change** — Expand `Patient` with `patientCode` (`@@unique([clinicId, patientCode])`) and clinical history fields (nullable/explicit `UNKNOWN` support). |
| **PatientContact** | Missing | Present (`contactName`, `relationship`, `phone`, `email`) | Spec §3 ("Coordonnées utiles") | **Missing in DB** — Add `PatientContact` (also supports patient phone/email/address or emergency contact). |
| **PatientAssignment** | Present (`clinicId`, `patientId`, `assigneeMembershipId`, `assignedByMembershipId`, `status`, `assignedAt`, `endedAt`) | Present (`+assignmentType`, `active`) | Required for access control | **Present** — Keep `status` (`ACTIVE`/`ENDED`) and optionally add `assignmentType` (`PRIMARY`, `SECONDARY`). |
| **Consent** | Missing | Present (`consentType`, `status`, `grantedAt`, `expiresAt`) | Spec §3, §5, §13 (`withdrawnAt` needed) | **Missing in DB** — Add `Consent` with `grantedAt`, `withdrawnAt`, `expiresAt`, `recordedByMembershipId`. |
| **AssessmentTemplate / Version** | Missing | Present (`code`, `name`, `version`, `definition` JSON, `published`) | Spec §4, §7, §14 | **Missing in DB** — Add for versioned 8-domain & adaptive questionnaire definitions. |
| **Assessment** | Missing | Present (`patientId`, `status`, `assessmentDate`, `completedAt`, `generalNotes`) | Spec §4, §5 | **Missing in DB** — Add `Assessment` scoped by `clinicId` + `patientId` + `clinicianMembershipId`. |
| **AssessmentSection / AssessmentDomain** | Missing | `AssessmentSection` present (`sectionCode`, `status`, `answers` JSON, `notes`) | Spec §4 (8 domains) | **Proposed Design (Future Migration)** — Renamed to `AssessmentDomain` in target ERD/API to match Spec §4 terminology (`domainCode`). |
| **AssessmentTask** | Missing | **Missing in UML** | Spec §5 explicitly requires per-task card: name, domain, instructions, date/time, `status` (5 states), `attemptCount`, measured results, observations, linked audio | **Proposed Design (Future Migration)** — Missing in both Prisma & attached UML; required by Spec §5. |
| **QuestionnaireResponse** | Missing | Stored only as `answers` JSON in `AssessmentSection` | Spec §7 requires progressive saving, branching history, and explicit `NOT_EVALUATED` / `UNKNOWN` | **Proposed Design (Future Migration)** — Store structured `QuestionnaireResponse` rows (`questionId`, `answerValue`, `responseState`: `ANSWERED` / `NOT_EVALUATED` / `UNKNOWN`). |
| **ClinicalObservation & ClinicalSign** | Missing | `ClinicalObservation` present (`observation`, `observedAt`) | Spec §6 & §4.8 require editable/deletable signs & observations linked to domain, task, or exam, with `OBSERVED` / `ABSENT_AFTER_ASSESSMENT` / `NOT_EVALUATED` / `UNKNOWN` | **Proposed Design (Future Migration)** — Add `ClinicalObservation` and `ClinicalSign` linked to `Assessment` and optionally `AssessmentTask`. |
| **AudioRecording** | Missing | Present (`storageKey`, `mimeType`, `fileSizeBytes`, `durationMs`, `status`) | Spec §4, §8, §13 (must link to `Consent` & optionally `AssessmentTask`) | **Proposed Design (Future Migration)** — Add `AudioRecording` with `consentId`, `taskId` (nullable), `deletedAt` (for revocation/deletion). |
| **DspJob / DspResult / DspMeasurement** | Missing | Present | Spec §8 (units, recording quality, caveats/limitations) | **Proposed Design (Future Migration)** — Add `DspJob`, `DspResult` (`qualityStatus`, `resultMetadata` caveats), `DspMeasurement` (`metricCode`, `value`, `unit`, `timeStartMs`, `timeEndMs`). |
| **ClinicalComparison** | Missing | **Missing in UML** | Spec §9 (7 dysarthria profiles + `Undetermined`, rule-based explicit comparison) | **Pending Clinical Validation (Future Migration)** — Store `validationStatus`, `selectedProfile`, `evidence` JSON, `clinicianNotes`, `confirmed`. |
| **SeverityAssessment** | Missing | **Missing in UML** | Spec §10 (protocol-bound severity, distinct from intelligibility) | **Pending Clinical Validation (Future Migration)** — Store `scaleCode`, `clinicianNote`, `intelligibilityNote`, `functionalImpact`. |
| **ClinicalReport** | Missing | Present (`version`, `status`, `snapshot` JSON, `generatedAt`, `finalizedAt`) | Spec §11 | **Missing in DB** — Add `ClinicalReport` with `finalizedByMembershipId` and immutable `snapshot` JSON. |
| **TherapySession & TherapyNote** | Missing | Present (`sessionDate`, `status`, `generalNotes`, `TherapyNote.content`) | Spec §5, §12 (strictly separate from diagnostic scores) | **Missing in DB** — Add `TherapySession` & `TherapyNote` (or embed structured fields on `TherapySession` matching frontend: `durationMinutes`, `goals`, `exercise`, `repetitions`, `followUpDate`, `recordingConsent`). |
| **AuditLog** | Missing | Present (`action`, `resourceType`, `resourceId`, `createdAt`) | Spec §13 | **Missing in DB** — Add `AuditLog` with `clinicId`, `actorUserId`, `actorMembershipId`, `metadata` JSON. |

---

## 2. Recommended Normalization Strategy (Practical vs. Over-Engineered)

- **Separate Relational Tables (Core Entities):** `User`, `UserSession`, `UserPreference`, `Clinic`, `ClinicMembership`, `ClinicSetting`, `Invitation`, `BootstrapState`, `Patient`, `PatientContact`, `PatientAssignment`, `Consent`, `AssessmentTemplate`, `AssessmentTemplateVersion`, `Assessment`, `AssessmentDomain`, `AssessmentTask`, `QuestionnaireResponse`, `ClinicalSign`, `ClinicalObservation`, `AudioRecording`, `DspJob`, `DspResult`, `DspMeasurement`, `ClinicalReport`, `TherapySession`, `TherapyNote`, `AuditLog`.
- **PostgreSQL Enums:** `UserStatus`, `ClinicStatus`, `ClinicRole`, `MembershipStatus`, `InvitationStatus`, `PatientStatus`, `SexType`, `AssignmentStatus`, `ConsentType`, `ConsentStatus`, `AssessmentStatus`, `TaskStatus`, `ResponseState` (`ANSWERED`, `NOT_EVALUATED`, `UNKNOWN`), `SignStatus` (`OBSERVED`, `ABSENT_AFTER_ASSESSMENT`, `NOT_EVALUATED`, `UNKNOWN`), `AudioStatus`, `DspJobStatus`, `DspQualityStatus`, `ReportStatus`, `TherapySessionStatus`.
- **JSONB Fields (Avoids excessive join tables for evolving schemas):**
  - `AssessmentTemplateVersion.definition` (domains, tasks, adaptive questionnaire questions, options, and branching rules — versioned and immutable once published).
  - `AssessmentTask.measurements` (task-specific numeric/unit pairs like expiration duration or syllable count).
  - `DspResult.resultMetadata` (recording quality flags, SNR, caveats/limitations).
  - `ClinicalReport.snapshot` (immutable frozen copy of all report sections at finalization).
  - `ClinicSetting.settings` & `AuditLog.metadata`.
- **External Object Storage (Metadata in DB):** Actual audio binaries (`.wav`/`.webm`/`.m4a`) are stored in encrypted S3-compatible object storage referenced by `AudioRecording.storageKey`, never as `bytea` blobs in PostgreSQL.

---

## 3. Recommended Constraints & Indexes

- **Multi-Tenant Composite Foreign Keys (already started in `schema.prisma`!):**
  - Continue the pattern `@@unique([id, clinicId])` on `ClinicMembership`, `Patient`, `Assessment`, `AudioRecording`, `Consent` so child tables enforce same-clinic integrity at the database level.
- **Unique Constraints:**
  - `User.email`, `Clinic.slug`, `ClinicMembership([clinicId, userId])`, `Patient([clinicId, patientCode])`, `AssessmentDomain([assessmentId, domainCode])`, `ClinicalReport([assessmentId, version])`.
- **Performance Indexes:**
  - `PatientAssignment([clinicId, assigneeMembershipId, status])` — critical for fast authorized-patient queries.
  - `Assessment([clinicId, patientId, assessmentDate])` and `Assessment([clinicId, clinicianMembershipId, status])`.
  - `ClinicalSign([assessmentId, domainCode])` and `ClinicalObservation([assessmentId, taskId])`.
  - `DspJob([status, createdAt])` for worker polling.
  - `AuditLog([clinicId, resourceType, resourceId, createdAt])`.

---

## 4. Database & Backend Access-Control Enforcement

1. **Tenant Scoping:** Every authenticated request resolves `(userId, clinicId, membershipId, role, membershipStatus === ACTIVE)` on the server from the verified session + `ClinicMembership`. Client-supplied `clinicId` or `userId` is never trusted without membership verification.
2. **Patient & Assessment Query Enforcement:**
   - For `ORTHOPHONIST` / `ASSISTANT`, every patient query (`GET /patients`, `GET /patients/:id`, `POST /assessments`, `GET /assessments/:id`, etc.) **must** include an `EXISTS` / `some` filter in Prisma:
     ```ts
     where: {
       id: patientId,
       clinicId: ctx.clinicId,
       assignments: {
         some: {
           assigneeMembershipId: ctx.membershipId,
           status: 'ACTIVE',
         },
       },
     }
     ```
   - Being a member of a clinic does **not** grant access to unassigned patients.
   - `OWNER` / `ADMIN` access to patient clinical data must follow the clinic's explicit policy (see `open-questions.md`).
3. **Consent Gate for Audio:** `POST /assessments/:id/recordings` must verify in a DB transaction that an `ACTIVE` (`GRANTED`, non-withdrawn, non-expired) `Consent` of type `AUDIO_RECORDING` exists for `(clinicId, patientId)`.

---

## 5. Phased Migration Plan (Do Not Execute Yet)

1. **Migration 01 (Auth & Clinic Foundations):** Add `UserSession`, `UserPreference`, `ClinicSetting`, `Invitation`, and `Clinic` optional fields (`slug`, `address`, `phone`).
2. **Migration 02 (Patient Dossier & Consent):** Expand `Patient` (`patientCode`, `sex`, clinical history fields), add `PatientContact` and `Consent`.
3. **Migration 03 (Assessments, Tasks & Adaptive Questionnaire):** Add `AssessmentTemplate`, `AssessmentTemplateVersion`, `Assessment`, `AssessmentDomain`, `AssessmentTask`, `QuestionnaireResponse`, `ClinicalObservation`, `ClinicalSign`.
4. **Migration 04 (Audio & DSP):** Add `AudioRecording`, `DspJob`, `DspResult`, `DspMeasurement`.
5. **Migration 05 (Reports, Therapy & Audit):** Add `ClinicalReport`, `TherapySession`, `TherapyNote`, `AuditLog`.
