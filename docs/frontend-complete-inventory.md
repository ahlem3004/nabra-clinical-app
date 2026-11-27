# NABRA — Complete Frontend Inventory & Static-Data Audit (2026-11-27)

Full discovery of the frontend against the actual backend. Every statement below was
verified by reading the current source (working tree = merged `main` content, branch
`arena/df8ffa08-nabra-clinical-app` @ 98c5d32, remote main @ 3e0c0ce).

**Mode model:** `VITE_USE_API=true` → `ApiClinicalStore` + auth gate (real PostgreSQL via
NestJS); otherwise `DemoClinicalStore` (explicit in-memory demo). The mission rules: API
mode must be fully dynamic and truthful; demo mode stays a clearly-labeled separate mode
whose data must never leak into API mode.

---

## 1. Routes (all inspected — none hidden behind flags)

| Route | Screen | Reachability |
| --- | --- | --- |
| `/` | DashboardScreen | nav sidebar/bottom |
| `/patients` | PatientDirectoryScreen | nav |
| `/patients/new` | AddPatientScreen | Quick action + directory button |
| `/patients/:patientId` | PatientProfileScreen | directory cards |
| `/assessments/:assessmentId` | ClinicalWorkspaceScreen | dashboard recent + patient profile + module completion |
| `/assessments/:id/questionnaire` (+`/breathy`) | AdaptiveQuestionnaireScreen / BreathinessFollowupScreen | workspace module 01 button + results link |
| `/assessments/:id/results` | ResultsAnalysisScreen | workspace nav |
| `/assessments/:id/comparison` | ClinicalProfileComparisonScreen | results tabs |
| `/assessments/:id/severity` | SeverityAssessmentScreen | results tabs |
| `/assessments/:id/:moduleId` | AssessmentModuleRouteScreen | workspace module grid |
| `/reports/:assessmentId` | ClinicalReportScreen | results + profile |
| `/therapy` | TherapyTrackingScreen | nav |
| `/settings` | SettingsScreen | nav |
| `*` | redirect to `/` | — |

In API mode the auth gate wraps all clinical routes (login → clinic select → app).
No route is unreachable; **but several screens mislabel real data as demo data (§4).**

## 2. Backend capability map (verified: controllers/services)

| Capability | Endpoint(s) | Frontend integration status |
| --- | --- | --- |
| Patient list (+search `query`, status filter) | `GET /api/patients?query&status` | ✅ loaded (client-side filter over the full list; **no pagination endpoint exists**) |
| Patient create / read / update | POST/GET/PATCH `/api/patients[/:id]` | ⚠️ **BROKEN — see Critical bug C1** |
| Patient archive/restore | `PATCH` with `{status: 'ACTIVE'\|'ARCHIVED'}` | ❌ not exposed in UI |
| Contacts / assignments / consents (+withdraw) | existing | consents partially (read-only flags); contacts/assignments UI absent |
| **Patient clinical history (assessments + reports)** | `GET /api/patients/:id/history` | ❌ **UNUSED — profile reports section is hardcoded empty** |
| Assessments list (patientId filter, `_count.reports`) | `GET /api/assessments` | ✅ |
| Assessment detail (domains+tasks, responses, signs, observations, comparison, severity, **reports**) | `GET /api/assessments/:id` | partial — used by G5 draft recovery; **module statuses NOT seeded (resume gap R-1)** |
| Assessment create / complete / domain+task PATCH | existing | ✅ (complete via saveAssessment) |
| Questionnaire responses / severity / comparison | existing | ✅ (Phase 3/6 verified) |
| Findings signs/observations | existing | ✅ (G2) |
| Reports draft/finalize/get | existing | ✅ (G5 + recovery) |
| Therapy sessions **list+create per patient** | GET/POST `/api/patients/:id/therapy-sessions` | ⚠️ **create only — list NEVER loaded (therapy screen always empty in API mode)** |
| Preferences | `PATCH /api/users/me/preferences` | ✅ |
| Clinic/membership/session | `/api/auth/*`, `/users/me`, `/users/me/active-clinic` | ✅ |
| **Dashboard aggregation** | — | ❌ **no endpoint exists** → dashboard must derive from the real list endpoints (client-side computation over clinic-scoped lists) |
| Notifications/activity feed | — | ❌ no backend system exists (dashboard popover is fake — must be demo-gated or honest-empty) |

## 3. Critical integration bugs

