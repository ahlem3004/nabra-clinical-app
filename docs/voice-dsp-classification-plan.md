# NABRA — Voice Recording, DSP & Dysarthria Classification: Implementation Plan

**Status: ACTIVE PLAN (Phase 0 deliverable). Grounded in the actual repository at
`aff40eb` (PR #10 auth-gate completion MERGED 2026-11-28T08:24Z; PR #11 Prisma
audio-recording→AssessmentTask relation fix MERGED 2026-11-28T10:22Z, which also
regenerated the tracked Prisma client).**

## 0. What already exists (reuse — do not rebuild)

| Asset | State | Reuse |
| --- | --- | --- |
| `AudioRecording` / `DspJob` / `DspResult` / `DspMeasurement` tables | Migration `20261126190000` | Schema is complete for metadata; statuses: AudioStatus (UPLOADING/READY/PROCESSING/COMPLETED/FAILED/DELETED), DspJobStatus, DspQualityStatus (PENDING/QUALITY_OK/LOW_QUALITY/FAILED) |
| `AudioService` | Consent-gated `requestUploadUrl` (refuses without ACTIVE `AUDIO_RECORDING` consent), `confirm` (creates PENDING DspJob), `deleteRecording`, `dspResults` (honest "no worker" caveat) | Extend: real storage, binary endpoints, worker hookup |
| Guards/audit | `SessionGuard`, `ClinicRoleGuard`, `assertRecordingAccess`, `AuditService.recordFor` | Unchanged |
| `AssessmentTask` | taskCode/title/instructions/measurements/notes | Recordings link via `taskId`; sample tasks defined by assessment structure |
| Report pipeline | `buildReportSnapshot()` (server-side, JSONB snapshot; explicit clinical-safety note) | Additive: include classification section |

## 1. Branch/PR strategy (session constraint)

This session is bound to a single working branch (`arena/df8ffa08-nabra-clinical-app`);
creating/switching branches is prohibited by the session policy. Compliance with the
mission's "separate reviewable PRs": **two separate commits — one per phase — and two
separate PRs from this branch** (PR-A: Phase 1; PR-B: Phase 2, opened after PR-A's
commit so each review contains exactly one phase).

## 2. Phase 1 — Real recording, local storage, real DSP (PR-A)

**Recording flow (browser):** explicit user action → `getUserMedia({audio})` →
`MediaRecorder` (webm/opus; Chromium/Kali covered by codec checks) with
start/pause/resume/stop, duration, permission states (NotAllowed/NotFound/NotReadable/
Overconstrained/Security + unsupported codec), playback (object URL), delete/re-record.
On submit: `AudioContext.decodeAudioData` → mono mixdown → 16 kHz resample →
**16-bit PCM WAV encoded client-side** (`wavEncoder.ts`) → authenticated upload with
XHR progress → confirm → poll DSP results. No fake audio anywhere.

