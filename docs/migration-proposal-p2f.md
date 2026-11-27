# P2f — Final Password-Reset Migration Plan (REVISED per review — awaiting explicit approval)

Status: **DESIGN ACCEPTED (this revision) — final pre-execution deliverable presented; NO migration executed, NO schema modified. Awaiting SEPARATE explicit execution approval.**

> **Final verification round (2026-11-27, final-completion mission) — design re-validated against the CURRENT authentication implementation; no code or schema changed:**
> - **Password hashing:** `argon2.hash` (argon2id) in `auth.service.ts:39` — the plan's hash/verify assumptions hold; reset confirmation MUST use `argon2.verify` against the stored hash (same primitive as login, mocked the same way in specs).
> - **Session invalidation:** the revoke primitive `userSession.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } })` exists (`logout` @160); the plan's "revoke ALL user sessions on reset confirmation" is the same primitive keyed by `userId` — no new machinery needed. 30-day revoked-retention cleanup (`SessionCleanupService`) already handles revoked rows.
> - **Rate limiting:** named tiers `auth-ip` (10/min/IP) and `auth-account` (5/15min per IP+email) exist in `throttle.helpers.ts` with suffixed Retry-After — the plan's `reset-ip` / `Retry-After-auth-ip` tiers extend this exact mechanism (object-form `@Throttle`, errorMessage required).
> - **Audit events:** `AuditService.recordFor` available for `PASSWORD_RESET_REQUESTED` / `PASSWORD_RESET_CONFIRMED` (identifiers/safe metadata only — same rules as P2d).
> - **Email delivery:** `MailerPort` with `renderPasswordResetMail` exists; ONLY the mock adapter is whitelisted in `env.ts` (`ONBOARDING_DELIVERY_ADAPTERS = {mock}`) — the plan's delivery gate carries over unchanged; `PasswordResetToken` count in `schema.prisma` = **0** (nothing implemented).
> - **Enumeration resistance:** the backend's uniform 401 login semantics + the frontend's generic copy are in place; the plan's "never 429 an account" cap and identical-response rules remain consistent with that behavior.
>
> **Implementation boundary (unchanged):** non-schema, non-email parts (service logic behind the port, controller, DTOs, throttler tiers, unit specs) MAY be implemented ONLY after the separate explicit execution approval that also authorizes the exact migration on a named target database. Token hashing = SHA-256 of the raw token (raw token never stored/logged), expiry ≤ 60 min, single-use via status transition + partial unique index, supersede-and-retain issuance — all exactly as specified in §3/§4 of this document.

This revision answers the six review points: (1) complete Prisma relations including the inverse on `User`; (2) concurrent issuance with an explicit serialization strategy (lock ordering + DB constraint) and a specified PostgreSQL concurrency test — the plain `deleteMany`+`create` is no longer the argument; (3) the exact throttle query and indistinguishable-response rules; (4) a full IP/per-account rate-limit test plan; (5) atomic confirmation proof for concurrent confirmations; (6) the retained clinical-vs-operational rollback distinction.

## 1. Current state inspected

- Auth: Argon2id hashing (`auth.service.ts`), sessions in `UserSession` (tokenHash @unique, `revokedAt`, `expiresAt`, `activeClinicId`), generic-indistinguishable login failures, login rate limits (10/min per IP + 5/15min per IP+email), password policy = min 12 chars (`RegisterInitialOwnerDto`).
- Session revocation precedent: conditional `updateMany { id, revokedAt: null }`; `SessionGuard` already ignores revoked sessions. `UserSession` has `@@index([userId, revokedAt])` — the revoke-all query is indexed.
- Rate-limit machinery (Phase 1, verified live): named throttlers via `throttle.helpers.ts` (`default` 300/min, `auth-ip` 10/min per IP, `auth-account` 5/15min per IP+email); named throttlers emit **suffixed** headers (e.g. `Retry-After-auth-ip`) — asserted live in `test/auth-security.e2e-spec.ts:110-130`; single `THROTTLE_ERROR_MESSAGE` copy. Route-level overrides via `@Throttle` + `skipIf` path predicates.
- Mail infrastructure (P2g, ready): `MailerPort`, `MockMailer` (in-memory, never logs), `renderPasswordResetMail({ actionUrl })` already exists.
- `AuditLog.action` is a free `VarChar(80)` string — new action strings need **no** migration.

