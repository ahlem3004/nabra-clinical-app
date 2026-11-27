# Phase 3 — Clinical Persistence Audit (read-only)

Scope: compare frontend behavior with backend persistence. Evidence: `src/web/state/ApiClinicalStore.tsx`, screen files, backend controllers. **No code changed in this audit.**

## Persistence map (API mode, `VITE_USE_API=true`)

| Feature | Frontend behavior | Backend endpoint(s) | Persisted? | Gap |
|---|---|---|---|---|
| Patients | Directory + create/edit/delete via `ApiClinicalStore` | `GET/POST/PATCH /patients` (+ delete) | **YES** | — |
| Assessments | List + start + complete via store | `GET/POST /assessments`, `POST /assessments/:id/complete` | **YES** | — |
| Therapy sessions | Create via store | `POST /therapy…` | **YES** | listing/updates not wired |
| Preferences | PATCH via store | `PATCH /users/me/preferences` | **YES** | — |
| Questionnaire answers | **DemoClinicalStore** (`questionnaireAnswers`) — local, resets on reload | `QuestionnaireResponse` endpoints exist (schema + clinical controller) | **NO — GAP-G1** | Answers vanish on reload; screens read demo store regardless of mode |
| Clinician notes / findings | **DemoClinicalStore** (`professionalNotes`) — local | Findings endpoints exist | **NO — GAP-G2** | Same reload loss |
| Severity assessments | **DemoClinicalStore** (`severityForms`) — local | `SeverityAssessment` endpoints exist | **NO — GAP-G3** | Entered values lost on reload; scoring itself untouched |
| Clinical profile comparison | Computed in-screen from demo data | Comparison endpoint exists | **NO — GAP-G4** | Reads demo store |
| Reports | Rendered in-screen | `ClinicalReport` endpoints exist | **NO — GAP-G5** | No fetch/persist wiring |
| Consents | Read via store flag (`audioConsent`) | Consent endpoints exist | **PARTIAL** | Grant/revoke not wired |
| Findings/clinical history in profile | Demo store | Endpoints exist | **NO — covered by G1/G2** | — |
| Templates & versions | Not surfaced in clinical flow (library is global — R1) | Templates endpoints | N/A | Blocked behind approved migration proposal |

## Root cause

Screens in `ResultsScreens.tsx` (and assessment-note flows) import `useDemoClinicalStore` **directly** instead of going through the selected store abstraction; only patients/assessments/therapy/preferences were migrated to `ApiClinicalStore`.

## Implementation status (this round)