**Storage (local dev, no cloud):** `AudioStoragePort` interface + `LocalAudioStorageAdapter`
(files under `AUDIO_STORAGE_DIR` (default `backend/var/audio`, gitignored, outside any
public dir; 0600). Keys keep the `nabra/<clinicId>/<assessmentId>/<uuid>.wav` layout;
path-traversal-proof (UUID-validated segments). New endpoints:
- `POST /api/recordings/:id/binary` — SessionGuard + clinic + `assertRecordingAccess(write)`; raw-body streaming with byte cap (`AUDIO_MAX_UPLOAD_BYTES`, default 25 MiB); RIFF/WAVE magic validation; writes via adapter; audit.
- `GET /api/recordings/:id/binary` — read-authorized stream (`audio/wav`); 404 when missing. **No public/unauthenticated audio access.**
- `requestUploadUrl` now returns the real upload URL + limits (`storageProvider: 'local-dev-filesystem'`); contract otherwise unchanged (extensible → future object-storage adapter).
- `confirm` verifies file existence + full WAV integrity (parser) before READY.

**DSP (genuine, reproducible, versioned):** `backend/src/audio/dsp/` — pure TypeScript,
zero new dependencies: `fft.ts` (radix-2), `wav.ts` (RIFF parser/mono mixdown),
`dsp-engine.ts` — quality gate (clipping %, silence %, RMS dBFS, DC offset, duration,
sample-rate floor) → LOW_QUALITY/FAILED paths that never fabricate values; measurements
(F0 mean/median/min/max/std/range via autocorrelation tracker with parabolic
interpolation; jitter local %/µs; shimmer local dB/%; HNR dB (ACF-based); intensity
dBFS; voiced fraction/duration; pause count/total; AMR/SMR repetition timing via
energy-envelope peaks; CPP dB; spectrogram (downsampled dB matrix) + waveform peaks in
`DspResult.resultMetadata`). Every measurement persists `metricCode`, `value`, `unit`,
`timeStart/EndMs`; `DspJob.algorithmVersion = 'nabra-dsp-1.0.0'`; limitations recorded in
metadata. **Worker:** in-process `DspWorkerService` (claims PENDING → PROCESSING with
SKIP LOCKED, sequential, boot-rescan, enqueue-on-create) — a real processing worker,
swappable for a queue later. **Formants:** LPC-based formant estimation included only if
it passes synthetic-fixture tests; otherwise honestly omitted from v1 (documented).

**Schema impact (Phase 1):** exactly ONE additive migration:
`ALTER TABLE "AudioRecording" ADD COLUMN "speechSampleType" TEXT` — required so the
clinician-selected sample type (sustained vowel / AMR / SMR / reading / connected speech
/ other) is persisted and DSP can label task applicability. Nullable; no data migration;
reversible (drop column).

**Frontend:** `audioApi.ts` (upload w/ progress, fetch binary), `wavEncoder.ts`,
`recorderController.ts` (pure state machine, unit-tested), `VoiceRecordingScreen.tsx`
(route `/assessments/:assessmentId/voice`; sample-type selector with AR/FR/EN
instructions incl. reading passages; consent gate surfaced honestly; results panel with
playback, waveform/spectrogram canvas rendered from the *authorized* fetch, measurement
table with units + quality warnings + algorithm version; clinician interpretation saved
via existing findings-observations endpoint, domainCode `voice-analysis`); workspace
link; FR/EN strings.

## 3. Phase 2 — Dysarthria classification & decision support (PR-B)

- **Schema (ONE additive migration):** `DysarthriaClassification` table — id, clinicId,
  assessmentId (UNIQUE), findings JSONB, engineSuggestion JSONB, engineAlgorithmVersion,
  clinicianDecision JSONB (subtypes[]/mixed/undetermined/justification), decisionStatus
  (TEXT: DRAFT|CONFIRMED), confirmedByMembershipId, confirmedAt, timestamps.
- **Catalogue** (`subtypes.ts`): the 8 recognized subtypes (flaccid, spastic, ataxic,
  hypokinetic, hyperkinetic, UUMN, mixed, undetermined) with definition, motor-speech
  system, perceptual characteristics, oral-motor/physical signs, subsystem profiles
  (respiration/phonation/articulation/resonance/prosody), assessment points,
  differentials, references (ASHA Practice Portal pages; Duffy classification).
  **Sandbox egress note:** ASHA pages are outside this environment's network allowlist —
  catalogue content is grounded in the standard published classification tables and
  cited by URL, flagged `requiresClinicalReview: true`; no invented associations.
- **Engine** (`classification-engine.ts`, pure, transparent): findings =
  `{code, subsystem, value: PRESENT|ABSENT_AFTER_ASSESSMENT|NOT_ASSESSED|UNKNOWN,
  severity?, source: CLINICAL_EXAM|AUDITORY_PERCEPTUAL|ACOUSTIC, notes?}` — **missing ≠ absent**;
  output per candidate: ordinal compatibility (STRONG/MODERATE/WEAK/INSUFFICIENT —
  **no percentages**), supporting[], contradicting[], missing[]; mixed detection across
  distinct etiology groups; explicit insufficient-evidence → undetermined; integrates
  DSP measurements only as source:ACOUSTIC findings when present.
- **Endpoints** (`api/assessments/:assessmentId/dysarthria-classification`):
  GET state · PUT findings · POST analyze (persist suggestion + audit) · POST decision
  (clinician-confirmed; validated against catalogue; never overwritten by the engine).
- **Frontend:** `/assessments/:assessmentId/dysarthria` page (subsystem tabs, finding
  values + severity + source + notes, analyze → evidence lists, decision editor
  accept/reject/change/mixed/undetermined + justification, engine-vs-clinician
  distinction enforced in UI copy and persistence). Report: `buildReportSnapshot`
  includes the classification section (observations vs acoustic vs suggestion vs final
  clinician decision) — additive JSONB content.

## 4. Test plan (both phases)

Backend unit: WAV parser/encoder fixtures; FFT/pitch/jitter/shimmer/HNR/CPP on synthetic
signals (sine @ known F0 ±tolerance, silence, clipped, noisy, synthetic two-formant
vowel via 2-pole resonators); quality gate; storage adapter (tmp dir, traversal, caps);
classification engine (per-subtype patterns → expected candidates; mixed; insufficient
evidence; contradicting evidence); report snapshot section. E2E (fresh isolated DB per
file): recording lifecycle (upload→confirm→READY→job→COMPLETED→measurements→GET binary),
consent refusal, clinic isolation (404), invalid file (bad magic) rejection, oversized
rejection, classification lifecycle (findings→analyze→decision→report snapshot).
Frontend unit: recorder state machine (permission/error branches), WAV encoder,
audioApi paths/progress, decision editor logic, i18n completeness.

## 5. Gates before each PR

backend `npm test`, backend `tsc`, `nest build`, E2E battery (fresh DBs, sequential),
web vitest, `typecheck:web`, `vite build`. Exact results reported per PR.


## Phase 1 implementation record (2026-11-28)

**Delivered** (commit on branch, PR-A):
- `backend/prisma/migrations/20261128120000_audio_speech_sample_type/migration.sql` — additive `speechSampleType TEXT` on `AudioRecording` (schema.prisma updated; access via raw SQL per repo precedent; generated client NOT regenerated in-sandbox due to the binaries.prisma.sh TLS blockade).
- Storage: `audio-tokens.ts` (DI token), `audio-limits.ts` (25 MiB cap via `AUDIO_MAX_UPLOAD_BYTES`, 200 ms–300 s duration bounds), `audio-storage.adapter.ts` (`AudioStoragePort` + `LocalAudioStorageAdapter`, keys `nabra/<clinicId>/<assessmentId>/<uuid>.wav`, path-traversal-proof, 0600 files, under `backend/var/audio`, outside public dirs; object-storage adapter can replace it later).
- Endpoints: `POST /api/recordings/:id/binary` (raw-body middleware scoped to the route, size/MIME/RIFF+parse validation, audited), `GET /api/recordings/:id/binary` (read-access, audited, StreamableFile). `uploadUrl` is now a REAL relative URL + `storageProvider: 'local-dev-filesystem'` + limits. `confirm` verifies stored-file existence + WAV integrity BEFORE READY (rolls back to UPLOADING on failure), prefers server-measured duration, then enqueues DSP.
- DSP: `wav.ts` (strict RIFF/WAVE 16-bit parser), `dsp/fft.ts` (radix-2), `dsp/dsp-engine.ts` (`nabra-dsp-1.0.0`): quality gate (clipping/silence/RMS/duration; FAILED ⇒ NO measurements), F0 (two-pass ACF, smallest-peak rule), jitter/shimmer/HNR (overlap-normalized unwindowed ACF), intensity (dBFS), voiced fraction, pauses (continuous tasks), AMR/SMR envelope repetitions, CPP; spectrogram + waveform peaks in `resultMetadata`. **Formants (F1/F2) deliberately NOT exposed**: fixture tests proved LPC degenerates on synthetic/periodic signals (prediction error → 0, comb fit); limitation recorded instead.
- `dsp-worker.service.ts`: claims PENDING jobs (FOR UPDATE SKIP LOCKED), boot rescan + 3 s poll, persists DspResult/DspMeasurement rows honestly (FAILED jobs recorded with error), updates recording status.
- Frontend: `src/web/audio/wavEncoder.ts` (decode→16 kHz mono→16-bit PCM WAV), `recorderController.ts` (pure FSM; mic active ONLY in recording/paused), `voiceApi.ts` (XHR upload progress, authorized fetch), `VoiceRecordingScreen.tsx` at `/assessments/:assessmentId/voice` (consent gate from backend consents, 6 sample types w/ task instructions, record/pause/resume/stop/cancel, playback before submit, progress, results panel: playback, waveform/spectrogram canvases, measurements table with units + time windows, quality warnings, limitations, algorithm version); workspace link wired; AR/FR/EN strings (`voiceMessages.ts`, parity-tested).

**Verification**: backend unit 271/271 · backend e2e 94/94 (14 files incl. new `voice-dsp.e2e-spec.ts` 8/8, embedded-PG harness :54331, fresh DB per file) · web vitest 135/135 · typecheck:web ✓ · vite build ✓ · nest build ✓.


## §3a. Phase 2 amendment (2026-11-28, stakeholder requirement): ONE specific type

The final screen MUST prominently display ONE most-compatible dysarthria type
whenever evidence suffices — not only a ranked list. The engine's decision
procedure (explicit, versioned, no percentages):

1. **Per-candidate evidence** — for each of the 6 specific types + mixed:
   presentSupport = matching observed criteria; contraFindings = observed
   findings that argue AGAINST the type; coverage = assessed criteria /
   total criteria for that type (NOT_ASSESSED/UNKNOWN never counted as
   absent — missing ≠ absent).
2. **Specific-type threshold** — a type may be declared MOST COMPATIBLE only
   when ALL hold (named constants in the engine, documented rationale):
   - presentSupport >= MIN_PRESENT_SUPPORT (core characteristic signs),
   - support spans >= MIN_DOMAINS domains of the 5-subsystem model,
   - contraFindings <= MAX_CONTRA for that type,
   - coverage >= MIN_COVERAGE (enough of the type's criteria actually assessed),
   - no rival type ties it within TIE_EPSILON on both support and coverage.
3. **Mixed** — declared ONLY when 2+ distinct etiology groups EACH
   independently satisfies rule 2 and their combined criteria are not better
   explained by a single type. The result names the component types.
4. **UNDETERMINED** — when no candidate reaches rule 2, leader/rival tie,
   contradictions dominate, or overall coverage is insufficient. The result
   then lists EXACTLY which additional assessments/findings would resolve it
   (per unassessed domain: the concrete signs to evaluate).
5. **Ranking** — alternatives beneath the primary are ordered by support,
   then coverage; each shows its own supporting/missing/contradicting lists.
6. The clinician confirms / overrides / rejects with justification; the
   engine suggestion is never overwritten and every change is audited.