- **C1 — patient updates were broken in API mode. FIXED (2026-11-27, this mission).**
  `mapPatient` used to set the store record `id = p.patientCode ?? p.id` (display code,
  e.g. `P-0001`) while every mutation calls `PATCH /patients/{id}` where the backend
  matches the **UUID** (`patientAccessWhere`: `id: patientId`) → every update 404'd.
  Fix applied: `PatientRecord.id` = backend UUID, new required `PatientRecord.code` =
  display `patientCode` (demo fixtures keep `code == id`); both demo stores and both
  `PatientScreens` copies updated; display labels render `patient.code || patient.id`.
  `PatientFormValues` excludes `code` (form never sets it).

## 4. Static-data audit (classification per mission Phase 1)

| # | Location | Finding | Class | Action |
| --- | --- | --- | --- | --- |
| S1 | `src/services/demoDashboardData.ts` | Fake dashboard stats (48 patients / 124 completed / 96 reports / "86% مكتمل"), demo patient/assessment lists, fake workflow counts — rendered **in API mode too** | A/D | API mode derives all stats/lists from the real store; demo mode keeps the module (clearly labeled) |
| S2 | `DashboardScreen` NotificationPopover | Fake notifications ("3 تجريبية", ASM-2026-104, PAT-002) | A/D | demo-only; API mode shows honest empty popover |
| S3 | `DashboardScreen` footer + sidebar "بيئة عرض تجريبية" banners | Demo disclaimers shown in API mode (mislabeling real data) | D | gate to demo mode |
| S4 | `WorkspaceShell` `DemoNotice` (23 usages) | "بيانات تجريبية" notices on real-data screens in API mode | D | gate to demo mode centrally |
| S5 | Screen subtitles ("· بيانات تجريبية", "عرض توضيحي", "ملف طبي · … · عرض توضيحي") | Same mislabeling | D | conditional text |
| S6 | Dashboard profile popover ("مستخدم العرض") | Fake persona in API mode | D | show signed-in identity (session exists) |
| S7 | `DemoClinicalStore` initial patients/assessments | Demo fixtures | C/D | preserved — demo mode only, never rendered in API mode |
| S8 | Questionnaire content, module definitions, domain codes, status vocabularies | Legitimate clinical reference content | B | preserved |
| S9 | ` PatientScreens` directory subtitle "${filtered.length} ملف · بيانات تجريبية" | Mislabel in API mode | D | conditional |
| S10 | Directory "period" filter | Hardcoded absolute dates (`'2026-11-16'`, `'2026-08-21'`) = fake logic | A | relative windows from today (pure, tested) |
| S11 | Patient profile reports section | Hardcoded "لا توجد تقارير معتمدة متاحة للعرض" while real reports exist | A | use `GET /patients/:id/history` |
| S12 | `localStorage` usage | preferences cache (P2b) + report-draft refs (G5 recovery, opaque ids only) | B | legitimate — documented; no clinical data stored |
| S13 | `api.ts` default `/api` base + demo store | No silent fallback arrays found — API failures surface as errors (loadError/persistState) | B | preserved |

**No test fixture was deleted.** Demo mode remains fully functional and clearly labeled.

## 5. Screen-by-screen verdicts (API mode)

| Screen | Verdict |
| --- | --- |
| Dashboard | **Real data ✅ (implemented this mission)** — all four stat cards, recent patients/assessments, and workflow distribution derive from the real store via `src/web/state/dashboardMetrics.ts` (pure, unit-tested); demo module rendered only in demo mode (S1/S2/S3/S4 gated); "فتح الملف"/"فتح التقييم" rows navigate to real records; patient chips show `code` |
| Patient directory | Real data ✅; subtitle mislabel fixed (S9); period filter uses relative windows from today (S10, tested); code column shows `patient.code` |
| Add/Edit patient | Real create/update ✅ — C1 fixed; save flow honest (guards added earlier) |
| Patient profile | Real ✅; reports section truthful from `_count.reports` (S11 — via the assessments list, see §8); **archive/restore action added** (PATCH `status`, guarded); patient-not-found renders honest loading/not-found states (no `patients[0]` misdirection); mislabels fixed (S5) |
| Clinical workspace | Real ✅; **resume gap R-1** (module statuses reset on refresh; backend `domains[].status` unused) — REMAINING; mislabels |
| Module screens | Real observations ✅ (local note fields documented as session-only — intended); G2 panel ✅ |
| Questionnaire | Real ✅ (persisted answers/clears, Phase 6 E2E) |
| Results / Comparison / Severity | Real ✅ (persisted + honest badges); demo-only disclaimers to gate |
| Report | Real ✅ (draft/finalize/recovery); add persisted-reports list from detail/history |
| Therapy | **List wired ✅ (this mission)** — `loadTherapySessionsForPatient` GETs `/patients/:id/therapy-sessions` for the selected patient (no cross-patient endpoint; documented §6) and merges by id; honest empty text per mode; demo-only "فتح التقييم المرتبط" button hidden in API mode |
| Settings | Real preferences ✅; dead buttons already honest; demo-gate remaining labels |
| Auth/clinic gate | Real ✅ (login/clinic-select/401/no-membership) |

