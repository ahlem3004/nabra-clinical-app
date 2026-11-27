# P2d — Final Onboarding Migration Plan (REVISED per review — awaiting explicit approval)

Status: **DESIGN ACCEPTED (this revision) — final pre-execution deliverable presented; NO migration executed, NO schema modified. Awaiting SEPARATE explicit execution approval.**

This revision answers the five review points: (1) complete Prisma relations including the inverse on `Invitation`; (2) a consistent verification-history design (the previous delete-and-replace vs. provenance conflict is resolved); (3) exact token delivery while live email is disabled (the token is no longer returned in any HTTP response); (4) explicit concurrency serialization for issuance and completion; (5) audit semantics (`INVITATION_ACCEPT` correctness + rollback safety).

## 1. Current state inspected

- `backend/prisma/schema.prisma` (baseline, untouched): `User.email @unique` (:141), `Invitation` (:248-265: `tokenHash @unique`, `status InvitationStatus @default(PENDING)`, `expiresAt`, `acceptedAt`), `MembershipStatus { INVITED, ACTIVE, SUSPENDED }`, `AuditLog.action String @db.VarChar(80)` (:574-590 — free string, **no enum migration needed for new audit actions**).
- Existing acceptance flow (`clinics.service.ts:268+`): requires an ALREADY-AUTHENTICATED account whose email equals `invitation.email`; consumes the invitation via conditional `updateMany` + tx-atomic `INVITATION_ACCEPT` audit (:336-345). Possession of an invitation token alone grants nothing (Case-B mitigation).
- Pre-existing token-delivery fact (P2b, unchanged by this plan): `createInvitation` returns `{ invitation, token: rawToken }` to the **admin** (clinics.service.ts:152) — the admin shares the invitation link out-of-band. This pre-existing response pattern is exactly why Case-B tokens do not prove email ownership, and it is why the NEW verification token must NOT follow it (see §6).
- Mail infrastructure (P2g, ready): `MailerPort` (Symbol, @Global `MailModule`), `MockMailer` (in-memory capture, `getSent()` for tests only, never logs), and `renderVerificationMail({ actionUrl })` already exist. A real provider adapter later swaps the binding with zero call-site changes.
- Migration history (5 entries incl. lock): `20261123231654_init_core`, `20261125183815_add_bootstrap_state`, `20261126173000_core_clinical_workflows`, `20261126190000_add_audio_dsp_templates_therapy_notes`. The proposed migration would be the **6th**, purely additive.

## 2. THE REVIEW CONFLICT — verification history, resolved (review point 2)

The previous plan stated **both**:
- "re-issuing REPLACES the row (delete+insert in one tx)" (§3/§5), and
- consumed rows are preserved as "part of that account's security provenance" (§7).

These are inconsistent as written: if re-issuance **deletes** rows, then challenge history is destroyed every time a new token is issued, and the §7 provenance claim held only for the narrow window before a re-issue. The delete+insert design existed only to express "one live challenge per invitation" through a plain `@unique` column — but that same goal is achievable **without deleting anything**, by separating the two concerns the review names:

| Concern | Mechanism | Guarantee |
|---|---|---|
| **One current challenge** per invitation | Partial unique index `ON "OnboardingVerification"("invitationId") WHERE status = 'PENDING'` | At most one PENDING row per invitation, enforced by PostgreSQL itself, not by delete-and-replace |
| **Historical challenge records** | Status lifecycle `PENDING → CONSUMED` or `PENDING → SUPERSEDED`; rows are **never deleted** by any code path | Every issued challenge, its issue time, expiry, consumption time, and supersession chain remain queryable for the life of the invitation |

