# R18/R19 — Audit-Transaction Unification Design + Regression-Test Preparation

**Status:** DESIGN ONLY — zero production changes (mission task F constraint).
The unified seam ALREADY EXISTS (`AuditService.record({ tx })`, used by the
approved in-tx flows); adoption per flow is the proposed change.
**Date:** 2026-11-27
**Verification method:** direct read of every `audit.recordFor/record` call site
in `backend/src` (2026-11-27, HEAD 05fabcf + working tree). The in-tx sites were
additionally proven atomic by `backend/test/audit-rollback.e2e-spec.ts` (8/8).

---

## 1. Verified inventory — atomic today (NO change proposed)

| Flow | Site | Proof |
| --- | --- | --- |
| INVITATION_CREATE | `clinics.service.ts` ~:140 | audit inside `$transaction` (commented invariant) |
| INVITATION_REVOKE | `clinics.service.ts` ~:240 | inside `$transaction` |
| INVITATION_ACCEPT (accept path) | `clinics.service.ts` ~:336 | inside `$transaction` (`tx`) |
| USER_ONBOARDED + INVITATION_ACCEPT (onboarding path) | `onboarding.service.ts` :308/:322 | inside `$transaction` (`tx`) — R3-verified |
| MEMBERSHIP_UPDATE | `clinics.service.ts` ~:435 | inside `$transaction` — R3-verified |
| OWNERSHIP_TRANSFER | `clinics.service.ts` ~:531 | inside `$transaction` — R3-verified |

These six flows satisfy "committed operation ⇒ exactly one audit". R3's fault-injection
suite is their regression guard; nothing in this design touches them.

## 2. Verified inventory — write-then-audit OUTSIDE any transaction (R18/R19 family)

Every site below: business write commits first, audit INSERT runs afterwards on the
shared Prisma client. If the audit write fails, the business change is already
committed — the invariant does not hold. **This round's verification found MORE
sites than the original R19 entry listed; the register was expanded accordingly
(nothing dropped).**

### R18 — patients (one-line fix candidate; `tx` already in scope at :102)

| # | Flow | Site |
| --- | --- | --- |
| R18-1 | PATIENT_CREATE (audit AFTER its own `$transaction` closes) | `patients.service.ts` :102 |

Additionally verified outside-tx in the same service (previously unlisted —
proposed for inclusion in the R18 batch approval):

| # | Flow | Site |
| --- | --- | --- |
| R18-2 | PATIENT_UPDATE | :180 |
| R18-3 | PATIENT_CONTACT_CREATE | :200 |
| R18-4 | PATIENT_ASSIGN | :228 |
| R18-5 | PATIENT_ASSIGNMENT_END | :257 |
| R18-6 | CONSENT_GRANT | :290 |
| R18-7 | CONSENT_REVOKE | :316 |

### R19 — the rest of the write-then-audit family

| Group | Sites (verified) |
| --- | --- |
| **reports — HIGHEST IMPACT** | `reports.service.ts` :168 (REPORT_DRAFT_CREATE), :226 (**REPORT_FINALIZE** — irreversible clinical action) |
| **assessments — newly found this round** | `assessments.service.ts` :125 (ASSESSMENT_CREATE, after its tx closes), :192 (ASSESSMENT_DOMAIN_UPDATE), :233 (ASSESSMENT_TASK_UPDATE), :261 (ASSESSMENT_COMPLETE) |
| **clinics — newly found** | `clinics.service.ts` :53 (CLINIC_UPDATE) |
| **users** | `users.service.ts` :80 (session update) + :90 (CLINIC_SWITCH) |
| **questionnaire** | `questionnaire.service.ts` :75 |
| **clinical (Phase 3 persistence)** | `clinical.service.ts` :69 (comparison upsert), :119 (severity upsert) |
| **findings** | `findings.service.ts` :49, :79, :90, :121, :151, :175 |
| **audio** | `audio.service.ts` :78, :122, :151 |
| **templates** | `templates.service.ts` :32, :73 |
| **therapy** | `therapy.service.ts` :42 |

## 3. Unification decision (proposed)

