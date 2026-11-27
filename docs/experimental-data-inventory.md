# NABRA — Experimental Data Inventory (2026-11-27)

Repository-wide audit of every fake / sample / demo / seeded / placeholder /
hardcoded **clinical and operational** data source, executed per the
"Complete Experimental Data Elimination & Truly Empty Clinic Baseline" mission.

Method: pattern sweep (`DEMO_`, `MOCK_`, `SAMPLE_`, `FIXTURE_`, `patients[0]`,
`PAT-`, `ASM-2026`, `Math.random`, `localStorage`, `seed`, demo-string greps,
`VITE_USE_API` call-site census, backend seed/bootstrap inspection) over
`src/web`, `src/state`, `src/screens`, `src/components`, `src/localization`,
`src/services`, `backend/src`, `backend/test`, `backend/prisma`, plus targeted
file reads of every hit. No file was deleted by name alone; each was inspected.

Legend — Class: **A** fake operational data (must not reach production UI) ·
**B** legitimate reference/config · **C** test fixture (preserve) ·
**D** demo-mode data (isolated, never in API mode). Status reflects work done
in this mission unless attributed to the earlier dashboard/patient batch.

---

## 1. Web tree (`src/web/**`) — the production frontend

| # | Location | Data type | UI-visible | Production-reachable | Class | Finding → action |
|---|---|---|---|---|---|---|
| W1 | `src/services/demoDashboardData.ts` (imported by `DashboardScreen`) | Fake stats (48 patients/124 completed/96 reports/86%), demo patients PAT-001..004, assessments ASM-2026-101..104, workflow counts 124/7/12 | Yes (demo mode) | Only via demo mode | A/D | API mode derives everything from the real store via `dashboardMetrics.ts` (earlier batch); demo branch now `[...workflowCounts]` mutable copy — **retained, isolated** |
| W2 | `WorkspaceShell.tsx` `NoticePopover` — "تنبيهات عرض تجريبية · 3", "تم حفظ مسودة العرض · ASM-2026-104", "تذكير بمراجعة ملف تجريبي · PAT-002" | Fake notifications | Yes — bell popover on EVERY screen, both modes | **YES — was reachable in API mode** | A | **FIXED this mission**: API mode renders honest empty popover ("لا يوجد نظام تنبيهات متصلاً بالخادم بعد") |
| W3 | `App.tsx:31` mode selection `VITE_USE_API === 'true'` else DEMO | Mode architecture | — | **YES — a production build without the flag silently served demo patients** | A | **FIXED this mission**: central `src/web/state/appMode.ts` — demo requires dev server or `VITE_ENABLE_DEMO=true`; production-no-flags → API mode (honest errors). Unit-tested (`appMode.spec.ts`, 5 tests) |
| W4 | 16 scattered `import.meta.env?.VITE_USE_API === 'true'` checks in screens | Mode derivation drift risk | — | — | B | **FIXED this mission**: all replaced by `APP_MODE === 'api'` from the central module (0 raw checks remain in screens) |
| W5 | `AssessmentScreens.tsx` ClinicalWorkspaceScreen — guard ran AFTER `(assessment).patientId` cross-reference | Crash + misdirection | Yes | YES (API mode, stale deep-link with ≥1 assessment stored → TypeError) | A | **FIXED this mission**: not-found guard + patient-not-found guard now run BEFORE any cross-reference; no `patients[0]` substitution in API mode |
| W6 | `ResultsScreens.tsx` ClinicalReportScreen — same wrong order | Crash + misdirection | Yes | YES (same scenario) | A | **FIXED this mission** (same two-guard structure; hooks kept above guards) |
| W7 | Report subtitle "تقرير تجريبي للمراجعة فقط" + report DemoNotice | False demo claim over REAL persisted reports | Yes | YES (API mode) | A | **FIXED this mission**: mode-aware subtitle + honest API notice ("تقرير محفوظ على الخادم؛ الاعتماد عبر إجراء الاعتماد الموثق") |
| W8 | Therapy DemoNotice "تحفظ هذه الواجهة بيانات تجريبية في الذاكرة فقط" | False claim (therapy persists to backend in API mode since the therapy-wiring batch) | Yes | YES | A | **FIXED this mission**: API mode shows honest server-persistence notice; demo keeps legacy text |
| W9 | Therapy screen `useState(DEFAULT_PATIENT_ID)` | Fake patient prefill | Yes | YES (API form prefilled with nonexistent PAT-001) | A | **FIXED this mission**: API mode starts with no patient selected (`''`) |
| W10 | Add-patient DemoNotice + consent label "أؤكد أنني سأستخدم بيانات تجريبية فقط في هذا النموذج المحلي." + placeholder "(بيانات تجريبية)" | False demo claims over a REAL consent flow | Yes | YES | A | **FIXED this mission**: API mode shows honest recording/persistence notice and real consent wording; placeholder neutral |
| W11 | Workspace DemoNotice "مساحة عرض محلية" | Demo claim over real workspace | Yes | YES | A | **FIXED this mission**: mode-aware (API: "تُحفَظ الملاحظات على الخادم") |
| W12 | Sidebar nav `التقييمات/تحليل الصوت/التقارير` → `routePaths.assessment()/results()/report()` (DEMO_ASSESSMENT_ID defaults) + QuickAction "عرض التقارير" | Dead/deep-link to demo ids | Yes | YES (navigated to /reports/ASM-2026-104 in API mode) | A | **FIXED this mission**: API mode routes these to the patients directory (real, reachable records); demo keeps legacy links |
| W13 | `routes.ts` `DEMO_ASSESSMENT_ID='ASM-2026-104'`, `DEFAULT_PATIENT_ID='PAT-001'` + route-builder defaults | Demo constants | Indirect | Only when called with no arg (demo flows) | D | **Retained** — required by demo mode; all API-mode call sites now pass real ids or real targets |
| W14 | `DashboardScreen:221` `createAssessment(DEFAULT_PATIENT_ID)` | Demo-id creation path | Yes (demo) | NO — guarded by `newAssessmentTarget('api')==='patients'` (unit-tested) | D | **Retained, isolated** |
| W15 | `AssessmentScreens:107` `initialDemoStatus` (per-module demo statuses for ASM-2026-104) | Demo fixture statuses | Demo only | NO (id equality check) | D | **Retained, isolated** |
| W16 | `DemoClinicalStore.tsx` fixtures: 4 patients (PAT-001..004 `code`==`id`), demo assessments | Demo fixtures | Demo only | NO (provider swap; App renders DemoApp only in demo mode) | C/D | **Retained, isolated** (demo fixtures preserved per rules) |
| W17 | `clinicalMappings.ts:293` `newObservationLocalId()` → `local-…` random keys | Opaque local UI keys for pre-POST observations (documented G2 limitation) | Indirect | Yes but harmless (not presented as backend ids; replaced by server ids on persist) | B | **Retained** (documented) |
| W18 | `localStorage` keys: `nabra.global-preferences.v1` (preferences), `nabra.reportDraft.` prefix (opaque draft refs, G5) | Client prefs + opaque recovery refs | — | Yes | B | **Retained** — no clinical data stored |
| W19 | Clinical-scope disclaimers ("لا يُصدر التطبيق تشخيصاً أو شدة تلقائية", questionnaire guidance, breathy-path guidance) | Clinical guidance text | Yes | Yes | B | **Retained in BOTH modes** — legitimate reference content, not fake data |
| W20 | `localization/completionMessages.ts` translations of demo-mode strings (PAT-002, ASM-2026-104 strings) | Translation dictionary | Demo only | Dictionary always bundled | B | **Retained** — translations for demo strings are only rendered in demo mode |
| W21 | Screen placeholders ("مثال: كريم بن علي (بيانات تجريبية)") | Input placeholder hints | Yes | Yes | B | Neutralized in API mode (W10); demo wording kept |
| W22 | Results/comparison/severity screens | Severity thresholds, MODULES catalogue, status vocabularies | Yes | Yes | B | **Retained** — clinical reference library (mission §5) |
| W23 | `uiFeedback.ts` mode-aware honest copy (incl. PAT-001 comments) | Feedback logic | Yes | Yes | B | **Retained** |