## 2. THE REVIEW POINT — concurrent issuance, resolved (review point 2)

The previous plan's §8b.1 argued issuance safety from "deleteMany + create in ONE transaction". The review is correct that this alone proves nothing about concurrency: under READ COMMITTED, two interleaved transactions can each read "no live token", each `deleteMany` nothing, and each `create` — producing two live tokens. The revised design replaces delete-and-replace with **supersede-and-retain** and adds two independent serialization layers:

1. **Explicit lock ordering (the primary strategy):** every flow that touches a user's reset tokens acquires the **user row lock first** (`SELECT "id" FROM "User" WHERE "id" = $1 FOR UPDATE`), then touches token rows. Lock order is always `User → PasswordResetToken` in BOTH flows (issuance and confirmation) ⇒ **no deadlock is possible** (circular wait requires opposite orders).
2. **DB-level backstop:** a partial unique index `ON "PasswordResetToken"("userId") WHERE status = 'PENDING'` — even if application logic were ever wrong, PostgreSQL itself forbids two PENDING rows for one user.

Why not `deleteMany`: deleting superseded tokens destroys the issuance history, and the per-account throttle (§5) **counts that history** — a delete-and-replace design would erase its own throttle counter (the cap would never trip for repeated requests). Superseding retains every issuance event; rows are never deleted by any code path.

## 3. Exact final Prisma schema change — COMPLETE DIFF (review point 1)

```diff
 enum UserStatus {
   ACTIVE
   SUSPENDED
 }
+
+enum PasswordResetTokenStatus {
+  PENDING
+  CONSUMED
+  SUPERSEDED
+}

 model User {
   id           String     @id @default(uuid()) @db.Uuid
   email        String     @unique
   passwordHash String
   firstName    String
   lastName     String
   status       UserStatus @default(ACTIVE)

   createdAt DateTime @default(now()) @db.Timestamptz(3)
   updatedAt DateTime @updatedAt @db.Timestamptz(3)

   memberships    ClinicMembership[]
   bootstrapState BootstrapState?
   sessions       UserSession[]
   preference     UserPreference?
   auditLogs      AuditLog[]
+  passwordResetTokens PasswordResetToken[]

   @@index([status])
 }
+
+model PasswordResetToken {
+  id           String                   @id @default(uuid()) @db.Uuid
+  userId       String                   @db.Uuid
+  tokenHash    String                   @unique
+  status       PasswordResetTokenStatus @default(PENDING)
+  requestedAt  DateTime                 @default(now()) @db.Timestamptz(3)
+  expiresAt    DateTime                 @db.Timestamptz(3)
+  consumedAt   DateTime?                @db.Timestamptz(3)
+  supersededAt DateTime?                @db.Timestamptz(3)
+
+  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
+
+  // Throttle counting (per-account cap) + per-user history queries.
+  @@index([userId, requestedAt])
+  // Lazy-expiry scans / future retention queries.
+  @@index([expiresAt])
+}
```

- The inverse on `User` is one-to-many and history-preserving: consumed/superseded challenges stay attached to the account as security history.
- `onDelete: Cascade` (unchanged from the previous plan and still the only Cascade in the change): reset challenges are meaningless without the account, unlike clinical history; user deletion is not a code path today.
- The one-PENDING-per-user invariant lives in the **partial unique index** (§4), not in a Prisma `@unique` on `userId` — a plain unique would forbid history retention.
- **Prisma DSL caveat (risk R17, shared with P2d):** no partial-index syntax exists in the Prisma schema language (`prisma/prisma#6974`); the index is owned by the migration SQL. `prisma db push` / `prisma migrate dev` must not be run against provisioned environments; verify index presence after any schema-object regeneration.

## 4. Complete migration SQL (the entire `migration.sql`)

