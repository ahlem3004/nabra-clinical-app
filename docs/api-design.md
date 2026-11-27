# NABRA — Backend REST API Plan

**Document Status:** Proposed API Design (Pre-Implementation)  
**Sources of Truth:** `backend/src/main.ts`, `backend/src/app.controller.ts`, `backend/src/auth/dto/register-initial-owner.dto.ts`, `backend/prisma/schema.prisma`, Spec v1.0.  
**Base Prefix:** `/api` (for proposed routes)  
**Existing Backend Convention:** NestJS 12 + `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` (`backend/src/main.ts`).  
**Authentication & Tenant Context:** Every protected endpoint resolves `(userId, clinicId, membershipId, role)` from the authenticated `UserSession` and active `ClinicMembership`.

---

## 0. Currently Implemented vs. Documented Artifacts

| Artifact | Status | Location | Notes |
|---|---|---|---|
| `GET /` | **Implemented & Verified** | `backend/src/app.controller.ts` | Health/hello placeholder returning `AppService.getHello()`. |
| `RegisterInitialOwnerDto` | **Documented / DTO Only (Not Wired)** | `backend/src/auth/dto/register-initial-owner.dto.ts` | Validation DTO exists (`email`, `password` min 12, `firstName`, `lastName`, `clinicName`); no `AuthController` or `AuthService` exists yet. |
| All `/api/*` endpoints below | **Proposed Design (Not Implemented)** | — | Planned REST surface; none are implemented yet. |

---

## 1. Authentication & User Preferences (`/api/auth`, `/api/users`) — *Proposed Design*

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `POST /api/auth/bootstrap-owner` | One-time initial owner + clinic registration (uses `RegisterInitialOwnerDto`) | Public (only while `BootstrapState` is empty) | Req: `{ email, password, firstName, lastName, clinicName }` → Res: `{ user, clinic, membership }` | `400` invalid DTO (min 12-char password); `409` if `BootstrapState` already exists |
| `POST /api/auth/login` | Authenticate user & open `UserSession` | Public | Req: `{ email, password }` → Res: `{ user, memberships, activeClinicId }` + HTTP-only session cookie | `401` invalid credentials; `403` user `SUSPENDED` |
| `POST /api/auth/logout` | Revoke current `UserSession` | Authenticated | Res: `{ ok: true }` | `401` unauthenticated |
| `GET /api/auth/me` | Current user, memberships, active clinic | Authenticated | Res: `{ user, memberships, preferences }` | `401` unauthenticated |
| `PATCH /api/users/me/preferences` | Persist `UserPreference` (`locale`, `appearance`, `highContrast`, etc.) | Authenticated | Req: `Partial<UserPreference>` → Res: `UserPreference` | `400` invalid enum values |

---

## 2. Clinics, Memberships & Invitations (`/api/clinics`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `GET /api/clinics/current` | Get active clinic & `ClinicSetting` | Active `ClinicMembership` | Res: `{ clinic, settings }` | `403` suspended membership/clinic |
| `PATCH /api/clinics/current` | Update clinic details & settings | `OWNER`, `ADMIN` | Req: `{ name?, address?, phone?, settings? }` → Res: `{ clinic, settings }` | `403` insufficient role |
| `GET /api/clinics/current/members` | List clinic members | `OWNER`, `ADMIN` | Res: `ClinicMembership[]` | `403` insufficient role |
| `POST /api/clinics/current/invitations` | Invite professional to clinic | `OWNER`, `ADMIN` | Req: `{ email, role }` → Res: `Invitation` | `409` active member already exists |
| `POST /api/invitations/accept` | Accept invitation & create/activate membership | Public / Authenticated | Req: `{ token, password?, firstName?, lastName? }` → Res: `{ membership }` | `400`/`410` expired or revoked token |
| `PATCH /api/clinics/current/members/:membershipId` | Change role or suspend membership | `OWNER`, `ADMIN` | Req: `{ role?, status? }` → Res: `ClinicMembership` | `403` cannot demote last `OWNER` |

---