**Adopt the existing `AuditService.record({ tx })` seam for every site in §2** —
the exact pattern already approved and running in the six §1 flows. Two shapes:

- **A. Existing transaction present** (R18-1, assessments :125): move the audit
  call INSIDE the transaction and pass `tx`. One-line-ish; the tx closure already
  returns the created row.
- **B. No transaction today** (everything else): wrap the write + audit pair in a
  `this.prisma.$transaction(async (tx) => { … })`, replacing `this.prisma.X` with
  `tx.X` for the business write and passing `{ tx }` to `audit.record`. Logic,
  ordering, validation, error mapping, HTTP status codes: unchanged.

**Decision requested:** batch approval of all §2 sites as ONE behavior-affecting
change (audit failure ⇒ business write rolls back), executed with the prepared
regression suite (§5) per phase-6 protocol (fresh isolated synthetic DB, sequential).

## 4. Rollback implications / risk analysis

- **Behavior change (the point):** audit-write failure now prevents the business
  change instead of committing an unaudited change. For REPORT_FINALIZE the
  failure window flips from "irreversible finalize WITHOUT audit" (worst case —
  an irreversible clinical act is invisible to audit) to "finalize rejected, retriable".
- **No data migration, no schema change, no API contract change** — response
  shapes/status codes identical on success.
- **Retry semantics:** after a rollback, a client retry re-runs the whole flow —
  for `nextVersion`-style flows the version counter derives from committed rows,
  so a rolled-back draft leaves no gap. No outbox/retry-queue infra is introduced
  (standing prohibition honored).
- **Concurrency:** wrapping single-statement writes in transactions does not change
  row-level locking behavior. The users.service CLINIC_SWITCH pair spans two
  statements (session updateMany + audit) — the transaction makes them atomic;
  the 409-on-count-0 semantics remain first inside the tx (unchanged ordering).
- **Excluded by standing constraint:** no migration/schema deployment is part of
  this change; nothing touches `nabra_db`; all verification on fresh isolated
  synthetic PostgreSQL.

## 5. Regression-test preparation (ready to execute upon approval)

Extend `backend/test/audit-rollback.e2e-spec.ts`'s proven methodology —
`@Injectable()` test subclass of `AuditService` delegating to the real write then
throwing, `overrideProvider(AuditService).useClass(...)`, three-state capture,
baseline-relative audit counts, per-file fresh isolated DB, sequential:

| Case | Flow | Injection mode | Assertions (all baseline-relative) |
| --- | --- | --- | --- |
| TC-R18-1 | PATIENT_CREATE | audit fails AFTER real INSERT (S-4 analog) | Patient count = baseline; no AuditLog `PATIENT_CREATE`; DB usable; retry ⇒ baseline+1 audit + patient present |
| TC-R19-1 | REPORT_DRAFT_CREATE then REPORT_FINALIZE | finalize audit fails after INSERT (S-4) | report status NOT `FINALIZED` (rolled back); no `REPORT_FINALIZE` audit; retry completes with baseline+1 |
| TC-R19-2 | ASSESSMENT_CREATE | audit fails after INSERT | assessment absent; audit absent; retry ⇒ both present |
| TC-R19-3 | QUESTIONNAIRE_RESPONSE upsert | audit fails after upsert | prior answer intact (no partial upsert); no audit; retry succeeds |
| TC-R19-4 | SEVERITY upsert | audit fails after upsert | prior severity row intact; retry succeeds |
| TC-R19-5 | COMPARISON upsert | audit fails after upsert | prior comparison intact; retry succeeds |
| TC-R19-6 | CLINIC_SWITCH | audit fails after session update | `activeClinicId` unchanged (tx rollback); no `CLINIC_SWITCH` audit; retry succeeds |
| TC-R19-7 | findings sign create/patch | audit fails after write | sign row at baseline; retry succeeds |
| TC-R19-8 | therapy session add | audit fails after create | session count = baseline; retry ⇒ baseline+1 |

Also keep the current BEHAVIOR-SNAPSHOT specs (documented below) OUT of the repo
until the approval decision is made — adding them now would assert the defect as
expected behavior. **They are prepared in the appendix, not committed.**