```sql
-- P2f: one-time password-reset tokens. History-preserving: tokens are
-- consumed or superseded, never deleted (issuance history feeds the
-- per-account throttle).

CREATE TYPE "PasswordResetTokenStatus" AS ENUM ('PENDING', 'CONSUMED', 'SUPERSEDED');

CREATE TABLE "PasswordResetToken" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "PasswordResetTokenStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "supersededAt" TIMESTAMPTZ(3),

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- Hash-only lookup (raw tokens never stored/logged — same discipline as
-- sessions/invitations).
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- At most one LIVE (PENDING) token per user. NOT expressible in the Prisma
-- schema DSL (prisma/prisma#6974); created here and owned by this migration.
CREATE UNIQUE INDEX "PasswordResetToken_userId_pending_key"
    ON "PasswordResetToken"("userId") WHERE "status" = 'PENDING';

-- Per-account throttle counting + history queries.
CREATE INDEX "PasswordResetToken_userId_requestedAt_idx" ON "PasswordResetToken"("userId", "requestedAt");

CREATE INDEX "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- FINAL CLARIFICATION ROUND — CHECK constraints, symmetric with P2d §4/§7b (raw
-- SQL owned by this migration; Prisma DSL cannot express them; covered by the
-- same drift-protection procedure as P2d §4b/§4c and risk R17).
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_status_timestamps_chk" CHECK (
    (status = 'PENDING' AND "consumedAt" IS NULL AND "supersededAt" IS NULL)
 OR (status = 'CONSUMED' AND "consumedAt" IS NOT NULL AND "supersededAt" IS NULL AND "consumedAt" >= "requestedAt")
 OR (status = 'SUPERSEDED' AND "supersededAt" IS NOT NULL AND "consumedAt" IS NULL AND "supersededAt" >= "requestedAt")
);

ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_expiry_chk" CHECK ("expiresAt" > "requestedAt");
```

## 5. Email throttling — exact query and enforcement (review point 3)

**Per-account cap (in-code, ≤3 per rolling hour):** the exact query, executed INSIDE the issuance transaction AFTER the user-row lock is held (so concurrent issuances count each other — lock-before-count is the whole point):

```sql
SELECT COUNT(*)::int FROM "PasswordResetToken"
WHERE "userId" = $1 AND "requestedAt" >= now() - interval '1 hour';
```

