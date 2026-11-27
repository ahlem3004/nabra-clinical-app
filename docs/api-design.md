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
| `POST /api/auth/bootstrap-owner` | One-time initial owner + clinic registration (uses `RegisterInitialOwnerDto`) | **Gated (not public):** requires the deployment-time `BOOTSTRAP_TOKEN` via the `X-Bootstrap-Token` header (constant-time digest comparison). Unset/empty token ⇒ endpoint disabled; valid token still refuses once `BootstrapState` exists. Rate-limited to 3/hour per IP | Req: `{ email, password, firstName, lastName, clinicName }` → Res: `{ userId, clinicId }` | `400` invalid DTO (min 12-char password); `403` token missing/invalid/bootstrap disabled (generic body, indistinguishable failure modes); `409` if `BootstrapState` already exists; `429` over rate limit |
| `POST /api/auth/login` | Authenticate user & open `UserSession` | Public (rate-limited: 10/min per IP, 5/15min per IP+email pair) | Req: `{ email, password }` → Res: `{ id, email, firstName, lastName }` + HTTP-only session cookie | `401` `Invalid credentials` — the identical generic response for unknown email, inactive account, wrong password, AND no ACTIVE membership in an ACTIVE clinic (no enumeration, timing-equalized; **P2b: no session row is created and no login is audited when no eligible membership exists**); `429` over rate limit (message: "Too many requests. Please try again later.") |
| `POST /api/auth/logout` | Revoke current `UserSession` | **Authentication-only (P2b):** valid session + ACTIVE user; no clinic context required | Res: `204` (cookie cleared) | `401` unauthenticated / session invalid / user suspended |
| `GET /api/auth/me` | Current user with ALL ACTIVE memberships (usable without clinic context) | **Authentication-only (P2b)** | Res: user + ACTIVE memberships incl. clinics | `401` unauthenticated / session invalid / user suspended |
| `GET /api/users/me` | Profile with ALL ACTIVE memberships (usable without clinic context) | **Authentication-only (P2b)** | Res: user + ACTIVE memberships incl. clinics | `401` unauthenticated / session invalid / user suspended |
| `POST /api/users/me/active-clinic` | Switch the CURRENT session's active clinic | **Authentication-only (P2b):** target must be an ACTIVE clinic with an ACTIVE membership for the user; conditional update touches ONLY this session row (other sessions unaffected); audited (`CLINIC_SWITCH`, identifiers only) | Req: `{ targetClinicId }` → Res: `{ activeClinicId, membershipId }` | `401` session invalid/expired/revoked or user suspended; `403` `Clinic is not available` — identical generic rejection for unknown clinic, SUSPENDED clinic, or no ACTIVE membership (no state probing) |
| `PATCH /api/users/me/preferences` | Persist `UserPreference` (`locale`, `appearance`, `highContrast`, etc.) | Clinic-context session (P2b: requires a valid active clinic) | Req: `Partial<UserPreference>` → Res: `UserPreference` | `400` invalid enum values; `401` no valid clinic context |

---

## 2. Clinics, Memberships & Invitations (`/api/clinics`)

| Method & Route | Purpose | Permission | Request / Response Shape | Validation & Errors |
|---|---|---|---|---|
| `GET /api/clinics/current` | Get active clinic & `ClinicSetting` | Active `ClinicMembership` | Res: `{ clinic, settings }` | `403` suspended membership/clinic |
| `PATCH /api/clinics/current` | Update clinic details & settings | `OWNER`, `ADMIN` | Req: `{ name?, address?, phone?, settings? }` → Res: `{ clinic, settings }` | `403` insufficient role |
| `GET /api/clinics/current/members` | List clinic members | `OWNER`, `ADMIN` | Res: `ClinicMembership[]` | `403` insufficient role |
| `POST /api/clinics/current/invitations` | Invite professional to clinic | `OWNER`, `ADMIN` — role hierarchy enforced server-side: ADMIN may invite ORTHOPHONIST/ASSISTANT only; OWNER is never grantable via invitations (dedicated transfer endpoint) | Req: `{ email, role }` → Res: `{ invitation, token }` (token shown once for out-of-band delivery) | `400` invalid email; `403` role hierarchy violation; `409` member (ACTIVE/SUSPENDED) already exists or a PENDING invitation already exists (concurrency-safe: transaction-level advisory lock); invitation + audit commit atomically |
| `GET /api/clinics/current/invitations` | List clinic invitations (P2c) | `OWNER`, `ADMIN` | Query: `?status=PENDING\|ACCEPTED\|REVOKED&limit=1..50&offset≥0` → Res: `{ total, limit, offset, invitations[] }` — responses NEVER include token hashes or tokens; a PENDING row past its `expiresAt` is presented as `EXPIRED` (computed, no read-path writes) | `403` insufficient role |
| `POST /api/clinics/current/invitations/:invitationId/revoke` | Revoke a PENDING invitation (P2c) | `OWNER`, `ADMIN` — role hierarchy mirrors creation: an actor may only revoke invitations for roles it could itself grant (ADMIN never touches ADMIN/OWNER-role invitations) | Res: `{ invitation }` (no token material) | `404` unknown or other-clinic invitation (indistinguishable); `403` hierarchy violation; `409` invitation no longer pending (accepted/revoked, incl. concurrent acceptance race — conditional update); `INVITATION_REVOKE` audit is transaction-atomic with the update |
| `POST /api/invitations/accept` | Accept invitation & create membership (existing-user flow only; new-user registration is NOT implemented) | Authenticated **and** the authenticated account's email must match the invitation email (normalized) | Req: `{ token }` → Res: `{ membership }` | `400` invalid/expired token; `403` invitation issued for a different account; `409` already an ACTIVE member, SUSPENDED membership (administrator reactivation required), or invitation already consumed/revoked; acceptance is atomic single-use and never modifies an existing membership; consume + membership + audit commit atomically |
| `PATCH /api/clinics/current/members/:membershipId` | Change role or suspend membership | `OWNER`, `ADMIN` — role hierarchy enforced server-side: actor may only manage members strictly below its rank (OWNER → ADMIN/ORTHOPHONIST/ASSISTANT; ADMIN → ORTHOPHONIST/ASSISTANT); self-modification and OWNER-target changes are forbidden; role grants follow the same rule (OWNER is never grantable here) | Req: `{ role?, status? }` (at least one required) → Res: `ClinicMembership` | `400` empty body (no role/status) or cannot demote last `OWNER` (defense in depth); `403` hierarchy violation |
| `POST /api/clinics/current/ownership/transfer` | Atomic ownership transfer (the only path to OWNER) | `OWNER` only | Req: `{ targetMembershipId }` → Res: `{ previousOwner, newOwner }` | `400` self/inactive/already-OWNER target; `404` target outside clinic; `409` concurrent-transfer loss (initiator no longer ACTIVE OWNER) or target suspended mid-transfer; promotes target to OWNER first, then demotes initiator to ADMIN via conditional updates in one transaction (clinic never lacks an ACTIVE OWNER); transfer + audit commit atomically |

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
| `POST /api/templates`, `GET /api/templates`, template-version routes | Manage the assessment-template library | Valid clinic-context session (P2b) | Standard CRUD shapes | `401` no valid clinic context. **Deferred-isolation limitation (approved decision A):** template DATA remains a GLOBAL SHARED LIBRARY by design — the schema has no clinic ownership on `AssessmentTemplate`/`AssessmentTemplateVersion`, so all clinics share one library and `code` uniqueness is global. Clinic-level template isolation requires a separately approved migration; NOT implemented and NOT claimed |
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
