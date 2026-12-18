# Phase 2.2-F — Legacy Dependency & Migration Report

**Status: RETIREMENT NOT EXECUTED — prerequisite gates are NOT satisfied.**

Per the master brief (§ Phase 2.2-F), retirement of the legacy clinical
system is permitted ONLY after all of its prerequisites are satisfied, and
only AFTER this detailed dependency/migration report exists. This report
documents the full legacy surface and the migration mapping; it disables
nothing, deletes nothing, and changes no clinical behavior. Historical
clinical data is untouched and remains readable.

---

## 1. Gate assessment (decision: DO NOT RETIRE)

| # | Prerequisite | Status | Evidence |
|---|---|---|---|
| 1 | Reference catalogue complete | **MET (data present)** | 65 signs / 7 types / 70 correspondences seeded (`20261216000000_clinical_reference_catalogue`) |
| 2 | Fiche implemented & tested | **MET** | e2e 7/7 on fresh DB; unit 10/10; web 221/221; commit `5125749` |
| 3 | Profiling implemented & tested | **MET** | e2e 8/8; engine unit 9/9; commit `47adc24` |
| 4 | Report snapshots & history | **MET** | e2e 7/7 (legacy preserved + unified snapshots); commit `2753f10` |
| 5 | **Clinical validation of reference data** | **NOT MET** | All 70 correspondences `PENDING_CLINICAL_VALIDATION` (D-3 pending); Chaimaa's client source still missing (Arabic sign names, definitions, type descriptions, per-mapping justifications, PDF-only fiche items p10–p15, stage-11 images) |
| 6 | **Owner decisions complete** | **NOT MET** | D-2 (historical import assistant), D-12 (write guard), D-17, D-18, D-3 sign-off, activation-roles decision (D-8 final), cutover decision — all pending |
| 7 | Historical records readable | **MET** | 2.2-E e2e proves legacy reports return verbatim; assessments/findings/classifications untouched (RESTRICT/Cascade FKs intact) |
| 8 | **New workflow AUTHORIZED for clinical use** | **NOT MET** | `UNIFIED_CLINICAL_WORKFLOW_ENABLED` is fail-closed OFF by default; enabling is an explicit deployment-owner act that has not occurred; profiling remains blocked without clinic activation (D-3) |

**Three of eight gates are unmet (items 5, 6, 8) — every one of them an
explicit owner/clinical decision. Retirement is therefore NOT executed. No
legacy route, screen, service, or table was disabled, deleted, or weakened.**

---

## 2. Legacy clinical surface (complete inventory)

### 2.1 Backend — legacy-only routes (all remain active and untouched)

| Route | Controller / Service | Purpose |
|---|---|---|
| `GET/PUT /api/assessments/:id/comparison` | `clinical/clinical.controller.ts` → `clinical.service.ts` | Profile comparison (`ClinicalComparison`) |
| `GET/PUT /api/assessments/:id/severity` | same | Severity assessment (`SeverityAssessment`) |
| `GET/POST/PATCH/DELETE /api/assessments/:id/signs…` | `findings/findings.controller.ts` → `findings.service.ts` | Legacy per-assessment clinical signs (`ClinicalSign`) |
| `GET/POST/PATCH/DELETE /api/assessments/:id/observations…` | same | Legacy observations (`ClinicalObservation`) |
| `GET/PUT/POST /api/assessments/:id/dysarthria-classification…` | `clinical/classification/*` | Legacy 42-sign engine: findings, `analyze` (engine nabra-classification-1.0.0), clinician decision (`DysarthriaClassification`) |
| `POST /api/assessments/:id/reports/draft` | `reports/reports.service.ts` | Report draft — **shared** with unified (snapshotVersion distinguishes 1=legacy builder / 2=unified builder) |
| `GET /api/reports/:id`, `POST /api/reports/:id/finalize` | same | **Shared** report read/finalize contract (used by both systems; kept regardless of retirement) |

### 2.2 Backend — legacy-only tables (all remain, never deleted)

- `AssessmentDomain`, `AssessmentTask` — legacy assessment structure (also auto-created for new assessments by `AssessmentsService.create`; **shared dependency**)
- `ClinicalSign` — legacy per-assessment sign rows (42-sign vocabulary)
- `ClinicalObservation` — legacy free-text observations
- `ClinicalComparison` — legacy profile comparison
- `SeverityAssessment` — legacy severity notes (clinician-authored; no fabricated scores)
- `DysarthriaClassification` — legacy engine suggestion + clinician decision
- `DspResult` / `DspMeasurement` / `DspJob` / `AudioRecording` — DSP/audio (NOT legacy-clinical; **kept in any scenario** — used by voice analysis that remains part of the clinic's workflow)

### 2.3 Frontend — legacy screens & routes (all remain)

- `/assessments/:id/comparison` → `ClinicalProfileComparisonScreen` (ResultsScreens.tsx)
- `/assessments/:id/severity` → `SeverityAssessmentScreen` (ResultsScreens.tsx)
- `/assessments/:id/dysarthria-classification` → `DysarthriaClassificationScreen.tsx`
- Legacy findings module `routePaths.module(id, 'clinical-signs')` + `FindingsPanel.tsx`
- Legacy report preview `routePaths.report(id)` (ResultsScreens.tsx finalize flow + `reportFinalize.ts`)
- Launch cards/ActionButtons in `ClinicalWorkspaceScreen` pointing at the above

### 2.4 Shared components (kept under every scenario)

`AssessmentsService` + Assessment/AssessmentDomain/AssessmentTask tables (the
unified fiche and reports hang off the same assessment entity), auth/RBAC/
clinic isolation, audit, patients, consent, therapy, notifications,
DSP/audio pipeline, and the whole reports read/finalize contract.

---

## 3. Migration mapping legacy → unified (from the Phase 2.1 matrix)

Reference: Phase 2.1 architecture report (21 EXACT / 7 PARTIAL / 14 ABSENT
concept mapping; verified again during 2.2-A/B catalogue build).

- **Sign definitions**: legacy 42 signs → unified 65 (`ClinicalSignDefinition`).
  39/65 unified signs have **no legacy equivalent** (must be documented from
  the client source before they can carry clinical weight — pending).
- **Category shifts (9)** — legacy category is NOT preserved for these, so
  any historical reinterpretation is forbidden; mapping is display-only if
  ever needed: 2→PHO008, 31→PHO006, 32→PHO007, 34→PHO010, and OM→NEU for
  36, 37, 38, 39, 41.
- **NEU001** exists in the catalogue but is excluded from legacy comparison
  (documented in 2.1).
- **Types D01–D07**: the legacy engine's profile codes (42-sign subtypes in
  `classification/subtypes.ts`) are a DIFFERENT vocabulary; no code maps
  legacy profiles to D-codes, and none may be added automatically
  (D-3/§4 no-reinterpretation rule).