## 3. Patients, Assignments & Consent (`/api/patients`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `GET /api/patients` | List/search/filter **assigned** patients (`query`, `status`, `period`) | Active member (`ORTHOPHONIST`, `ASSISTANT`, or `OWNER`/`ADMIN` per policy) | Res: `{ items: Patient[], total }` | Enforces `PatientAssignment.status = ACTIVE` in DB query |
| `POST /api/patients` | Create patient dossier + auto-assign creator + data consent | `ORTHOPHONIST`, `ASSISTANT`, `OWNER`, `ADMIN` | Req: `{ patientCode?, firstName, lastName, dateOfBirth?, sex?, consultReason?, ... }` → Res: `Patient` | `409` duplicate `patientCode` in clinic |
| `GET /api/patients/:patientId` | Get patient dossier, contacts, consents, assignments | Assigned member | Res: `PatientDetail` | `403`/`404` if not assigned in clinic |
| `PATCH /api/patients/:patientId` | Update patient dossier or archive (`status: ARCHIVED`) | Assigned `ORTHOPHONIST` / `OWNER` / `ADMIN` | Req: `Partial<Patient>` → Res: `Patient` | Preserves `UNKNOWN` fields; never infers missing data |
| `POST /api/patients/:patientId/assignments` | Assign patient to another clinic member | `OWNER`, `ADMIN`, or assigned `ORTHOPHONIST` | Req: `{ assigneeMembershipId }` → Res: `PatientAssignment` | `400` assignee not in same active clinic |
| `DELETE /api/patients/:patientId/assignments/:assignmentId` | End (`ENDED`) a patient assignment | `OWNER`, `ADMIN` | Res: `PatientAssignment` | `400` cannot end last active assignment without policy |
| `GET /api/patients/:patientId/consents` | List consent history | Assigned member | Res: `Consent[]` | `403` unassigned |
| `POST /api/patients/:patientId/consents` | Grant `DATA_PROCESSING` or `AUDIO_RECORDING` consent | Assigned `ORTHOPHONIST` / `ASSISTANT` | Req: `{ consentType, expiresAt? }` → Res: `Consent` | `400` invalid `consentType` |
| `POST /api/patients/:patientId/consents/:consentId/withdraw` | Revoke consent & handle linked audio policy | Assigned `ORTHOPHONIST` | Res: `Consent` | Triggers audit log & audio deletion/lock policy |

---

## 4. Assessments & Tasks (`/api/assessments`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `GET /api/assessments` | List assessments for assigned patients (dashboard & history) | Assigned member | Res: `{ items: Assessment[], stats }` | Scoped by `PatientAssignment` |
| `POST /api/assessments` | Start assessment (instantiates 8 `AssessmentDomain`s & default tasks) | Assigned `ORTHOPHONIST` | Req: `{ patientId, templateVersionId? }` → Res: `AssessmentDetail` | `403` unassigned patient |
| `GET /api/assessments/:assessmentId` | Full assessment workspace (8 domains, tasks, counts) | Assigned `ORTHOPHONIST` | Res: `AssessmentDetail` | `403` unassigned |
| `PATCH /api/assessments/:assessmentId/domains/:domainCode` | Update domain status & notes | Assigned `ORTHOPHONIST` | Req: `{ status?, notes? }` → Res: `AssessmentDomain` | `400` invalid `domainCode` |
| `PATCH /api/assessments/:assessmentId/tasks/:taskId` | Update task `status` (5 states), `attemptCount`, `measurements`, `notes` | Assigned `ORTHOPHONIST` | Req: `{ status, attemptCount?, measurements?, notes? }` → Res: `AssessmentTask` | Distinguishes `NOT_PERFORMED` vs `IMPOSSIBLE` |
| `POST /api/assessments/:assessmentId/complete` | Mark assessment `COMPLETED` | Assigned `ORTHOPHONIST` | Res: `Assessment` | Audited in `AuditLog` |

---

## 5. Adaptive Questionnaire (`/api/assessments/:assessmentId/questionnaire`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `GET /api/assessments/:assessmentId/questionnaire/next` | Get current/next question from branching rules + saved responses | Assigned `ORTHOPHONIST` | Res: `{ question, savedResponses, isComplete }` | `404` if assessment not found/unassigned |
| `PUT /api/assessments/:assessmentId/questionnaire/responses` | Save/update answer (`ANSWERED`, `NOT_EVALUATED`, `UNKNOWN`) & get next question | Assigned `ORTHOPHONIST` | Req: `{ questionId, answerValue?, responseState }` → Res: `{ saved, nextQuestion }` | Never coerces `UNKNOWN`/`NOT_EVALUATED` to normal |

---

