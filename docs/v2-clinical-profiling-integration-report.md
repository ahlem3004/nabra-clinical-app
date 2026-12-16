# NABRA V2 — Clinical Assessment & Dysarthria Profiling Integration Report

Status: backend vertical COMPLETE (session 1) + frontend Stages 1–3/5 COMPLETE (session 2); Stage 4 delivered honestly within existing contracts (see §11 gaps). Everything uncommitted for review (review-only workflow; no commit/push/PR requested). Branch `arena/df8ffa08-nabra-clinical-app` reconciled onto `origin/main` (`290a595`, the published GSAP/notifications state) before any work; the stale working tree contained nothing that main lacked (verified file-by-file).

## 1. Existing-project audit (Phase A) — implementation matrix

| Requirement (V2.0) | Existing implementation (on main) | Status | Action taken |
|---|---|---|---|
| 12 assessment stages (original fiche) | 8-domain generic assessment (`Assessment`/`AssessmentDomain`/`AssessmentTask`, FR-09) | Missing (different protocol) | New `FicheEvaluation` + `FicheStageReponse` tables + `fiche-content.ts` (12 stages, original order, verbatim FR/AR); backend persistence/resume/complete implemented + e2e-tested; UI pending |
| Patient information (stage 1) | `Patient` + contacts/assignments | Partial (V1 patient, not fiche stage 1) | Fiche stage 1 stores the fiche's own patient-info section verbatim; linked to the existing `Patient` row |
| Clinical signs dictionary (65, RESP/PHO/REZ/ART/PRO/NEU) | `SIGN_CATALOGUE` (Phase-2 codes, trilingual, ~40 signs, includes "normal" entries) — a different vocabulary | Missing as specified | NEW `SigneClinique` table + `clinical-dictionary.ts` single source of truth: exactly 65 signs, verbatim FR, ids/categories/counts asserted by tests; AR labels/definitions = pending client source, never fabricated |
| Seven dysarthria types D01–D07 | `SUBTYPE_PROFILES` (codes flaccid…uumn + mixed/undetermined, different AR names) | Missing as specified | NEW `TypeDysarthrie` table seeded with the client's exact ids + FR/AR names; D07 marked `deriveDeCombinaisons`; no eighth type |
| Signs→types mapping | Hardcoded criteria/contra lists in `subtypes.ts` (per-assessment engine) | Missing as specified (no DB, no per-mapping validation workflow) | NEW `CorrespondanceSigneType` (70 documented pairs, D07 none) + activation workflow (`PENDING_VALIDATION → VALIDATED/REJECTED` by the responsible orthophoniste, historized) |
| Profiling engine | `nabra-classification-1.0.0` (per-assessment, DSP-informed, decision support) | Partial (different ground: assessment-scoped catalogue) | NEW `nabra-profiling-1.0.0` over the V2 dictionary/correspondences/rules with the spec's status model; same transparency philosophy (no scores/percentages; documented constants; `requiresClinicalReview`) |
| AMR/SMR results separate from dictionary | V1 tasks store `measurements` JSON | Missing as specified | Stage-9 structured params stored in fiche stage responses (independent of `Patient_Signes`) and passed to the engine as CONTEXT only (never gates a proposal) |
| Profiling rules table | Code constants | Missing | `RegleProfilage` seeded per type (compatibles = documented lists; requis/contradictoires EMPTY — the source defines none; AMR/SMR conditions preserved verbatim) |
| Patient-level sign registry | `ClinicalSign` per-assessment only | Missing | `PatientSigne`: unique (clinic, patient, sign) — dedup enforced; multi-source preservation; 4 statuses; validation resets on status change |
| Result persistence + validation history | `DysarthriaClassification` per-assessment snapshot | Missing as specified | `ResultatProfilage` (proposal frozen in `justification` JSON; `typeFinal`/`commentaire` separate; `VALIDE/MODIFIE/REFUSE`) + `HistoriqueValidation` |
| Sources + validation history | REFERENCES const in subtypes.ts | Missing | `SourceScientifique` (the client's own ASHA/Duffy-2020 attribution, nothing more) + `HistoriqueValidation` |
| Clinic isolation / roles / auth | `SessionGuard`+`ClinicRoleGuard`+`access.ts` (OWNER/ADMIN/ORTHOPHONIST/ASSISTANT) | Complete | Reused everywhere; patient-level assignment scoping via `patientAccessWhere`; writes restricted to OWNER/ORTHOPHONIST |
| Audio recording | `AudioRecording` + consent gate + storage adapter + DSP/Praat | Complete (V1) | Untouched; fiche recording endpoints are part of remaining UI work (adapter reuse planned) |
| i18n AR/FR(/EN) + RTL | Arabic-first literals + fr/en dictionaries + coverage spec | Complete | Untouched; new UI strings to follow the same pattern |
| Tests | 35 unit files, 19 e2e files | Complete | Extended (see §9) |

Known pre-existing main defects handled: (1) `gsap` was declared in package.json but absent from node_modules → installed (typecheck was broken on main; now clean). (2) The stale sandbox worktree was fully superseded by `origin/main` — reconciled, nothing lost.

## 2. Files modified
- `backend/prisma/schema.prisma` — 10 new models appended (additive; no existing model touched).
- `backend/src/app.module.ts` — register `ProfilingModule`.
- `.gitignore` — local sandbox PostgreSQL cluster (`pgdata/`) never committed.

## 3. Files created
(Session 2 — frontend Stages 1–3) `src/web/services/ficheApi.ts`, `src/web/services/profilingApi.ts`, `src/web/state/v2Fiche.ts` (+ spec), `src/web/state/v2Profiling.ts` (+ spec), `src/web/screens/FicheScreens.tsx`, `src/web/screens/PatientSignsScreen.tsx`, `src/web/screens/ProfilingScreen.tsx`, `src/web/v2Messages.spec.ts`, `src/localization/v2Messages.ts`. Modified: `src/web/App.tsx` (4 routes), `src/navigation/routes.ts` (4 paths), `src/web/screens/PatientScreens.tsx` (3 entry buttons), `src/localization/messages.ts` (batch merge).
- `backend/src/profiling/clinical-dictionary.ts` — single source of truth: 65 signs, 7 types, 70 correspondences, 7 rules, 1 source.
- `backend/src/profiling/profiling-engine.ts` — pure rule-based engine `nabra-profiling-1.0.0`.
- `backend/src/profiling/fiche-content.ts` — the original 12-stage fiche content + AMR/SMR extraction.
- `backend/src/profiling/profiling.service.ts` — seeding, dictionary, activation workflow, patient-sign registry, analyze/persist/decide, history.
- `backend/src/profiling/fiche.service.ts` — fiche create/list/get/saveStage/complete (structural validation to original item ids).
- `backend/src/profiling/profiling.controller.ts` + `fiche.controller.ts` + `profiling.module.ts` + `dto/` — API surface.
- `backend/src/profiling/profiling-engine.spec.ts` (19 tests) + `dictionary-data.spec.ts` (7 tests).
- `backend/test/profiling.e2e-spec.ts` (5 tests, real PostgreSQL).
- `backend/prisma/migrations/20261203150000_v2_clinical_profiling/migration.sql` — additive DDL.

## 4. Database changes
New tables only (no alterations; FKs RESTRICT; stage responses cascade): `SourceScientifique`, `TypeDysarthrie`, `SigneClinique`, `CorrespondanceSigneType` (unique signId+typeId), `PatientSigne` (unique clinic+patient+signId), `RegleProfilage` (unique typeId+version), `ResultatProfilage`, `HistoriqueValidation`, `FicheEvaluation`, `FicheStageReponse` (unique ficheId+stageNo). Statuses are VarChar with DTO-enforced values (documented choice). Seeds are applied idempotently at runtime from `clinical-dictionary.ts` (`ON CONFLICT DO NOTHING` — clinician-set validation states are never overwritten). **Migration execution on production requires the user's `prisma generate`/`migrate deploy` (binaries.prisma.sh egress remains blocked in the sandbox — never retried per standing decision); `$queryRaw` access keeps the committed generated client untouched.**

## 5–8. Assessment / dictionary / engine / UI status
- **Assessment (12 stages)**: content module complete (all inline-specified items verbatim, incl. stage-2/3/4/5/8/10/12 criteria and the Arabic questions; stage-12 uses exactly نعم/لا/لم يتم التقييم); persistence/resume/complete + validation + e2e green. **UI screens: pending.**
- **Dictionary**: 65/65 signs, 6 categories with counts 6/16/4/4/9/26, verbatim FR labels, unique ids — test-asserted against the spec. AR labels + definitions pending client source (NULL, displayed as pending).
- **Engine**: implements the mandated pipeline (retrieve→filter→lookup→independent analysis→coherence→proposals→human validation). Constants: MIN_SUPPORTING_SIGNS=2, MIN_SPANNED_CATEGORIES=2 (mirror of the existing engine's documented constants; implement "an isolated or nonspecific sign never determines a type"). Only VALIDATED correspondences usable; out-of-the-box (all pending) nothing is proposed. Multiple compatible profiles are ALL proposed + mixed (D07) flagged; exact indeterminate label; AMR/SMR context passthrough.
- **UI (session 2 — COMPLETE for Stages 1–3)**: see §5b/§8b below.

## 5b. Frontend Stage 1 — 12-stage fiche interface (COMPLETE)
- `src/web/screens/FicheScreens.tsx`: `FicheListScreen` (list/create/resume per patient) + `FicheRunnerScreen` (12-stage stepper in original order, content-driven rendering of every item/control kind, per-stage draft save + resume + explicit stage completion, fiche completion gated on all 12 stages + explicit confirmation, read-only after completion, honest pending-source notices for the PDF-only items, honest pending-audio notice — no fake recording buttons). Item wording is rendered VERBATIM from the backend content module (Arabic locale → original Arabic, otherwise original French); no re-translation of clinical content anywhere.
- Routes: `/patients/:patientId/fiche`, `/patients/:patientId/fiche/:ficheId` (registered in `App.tsx`; entry button on the patient profile).
- Completion ≠ clinical validation is stated in the UI and enforced structurally (`isFicheLocked`, `canCompleteFiche`).

## 8b. Frontend Stages 2–3 — signs registry + profiling interfaces (COMPLETE)
- `src/web/screens/PatientSignsScreen.tsx` (Stage 2): unified 65-sign dictionary grouped by the six categories; the four mandatory statuses (never conflated); multi-source preservation via the sources input (parsed/trimmed/deduped); orthophoniste confirmation button (only PRESENT/ABSENT confirmable — backend-enforced, errors surfaced verbatim); **the associated dysarthria types are never rendered in the selection interface** (the backend dictionary endpoint does not expose per-sign types and the screen does not render the types list).
- `src/web/screens/ProfilingScreen.tsx` (Stage 3): the EXACT mandated button label "Analyser les signes et proposer un profil" (French label kept verbatim in every locale, beside the Arabic label) wired to the real engine; optional fiche linkage for AMR/SMR context; full transparent result display (proposals with supporting evidence + sources + nonspecificity ("shared with"), categories, absent documented signs, missing/non-évalué, à-confirmer items, insufficient profiles with reasons, mixed-possibility note, exact indeterminate label, engine disclaimer); results history with full stored explanation + validation history (result history + sign confirmations); orthophoniste decisions (Valider / Modifier / Refuser + commentaire, typeFinal validated against the dictionary) — stored separately from the proposal; the documented-correspondence activation workflow (per-type grouped, activate/reject with honest status badges) lives here — the only place types are visible.
- Services mirroring the backend contracts exactly: `src/web/services/ficheApi.ts`, `src/web/services/profilingApi.ts`. Pure testable logic: `src/web/state/v2Fiche.ts`, `src/web/state/v2Profiling.ts`.
- i18n: new batch `src/localization/v2Messages.ts` (fr/en EXACT key parity, Arabic source locale) wired into `messages.ts`; clinical content intentionally NOT translated in dictionaries. Entry points: patient-profile action buttons (`PatientScreens.tsx`); demo mode shows honest "no backend service" notices (no fake data).
- Final review round (pre-commit): (1) the three new screens are wrapped in the standard `WorkspaceShell` chrome (`activeKey="patients"`, back navigation to the patient profile) so they render with the app's shell, RTL direction (`dir={isRtl ? 'rtl' : 'ltr'}`) and navigation like every other screen; (2) 8 fr/en keys that were missing (patient-profile button labels, new page titles, «مراحل مكتملة») added to `v2Messages.ts` with the parity spec extended — typecheck clean, web 235/235, vite build re-run OK.
- End-to-end HTTP replay of every screen request against the live backend (owner registration → patient → fiche draft/resume/complete/lock → dictionary 65/7/6 with type-leak check → activation of 17 D01 correspondences → sign dedup/source-merge/confirmation ×5 → analyze (D01 STRONG + AMR/SMR context) → result/history → VALIDE/MODIFIE/REFUSE with single-decision 403 → ASSISTANT via the real cross-clinic invitation flow (login → accept → switch active clinic → patient assignment; reads 200, writes/analysis/decisions 403) → second-clinic isolation 404s): **58/58 PASS, backend log clean**.

## 9. Tests (executed, not claimed)
| Suite | Result |
|---|---|
| Backend unit (incl. 26 new: 12 official T01–T12 scenarios + 7 engine-integrity + 7 dictionary-integrity) | **394 passed / 3 skipped** (35→37 files) |
| `tsc --noEmit` (backend) / `nest build` | clean / OK |
| E2E, 19 files, fresh isolated DB each (incl. new profiling e2e: seeding, D01 full workflow, indeterminate/à-confirmer, clinic isolation, fiche round-trip) | **133/133 passed** (session 1; per-file numbers exact) — re-run after frontend work (session 2): **133/133 again** |
| Web typecheck / web suite | clean / **235/235** (215 baseline + 20 new: v2Fiche 6, v2Profiling 10, v2Messages 4) |
| `vite build` | OK |

## 10. Unresolved items requiring Chaimaa's confirmation (nothing invented)
1. **Original PDF (18 pages) not available in the repository** — needed for: the Arabic consonant list (p10), vowel list, syllable list (p11), the three non-word groups (pp12–14), the 2 extra SMR sequences (p15), verification of the AMR notation `[ra-ra-ra]`, and the stage-11 original images. These are represented as explicit `pending-list`/`pending-image` items; the UI must display a pending-source notice until provided.
2. Arabic names (`Nom_AR`) for the 65 signs + definitions (FR/AR) — pending source document.
3. The seven types' descriptions — pending source document.
4. Per-mapping justification text (the client spec provides the attribution but no per-pair justification) — left NULL.
5. Correlation of V2 dictionary signs with the V1 `SIGN_CATALOGUE` codes (for auto-filling the registry from existing V1 assessments) — needs clinical mapping approval; deliberately NOT invented.

## 11. Remaining work
- **Completed**: audit + reconciliation; DB (additive migration); dictionary/types/correspondences/rules + seeding; profiling engine + activation workflow + persistence + history; 12-stage fiche backend; **frontend Stages 1–3** (fiche runner, signs registry, profiling workflow with the exact button label, decisions, history, activation management, fr/en i18n batch, entry points); Stage 5 quality passes (typecheck, suites, build, RTL/logical-property layout, demo-mode honesty, backend-enforced roles surfaced verbatim).
- **Stage 4 (audio/reports) — delivered honestly, gaps explicit**: fiche recording items display the original instruction + an honest pending-endpoints notice and NO fake record button; the existing consent-gated assessment audio workflow (AudioRecording + DSP/Praat) is untouched and remains the audio path. **Report-pipeline integration of V2 results requires backend work** (ClinicalReport snapshots are per-assessment; a V2 profiling section needs a snapshot-schema addition — deliberately NOT faked in the frontend). Fiche-audio endpoints reusing `AudioStoragePort` + AUDIO_RECORDING consent gating = exact next backend step.
- **Blocked by missing source**: §10 items (PDF-only lists/images, Arabic sign names, definitions, type descriptions).
- **Requires professional validation**: all 70 correspondences + rules ship `PENDING_VALIDATION`; the engine proposes nothing until the responsible orthophoniste activates them; engine constants require clinical review before production diagnostic use.
- **Next step**: (1) fiche-audio endpoints + ClinicalReport V2 section design (backend), then (2) commit/PR on request.

## 12. Deployment (existing setup)
```bash
# backend (user machine, where binaries.prisma.sh is reachable)
cd backend && npx prisma generate && npx prisma migrate deploy && npm run build && npm run start:prod
# web (Vercel, unchanged env)
npm run build
# local verification harness used in this session
cd backend && DATABASE_URL=postgresql://... npx vitest run --config ./vitest.config.e2e.ts test/profiling.e2e-spec.ts
```
No env changes required by this work (existing `DATABASE_URL`/`CORS_ORIGIN`/`VITE_API_BASE` unchanged).