- **G3 severity — IMPLEMENTED**: `scale/scaleNote/intelligibility/functionalImpact` persist via `PUT /assessments/:id/severity` (debounced 800ms, payload rebuilt from latest form at flush); generic `notes` key is local-only (R16). Reload seeding from `GET /severity`.
- **G1 questionnaire answers — IMPLEMENTED (clears now persisted — R16 resolution)**: each answer `PUT …/questionnaire/responses` with `responseState` mapped from documented option values (`unknown`→UNKNOWN, `not_assessed`→NOT_EVALUATED, else ANSWERED); an EMPTIED answer is now a persisted clear — `PUT { questionId, responseState: 'NOT_EVALUATED' }` with `answerValue` omitted (the backend upsert stores `answerValue = null`; reload seeding skips null answers, so the clear survives a reload). Previously the clear was local-only, which let the old answer resurrect on reload — classified as an integration defect and fixed this round using the existing endpoint only. Reload seeding from `GET …/responses`.
- **G4 comparison — IMPLEMENTED**: `profile/comparisonNote/profileEvidence:*/profileConfirmed` persist via `PUT /assessments/:id/comparison` (evidence nested object rebuilt at flush; `confirmed` from the checkbox); reload seeding from `GET /comparison`.
- **Explicit persistence UI**: `PersistBadge` on severity + comparison screens (saving/saved/error; renders nothing in demo mode); severity save message no longer claims local-only saving.
- **G2/G5 — STOP-AND-REPORT (per instruction)**: see risk register R15. The clinician-note blob's only safe backend destination is the report `finalize.conclusion`, which requires an explicit UI action flow (draft → finalize with required non-empty conclusion + surfaced errors) — smuggling those calls into boolean state setters would fake success. Structured findings (signs/observations) have no existing frontend surface.
- **Validation round (this revision)**: persistence scheduling/state/payload logic extracted from `ApiClinicalStore.tsx` into `src/web/state/clinicalPersistence.ts` (framework-agnostic `ClinicalPersistenceController`, behavior-preserving) so persistence setters, reload seeding, and debounce behavior are unit-tested in plain node vitest — `clinicalPersistence.spec.ts`, 16 specs with fake timers, NO new test dependencies (jsdom/testing-library remain unapproved; R13). The provider keeps only the React-specific pieces (persistState state, latest-form flush via read-only state updaters, seeding sinks, unmount dispose). R16 fix (2): the follow-up screen's `skip` branch no longer rewrites the persisted `q3` answer to `'normal'` (`AssessmentScreens.tsx` — it silently converted recorded 'unknown'/'not_assessed' answers); genuine q3 branch values still write through. **Phase 6 E2E now executed** (see the G5 bullet above + `backend/test/phase6-persistence.e2e-spec.ts`, 10/10 on real PostgreSQL 17.4 via the real HTTP API): the persistence flows are verified at the API/store level; DOM rendering remains untested (R13) and 'fully verified' is not claimed.
- **Mechanics**: all integrations live in `ApiClinicalStore.tsx` via the shared store context (screens unchanged apart from badges + the R16 skip-branch fix); `clinicalMappings.ts` holds the pure field translations, fully unit-tested (8 specs). No backend change, no schema change, no scoring/meaning change; demo mode behavior preserved (`persistState` always empty).

## R-mission round (2026-11-27)

- **Report-draft recovery — IMPLEMENTED (frontend-only, existing endpoints)**: the G5 §7 limitation ("after a full reload an orphaned DRAFT is not discoverable") is now addressed: the server-confirmed draft ref {reportId, version} is persisted locally (opaque ids only, best-effort), validated on the next session via the existing `GET /api/reports/:reportId`, and rehydrated as the NEW honest state `draftRecovered` (finalize-only submit — a new draft is never created for a recovered one; FINALIZED reports rehydrate as `finalized` with the backend timestamp only). API mode only; demo mode untouched; storage failures are silent (recovery is best-effort, the finalize flow never depends on it). Specs: `src/web/state/reportDraftRecovery.spec.ts` (storage helper + rehydrate + finalize-only routing); existing reportFinalize specs unchanged and passing.
- **G2 — design delivered (no production changes)**: see `docs/g2-findings-persistence-design.md`. Note-blob persistence is already closed via G3 (`scaleNote`) + the G5 conclusion prefill; the remaining scope is structured signs/observations through the existing findings endpoints — awaiting separate implementation approval.

## Original smallest-safe integration plan (G5/G2 portions still pending)

1. **G3 severity forms** → persist via existing severity endpoint (values only; no scoring change).
2. **G1 questionnaire answers** → persist via existing questionnaire-response endpoint on answer/step completion (idempotent upsert).
3. **G2 notes/findings** → persist via findings endpoints (structured, versioned server-side).
4. **G4/G5** → read comparison/report from backend endpoints; persist finalize actions.
5. Each step: store abstraction gains the call, screens switch from demo store to the abstraction, loading/error/retry states added, e2e covers persistence across a simulated reload.

Constraints honored: no clinical scoring/meaning changes; server-side authorization reused; no schema changes needed for G1–G5 (endpoints exist); demo mode stays fully functional untouched.

## Frontend auth integration (P2h) — completed this round

See the master report; clinical screens were NOT modified — only the auth shell around them.
