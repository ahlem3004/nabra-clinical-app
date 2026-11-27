# NABRA — Requirements Analysis (Version 1.0)

**Document Status:** Architecture & Design Review (Pre-Implementation)  
**Classification Legend:**
- **Implemented & Verified:** Present in repository source (`backend/prisma/schema.prisma`, `backend/src/`, `src/web/`, `app/`).
- **Documented, Not Implemented:** Present in Spec v1.0, attached UML, or DTOs, but not wired/persisted in backend/frontend.
- **Proposed Design:** Recommended target architecture in `docs/`.
- **Pending Confirmation:** Technical/product decision awaiting stakeholder sign-off.
- **Pending Clinical Validation:** Clinical protocol/rule/threshold awaiting specialist validation (Spec §14).

**Sources of Truth (in priority order):**
1. *NABRA Clinical Assessment Specification — Version 1.0*
2. *Attached NABRA UML / Domain Diagram*
3. *Current Repository (`backend/prisma/schema.prisma`, `backend/src/`, `src/web/`, `app/`)*

---

## 1. Functional Requirements (FR)

### 1.1 Authentication, Clinics & Access Control
- **FR-01 (Initial Bootstrap):** Support one-time initial system owner + first clinic registration (`BootstrapState`, `RegisterInitialOwnerDto`).
- **FR-02 (Authentication & Sessions):** Professionals (`OWNER`, `ADMIN`, `ORTHOPHONIST`, `ASSISTANT`) must authenticate securely (`email` + `passwordHash` via Argon2) with revocable sessions (`UserSession`).
- **FR-03 (Clinic & Membership Management):** Support multi-tenant clinics (`Clinic`), clinic settings (`ClinicSetting`), member invitations (`Invitation`), and role-based memberships (`ClinicMembership`).
- **FR-04 (Scoped Patient Access):** An `ORTHOPHONIST` or `ASSISTANT` may only access patients in their active clinic who are explicitly assigned to them via an `ACTIVE` `PatientAssignment` (or where clinic policy/role explicitly permits). Authorization must be enforced in backend services and database queries, never only in the UI.
- **FR-05 (User Preferences):** Persist per-user preferences (`locale`: `ar`/`fr`/`en`, `appearance`: `light`/`dark`, `highContrast`, notification/consent/export preferences).

### 1.2 Patient Dossier & Consent
- **FR-06 (Patient Dossier CRUD):** Create, view, search, filter, update, and archive individual patient records (`Patient`, `PatientContact`) with `patientCode`, `firstName`, `lastName`, `dateOfBirth`, `sex` (optional/protocol-dependent), `consultReason`, `referralReason`, `medicalHistory`, `priorConditions`, `medications`, `neurologicalHistory`, `knownDiagnosis` (only if medically established), `knownLesionLocation` (only if medically established), `knownCause`, and `specialistNotes`.
- **FR-07 (Consent Management):** Track granular `Consent` records (`DATA_PROCESSING`, `AUDIO_RECORDING`) with `GRANTED`, `WITHDRAWN`, `EXPIRED` states, timestamps, and revocation/deletion workflows.

### 1.3 Clinical Assessment (8 Domains) & Tasks
- **FR-08 (Assessment Lifecycle):** Create, save in progress, and complete clinical assessments (`Assessment`) linked to a `Patient`, `Clinic`, `AssessmentTemplateVersion`, and responsible `ClinicMembership`.
- **FR-09 (Eight Clinical Domains):** Organize each assessment across 8 domains (`AssessmentDomain` / `AssessmentSection`):
  1. `respiration` (Respiration)
  2. `phonation` (Phonation / Voice)
  3. `resonance` (Resonance)
  4. `articulation` (Articulation)
  5. `prosody` (Prosody)
  6. `oral-motor` (Orofacial Motor Assessment)
  7. `intelligibility` (Intelligibility)
  8. `clinical-signs` / General Clinical Observations
