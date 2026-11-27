# NABRA — Empty-Clinic Baseline (2026-11-27)

The guaranteed state of a **newly created clinic** and the rules that keep
fake data out of it. Companion documents: `experimental-data-inventory.md`
(every data source audited) and `experimental-data-removal-report.md` (exact
changes + evidence).

---

## 1. What a new clinic starts with (verified by E2E)

A fresh clinic (bootstrap-owner on a clean database) contains:

| Record type | Initial count | Evidence |
| --- | --- | --- |
| Patients | **0** | E2E `GET /api/patients` → `{items:[], total:0}` |
| Assessments | **0** | E2E `GET /api/assessments` → `{items:[]}` |
| Therapy sessions | **0** | E2E per-patient list → `[]` (and no patients exist to have any) |
| Findings / observations | **0** | No assessments ⇒ none; history endpoint shows `reports: []` |
| Reports | **0** | E2E patient history → `reports: []` |
| Notifications | **0 (no system)** | Backend has no notifications system; every notifications popover renders honestly empty in API mode |
| Backend templates/instruments | **0** | E2E `GET /api/templates` → `[]` (templates are clinic-created configuration; nothing is auto-seeded) |

The ONLY records created at clinic birth are the legitimate system
configuration: the clinic row, the owner user, and the OWNER membership
(verified: backend has no seed script; `app.service.ts`/onboarding create no
clinical records).

The clinical **reference library** (module definitions, questionnaire content,
domain/sign catalogues, scoring rules, severity thresholds, translation
dictionaries) is static frontend content (class B) and remains fully
available in every mode — it is configuration, not patient data.

## 2. Where every displayed value comes from in API mode

- **Dashboard** (`DashboardScreen` + `src/web/state/dashboardMetrics.ts`):
  all four stat cards, recent-patients/assessments lists, and the workflow
  distribution are derived ONLY from the authenticated clinic's real store
  lists (`GET /patients`, `GET /assessments` with `_count.reports`). An empty
  clinic renders honest zeros and empty lists — never the demo numbers
  (48/124/96/86% are demo-mode-only).
- **Patient directory / profile**: real `GET /patients`; profile renders
  honest loading / not-found states (never `patients[0]` substitution).
- **Assessment workspace / report**: unknown or still-loading assessment ids
  render honest not-found notices; the patient record is cross-referenced only
  after those guards (no crash, no substitution).
- **Therapy**: per-patient `GET /patients/:id/therapy-sessions` on selection;
  the list is honestly empty until then (no cross-patient endpoint exists —
  documented missing capability).
- **Failure behavior**: API errors surface as real error notices
  (`loadError`, InlineNotice warnings, retry actions). **No failure path
  falls back to demo data** — the API store contains no demo fixture imports;
  the demo store is a different provider that API mode never mounts.

## 3. Mode architecture & demo isolation (mission §4 decision)

Resolved centrally in `src/web/state/appMode.ts` (unit-tested):

| Environment | Mode |
| --- | --- |
| `VITE_USE_API=true` (any build) | **API** — real NestJS/PostgreSQL behind the auth gate |
| Dev server (`MODE=development`), no flags | **Demo** — explicit dev convenience, unchanged legacy behavior |
| Production build with `VITE_ENABLE_DEMO=true` | **Demo** — documented, deliberate opt-in |
| Production build, no flags | **API** (previously this silently ran DEMO — fixed) |

Rules enforced by this architecture:

1. **Demo cannot silently activate**: no flag combination other than a dev
   server or the explicit `VITE_ENABLE_DEMO=true` produces demo mode.
2. **Demo cannot leak into API mode**: `App.tsx` mounts `DemoApp` or `ApiApp`
   exclusively; `ApiClinicalStoreProvider` fills the shared React context with
   API-backed state and imports no demo fixtures (it imports only the context
   object + the `Store` type). Demo fixtures exist solely inside
   `DemoClinicalStoreProvider`, which API mode never mounts.
3. **Demo is visibly identifiable**: demo mode renders the "بيئة عرض تجريبية"
   footer banner, "بيانات تجريبية" header chip, and DemoNotice banners on every
   demo screen; API mode renders none of them (mode-gated this mission).
4. **Production cannot enable demo accidentally**: only an explicit env flag
   in the build environment can; the default is the honest API mode.

## 4. Honest-state guarantees (frontend)

- Empty API response ⇒ empty UI (0 counters, empty lists, empty-state copy).
- Failed request ⇒ visible error notice with retry guidance; previous real
  state is kept, no fake rows injected.
- Unknown id (stale deep link) ⇒ not-found notice with navigation.
- Duplicate submissions guarded; success messages claim persistence only when
  the server confirmed it.
- No fabricated ids: the only random identifiers are opaque local UI keys for
  pre-POST observation rows (documented G2 limitation), never presented as
  backend ids.

## 5. Test evidence

- `backend/test/empty-clinic-baseline.e2e-spec.ts` — **10/10** on a fresh
  isolated synthetic PostgreSQL (per-file DB protocol): empty counters, empty
  template library, 404s for unknown ids, create-patient → appears from
  backend with generated `patientCode`, persists across fresh login, create
  assessment → persisted + visible in history with empty reports, update →
  re-read across fresh login, unauthenticated requests get 401/403.
- `src/web/state/appMode.spec.ts` — **5/5**: production-no-flags → API;
  `VITE_USE_API=true` always wins; dev server → demo; explicit
  `VITE_ENABLE_DEMO=true` → demo; nothing else enables demo.
- `src/web/state/dashboardMetrics.spec.ts` — empty-clinic zeros and
  real-data derivations (14 tests).
- Full suite: backend unit 245/245; backend E2E 86/86 across 13 files
  (fresh DB per file, sequential); web vitest 109/109; `typecheck:web`,
  `vite build`, `nest build`, backend `tsc` all clean.

## 6. Operational note (no approval required to document)

Deployments MUST set `VITE_USE_API=true` (production default is now honest
API mode; a misconfigured build shows real connection/auth errors instead of
demo data). Demo builds require `VITE_ENABLE_DEMO=true` deliberately.
