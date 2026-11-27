# NABRA — Experimental Data Removal Report (2026-11-27)

Mission: "Complete Experimental Data Elimination & Truly Empty Clinic Baseline".
Companions: `experimental-data-inventory.md` (audit), `empty-clinic-baseline.md`
(guarantees). **Nothing has been committed or pushed** (not authorized by this
mission).

## 1. Baseline preservation

Work started from branch `arena/df8ffa08-nabra-clinical-app` @ 98c5d32
(content identical to merged main @ 3e0c0ce, PR #7) **plus the previous
frontend mission's uncommitted batch** (C1 patient-id fix, real dashboard
derivation, patient-screen fixes, `dashboardMetrics.ts`, inventory + voice
docs). Per the preservation rules NOTHING was discarded: that batch is part
of this mission's baseline and its fixes are integral to the guarantees below.

## 2. Sources removed / isolated / retained

### Removed from production (API-mode) paths — fixed this mission
1. **Silent demo activation** — `App.tsx` previously defaulted to the demo
   store whenever `VITE_USE_API` was unset, so a production build without the
   flag served fake patients as real records. Replaced by central
   `src/web/state/appMode.ts`: production-no-flags ⇒ honest API mode; demo
   requires a dev server or explicit `VITE_ENABLE_DEMO=true`. (Inventory W3/W4)
2. **Fake notifications in the shared shell** — `WorkspaceShell` NoticePopover
   rendered "3 تجريبية / ASM-2026-104 / PAT-002" on every screen in API mode;
   now honestly empty there. (W2)
3. **Crash + substitution on stale deep links** — ClinicalWorkspaceScreen and
   ClinicalReportScreen evaluated `(undefined).patientId` (TypeError) or
   substituted `patients[0]` when the requested assessment was unknown;
   both now run not-found + patient-not-found guards BEFORE any
   cross-reference. (W5/W6)
4. **False demo claims over real persisted data** — report subtitle/notice
   ("تقرير تجريبي"), therapy "في الذاكرة فقط", workspace "مساحة عرض محلية",
   add-patient demo notice + demo consent label + demo placeholder: all
   mode-aware now; API mode states server persistence truthfully. (W7–W11)
5. **Demo-id navigation** — sidebar "التقييمات/تحليل الصوت/التقارير" and the
   "عرض التقارير" quick action deep-linked `DEMO_ASSESSMENT_ID` in API mode;
   now route to the real patients directory (no cross-patient lists exist —
   documented gap). (W12)
6. **Fake patient prefill** — therapy form no longer prefills PAT-001 in API
   mode. (W9)
7. **16 scattered env checks** unified into the central module (drift risk
   eliminated). (W4)

### Retained (legitimate reference/config — mission §5)
- Module definitions, questionnaire content, sign/domain catalogues, severity
  thresholds, status vocabularies, recording instructions, clinical-scope
  disclaimers (both modes), translation dictionaries (W19–W22).
- Opaque local observation keys (`newObservationLocalId`, documented G2
  limitation) and localStorage preferences/draft-refs (W17/W18).
- `MockMailer`, `BOOTSTRAP_TOKEN` (mail/deployment tooling) (B3/B4).
- Backend starts with NO seed script and seeds NO clinical data (B1/B2).

### Isolated (demo-mode only — preserved per rules)
- `DemoClinicalStore` fixtures (4 demo patients, demo assessments) — mounted
  exclusively by `DemoApp`, unreachable in API mode (W16).
- `demoDashboardData.ts` — demo branch of the dashboard only (W1).
- `routes.ts` demo constants + `initialDemoStatus` + the demo-only
  `createAssessment(DEFAULT_PATIENT_ID)` path (guarded) (W13–W15).
- Legacy parallel tree `src/{screens,state,components,localization}` —
  unreachable from the production entry (`index.html` → `src/web/main.tsx`);
  preserved, never imported at runtime (L1/L2).

### Test fixtures — untouched (mission §4)
All `backend/test/*` E2E fixtures, all `*.spec.ts` unit fixtures, and the
embedded-PG harness remain exactly as they were.

## 3. Exact files changed (this mission, uncommitted)