- **FR-10 (Task & Attempt Management):** Each domain contains discrete tasks (`AssessmentTask`) with instructions, date/time, `TaskStatus` (`NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `NOT_PERFORMED`, `IMPOSSIBLE`), attempt count (`TaskAttempt`), measured results with units, and clinician observations.

### 1.4 Adaptive Clinical Questionnaire
- **FR-11 (Single-Question Progressive Flow):** Present one question at a time from a versioned template (`QuestionnaireQuestion`, `QuestionOption`, `BranchingRule`), saving answers (`QuestionnaireAnswer`) progressively.
- **FR-12 (Branching & Missing-Info Follow-up):** Determine the next question dynamically from the current answer (e.g., `Voix soufflée` → follow-up on onset/persistence) and trigger follow-up questions when critical data is missing.
- **FR-13 (Explicit Unknown / Not-Evaluated States):** Every question must allow `NOT_EVALUATED` or `UNKNOWN` without converting them into "normal" or inferring missing values.

### 1.5 Clinical Signs & Observations
- **FR-14 (Free & Structured Observations):** Clinicians can create, edit, and delete `ClinicalObservation` records linked to a specific `Assessment`, domain/section, task, or examination.
- **FR-15 (Clinical Signs Registry):** Document standardized `ClinicalSign` items (Voice, Resonance, Articulation, Prosody, Respiration, Orofacial Motor) with status (`OBSERVED`, `ABSENT_AFTER_ASSESSMENT`, `NOT_EVALUATED`, `UNKNOWN`) and explicit source linkage (task, exam, or observation).

### 1.6 Audio Recording & DSP Analysis
- **FR-16 (Consent-Gated Audio Recording):** Audio recording (`AudioRecording`) is strictly blocked unless an active `AUDIO_RECORDING` `Consent` exists for the patient.
- **FR-17 (Async DSP Job & Measurements):** Submit consented recordings to a `DspJob` queue, store `DspResult` (recording quality check, algorithm version, caveats/limitations) and `DspMeasurement` items (`F0`, intensity, duration, jitter, shimmer, HNR, speech rate, pause duration, vocal interruptions, syllable repetition regularity) always paired with units and time bounds.

### 1.7 Clinical Profile Comparison, Severity & Reporting
- **FR-18 (Rule-Based Profile Comparison — Pending Clinical Validation):** Compare documented signs/results against explicit rules for the 7 dysarthria profiles (`Flaccid`, `Spastic`, `Ataxic`, `Hypokinetic`, `Hyperkinetic`, `Unilateral UMN`, `Mixed`) plus `Undetermined`, outputting compatible findings, conflicting findings, missing information, and candidate profiles for clinician review.
- **FR-19 (Severity Assessment — Pending Clinical Validation):** Support clinician-recorded severity using a selected validated clinical scale (distinct from intelligibility unless defined by the chosen scale).
- **FR-20 (Clinical Reports & Finalization):** Generate versioned, immutable `ClinicalReport` snapshots (`DRAFT` → `FINALIZED`) containing patient info, 8-domain results, observed/absent/not-evaluated/unknown signs, DSP results with caveats, profile comparison, and clinician-authored conclusion & recommendations.

### 1.8 History, Follow-up & Therapy Separation
- **FR-21 (Longitudinal History):** View past assessments, compare results over time (noting protocol/recording condition changes), and consult finalized reports.
- **FR-22 (Separate Therapy Space):** Record `TherapySession` and `TherapyNote` entries in a separate workflow; therapy outcomes must never automatically feed into diagnostic assessment scores.

---

## 2. Non-Functional Requirements (NFR)

- **NFR-01 (Security & Privacy):** Sensitive health data requires TLS in transit, encrypted storage at rest (DB + object storage for audio), Argon2 password hashing (`minLength: 12`), HTTP-only/secure session tokens, and strict multi-tenant clinic + assignment isolation.
- **NFR-02 (Auditability):** Record `AuditLog` entries for authentication events, patient access/exports, consent grants/withdrawals, assessment completion, report finalization, and audio deletions.
- **NFR-03 (Data Integrity & Traceability):** Restrict cascades (`onDelete: Restrict`) on clinical records; finalized reports store an immutable JSON snapshot so later edits to templates or observations do not alter signed reports.
- **NFR-04 (Localization & Accessibility):** Full RTL/LTR support (`ar`, `fr`, `en`), high-contrast clinical reading mode, and responsive layout across mobile, tablet, and desktop.
- **NFR-05 (Reliability & Async Processing):** DSP extraction must run asynchronously (`DspJob`) with status tracking (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED`) so UI requests remain fast.