- `≥ 3` ⇒ no supersede, no insert, no email — response identical to every other outcome (below). Rejected attempts create no rows, so hammering does not extend the victim's lockout window (the cap frees up as the hour rolls).
- Scope: the cap applies only to known ACTIVE accounts (rows exist only where challenges were issued). Unknown and suspended accounts never reach it.
- **What the count includes — exact:** every `"PasswordResetToken"` row for the userId in the window **regardless of status** — PENDING (delivered or undelivered), CONSUMED, SUPERSEDED, and expired-PENDING — because the query has **no status filter**. Retained history IS the counter (this is also why the supersede-not-delete design is required: deleting rows would erase the cap's own evidence). A user who requests 3 times in an hour — even if earlier sends failed delivery — waits for the rolling window; the response never explains why.
- **Indistinguishability:** the endpoint returns ONE generic body ("if the account exists, a reset email has been sent") for **unknown email, suspended account, active-under-cap, and active-over-cap** — same JSON, same HTTP status. A dummy Argon2 verification (mirroring the login pattern) runs on the no-account path so latency does not become the oracle. Critically, the account cap must **NOT** respond 429 — a 429 tied to the email would confirm the account exists. Only the IP throttler (which fires before account resolution and applies regardless of the body) responds 429 + `Retry-After-auth-ip`.
- **IP tier:** the request endpoint joins the `auth-ip` throttler family via `@Throttle` route override (5/hour per IP) — `isAuthIpPathNormalized` in `throttle.helpers.ts` gains the password-reset request path; the same global `ThrottlerGuard`, same `THROTTLE_ERROR_MESSAGE`, same suffixed `Retry-After-auth-ip` behavior with live Phase-1 e2e precedent. Confirm endpoint: global default tier only.
- Residual risk stated honestly: a distributed attacker can still send up to 3 emails/hour to one address (per attacking IP budget 5/h); the cap protects against single-source mailbox flooding, not a coordinated campaign. Standard provider-side sending limits apply once live delivery exists.

**Delivery while live email is disabled:** same rules as P2d §5 — the token travels ONLY via `MailerPort` email (to the account's address) with `renderPasswordResetMail({ actionUrl })`; never in a response, log, or admin surface; `MockMailer` captures in process memory for tests; the request/confirm routes are gated behind an env-validated flag (default off, routes not registered) that may be enabled only together with the approved live mailer — so no reset tokens are issued in environments without live email. E2E harnesses generate the token themselves and compute its hash.

## 6. Lifecycle

- **Request:** `POST /api/auth/password-reset/request { email }` — issuance transaction (§7). Token: 256-bit random, SHA-256 stored, 30-minute expiry. Hashing/token generation happens outside the tx; only the hash enters it. Email handed to `MailerPort` **after commit**.
- **MailerPort failure after issuance commit — exact behavior:** the challenge row remains PENDING; the raw token was never persisted anywhere (hash-only) and is unrecoverable BY DESIGN — no retry queue, no outbox, no log content, no admin surface. The HTTP response is **the identical generic body as every other known-account outcome** (the conditional phrasing "if the account exists, an email has been sent" never promises delivery, so a send failure does not change it and creates no distinguishable oracle). The failure is surfaced to OPERATIONS through the caller's error path (templateKey + failure reason only — never the email address, token, or hash). **Recovery = the user simply requests again**: the retry's issuance tx supersedes the previous PENDING row (delivered-and-unopened OR undelivered alike) and issues a fresh token; the undelivered row's hash is dead because its raw token reached nobody. Retries count toward the ≤3/h cap per §5 (all rows counted); a systemic mailer outage is an ops incident, silently retried by nothing — silent retries would require stored token material, which the design forbids.
- **Confirm:** `POST /api/auth/password-reset/confirm { token, newPassword }` — lookup by hash; unknown/expired/consumed → one generic 400/409 family (no state oracle); password policy = existing 12-char validator; Argon2 hash computed **before** the transaction; confirmation transaction (§8).
- **Expiry:** lazy — the consume predicate requires `expiresAt > now()`; expired PENDING rows remain PENDING until superseded by a new request.

## 6b. Exact `requestedAt` definition, SQL type mapping, and token-state handling

**`requestedAt` — Prisma definition and its exact SQL type:**

| Layer | Definition |
|---|---|
| Prisma schema | `requestedAt DateTime @default(now()) @db.Timestamptz(3)` |
| Migration SQL | `"requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()` |
| Semantics | timezone-aware UTC, millisecond precision (Postgres `timestamptz(3)`); set at INSERT time — by the Prisma client (`@default(now())`) for Prisma-created rows and by the DB default for any raw-SQL insert; both agree and the column is `NOT NULL` |
| Role in the design | the per-account throttle window counter (§5 counts `requestedAt >= now() - interval '1 hour'`) and the retained issuance-history timestamp; `expiresAt` is a separate column (= `requestedAt` + 30 min) |

The same mapping holds for `supersededAt`/`consumedAt` (nullable `TIMESTAMPTZ(3)`, set only by their transitions) and `expiresAt` (`NOT NULL TIMESTAMPTZ(3)`).

**Token-state handling table (exact behavior per state on CONFIRM):**

| State at consume time | Consume predicate outcome | Response | Row afterward |
|---|---|---|---|
| `PENDING`, `expiresAt > now()` | predicate matches (count 1) | success path (§8 steps 3–5) | `CONSUMED` + `consumedAt` |
| `PENDING`, expired | predicate does NOT match (`expiresAt > now()` fails) | generic 400 family (identical body to unknown-token) | stays `PENDING` until superseded by a new request (lazy expiry; no sweeper writes a state) |
| `CONSUMED` | predicate does NOT match (`status='PENDING'` fails) | generic 409 family | unchanged, retained |
| `SUPERSEDED` | predicate does NOT match | generic 409 family — **same body as CONSUMED** (no oracle between "used" and "replaced") | unchanged, retained |
| Unknown hash | lookup finds nothing | generic 400 family + dummy Argon2 work (timing parity with the known-account path) | nothing |

The 400-vs-409 split is deliberate and documented: only the token holder can reach 409, so it reveals nothing to third parties; within the 409 family consumed and superseded are indistinguishable.

## 7. Concurrency — issuance transaction (review points 2 & 3)

```
BEGIN
  1. SELECT "id", "status" FROM "User" WHERE "email" = $1 FOR UPDATE
       — no row ⇒ ROLLBACK, generic response (unknown account)
       — status ≠ ACTIVE ⇒ ROLLBACK, generic response (suspended)
  2. count tokens in last hour (exact query §5) ⇒ ≥3 ⇒ ROLLBACK, generic response
  3. UPDATE "PasswordResetToken" SET status='SUPERSEDED', supersededAt=now()
       WHERE "userId"=$1 AND status='PENDING'
  4. INSERT new PENDING row (tokenHash, expiresAt = now + 30 min)
COMMIT → then (post-commit) render + MailerPort.send
```

Two simultaneous requests for the same user serialize on the step-1 row lock: the second transaction's step-2 count runs **after** the first committed, so it sees the first's row (cap enforced correctly), and its step 3 supersedes the first's PENDING token before inserting its own. Final state under any interleaving: **exactly one PENDING token** — enforced by the lock ordering AND guaranteed by the partial unique index. A crash between any steps rolls the whole tx back (no half-replaced state). The old `deleteMany` is gone: superseded rows persist as throttle-counting, security-relevant history.

**Exact row-lock queries (literal SQL, executed on the transaction client via Prisma `$queryRaw` inside `this.prisma.$transaction(async (tx) => {...})` — the established P2a/P2c pattern):**

- Issuance (first statement of the tx, keyed by normalized email — the same normalization `LoginDto`/`authAccountTracker` use):
  ```sql
  SELECT "id", "status" FROM "User" WHERE "email" = $1 FOR UPDATE
  ```
- Confirmation (first statement of the tx, after the read-only token-hash lookup resolved the userId):
  ```sql
  SELECT "id" FROM "User" WHERE "id" = $1 FOR UPDATE
  ```

**Lock ordering rule (deadlock-freedom argument):** in BOTH flows the `User` row lock is acquired as the FIRST statement, before ANY `PasswordResetToken` row is read or written. Every token mutation happens while the issuing/confirming transaction already holds the user lock. A cycle would require one transaction to hold a `PasswordResetToken` lock while requesting the `User` lock — impossible, because no statement in either flow touches token rows before the user lock is held. Token-row conflicts themselves serialize behind the user lock, so no token-level lock is ever waited on independently. This is the invariant the §11 concurrency tests exercise on real PostgreSQL.

**Cap query concurrency behavior:** the §5 count runs INSIDE the transaction AFTER the user lock is held (lock-before-count), so two concurrent issuances cannot both count "2 of 3" and both proceed — the second issuer's count necessarily includes the first issuer's committed row. Rejected (over-cap) attempts write nothing, so hammering does not extend the victim's lockout window; the cap frees up as the rolling hour advances.

## 8. Atomic confirmation under concurrency — EXACT lock sequence (FINAL CLARIFICATION, review point 2)

**Phase A — pre-transaction (NO locks held; NON-authoritative):**

```
A1. SELECT "id", "userId", status, "expiresAt" FROM "PasswordResetToken"
    WHERE "tokenHash" = $tokenHash
    → no row ⇒ generic 400 family + dummy-Argon2 timing parity (identical to the
      known-account path). PURPOSE: resolve userId ONLY — nothing here is trusted
      for the mutation. Any state read here is a cheap fast-fail, not a check.
```

**Phase B — transaction (all-or-nothing):**

```
BEGIN
  B1. SELECT "id" FROM "User" WHERE "id" = $userId FOR UPDATE        -- THE lock; FIRST statement
      → no row ⇒ ROLLBACK + generic failure (covers a user deleted mid-flight —
        the FK Cascade removes their tokens, so A1's row no longer exists)
  B2. consume token — the AUTHORITATIVE revalidation (re-read + state change in
      one atomic statement; the WHERE predicate re-evaluates against the latest
      committed row once B1's lock is held — EvalPlanQual under READ COMMITTED):
      updateMany { id: $tokenId, tokenHash, status: 'PENDING', expiresAt: { gt: now } }
      → data { status: 'CONSUMED', consumedAt: now }
      count === 0 ⇒ ROLLBACK + generic failure
      — covers EVERY divergence: token changed (different hash), CONSUMED,
        SUPERSEDED, expired, or deleted since A1
  B3. UPDATE "User" SET "passwordHash" = $argon2Hash WHERE "id" = $userId
  B4. revoke ALL sessions: updateMany { userId, revokedAt: null } → revokedAt: now
  B5. audit PASSWORD_RESET_COMPLETED (audit.record({ tx }); metadata { userId } only)
COMMIT (or nothing)
```

Answers to the four sequence questions, explicitly:

1. **Yes — the token-hash lookup happens before the transaction SOLELY to obtain userId** (plus timing parity for the unknown-hash path). It holds no locks and confers no authority.
2. **Yes — the transaction then locks the User row first** (B1 is the first statement; same lock order as issuance §7 ⇒ deadlock-free).
3. **Yes — the token is fully revalidated inside the transaction after the lock**: B2's conditional UPDATE is the re-read-and-consume in one atomic statement; its predicate re-evaluates against the row as committed at lock-acquisition time. (A literal pre-SELECT could be added for readability, but it would NOT be authoritative — the UPDATE predicate remains the only guarantee.)
4. **Yes — a changed, consumed, superseded, expired, or deleted token yields count 0 (or a missing user row in B1) ⇒ ROLLBACK + the generic error family, and NO password change, NO session revocation, NO audit row** — B3–B5 execute only after a successful B2, inside the same transaction, so any failure removes everything together.

**Safety under concurrency — both interleavings demonstrated:**

- **Confirmation vs confirmation (same token):** both A1 lookups resolve the same userId; both transactions race for the B1 user lock. Winner: B2 count 1 → password → revoke-all → audit → commit. Loser: acquires the lock after the winner commits; B2's predicate re-evaluates against the committed row (`status='CONSUMED'`) → count 0 → rollback → generic error. Result: **exactly one password change, sessions revoked once, exactly one completion audit event**.
- **Issuance vs confirmation:** issuance (§7) also locks the User row FIRST, so the two flows serialize. (a) *Issuance wins:* it supersedes the PENDING token and inserts a fresh one; the confirmer's B2 then sees `status='SUPERSEDED'` → count 0 → generic failure — the old link is dead, the newest email is authoritative. (b) *Confirmation wins:* token consumed, password changed, sessions revoked, audit committed; issuance then supersedes nothing (zero PENDING rows — a no-op UPDATE) and inserts a fresh token for the now-secured account. Both orders are consistent; **two PENDING tokens are impossible** (lock order + partial unique index as backstop); in every interleaving the audit pairing is exact.

**Remaining guarantees (unchanged):** a rolled-back confirmation leaves the token PENDING (single *successful* use), the password unchanged, zero sessions revoked, zero audit rows. Argon2 hashing happens before `BEGIN`; only the hash string enters the tx.

## 9. Rollback implications — clinical vs operational data loss (corrected distinction retained)

- **Purely additive**: `DROP TABLE "PasswordResetToken";` causes **NO clinical-data loss** — patients, assessments, memberships, and all clinical records are unaffected, and login/session flows keep working.
- **Operational/security records ARE destroyed by a rollback:** every reset-challenge row (PENDING, CONSUMED, SUPERSEDED). That destroys (a) outstanding reset links (a user mid-reset must request again once the feature returns), and (b) the record that a reset challenge existed for an account and when it was consumed — part of the account's security history (e.g., correlating a compromise response: which reset requests were issued, superseded, and used). Existing password changes already applied remain valid; only the challenge evidence is lost.
- Rollback is safe **only while the feature has never been enabled** (flag off ⇒ zero rows) or after explicitly accepting the loss above. Once rows exist, prefer disabling the request/confirm routes (flag off) over dropping the table.
- Code and migration ship together in one release.

## 10. Explicit verification guarantees (updated)

1. **Concurrent issuance cannot leave two valid tokens** — lock order `User → PasswordResetToken` in both flows (deadlock-free), lock-before-count, supersede-then-insert inside one tx, partial unique index `WHERE status='PENDING'` as the DB backstop. Proven by the specified PG concurrency tests (§12), not by reasoning alone.
2. **Atomic single-use consumption under concurrency** — conditional predicate update (`status='PENDING'`, `expiresAt > now()`); loser re-evaluates after the winner commits and rolls back completely (proven pattern from the P2a e2e suites).
3. **Password + session revocation + audit consistency** — steps 3–5 of ONE transaction: every successful reset updates the password, revokes EVERY unrevoked session of that user, and writes exactly one `PASSWORD_RESET_COMPLETED` audit row, or does none of these. An attacker holding the old credential keeps zero valid sessions; no audit can pair with a half-applied reset.
4. **Enumeration-safe responses** — one generic body/status for unknown / suspended / active-under-cap / active-over-cap (the cap NEVER returns 429); dummy Argon2 work equalizes the unknown-account path; confirm errors come from one generic family; no response ever reveals account existence or reset state.
5. **IP AND per-account throttling — actual enforcement and tests** — IP tier = `@Throttle` route override on the request endpoint (auth-ip family, 5/hour) with suffixed `Retry-After-auth-ip` (Phase-1 live precedent); account tier = exact locked-tx count query (§5) ≤3/h on retained history. Both tested per §12.
6. **Delivery has no insecure channel** — token only via `MailerPort`; flag-gated enablement (no tokens issued while live mail is disabled); mock mode keeps tokens in test-process memory; nothing logged, returned, or exposed administratively.

## 11. Rate-limit & concurrency tests planned (review point 4 — nothing runs before approval)

Unit: cap-count logic on retained rows; supersede-not-delete; response-body equality (deep-equal) for known/unknown/suspended/over-cap; audit metadata contains no token/hash/password.

PostgreSQL e2e (fresh isolated DB per file, sequential, synthetic data):
1. **IP tier:** burst ≥6 sequential requests from one IP → 429 with `THROTTLE_ERROR_MESSAGE` and the **suffixed** `Retry-After-auth-ip` header (mirrors auth-security e2e assertion).
2. **Account cap:** 4 requests for the same account from distinct sources (service-level where needed to isolate from the IP tier) → all four bodies byte-identical; exactly 3 token rows; the 4th creates nothing.
3. **Concurrent issuance:** N parallel service-level requests for one account (HTTP IP tier deliberately bypassed — the property under test is issuance serialization, tested separately in 1) → exactly 1 PENDING row afterwards; history rows = min(N, 3); the partial unique index never violated.
4. **Concurrent confirmation:** N parallel confirms of the same token → exactly one success; all others the generic error; password hash changes exactly once (compared against the expected Argon2 hash); exactly one `PASSWORD_RESET_COMPLETED` audit row; ALL pre-seeded live sessions revoked (zero unrevoked remaining).
5. **Issuance-vs-confirmation race:** parallel request+confirm → invariants hold in both interleavings (never two PENDING; never a consumed-and-superseded conflict; exactly one audit per successful confirm).
6. **Full flow with revocation:** request→confirm with real Argon2 while multiple live sessions exist → all sessions dead at commit; user re-authenticates with the new password.
7. **State-invariants sweep:** after every scenario — no row is both CONSUMED and SUPERSEDED; terminal transitions never rewritten; expired-PENDING rows remain PENDING (lazy expiry); ≤1 PENDING row per user (partial unique index never violated under concurrent issuance); every CONSUMED row pairs with exactly one `PASSWORD_RESET_COMPLETED` audit row.