Modified (this mission's delta on top of the preserved baseline):
- `src/web/App.tsx` — central APP_MODE provider selection + docs.
- `src/web/state/appMode.ts` (+ `appMode.spec.ts`) — NEW: mode resolution.
- `src/web/components/WorkspaceShell.tsx` — honest API-mode NoticePopover.
- `src/web/screens/AssessmentScreens.tsx` — guard order fix + honest
  workspace notice.
- `src/web/screens/ResultsScreens.tsx` — guard order fix + honest report
  subtitle/notice + APP_MODE unification.
- `src/web/screens/DashboardScreen.tsx` — APP_MODE unification (9 sites) +
  API-mode nav targets + quick-action target.
- `src/web/screens/OperationalScreens.tsx` — APP_MODE, therapy prefill fix,
  honest therapy notice.
- `src/web/screens/PatientScreens.tsx` — APP_MODE, honest add-patient
  notice/consent label/placeholder.
- `backend/test/empty-clinic-baseline.e2e-spec.ts` — NEW: 10 E2E proofs.
- `docs/experimental-data-inventory.md`, `docs/empty-clinic-baseline.md`,
  `docs/experimental-data-removal-report.md` — NEW deliverables.

(Prior-baseline files still uncommitted from the previous mission:
`src/types/clinical.ts`, `src/web/state/ApiClinicalStore.tsx`,
`src/web/state/DemoClinicalStore.tsx`, `src/state/DemoClinicalStore.tsx`,
`src/web/state/dashboardMetrics.ts` + spec, `docs/frontend-complete-inventory.md`,
`docs/voice-interaction-design.md`.)

## 4. Proof that API mode cannot fall back to fake operational data

Structural:
- `ApiClinicalStore.tsx` imports from the demo module ONLY the shared React
  context object and the `Store` type (`import { DemoClinicalStore, type Store }`)
  — no fixture data, no demo logic; it fills the same context with
  backend-backed state. Demo fixtures live only in `DemoClinicalStoreProvider`,
  mounted exclusively by `DemoApp` (`App.tsx:102`: `useApi ? <ApiApp/> : <DemoApp/>`).
- 0 raw `VITE_USE_API` checks remain in screens — every mode decision flows
  through the unit-tested `resolveAppMode`.
- Every `?? patients[0]` site in the API tree now sits behind an API-mode
  guard that renders an honest state first (workspace, report, profile).
- All 3 remaining `patients[0]` occurrences are evaluated only after those
  guards or in demo mode (legacy fallback by construction).

Behavioral (fresh isolated synthetic PostgreSQL, per-file protocol):
- `empty-clinic-baseline.e2e-spec.ts` 10/10: zero counters on a new clinic;
  empty template library; honest 404s for unknown ids (never substituted
  records); created patient appears from the backend with a generated
  `patientCode` and persists across fresh logins; created assessment persists
  and appears in history with empty reports; updates persist across re-login;
  unauthenticated requests get 401/403. **Failed/empty API responses are
  never replaced by demo rows — the demo store is not part of this surface.**
- `appMode.spec.ts` 5/5 (no silent demo); `dashboardMetrics.spec.ts` 14/14
  (empty clinic ⇒ zeros/empty lists).

## 5. Verification record (all executed this session)

| Gate | Result |
| --- | --- |
| Backend unit (`npm test`) | **245/245** ✓ |
| Backend E2E (13 files, fresh DB each, sequential) | **86/86** ✓ (includes the new 10) |
| Web vitest | **109/109** ✓ (9 files) |
| `typecheck:web` / backend `tsc` / `nest build` / `vite build` | all ✓ (build 621 ms) |

E2E databases: one fresh `CREATE`-only database per file
(`e2e_<ts>_<rand>`), synthetic data only, `nabra_db` never touched, no
destructive SQL, no migrations authored, no schema changes.

## 6. Remaining gaps (why they remain)

1. **No cross-patient therapy/report/assessment list endpoint** — sidebar
   entries and the reports quick action route to the patients directory in
   API mode (honest, reachable) instead of a true list page; a list endpoint
   is a backend capability addition requiring separate approval.
2. **No notifications system** — popovers are honestly empty in API mode.
3. **Workspace resume gap R-1** — module statuses reset on refresh (backend
   `domains[].status` unused by the frontend); pre-existing, unchanged.
4. **G2 taskId linkage / observation idempotency keys** — gated by standing
   approval (see `docs/g2-limitations-design.md`).
5. **Patient list pagination** — full list returned (fine at current scale,
   documented; schema/endpoint change needs approval).
6. **Legacy parallel tree** — dead code preserved by the no-deletion rule; it
   compiles under the root tsconfig but is unreachable from the production
   entry. Removal requires explicit authorization.

## 7. Preservation confirmations

- **No real database records were deleted, modified, truncated, or reset.**
  All E2E runs used fresh CREATE-only synthetic databases on the embedded
  session-local PostgreSQL (:54331); production/`nabra_db`/Oracle were never
  accessed.
- **No test fixture or legitimate clinical reference content was removed**
  (audit classes B/C/D retained items listed in §2 and the inventory).
- **No schema changes, migrations, deploy, commit, or push** were performed.
- `.env` values were never read; only the flag *mechanism* was inspected.