## 2. Legacy parallel tree (`src/screens`, `src/state`, `src/components`, `src/localization`)

| # | Location | Finding | Class | Action |
|---|---|---|---|---|
| L1 | `src/screens/*.tsx` (Assessment/Dashboard/Operational/Patient/Results) + `src/state/DemoClinicalStore.tsx` + `src/components/*` + `src/localization/*` | Full legacy duplicate of the UI importing `../state/DemoClinicalStore` and demoDashboardData; entry point `index.html` → `src/web/main.tsx` **never imports any of it**; kept compiling by the root tsconfig only | D (dead code) | **Preserved** (mission preservation rules; no deletions authorized) — documented as unreachable from the production entry; its demo fixtures cannot enter any runtime path |
| L2 | `src/services/demoDashboardData.ts` | Imported ONLY by legacy `DashboardScreen` + web `DashboardScreen` (demo branch) | A/D | Web usage isolated to demo branch; legacy usage unreachable |

## 3. Backend (`backend/**`)

| # | Location | Finding | Class | Action |
|---|---|---|---|---|
| B1 | `backend/prisma/` | Only `schema.prisma` + `migrations/`; **no seed script**; `package.json` has no prisma.seed config | B | **Verified** — nothing auto-seeds clinical data |
| B2 | `backend/src/app.service.ts`, `onboarding/*` | No patient/assessment/finding/report/therapy creation at bootstrap — clinic creation makes the clinic + owner membership only | B | **Verified by E2E** (fresh clinic → `{items:[],total:0}` patients, `[]` assessments, `[]` templates) |
| B3 | `backend/src/mail/mail.module.ts` `MockMailer` | Mail dev adapter (mock transport) | C/B | **Retained** — mail tooling, not clinical data |
| B4 | `BOOTSTRAP_TOKEN` mechanism | Deployment config for first-owner bootstrap | B | **Retained** |

## 4. Test infrastructure (must remain — mission §4/§6)

| # | Location | Class | Note |
|---|---|---|---|
| T1 | `backend/test/*.e2e-spec.ts` synthetic fixtures (synthetic emails/clinics/patients) | C | Preserved; run only against fresh isolated synthetic DBs; `nabra_db` never touched |
| T2 | `src/web/**/*.spec.ts` unit fixtures | C | Preserved |
| T3 | `/tmp/p2d-pg-harness` (session-local embedded PG :54331 + CREATE-only migration applier) | C | Test harness only; never points at real data |

**No test fixture was deleted. No legitimate clinical reference content was
deleted. See `experimental-data-removal-report.md` for the exact change list
and proof, and `empty-clinic-baseline.md` for the empty-state guarantees.**