- **Historical findings**: legacy `ClinicalSign`/`ClinicalObservation` rows
  are per-assessment snapshots. Importing them into the unified registry
  (as observation events with origin `LEGACY_IMPORT`) is **D-2 — pending,
  NOT implemented**; no auto-conversion exists or is authorized.
- **Fiche/profiling**: no legacy counterpart (new capability).

---

## 4. Historical data preservation guarantees (already in effect)

1. Legacy tables keep RESTRICT/Cascade FKs exactly as before; nothing in
   2.2-B…E altered their schema or semantics (all migrations additive).
2. Legacy reports remain readable through `GET /api/reports/:id` and the
   history endpoint, returned verbatim (`snapshotVersion=1`), never
   reinterpreted as D01–D07 (2.2-E e2e-verified).
3. Legacy assessments keep their domains/tasks/comparison/severity
   classifications; unified report snapshots may embed them verbatim in a
   labeled annex (`ANNEXE SYSTÈME HISTORIQUE`) without reinterpretation.
4. `AuditLog` history is preserved (SetNull FKs unchanged).

---

## 5. Retirement procedure (DRAFT — to execute ONLY after all gates pass)

Ordered, gated steps; each is reversible until its successor completes.
**None of these steps has been executed.**

1. **Clinical validation completes** (D-3): correspondences validated by the
   clinic; missing client-source content supplied; CV-08/09 engine rules
   approved (or definitively rejected) by the clinic.
2. **Owner decisions resolve**: D-2 (import assistant for historical
   findings — explicit opt-in act, never auto-conversion), D-12 (write
   guard), D-17, D-18, D-8 final role matrix.
3. **Cutover authorization**: deployment owner enables
   `UNIFIED_CLINICAL_WORKFLOW_ENABLED=true` for clinical use; unified
   workflow validated in the real deployment (registry + fiche + profiling +
   reports exercised on real data).
4. **Legacy write freeze (reversible)**: hide legacy write entry points in
   the UI (launch cards/buttons); keep APIs for a grace period. Historical
   read paths stay live.
5. **Historical import (D-2 assistant)**: explicit, reviewed import of
   legacy findings into the registry with `originType=LEGACY_IMPORT` and
   source references; validation report produced; idempotent.
6. **Legacy route removal (reversible)**: remove legacy-only controllers
   (comparison, severity, findings signs/observations, dysarthria-classification)
   behind a `LEGACY_CLINICAL_API_ENABLED` kill switch defaulting true until
   sign-off.
7. **Legacy screen removal**: frontend routes/screens removed after API
   removal sign-off; navigation consolidated onto the unified workspace.
8. **Code deletion**: legacy engine/catalogue modules deleted from the
   codebase after a full regression run; the shared assessment/reports/DSP
   infrastructure is KEPT.
9. **Data**: legacy tables are NEVER dropped. They remain as historical
   archives (optionally schema-locked read-only via DB permissions — a
   deployment decision, not a code change).

---

## 6. Blockers (exact decisions required — owner/clinical)

1. **D-3 clinical validation of the 70 correspondences** (+ Chaimaa's
   missing client-source content: Arabic sign names, definitions, type
   descriptions, justifications, fiche p10–p15 items, stage-11 images).
2. **D-2**: authorize/implement the historical import assistant (design
   exists; requires explicit owner decision + clinical review of each
   import batch).
3. **D-12**: three-state write guard / rollback machine decision.
4. **D-17 / D-18**: duplicate-confirmation policy and confirmation-lifecycle
   metadata sign-offs (mechanically deferred, safe defaults active).
5. **D-8**: final role matrix for clinical acts (conservative ORTHOPHONIST-
   only default active meanwhile).
6. **Cutover authorization**: explicit deployment-owner act enabling the
   unified workflow for clinical use (fail-closed today).

---

## 7. Conclusion

Phase 2.2-F's executable precondition set is incomplete by design: the
system is deliberately not authorized for clinical use until clinical
validation and owner decisions complete. Accordingly, **nothing was
disabled, deleted, or auto-converted in this phase**. The legacy system
remains fully operational and auditable; the unified system remains
flag-gated and clinical-validation-gated. The retirement procedure above is
the ready-to-execute plan once every gate is satisfied by its rightful
decision-maker.