---

## 3. User Roles & Permissions

| Role (`ClinicRole`) | Scope & Permitted Actions |
|---|---|
| `OWNER` | Full clinic governance, clinic settings, member invitations, role changes, suspension, audit log review, and clinical access if also practicing (subject to assignment policy). |
| `ADMIN` | Manage clinic memberships, invitations, clinic settings, and patient assignments within the clinic; no clinical sign-off unless holding clinical role. |
| `ORTHOPHONIST` | Create/manage assigned patients, conduct assessments, record observations/signs, manage audio/DSP (with consent), author/finalize clinical reports, record therapy sessions. |
| `ASSISTANT` | Assist with patient intake/scheduling and non-diagnostic administrative tasks as permitted by clinic policy; cannot finalize clinical reports or override clinical conclusions. |

*(Note: Whether `OWNER`/`ADMIN` can view all clinic patient dossiers by default or still require explicit `PatientAssignment` is flagged in `open-questions.md`.)*

---

## 4. Clinical Safety & Validation Constraints

1. **No Autonomous Diagnosis:** NABRA is a clinical decision-support tool; the orthophoniste retains final clinical judgment.
2. **Unknown ≠ Normal:** Unknown information stays `UNKNOWN` / `Inconnu` and is never auto-inferred.
3. **Granular Non-Completion States:** `NOT_EVALUATED`, `NOT_PERFORMED`, and `IMPOSSIBLE` must remain distinct.
4. **Single-Symptom Guard:** No single clinical sign or DSP metric may produce a profile classification or diagnosis.
5. **Hardware & Technical Caveats:** A standard microphone cannot measure real expiratory airflow or nasalance; DSP values must display units, recording quality, and measurement limitations.
6. **Therapy Separation:** Therapy session outcomes must never auto-populate diagnostic assessment scores.
7. **Consent & Deletion:** Audio recording requires active `AUDIO_RECORDING` consent; withdrawal must block new recordings and trigger defined retention/deletion handling.
8. **Pending Clinical Validation:** All items in Spec §14 remain **Pending Clinical Validation** (task protocols, patient instructions, attempt counts, recording conditions, rating scales, normative reference values, severity calculation method, profile comparison weights/rules, `Undetermined` criteria, and flaccid dysarthria handwritten notes verification).

---

## 5. Confirmed Requirements vs. Assumptions & Open Questions

- **Confirmed:** PostgreSQL + Prisma 7 + NestJS 12 backend; React + Vite + Tailwind CSS web frontend; `BootstrapState` one-time initial owner registration; `User`, `Clinic`, `ClinicMembership`, `Patient`, `PatientAssignment` core isolation model; 8 assessment domains; adaptive single-question flow; separate therapy space; consent-gated audio/DSP.
- **Assumptions / Open Questions (see `open-questions.md`):** Auth transport (JWT vs. opaque session cookie), object storage provider (S3/MinIO), DSP worker runtime (Python/FastAPI vs. Node worker), `OWNER`/`ADMIN` patient visibility without assignment, consent withdrawal deletion vs. retention policy, and all 10 clinical validation items.

---

## 6. MVP Scope vs. Later-Phase Features

| Phase | Included Capabilities |
|---|---|
| **MVP (Phase 1)** | Initial owner bootstrap, auth/sessions, clinic memberships & invitations, patient dossier + assignments + consent, 8-domain assessment & task tracking, adaptive questionnaire, clinical signs & observations, basic clinical report preview & manual finalization, separate therapy session logging, audit logs. |
| **Later Phases (Phase 2+)** | Real-time/uploaded audio capture + object storage + async DSP worker pipeline, validated rule-based profile comparison engine (once rules are clinically validated), validated severity scales, longitudinal multi-assessment comparison charts, PDF export/print-ready signed reports. |