## 6. What this design deliberately does NOT do

- No modification of the six §1 atomic flows.
- No new delivery/retry infrastructure (no outbox — standing prohibition).
- No changes to audit CONTENT (same metadata fields; no tokens/hashes/patient data).
- No weakening of auth/authz anywhere; `SessionGuard`/`ClinicRoleGuard` untouched.
- No production-readiness claims anywhere.

## Appendix — prepared behavior-snapshot spec (NOT committed; for the approval round)

```ts
// Prepared (would live in backend/test/ once R18/R19 is approved) — asserts the
// CURRENT pre-fix behavior so the unification change shows a reviewable diff:
// these specs MUST FAIL after the approved fix (flipping to rollback semantics),
// at which point they are replaced by the TC-R18/TC-R19 suite above.
it('documents pre-fix behavior: business write commits when the audit write fails (R19)', async () => {
  // FailingAuditService mode 'always' (delegates to real write, then throws)
  // against UNMODIFIED production flows, e.g. therapy session add:
  //   await expect(app.addTherapySession(...)).rejects.toThrow();
  //   expect(await count('TherapySession')).toBe(baseline + 1);   // committed
  //   expect(await auditCount('THERAPY_SESSION_ADD')).toBe(baseline); // audit lost
});
```

---

## 7. Final batch approval proposal (final-verification round, 2026-11-27)

**Site inventory re-verified:** all 34 write-then-audit sites listed in §2 are UNCHANGED
(line-by-line check against the current working tree — zero drift). The six §1 atomic
flows are likewise unchanged and remain guarded by the R3 suite.

### Exact operations (per site, mechanically identical)

For each of the 34 sites, ONE of:
- **Shape A** (existing transaction in scope: R18-1 patients :102, ASSESSMENT_CREATE
  assessments :125): move the `audit.recordFor(...)` call INSIDE the existing
  `$transaction` callback and pass `tx` (the `record({ tx })` overload already exists).
- **Shape B** (no transaction today: all other 32 sites): wrap the business write +
  audit pair in `this.prisma.$transaction(async (tx) => { ... })`, replacing
  `this.prisma.x` with `tx.x` for the write and passing `{ tx }` to `audit.record`.

### Before/after behavior (per site)

| | Before | After |
|---|---|---|
| Audit write succeeds | write committed + audit committed | identical (same rows, same order) |
| Audit write fails | **business write stays committed, audit lost** (invariant broken) | **both roll back** (invariant holds); client sees the audit-write error; retry re-runs the flow |
| Business write fails | audit never reached (unchanged) | unchanged |

No response shape, status code, validation, or authz change on any success path.

### Audit rollback implications

Metadata content is untouched (same fields — identifiers/safe metadata only). Rollback
under audit failure becomes total: no partial commit, no audit implying an operation
that was rolled back (the exact invariant R3 proved for the six atomic flows). The R3
fault-injection methodology (test-only `AuditService` subclass, baseline-relative
counts, three-state capture) extends unchanged to the new suite.

### Regression tests

The prepared suite (§5, TC-R18-1…TC-R19-8) commits TOGETHER with the production change
in the same batch — before that commit the current-behavior snapshots in the appendix
are asserted (documenting the defect), after it they flip to the rollback assertions.
Per-file fresh isolated synthetic DBs, sequential (R6 protocol).

### Rollback plan (of the change itself, post-deployment)

1. The change is a single revertable commit (no schema/migration, no data change) —
   `git revert` restores write-then-audit behavior; committed rows are unaffected
   either way (no migration to undo, no backfill, no downtime).
2. Behavioral risk after revert: identical to today's documented R18/R19 exposure.
3. No feature flag: the invariant either holds or does not; a flag would allow shipping
   a broken invariant state. (Flag prohibition on delivery infra unaffected.)

### Approval requested

Batch approval of ALL 34 sites as one change set (partial adoption would leave the
invariant broken per-flow with no safety gain). Execution only on the standard
isolated-DB regression protocol; `nabra_db` untouched.