## 6. Missing backend capabilities (documented; NOT built without approval)

1. Cross-patient therapy-session list (today: N per-patient calls — implemented as such).
2. Dashboard aggregation endpoint (today: client-side derivation from real lists).
3. Pagination on patient list (today: full list; fine at current scale, documented).
4. Notifications/activity system (today: honest empty in API mode).
5. Findings `taskId` linkage + observation idempotency keys (see `docs/g2-limitations-design.md`).

None of these require a schema change to *start*; the two that eventually do (pagination
thresholds, idempotency key column) are recorded as separate proposals.

## 7. Voice interaction

Separate deliverable: `docs/voice-interaction-design.md` (dictation vs commands vs
assistant are distinct features; Algerian Arabic/MSA/French coverage; provider, privacy,
consent, retention, cost analysis). No implementation, no external transmission.

## 8. Implementation log (this mission, 2026-11-27)

All changes are frontend-only. **No backend source file was modified** — every new
integration uses an existing endpoint as-is. No commit/push performed (awaiting
authorization). Gates after the batch: web vitest **104/104**, `typecheck:web` clean,
`vite build` ✓ (590 ms), backend suite untouched.

1. **C1 patient-id fix** — `PatientRecord.code` added (required); `ApiClinicalStore.mapPatient`
   keeps `id` = UUID, `code = patientCode ?? ''`; both demo stores' fixtures and
   `addPatient` set `code` (legacy `src/state` tree included — it typechecks but is not
   imported by the active entry `src/web/main.tsx`); `PatientFormValues` excludes `code`.
2. **Display labels** — directory table/cards, profile "رمز المريض", profile subtitle, and
   dashboard patient chips render `patient.code || patient.id`; directory search haystack
   includes the code.
3. **Dashboard real data (S1/S2/S3/S4)** — new pure module
   `src/web/state/dashboardMetrics.ts`: `deriveDashboardStats`, `deriveWorkflowCounts`,
   `toRecentPatients`, `toRecentAssessments`, `latestAssessmentStatusForPatient`,
   `periodStartDate`. `DashboardScreen` renders these in API mode; demo module only in
   demo mode. Honest empty states (empty clinic ⇒ 0/empty, no invented "مؤرشف").
   Notifications popover honest-empty in API mode (no notifications system exists).
   Demo banners/chips/quick-action descriptions gated to demo mode.
4. **Row navigation** — dashboard "عرض الملف"/"فتح التقييم" buttons navigate to the real
   profile/assessment in API mode (previously toast-only, demo wording in API mode).
5. **S10 period filter** — hardcoded `'2026-11-16'` / `'2026-08-21'` replaced by relative
   windows (7/30/90 days) from today (`periodStartDate`, unit-tested).
6. **S11 truthful reports section** — profile reports card now derives from
   `reportCount` (backend `_count.reports` carried through `mapAssessment`;
   `BackendAssessment._count` typed). Deviation note: the inventory suggested
   `GET /patients/:id/history`; the implemented path reuses the assessments list the
   store already loads (fewer requests, same truthful data). The history endpoint
   remains available but unused (unchanged finding).
7. **Archive/restore** — profile action calls `updatePatient(id, {active})`;
   `ApiClinicalStore.updatePatient` maps `active` → PATCH `status: 'ACTIVE'|'ARCHIVED'`
   (existing `UpdatePatientDto.status`). Demo store handles it locally. Guarded,
   honest success/failure copy.
8. **Therapy list wiring** — `Store.loadTherapySessionsForPatient` added; API impl GETs
   per patient and merges by id (dedupe); demo impl is a no-op. Screen loads on patient
   selection, honest list/empty copy per mode; demo-only linked-assessment button hidden
   in API mode (therapy sessions have no assessment link in the backend model).
9. **S9/S5 gating** — directory subtitle, profile subtitle, and DemoNotice banners
   conditional on demo fixtures; patient profile shows honest loading/not-found states
   instead of the `patients[0]` fallback (S13).
10. **Tests** — `src/web/state/dashboardMetrics.spec.ts` (14 tests): empty-clinic zeros,
    real derivations, latest-status map, relative period windows.

**Remaining (not built without approval / later batches):** resume gap R-1, persisted
reports list on the report screen, dashboard aggregation endpoint, cross-patient therapy
list, notifications system, patient pagination, G2 taskId/idempotency (each gated by its
standing approval requirement).
