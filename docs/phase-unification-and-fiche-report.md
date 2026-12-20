# NABRA — Unified 65-Sign / D01–D07 System & 18-Page Fiche Documentation

## 1. Unified Clinical Reference System (65 Signs & D01–D07)
- **Authoritative source:** Production PostgreSQL tables (`SigneClinique`, `TypeDysarthrie`, `CorrespondanceSigneType`, `RegleProfilage`, `SourceScientifique`) exposed read-only via `GET /api/clinical/reference/catalogue` (`SessionGuard` + `ClinicRoleGuard`).
- **65 unique clinical signs across 6 categories:**
  - `RESP` (Respiration): 6 (`RESP001`–`RESP006`)
  - `PHO` (Phonation): 16 (`PHO001`–`PHO016`)
  - `REZ` (Résonance): 4 (`REZ001`–`REZ004`)
  - `ART` (Articulation): 4 (`ART001`–`ART004`)
  - `PRO` (Prosodie): 9 (`PRO001`–`PRO009`)
  - `NEU` (Signes neuromoteurs): 26 (`NEU001`–`NEU026`)
- **7 clinical dysarthria types (`TypeDysarthrie`):** `D01` (Flasque), `D02` (Spastique), `D03` (Ataxique), `D04` (Hypokinétique), `D05` (Hyperkinétique), `D06` (Unilatérale du motoneurone supérieur), and `D07` (Mixte — derived-only when 2+ distinct validated non-derived types qualify).
- **`UNDETERMINED`:** Strictly a profiling outcome, never an eighth clinical type.

## 2. Clinical Validation Safeguards & Historical Data Preservation
- `evaluateUnifiedProfiling` (`nabra-classification-2.1.0`) prioritizes `CorrespondanceSigneType` and `RegleProfilage` rows whose `statutValidation === 'VALIDATED'`. When no rules are `VALIDATED` yet, it transparently runs **provisional analysis** (`isProvisional: true`, `validationStatus: 'PROVISIONAL_PENDING_VALIDATION'`) on documented `PENDING_VALIDATION` rows while ignoring `REJECTED` and `NEEDS_REVIEW` rows.
- All 70 correspondences and 7 rules in production remain `PENDING_VALIDATION` in the database until explicitly reviewed via `PATCH /api/clinical/reference/correspondences/:id/validation` or `PATCH /api/clinical/reference/rules/:id/validation` (`PENDING_VALIDATION | VALIDATED | REJECTED | NEEDS_REVIEW`).
- `NOT_EVALUATED` and `UNKNOWN` are never coerced to `ABSENT_AFTER_ASSESSMENT`.
- Clinician confirmation (`POST .../decision`) is a separate final act that locks the assessment (`decisionStatus = 'CONFIRMED'`) and never overwrites `engineSuggestion`.
- Historical `ClinicalSign` (84 rows) and `DysarthriaClassification` (2 `CONFIRMED` rows) remain preserved; legacy subtype labels (`flaccid`, `ataxic`, etc.) and legacy signs render safely in read-only history views.

## 3. Roles & Permissions
- `ClassificationController`:
  - `GET /api/assessments/:assessmentId/dysarthria-classification` — clinic-scoped read (`assessmentAccessWhere`).
  - `PUT .../findings`, `POST .../analyze`, `POST .../decision` — restricted to `@Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')` via `ClinicRoleGuard` and `assessmentWriteWhere`; `ASSISTANT` is blocked (`403 Forbidden`) from clinical classification writes.
- `UnifiedReferenceController`: `GET /api/clinical/reference/catalogue` — authenticated read-only access; `PATCH /api/clinical/reference/correspondences/:id/validation` and `PATCH /api/clinical/reference/rules/:id/validation` restricted to `@Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')` with audit logging.

## 4. 18-Page Fiche d’Évaluation & Assessment Workflow
- **Pages 1–2 (Intake):** Patient demographics, consultation reason options, medical history, symptom onset date, medical evaluation/exams, imaging modalities & report (`20261221000000_patient_intake_sections`, already applied in production).
- **Pages 3–8:** Respiration (`respiration`), Phonation/Voice (`phonation`), Resonance (`resonance`), and Bucco-linguo-facial motricity + 6 motor sequences (`oral-motor`) persisted via `QuestionnaireResponse`.
- **Pages 10–18:**
  - Pages 10–11: Articulation (10 consonant groups, 3 vowels, 3 error types, 29 exact syllable stimuli including duplicate `/ré/`).
  - Pages 12–14: Nonword repetition structure (2, 3, 4 syllables) — **pending original PDF pages 12–14**; no nonwords invented.
  - Page 15: Prosody (8 criteria) + DDK AMR (4) & SMR (3).
  - Page 16: Automatic speech series (3 exercises × 6 criteria).
  - Page 17: Spontaneous speech (words per minute, latency, 7 clinical indicators, notes) — **3 supplied images integrated** (`spontaneous-speech-1-sleeping-bed.jpg`, `spontaneous-speech-2-burning-house.jpg`, `spontaneous-speech-3-kitchen-scene.jpg`) with per-scene observation fields (no 4th placeholder).
  - Page 18: Intelligibility (8 questions + observations).

## 5. Multilingual Support & Audio Recording
- **Multilingual / RTL:** Full Arabic (`dir="rtl"`), French (`dir="ltr"`), and English (`dir="ltr"`) support across the fiche sections and 65-sign / `D01`–`D07` UI.
- **Audio recording (`VoiceRecordingScreen`):** Browser `MediaRecorder` / `getUserMedia` permission handling, start/pause/resume/stop controls, WAV encoding, clinic-scoped upload & playback (`/api/recordings/:id/binary`), consent verification, and Praat/DSP integration — no public unauthenticated audio exposure.

## 6. Pending Items & Production Reminders
- **Clinical source material still required:** Original PDF pages 12–14 nonword lists.
- **Clinical validation:** Clinician validation of the 70 `CorrespondanceSigneType` and 7 `RegleProfilage` rows before enabling automated proposals.
- **Production deployment & DB operations (not run automatically):**
  - Merge/push `main` to origin and deploy only upon explicit approval.
  - Rotate the previously exposed PostgreSQL password in the Render Dashboard (`dpg-dc684lh5efls73aquvhg-a`) and update `DATABASE_URL`.
  - Verify/download a complete backup and plan upgrade before the Render free-tier PostgreSQL expiration date (**December 29, 2026**).