## 6. Clinical Signs & Observations (`/api/assessments/:assessmentId/findings`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `GET /api/assessments/:assessmentId/signs` | List clinical signs with source task/domain | Assigned `ORTHOPHONIST` | Res: `ClinicalSign[]` | `403` unassigned |
| `POST /api/assessments/:assessmentId/signs` | Record clinical sign (`OBSERVED`, `ABSENT_AFTER_ASSESSMENT`, `NOT_EVALUATED`, `UNKNOWN`) | Assigned `ORTHOPHONIST` | Req: `{ domainCode, signCode, status, taskId?, notes? }` → Res: `ClinicalSign` | `400` invalid `taskId` for assessment |
| `PATCH /api/assessments/:assessmentId/signs/:signId` | Edit clinical sign | Assigned `ORTHOPHONIST` | Req: `Partial<ClinicalSign>` → Res: `ClinicalSign` | `403` unassigned |
| `DELETE /api/assessments/:assessmentId/signs/:signId` | Delete clinical sign | Assigned `ORTHOPHONIST` | Res: `{ ok: true }` | Audited in `AuditLog` |
| `POST /api/assessments/:assessmentId/observations` | Add free observation linked to domain/task | Assigned `ORTHOPHONIST` | Req: `{ domainCode, taskId?, observation }` → Res: `ClinicalObservation` | `400` empty observation |
| `PATCH /api/assessments/:assessmentId/observations/:obsId` | Edit observation | Assigned `ORTHOPHONIST` | Req: `{ observation }` → Res: `ClinicalObservation` | `403` unassigned |
| `DELETE /api/assessments/:assessmentId/observations/:obsId` | Delete observation | Assigned `ORTHOPHONIST` | Res: `{ ok: true }` | Audited |

---

## 7. Audio Recordings & DSP (`/api/assessments/:assessmentId/recordings`, `/api/dsp`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `POST /api/assessments/:assessmentId/recordings/upload-url` | Request pre-signed upload URL (consent-gated) | Assigned `ORTHOPHONIST` | Req: `{ taskId?, mimeType, fileSizeBytes }` → Res: `{ recordingId, uploadUrl }` | **`403` if no active `AUDIO_RECORDING` consent** |
| `POST /api/recordings/:recordingId/confirm` | Confirm upload & enqueue `DspJob` | Assigned `ORTHOPHONIST` | Req: `{ durationMs }` → Res: `{ recording, dspJob }` | `400` invalid state |
| `DELETE /api/recordings/:recordingId` | Soft/hard delete recording & cancel pending DSP | Assigned `ORTHOPHONIST` | Res: `{ ok: true }` | Audited; deletes object from storage |
| `GET /api/assessments/:assessmentId/dsp-results` | List DSP jobs, quality status, caveats, and measurements with units | Assigned `ORTHOPHONIST` | Res: `{ recordings, jobs, results }` | Always includes units & technical limitations |

---

## 8. Clinical Profile Comparison & Severity (`/api/assessments/:assessmentId/comparison`, `/severity`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `GET /api/assessments/:assessmentId/comparison` | Evaluate validated rules (when validated) or return clinician manual comparison | Assigned `ORTHOPHONIST` | Res: `{ validationStatus: 'PENDING_VALIDATION', compatible, conflicting, missing, clinicianSelection }` | Never outputs autonomous diagnosis or unvalidated weights |
| `PUT /api/assessments/:assessmentId/comparison` | Save clinician profile selection, evidence, and confirmation | Assigned `ORTHOPHONIST` | Req: `{ selectedProfile, evidence, clinicianNotes, confirmed }` | `400` if invalid profile enum |
| `PUT /api/assessments/:assessmentId/severity` | Save protocol-bound severity notes/scale | Assigned `ORTHOPHONIST` | Req: `{ scaleCode, clinicianNote, intelligibilityNote, functionalImpact }` | Rejects arbitrary auto-scores |

---

## 9. Reports, History, Therapy & Audit

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `POST /api/assessments/:assessmentId/reports/draft` | Generate draft `ClinicalReport` snapshot | Assigned `ORTHOPHONIST` | Res: `ClinicalReport` | Distinguishes observed, absent, unknown, not-evaluated |
| `POST /api/reports/:reportId/finalize` | Finalize & freeze `ClinicalReport` | Assigned `ORTHOPHONIST` | Req: `{ conclusion, recommendations, confirmed: true }` → Res: `ClinicalReport` | `400` if `confirmed !== true` or missing conclusion |
| `GET /api/patients/:patientId/history` | Longitudinal assessment & report timeline | Assigned `ORTHOPHONIST` | Res: `{ assessments, reports, protocolWarnings }` | Notes protocol/recording condition differences |
| `GET /api/patients/:patientId/therapy-sessions` | List separate therapy sessions | Assigned `ORTHOPHONIST` | Res: `TherapySession[]` | Strictly isolated from diagnostic scores |
| `POST /api/patients/:patientId/therapy-sessions` | Create therapy session & notes | Assigned `ORTHOPHONIST` | Req: `{ sessionDate, durationMinutes?, goals, exercise?, repetitions?, followUpDate?, notes?, recordingConsent }` | Never writes to `Assessment` tables |
| `GET /api/clinics/current/audit-logs` | View clinic audit trail | `OWNER`, `ADMIN` | Res: `AuditLog[]` | Paginated, read-only |
