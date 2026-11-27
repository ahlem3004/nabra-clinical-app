# G2 — Clinician Findings/Notes Persistence Design (Phase 3, R-mission)

**Status:** ~~DESIGN~~ → **IMPLEMENTED + VERIFIED (2026-11-27, batch 2 — approved scope: frontend-only, existing endpoints)**. See `docs/master-mission-ledger.md` batch-2 table for the exact files/tests. Limitation: task-level linkage (`taskId`) not wired (optional DTO field; screens lack assessment-task UUIDs — proposed follow-up).
**Date:** 2026-11-27
**Constraint honored:** existing endpoints only; no schema/migration changes; no new
scoring/interpretation; demo mode preserved; honest states only.

---

## 1. What G2 covers

The clinical "notes/findings" surface the clinician records during the assessment
workflow: structured **signs** (per-domain coded sign + status) and **observations**
(free-text per domain/task), plus the clinician-note blobs currently local-only in
`DemoClinicalStore`.

Current state (re-verified 2026-11-27 against the code, not the old audit alone):

| Content | Frontend today | Backend destination | Gap |
| --- | --- | --- | --- |
| Structured signs | no UI surface | `GET/POST/PATCH /api/assessments/:id/signs` exists | **G2-a** |
| Structured observations | no UI surface | `GET/POST/PATCH /api/assessments/:id/observations` exists | **G2-b** |
| Clinician-note blob (severity note) | local `severityForms[...].scaleNote` | `PUT /assessments/:id/severity` `scaleNote` **already persisted** (G3) | closed |
| Clinician-note blob → report conclusion | prefilled into G5 finalize `conclusion` (session-note prefill flagged `prefillIsSessionOnly`) | `POST /api/reports/:id/finalize` `conclusion` (required) | closed by G5 |
| Findings snapshot in reports | n/a | `createDraft` already includes `signs: true, observations: true` in the snapshot | already server-side |

So the remaining true G2 scope is **G2-a/G2-b**: giving signs and observations a
frontend persistence path through the existing findings endpoints.

## 2. Existing backend contract (verbatim, verified)

Controller `findings.controller.ts` — `@Controller('api/assessments/:assessmentId')`,
`SessionGuard` + `ClinicRoleGuard` (same authz as every clinical write):

- `GET  signs` → list for the assessment
- `POST signs` → `CreateSignDto`: `{ domainCode ≤48, signCode ≤64, status: SignStatus, taskId?, notes? ≤4000 }`
- `PATCH signs/:signId` → `UpdateSignDto`: `{ status?, notes? }`
- `GET  observations`
- `POST observations` → `CreateObservationDto`: `{ domainCode ≤48, taskId?, observation ≤8000 }`
- `PATCH observations/:observationId` → update

Notes:
- Sign rows are keyed by `(domainCode, signCode)` semantics — the frontend must
  upsert by looking up an existing row from `GET signs` and using `PATCH` for
  changes, `POST` only for new pairs (avoids duplicate rows; the backend does not
  enforce uniqueness).
- Sign status is the Prisma `SignStatus` enum — the frontend maps its documented
  option values exactly like `clinicalMappings.ts` does for questionnaire states
  (no new values, no reinterpretation).

## 3. Smallest-safe frontend integration (proposed)

Follow the proven Phase 3 pattern exactly (same shape as G1/G3/G4):

1. **Pure mapping** in `clinicalMappings.ts`: UI domain/task identifiers →
   `domainCode/signCode` strings already used by the backend (verified against the
   seeded assessment domains; nothing invented).
2. **API calls** in `ApiClinicalStore` (NOT in screens): debounced 800 ms
   `ClinicalPersistenceController` entries per changed sign/observation; upsert
   = `PATCH` when the ref is known, `POST` when it is not; refs cached from the
   create responses and re-fetched from `GET signs`/`GET observations` on reload.
3. **Reload seeding**: on assessment load, fetch both lists and seed the store
   state (same as severity/comparison seeding). Server values win on reload;
   local unsaved state stays until the debounce flushes.
4. **Honest UI states**: reuse `PersistBadge` (saving/saved/error, demo mode
   renders nothing). No success claims without backend confirmation.
5. **Demo mode**: unchanged — the demo store keeps working in-memory; persistence
   is API-mode-only, exactly like G1/G3/G4.

## 4. Explicitly out of scope / risks

- **No scoring**: sign statuses and observations are recorded verbatim; nothing
  aggregates into a score or recommendation (same rule as all Phase 3 work).
- **Duplicate-row risk** is handled by the lookup-then-PATCH upsert discipline
  (§2 note); a duplicate could still occur under double-submit races — mitigated
  by the same single in-flight guard used by the other persisted keys.
- **Audit**: findings writes go through the existing findings service (audit
  behavior unchanged; R19 write-then-audit status for findings flows is tracked
  separately in the risk register — NOT silently altered by this design).
- **New endpoint/schema needs**: none. If implementation discovers a mismatch
  between UI domain codes and seeded `domainCode` values, STOP AND REPORT per the
  Phase 3 standing rule (no invented capabilities).

## 5. Verification plan (when approved)

- Unit: mapping + upsert decision logic in node vitest (no DOM).
- E2E: extend the Phase 6 persistence suite (fresh isolated PostgreSQL,
  sequential): POST/PATCH signs + observations via the real HTTP API, reload
  (re-GET) returns them; report `createDraft` snapshot contains the saved signs.
- Honesty checks: no UI success state without backend 2xx; demo mode untouched.

## 6. Decision needed

Approve implementation of §3 (frontend-only, existing endpoints) as a separate
step. Until then G2 remains PARTIAL: note-blob persistence closed via G3/G5,
structured findings designed but not wired.
