# G2 — Remaining Limitations: Investigation & Design (final-verification round)

**Status:** INVESTIGATION COMPLETE — designs prepared; **implementation intentionally NOT
started** (one option requires a backend change = explicit stop condition of the mandate;
the other alters the clinical data-entry workflow and the store's upsert-key semantics =
approval-level decision). Date: 2026-11-27.
**Verification method:** direct source reads of the DTOs, the assessment-detail endpoint,
and the G2 frontend implementation (batch 2) + the E2E/unit suites.

---

## L1 — `taskId` linkage (signs/observations tied to a specific assessment task)

### Current verified state

- `CreateSignDto.taskId?` / `CreateObservationDto.taskId?` — optional, validated by
  `FindingsService.assertTask` (task must belong to the assessment). G2 (batch 2) omits
  the field entirely.
- `UpdateSignDto` / `UpdateObservationDto` contain **no `taskId`** — task linkage can only
  be set at CREATION time; it can never be changed afterwards without a backend change.
- `GET /api/assessments/:id` (existing, no change) **already returns** `domains[].tasks[]`
  with task UUIDs — the data needed for a task selector exists.

### Why it was not closed autonomously

1. The fix requires **no new endpoint/schema** — but it changes the clinical data-entry
   workflow: the clinician would (optionally) pick a task per finding. Whether findings
   should be task-scoped or domain-scoped in the UI is a clinical-workflow decision.
2. It changes the **upsert-key semantics**: today a sign is uniquely (assessment,
   domainCode, signCode) — one row per pair. With taskId, the backend allows the same
   pair under different tasks (no unique constraint), so the key must become
   (assessment, domainCode, signCode, taskId|nil). Seeding, PATCH routing, and the
   "same row" guarantee all depend on that key.

### Proposed design (when approved — frontend-only, existing endpoints)

- `GET /assessments/:id` on panel mount (API mode only): build
  `taskOptions[domainCode] = [{ id, taskCode, title }]`.
- Panel gains an optional "المهمة المرتبطة" choice per sign/observation (placeholder
  "بدون ربط بمهمة" = omit `taskId`).
- Store key: `findingsSignKey(assessmentId, domainCode, signCode, taskId ?? '')` —
  EMPTY taskId for unlinked findings stays compatible with seeded legacy rows.
- POST payload passes `taskId` only when a task is selected (never invented);
  PATCH never sends `taskId` (not in `UpdateSignDto` — changing a task after creation
  is impossible without a backend DTO change, reported here as a noted boundary).
- Demo mode: unchanged (demo store has no task UUIDs — the selector renders nothing).
- Tests: mapping (task option extraction), controller (taskId passes only at POST),
  panel (selector hidden with no tasks).

**Needed approval:** clinical-workflow sign-off on task-scoped findings entry.

## L2 — Lost-response duplicate-observation risk

### Verified failure window

`flushFindingsObservations` POSTs the entry; the backend commits the row; the HTTP
response (carrying the server id) is LOST (network drop, tab close mid-flight). The
frontend never stamps the id → the entry stays dirty → the next flush POSTs it again →
**one duplicate observation row** (append-only log shows the same content twice).
Existing mitigations cover everything else: single in-flight guard per group,
server-id stamp before any repeat, never-POST-if-id-set, honest error states.

### Option A (recommended, backend change — requires separate approval)

**Idempotency key:** the frontend generates an opaque `clientRequestId` (random UUID)
per observation entry at creation; `POST /observations` accepts it and enforces
uniqueness (e.g. unique index on a new `clientRequestId` column, or an upsert keyed on
it). Retries with the same key return the SAME row — duplicates become impossible even
with arbitrarily many lost responses. Requires: schema change (new column + unique
index) = **migration = explicit approval gate**, exactly the stop condition in the
mandate. Rollback: additive column/index, dropped by the migration's down-path; no
data semantics change otherwise.

### Option B (frontend-only heuristic — deliberately NOT implemented)

After a failed flush, re-`GET /observations` and stamp the entry when its
(domainCode, exact observation text) matches **exactly one** server row not already
referenced. Rejected for autonomous implementation because of the false-positive edge:
two dirty entries with IDENTICAL content would both match the single recovered row —
stamping both would mark the second one "persisted" without any row existing, silently
DROPPING clinician-entered data. A data-loss risk is strictly worse than the rare
duplicate-creation annoyance this tries to fix. Content matching also breaks if the
backend trims/normalizes text.

### Decision requested

Approve **Option A** (schema change + migration) OR explicitly accept the documented
residual risk of Option "none" (current behavior: at most one duplicate row in a rare
lost-response window; detectable and removable by the clinician's audit view). No
silent adoption of either.

## Verification evidence (this round)

- Controller states re-verified against `src/web/state/clinicalPersistence.ts`
  (in-flight guards, ref cache, honest states) — all claims in the ledger match source.
- `backend/test/findings-persistence.e2e-spec.ts` 3/3 re-run on a fresh isolated DB
  (see mission report) proves the reload/patch-same-row/isolation contracts.
- DTO field inventories above read from `src/findings/dto/findings.dto.ts` (unchanged).