Lifecycle states (exactly three; expiry is **lazy** via the consume predicate, so no fourth state and no sweeper is required):
- **PENDING** — live challenge; consumable while `expiresAt > now()`.
- **CONSUMED** — verification succeeded; row retained as provenance (part of the onboarded account's security history).
- **SUPERSEDED** — replaced by a re-issue before consumption; row retained (proves how many challenges were issued and when, including by an attacker hammering `/start`).

Re-issue = `UPDATE ... SET status='SUPERSEDED', supersededAt=now() WHERE invitationId=$1 AND status='PENDING'` **then** `INSERT` the new PENDING row, in one transaction. Consumption = conditional `PENDING → CONSUMED` update (predicate includes expiry). Nothing is ever deleted.

## 3. Exact final Prisma schema change — COMPLETE DIFF (review point 1)

The complete relevant schema change, shown as a unified diff against the current schema. The **inverse relation on the existing `Invitation` model** is explicit:

```diff
 enum InvitationStatus {
   PENDING
   ACCEPTED
   REVOKED
   EXPIRED
 }
+
+enum OnboardingVerificationStatus {
+  PENDING
+  CONSUMED
+  SUPERSEDED
+}

 model Invitation {
   id                    String           @id @default(uuid()) @db.Uuid
   clinicId              String           @db.Uuid
   invitedByMembershipId String           @db.Uuid
   email                 String
   role                  ClinicRole
   tokenHash             String           @unique
   status                InvitationStatus @default(PENDING)
   expiresAt             DateTime         @db.Timestamptz(3)
   acceptedAt            DateTime?        @db.Timestamptz(3)
   createdAt             DateTime         @default(now()) @db.Timestamptz(3)

   clinic    Clinic           @relation(fields: [clinicId], references: [id], onDelete: Restrict)
   invitedBy ClinicMembership @relation(fields: [invitedByMembershipId, clinicId], references: [id, clinicId], onDelete: Restrict)

+  // Inverse of OnboardingVerification.invitation — history-preserving
+  // (one-to-many): superseded/consumed challenges remain attached.
+  onboardingVerifications OnboardingVerification[]
+
   @@index([clinicId, status])
   @@index([email, status])
 }
+
+model OnboardingVerification {
+  id           String                       @id @default(uuid()) @db.Uuid
+  invitationId String                       @db.Uuid
+  tokenHash    String                       @unique
+  status       OnboardingVerificationStatus @default(PENDING)
+  issuedAt     DateTime                     @default(now()) @db.Timestamptz(3)
+  expiresAt    DateTime                     @db.Timestamptz(3)
+  consumedAt   DateTime?                    @db.Timestamptz(3)
+  supersededAt DateTime?                    @db.Timestamptz(3)
+
+  invitation Invitation @relation(fields: [invitationId], references: [id], onDelete: Restrict)
+
+  // Throttle/re-issue bookkeeping: count challenges for an invitation in the
+  // last hour; supersede/consume lookups by invitation.
+  @@index([invitationId, issuedAt])
+  @@index([expiresAt])
+}
```

Notes:
- `onDelete: Restrict` (both directions of intent): an invitation can never be deleted out from under its verification history — consistent with the schema's existing `Restrict` discipline for membership/invitation references. Deleting an invitation is not a code path today; if product later wants it, that decision comes with its own migration.
- The one-per-invitation invariant is enforced by the **partial unique index in SQL** (§4), NOT by a Prisma `@unique` on `invitationId` — a plain unique would permit only ONE row per invitation forever, which is incompatible with history retention.
- **Prisma DSL caveat (new risk R17):** the Prisma schema language has no partial-index syntax (no attribute can express `WHERE status = 'PENDING'`; upstream `prisma/prisma#6974`). The index therefore lives in the migration SQL and is owned by it. `prisma db push` / `prisma migrate dev` drift tooling may flag or want to drop an index it cannot see — neither may be run against provisioned environments; index presence must be re-verified after any tooling that regenerates schema objects.

## 4. Complete migration SQL (the entire `migration.sql`)

```sql
-- P2d: one-time email-verification challenges for invitation onboarding.
-- History-preserving: challenges are consumed or superseded, never deleted.

CREATE TYPE "OnboardingVerificationStatus" AS ENUM ('PENDING', 'CONSUMED', 'SUPERSEDED');

CREATE TABLE "OnboardingVerification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invitationId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "OnboardingVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "issuedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "supersededAt" TIMESTAMPTZ(3),

    CONSTRAINT "OnboardingVerification_pkey" PRIMARY KEY ("id")
);

-- Hash-only lookup (raw tokens are never stored — same discipline as
-- Invitation.tokenHash and UserSession.tokenHash).
CREATE UNIQUE INDEX "OnboardingVerification_tokenHash_key" ON "OnboardingVerification"("tokenHash");

-- At most one LIVE (PENDING) challenge per invitation. NOT expressible in the
-- Prisma schema DSL (prisma/prisma#6974); created here and owned by this
-- migration. This — not delete-and-replace — is what makes "one current
-- challenge" hold under concurrency.
CREATE UNIQUE INDEX "OnboardingVerification_invitationId_pending_key"
    ON "OnboardingVerification"("invitationId") WHERE "status" = 'PENDING';

-- Re-issue throttle counting + per-invitation history queries.
CREATE INDEX "OnboardingVerification_invitationId_issuedAt_idx"
    ON "OnboardingVerification"("invitationId", "issuedAt");

-- Lazy-expiry scans / future retention queries.
CREATE INDEX "OnboardingVerification_expiresAt_idx" ON "OnboardingVerification"("expiresAt");

-- Add foreign key last (standard Prisma migration shape):
ALTER TABLE "OnboardingVerification" ADD CONSTRAINT "OnboardingVerification_invitationId_fkey"
    FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- FINAL CLARIFICATION ROUND — CHECK constraints (state-space invariants; see §7b
-- for the enforcement classification). Raw SQL owned by this migration (the
-- Prisma schema DSL cannot express them) — covered by the §4b drift procedure.
-- One composite CHECK encodes rules 2, 3, 4, 5a and 7; a second encodes the
-- rule-6 floor. Costless on the fresh, empty table; declarative; closes the
-- status/timestamp STATE SPACE even against raw-SQL mistakes.
ALTER TABLE "OnboardingVerification" ADD CONSTRAINT "OnboardingVerification_status_timestamps_chk" CHECK (
    (status = 'PENDING' AND "consumedAt" IS NULL AND "supersededAt" IS NULL)
 OR (status = 'CONSUMED' AND "consumedAt" IS NOT NULL AND "supersededAt" IS NULL AND "consumedAt" >= "issuedAt")
 OR (status = 'SUPERSEDED' AND "supersededAt" IS NOT NULL AND "consumedAt" IS NULL AND "supersededAt" >= "issuedAt")
);

ALTER TABLE "OnboardingVerification" ADD CONSTRAINT "OnboardingVerification_expiry_chk" CHECK ("expiresAt" > "issuedAt");
```

## 4b. Prisma drift protection for raw-SQL objects (partial index + CHECK constraints) — FINAL CLARIFICATION

**What is raw-SQL-owned (invisible to the Prisma schema DSL):** the partial unique index `OnboardingVerification_invitationId_pending_key` and the two CHECK constraints above (Prisma has no syntax for either — prisma/prisma#6974). The two plain indexes (`invitationId_issuedAt_idx`, `expiresAt_idx`) ARE modeled in PSL (`@@index`) so Prisma's own tooling manages them normally — the invisible surface is deliberately minimal: **one index + two constraints**.

**Intended workflow — why silent invalidation cannot occur:**

1. Schema evolution is authored ONLY as hand-written, reviewed migration directories, applied exclusively with `prisma migrate deploy`. `migrate deploy` is **imperative replay**: it applies pending `migration.sql` files in lexicographic order and NEVER introspects, diffs, or generates DDL — it cannot drop an object it never examines. All CI/ops environments use `migrate deploy` only.
2. `prisma migrate dev` (its shadow-DB diff CAN emit `DROP INDEX`/`DROP CONSTRAINT` for objects it cannot model), `prisma db push` (direct PSL→DB sync), and `prisma migrate diff` used as an authoring source are **prohibited against every environment** (risk R17; referenced by no script, CI job, or runbook). If any of them is ever run by mistake, the §4c gate detects the removal immediately.
3. Any future migration that touches `"OnboardingVerification"` is reviewed against §4 and must re-run the §4c gate. The objects are never restated outside their owning migration.

**§4c Exact validation procedure (post-migration gate; also asserted programmatically in the planned e2e suite):**

```sql
-- (1) The partial unique index exists, is UNIQUE, and carries a predicate:
SELECT i.relname, ix.indisunique, ix.indpred IS NOT NULL AS has_predicate
FROM pg_index ix
JOIN pg_class i ON i.oid = ix.indexrelid
JOIN pg_class t ON t.oid = ix.indrelid
WHERE t.relname = 'OnboardingVerification'
  AND i.relname = 'OnboardingVerification_invitationId_pending_key';
-- MUST return exactly 1 row with indisunique = true AND has_predicate = true.

-- (2) Both CHECK constraints exist:
SELECT conname FROM pg_constraint
WHERE conrelid = '"OnboardingVerification"'::regclass AND contype = 'c'
ORDER BY conname;
-- MUST return OnboardingVerification_expiry_chk and OnboardingVerification_status_timestamps_chk.

-- (3) Behavioral probes (strongest check; ZERO residue — everything rolls back):
BEGIN;
  -- (3a) invariant-8 probe: a second PENDING row for one invitation must fail
  --      with SQLSTATE 23505 (unique_violation) on the partial index;
  --      a CONSUMED/SUPERSEDED sibling must insert fine (history preserved).
  -- (3b) invariant-2/3/4/5a probe: INSERT status='CONSUMED' with NULL
  --      "consumedAt" must fail with SQLSTATE 23514 (check_violation).
  -- (3c) rule-6 floor probe: INSERT with "expiresAt" <= "issuedAt" must fail
  --      with SQLSTATE 23514.
ROLLBACK;
```

The planned e2e suite additionally asserts (1)–(3) after `migrate deploy` in the isolated database, so CI fails closed if the invariant carrier ever disappears.

## 5. Routes and lifecycle (with delivery — review point 3)

Two NEW unauthenticated routes (both IP-throttled; both disabled by a config flag until live email is approved — see delivery rules below):

1. **Issue / re-issue:** `POST /api/onboarding/start { invitationToken }`
   Tx (see §7): advisory-lock the invitation → re-validate (PENDING, unexpired, no existing account for `invitation.email`) → supersede any PENDING verification → insert new PENDING row (`tokenHash = sha256(256-bit random)`, `expiresAt = now + 24h`) → render `renderVerificationMail({ actionUrl: <app>/onboarding/verify?token=<raw> })` and hand it to `MailerPort` **after commit**. Response is one generic body regardless of outcome (invalid/revoked/expired token, existing account, throttled, success) — a zero-oracle response, no token in it.
   Re-issue abuse cap: ≤ 3 challenges per invitation per rolling hour, counted via `SELECT COUNT(*) FROM "OnboardingVerification" WHERE "invitationId" = $1 AND "issuedAt" >= now() - interval '1 hour'` inside the locked tx; over-cap = same generic response, no new row, no email.
2. **Complete:** `POST /api/onboarding/complete { verificationToken, password, firstName, lastName }`
   Role/clinic scope come **exclusively from the invitation row** — the request carries no role/clinic fields, so self-escalation is structurally impossible. Token lookup by hash; unknown/expired → one generic 400 family; consumed → 409. Transaction in §8.

3. **Expiry:** lazy — the consume predicate requires `expiresAt > now()`, so an expired token can never be consumed even if a stale pre-check passed. Expired PENDING rows remain PENDING (and block nothing); a re-issue (if the invitation is still valid) supersedes them. The invitation's own expiry (`Invitation.expiresAt`) is checked inside both transactions.

**Delivery rules (the exact answer to "how does the 24-hour token reach the invitee while real email delivery remains disabled"):**

- **The verification token reaches the invitee exclusively by email to `invitation.email`, through `MailerPort`.** It is never returned in any HTTP response, never written to logs, never exposed through an admin endpoint or UI, and never included in audit metadata (only its SHA-256 hash is stored, in the table).
- The previous plan returned the verification token in the issue response ("existing-user-only near-term delivery"). **That is removed as unsafe**: the person who can present the invitation token is not proven to control the invited mailbox — that is precisely the Case-B gap this feature closes. A token returned to that same person would verify nothing.
- **Enablement coupling:** both `/api/onboarding/*` routes are gated behind an env-validated feature flag (default **off**; routes not registered when off). The flag may be turned on in an environment **only together with a live, approved mail provider adapter** (master-prompt gate b). Therefore, while live email delivery remains disabled, **no verification tokens are issued in that environment at all** — there is no delivery gap, because the flow does not run. Invitation acceptance keeps requiring an existing account (current behavior unchanged; the Case-B residual stays open in the risk register until this flow is enabled).
- **Mock mode (current build / tests):** `MockMailer` records rendered messages in process memory for test assertions (`getSent()`); it does not log and offers no retrieval path outside the test process. No token exists anywhere else but the test harness's own hands: e2e tests generate the raw token themselves, compute its SHA-256, and drive the DB with that hash — they never read plaintext tokens from any store because plaintext is never stored anywhere.
- The pre-existing `{ invitation, token: rawToken }` admin response of `createInvitation` (P2b) is **not extended or replicated** by this plan; it remains documented Case-B context that this verification flow exists to close. Removing the raw token from that response would modify completed-phase behavior and is listed as a candidate follow-up requiring its own approval.

**Delivery-failure recovery (explicit — how a failed mail delivery is recovered WITHOUT exposing the token):**

- The mail send runs **after commit** (§8). If `MailerPort.send` throws (provider down, bad credentials, rejected recipient):
  1. The `OnboardingVerification` row **remains PENDING** (the send never consumes or mutates it). The raw token was **never persisted anywhere in plaintext** (only its SHA-256 is stored), so it is unrecoverable by design — including to an operator. There is no token-bearing retry queue, no outbox table, no log line carrying the token, and no administrative endpoint that could return it.
  2. The HTTP response to the caller is the **same generic error family as every other failure** (no token, no email address echo, no provider details).
  3. **The only recovery is a re-issue**: the invitee (or the clinic admin guiding them) repeats `POST /api/onboarding/start` with the invitation token. That supersedes the undelivered PENDING challenge and issues a fresh one — the old hash becomes useless because the old raw token no longer corresponds to any live challenge.
  4. **Cap trade-off, stated honestly:** re-issues count toward the ≤3 challenges/hour cap (retained rows are the counter), so a repeatedly failing mailer consumes the budget. A systemic mailer outage is an **operations incident** (detected via the error surface the port surfaces to callers), not something the flow silently retries — silent retries would need stored token material, which is exactly what the design forbids. An undelivered-but-PENDING row is harmless: nobody holds its token, it expires lazily via the consume predicate, and it is superseded by the next re-issue.
  5. A process crash **between commit and send** behaves identically (row PENDING, token lost, recovery = re-issue). This is the deliberate cost of never storing plaintext tokens: delivery is confirmed-or-reissued, never resumed.

## 6. Concurrency — issuance (review point 4a)

Two concurrent `/api/onboarding/start` calls for the same invitation:

```
BEGIN
  1. SELECT pg_advisory_xact_lock(hashtext('nabra:onboarding-verification:' || invitation.id))::text
       AS locked            -- established pattern (P2a/P2c) with the REQUIRED ::text cast
                            -- for @prisma/adapter-pg (void column P2010)
  2. re-validate invitation (PENDING, unexpired) + no existing account
  3. count challenges for invitation in last hour  → ≥3 ⇒ generic no-op, ROLLBACK
  4. UPDATE "OnboardingVerification" SET status='SUPERSEDED', supersededAt=now()
       WHERE "invitationId"=$1 AND status='PENDING'
  5. INSERT new PENDING row
COMMIT → then (post-commit) render + MailerPort.send
```

- The advisory lock **serializes** both issuances: the loser re-validates after the winner commits (sees the winner's PENDING row, supersedes it, inserts its own) — the email that finally goes out corresponds to the last-committed challenge, which is the correct "newest link wins" behavior.
- The partial unique index is the DB-level backstop: no sequence of interleavings can commit two PENDING rows for one invitation.
- Issuance vs. completion: if completion committed first, step 2 sees the invitation ACCEPTED → generic no-op (no email). If issuance committed first, the old token is SUPERSEDED and completion of that old token fails its consume predicate (§7) → generic 409. Every interleaving leaves exactly one consistent state.

## 7. Concurrency — completion (review point 4b)

```
BEGIN
  1. consume OnboardingVerification: updateMany
       { tokenHash, status: 'PENDING', expiresAt: { gt: now } }
       → data { status: 'CONSUMED', consumedAt: now }
       count === 0 ⇒ ConflictException ⇒ whole tx rolls back
  2. consume Invitation: updateMany
       { id, status: 'PENDING', expiresAt: { gt: now } }
       → data { status: 'ACCEPTED', acceptedAt: now }
       count === 0 ⇒ rollback
  3. create User (email = invitation.email; duplicate ⇒ P2002 ⇒ full rollback)
  4. create ClinicMembership (ACTIVE, role = invitation.role, clinic = invitation.clinicId)
  5. audits (§9) — inside the tx
COMMIT (or nothing)
```

Under READ COMMITTED, a second concurrent completion blocks on the verification row lock, re-evaluates the predicate against the winner's committed row (EvalPlanQual), gets `count 0`, and rolls back with the generic 409 — the same pattern empirically proven for invitation consumption and ownership-transfer demotion in the P2a e2e suites. A rolled-back consumption also leaves the token PENDING (single-use means single *successful* use). Exactly one account/membership can ever result.

## 7b. Consistency rules for status and timestamps — enforcement classification (FINAL CLARIFICATION)

| # | Rule | Enforcement | Mechanism |
|---|---|---|---|
| 1 | `status` ∈ {`PENDING`, `CONSUMED`, `SUPERSEDED`}, default `PENDING` on insert | **PostgreSQL** | enum type + `NOT NULL DEFAULT 'PENDING'` |
| 2 | `PENDING` ⇔ `consumedAt IS NULL AND supersededAt IS NULL` | **PostgreSQL (NEW — CHECK)** | `status_timestamps_chk` branch 1 (the ⇐ direction is implied: both-NULL forces the PENDING branch) |
| 3 | `CONSUMED` ⇒ `consumedAt` NOT NULL, `supersededAt` NULL | **PostgreSQL (NEW — CHECK)** for the state; "set exactly once" (immutability after the transition) is app/tx-level — the ONLY writes are the two predicate-guarded transitions | `status_timestamps_chk` branch 2 |
| 4 | `SUPERSEDED` ⇒ `supersededAt` NOT NULL, `consumedAt` NULL | **PostgreSQL (NEW — CHECK)** (immutability as in 3) | `status_timestamps_chk` branch 3 |
| 5a | Never both `CONSUMED` and `SUPERSEDED` | **PostgreSQL (NEW — CHECK)** | implied — no row can satisfy two branches |
| 5b | Terminal states never change again | **Application/transaction ONLY** | the ONLY status-mutating writes carry `status='PENDING'` in their WHERE predicate; row locks + EvalPlanQual make concurrent mutation unreachable. A DB-level freeze requires a BEFORE UPDATE trigger — evaluated, provided as OPTIONAL below, **deferred by default** |
| 6 | `expiresAt = issuedAt + 24h` | **Application ONLY** (TTL is env-validated configuration — a fixed CHECK would freeze product policy into the schema and need a migration per policy change) | single code path in the issuance tx; DB floor `expiresAt > issuedAt` **(NEW — CHECK)** |
| 7 | TZ-aware UTC; terminal timestamps monotonic (`consumedAt ≥ issuedAt`, `supersededAt ≥ issuedAt`) | Type = **PostgreSQL** (`TIMESTAMPTZ(3)`); monotonicity **(NEW — CHECK)** | inside the terminal CHECK branches |
| 8 | At most ONE `PENDING` row per invitation | **PostgreSQL** | partial unique index (§4) |
| 9 | Issuance preconditions (invitation PENDING/unexpired, no existing account) | **Application/transaction ONLY** | cross-table predicate — CHECKs are single-row; a constraint trigger could re-check per-row but would duplicate the tx's re-validation OUTSIDE the advisory-lock ordering context, creating a second enforcement point that can disagree with the first; deliberately deferred |
| 10 | Consume + invitation transition + user + membership = one atomic unit | **Transaction-structural** | CHECKs are per-row predicates and cannot express cross-table atomicity — this is precisely what the single transaction IS |

**CHECK evaluation outcome:** rules 2, 3, 4, 5a, 7 and the rule-6 floor moved from app-enforced to PostgreSQL-enforced via the two constraints now in §4's revised SQL. Costless on the fresh empty table, declarative, and they shrink the blast radius of any application bug from "invalid state" to "rejected write (SQLSTATE 23514)".

**Why 5b is not DB-enforced by default:** a CHECK cannot compare OLD/NEW across an UPDATE; freezing terminal rows needs a trigger. The optional trigger is exact and ready — but it extends the Prisma-invisible surface (R17), fires on every UPDATE, and protects only against direct manual SQL, which ops discipline covers; the transaction design already makes terminal mutation unreachable from application code. If the reviewer wants the DB-level freeze, add to the migration:

```sql
-- OPTIONAL (deferred by default): DB-level terminal freeze for rule 5b.
CREATE OR REPLACE FUNCTION onboarding_verification_terminal_freeze() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('CONSUMED', 'SUPERSEDED') AND (
       NEW."id" IS DISTINCT FROM OLD."id"
    OR NEW."invitationId" IS DISTINCT FROM OLD."invitationId"
    OR NEW."tokenHash" IS DISTINCT FROM OLD."tokenHash"
    OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW."issuedAt" IS DISTINCT FROM OLD."issuedAt"
    OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt"
    OR NEW."consumedAt" IS DISTINCT FROM OLD."consumedAt"
    OR NEW."supersededAt" IS DISTINCT FROM OLD."supersededAt") THEN
    RAISE EXCEPTION 'OnboardingVerification % is terminal (%) and frozen', OLD.id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER onboarding_verification_terminal_freeze
  BEFORE UPDATE ON "OnboardingVerification"
  FOR EACH ROW EXECUTE FUNCTION onboarding_verification_terminal_freeze();
```

Summary: **PostgreSQL-enforced — 1, 2, 3, 4, 5a, 7, 8 (+ rule-6 floor)**; **app/tx-enforced — 5b, 9, 10, exact-24h**, each with the reason it cannot be safely expressed as a plain constraint (cross-row comparison, cross-table predicate, multi-table atomicity, configurable policy respectively).

## 8. Transaction boundaries

Steps are one atomic unit; the Argon2 hash of the new password is computed **before** the transaction (no CPU-heavy work inside the tx; only the hash string enters it). A failure at any step — including the audit writes — rolls back everything: no partial account, no orphan membership, no consumed-but-unused verification, no audit rows. The mail send runs **after commit** by design: a provider failure after a successful completion leaves the account valid (the user simply re-requests or logs in); it cannot roll back a committed account, and it cannot leak the token (the email carries it, and a failed send is surfaced as an error to the caller for ops handling — never logged with content).

## 9. Audit semantics (review point 5)

- **`INVITATION_ACCEPT` is the correct terminal event and is reused unchanged** (same action string the existing authenticated acceptance writes at clinics.service.ts:341): in this flow's transaction it records the genuine `Invitation PENDING → ACCEPTED` transition. `resourceType='Invitation'`, `resourceId=<invitation id>`, `metadata={ role }` — identical vocabulary to the existing flow, so audit consumers see one consistent event for "this invitation was accepted".
- **`USER_ONBOARDED`** (new action string; `AuditLog.action` is `VarChar(80)` free text, so **no enum/migration change is needed**): `resourceType='User'`, `resourceId=<created user id>`, `metadata={ invitationId, clinicId, role }`. This is the only audit record that speaks about account creation, and it is written **inside the same transaction** as the `User` create (step 3) via `audit.record({ tx, ... })` (P2a pattern).
- **Rollback safety:** because both audit rows join the transaction, a rollback (failed verification consume, failed invitation consume, duplicate email P2002, failed membership create, failed audit write) removes them together — **no audit record can survive that implies an account was created when none was**. Issuance/re-issue writes **no audit rows at all**: challenge provenance lives in the `OnboardingVerification` rows themselves (`status`, `issuedAt`, `consumedAt`, `supersededAt`, `expiresAt`), which the FK `Restrict` keeps attached to the invitation.
- No token, hash, password, or email enters any audit metadata (standing security constraint).

## 10. Rollback implications — clinical vs operational data loss (corrected distinction retained)

- The migration is **purely additive**: no existing column, table, or constraint is touched. `DROP TABLE "OnboardingVerification";` causes **NO clinical-data loss** — patients, assessments, memberships, invitations, and all clinical records are unaffected.
- **Operational/security records ARE destroyed by a rollback**, and the history-preserving design makes the destroyed set explicit: every issued challenge row (PENDING, CONSUMED, and SUPERSEDED). That destroys (a) outstanding verification links (an invitee mid-onboarding cannot complete; the flow must be re-run), and (b) the **complete challenge history** — which challenges were issued when, superseded when, consumed when — including the evidence chain for accounts already onboarded (the row that proves *which verification admitted a given account*). A CONSUMED row is part of that account's security provenance; a SUPERSEDED row is part of the invitation's abuse-response provenance.
- Rollback is therefore safe **only while the feature has never been enabled in the environment** (flag off ⇒ zero rows) or after explicit acceptance that outstanding invites must be re-issued and the challenge history is forfeited. Once rows exist, prefer disabling the routes (flag off) over dropping the table.
- Application code and migration ship together in one release; registration remains **disabled by default** until live email delivery (gate b) is approved — Case-B invitation tokens are not proof of email ownership, which is the reason this feature exists.

## 11. Explicit verification guarantees (updated)

1. **Atomic verification-token AND invitation consumption** — both are conditional `updateMany`s inside the SAME transaction (§7 steps 1–2); either `count 0` ⇒ the whole transaction, including both creates and both audits, rolls back.
2. **Predicate-level expiry and single-use** — `status='PENDING'` + `expiresAt > now()` are IN the consume predicate; a stale pre-check cannot admit an expired or already-consumed token. Second use is impossible because the first winner committed `CONSUMED`.
3. **Concurrent issuance serialized** — per-invitation advisory lock re-validates and supersedes inside one tx; partial unique index `WHERE status='PENDING'` is the DB backstop; re-issue cap ≤3/h counted on retained history rows (which is exactly why history must be retained rather than deleted).
4. **Concurrent completion → one winner** — EvalPlanQual re-evaluation on the row lock; losers roll back with the generic 409; zero partial creations.
5. **No account or membership on failure** — `User`/`ClinicMembership` creates are tx steps 3–4; unknown/expired/consumed tokens fail before any create; duplicate email fails after the creates but inside the tx, rolling everything back; failed onboarding leaves zero rows anywhere (the verification stays PENDING).
6. **Argon2 outside the transaction** — hash computed before `BEGIN`; only the hash string enters.
7. **Audit cannot outlive its transaction** — both audit rows use `audit.record({ tx })`; rollback removes them; issuance writes none.
8. **Delivery has no insecure channel** — token only via `MailerPort` email to the invitation's address; flag-gated enablement means no tokens exist while live mail is disabled; mock mode keeps tokens in test-process memory only; nothing is logged, returned, or exposed administratively.

## 12. Tests planned (after approval — nothing runs before)

Unit: hash-only storage; generic zero-oracle issue responses (valid/invalid/revoked/expired/existing-account/over-cap all identical); supersede-not-delete on re-issue; re-issue cap counting on retained rows; role/clinic from invitation only; atomic completion incl. audit rollback (mock tx). PostgreSQL e2e (fresh isolated DB, sequential, synthetic data): happy path start→email-capture(MockMailer)→complete with real Argon2; concurrent completions (exactly one winner, one account); concurrent issuances (exactly one PENDING after the run; history rows retained; cap respected); issuance-vs-completion interleavings; duplicate-email rollback with zero residue; expired verification; invitation-expired mid-flow; **audit-pairing under a forced failure** (no INVITATION_ACCEPT/USER_ONBOARDED rows after rollback); assertion that no response body, log line, or audit metadata contains token material; **mail-send-failure recovery** (MockMailer forced to reject → row stays PENDING, response in the generic error family, no token anywhere, re-issue supersedes the undelivered challenge); **consistency invariants** (no CONSUMED-and-SUPERSEDED rows, terminal transitions final, ≤1 PENDING per invitation under concurrent issuance).
