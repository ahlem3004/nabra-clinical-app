# P2d Execution Report — Onboarding Email Verification (20 items)

**Status: P2d execution COMPLETE per the approved strict scope. Nothing beyond P2d was started. This report is delivered for review; NO further work (including P2f) is authorized until separate explicit approval.**

Environment note: the feature flag ships **OFF** (default). Every verification artifact below ran against **fresh, isolated, synthetic PostgreSQL databases** created CREATE-only with unique names (never `nabra_db`, never dev/user data, never Oracle, never a reused database). No destructive statement (`migrate reset`, `DROP DATABASE`, `TRUNCATE`) was executed anywhere. No commits, pushes, deploys, or real email were performed.

---

## 1. Approved schema change — applied exactly, nothing weakened

`backend/prisma/schema.prisma` carries the approved diff and nothing else: new enum `OnboardingVerificationStatus { PENDING, CONSUMED, SUPERSEDED }`; new model `OnboardingVerification` (cuid id, `invitationId` FK **Restrict**, `tokenHash @unique`, status default PENDING, `issuedAt/expiresAt/consumedAt/supersededAt TIMESTAMPTZ(3)`); new inverse relation `Invitation.verifications OnboardingVerification[]`. No renaming, no weakening, no omitted index/constraint.

## 2. Reviewed hand-written migration — verbatim, `migrate deploy`-only

`backend/prisma/migrations/20261127150000_p2d_onboarding_verification/migration.sql` is byte-for-byte the reviewed SQL: enum creation, table creation, `OnboardingVerification_invitationId_pending_key` partial unique index (`WHERE "status" = 'PENDING'`), both CHECK constraints (`OnboardingVerification_status_timestamps_chk`, `OnboardingVerification_expiry_chk`), FK `ON DELETE RESTRICT`. **No trigger** — the rule-5b terminal-freeze trigger remains explicitly deferred per the approval. The 5-directory migration history was applied in sorted order by a `migrate deploy`-equivalent script (per-migration rows recorded in `_prisma_migrations`); `prisma migrate dev` / `db push` / `migrate diff`-as-authoring were never used.

## 3. Generated Prisma client untouched (generator blocker resolution)

`prisma generate` was attempted and failed offline (TLS to `binaries.prisma.sh`, incl. with the exact-matching `@prisma/schema-wasm` installed). Per the standing prohibition on hand-editing the generated client, `backend/src/generated/prisma` (git-tracked, reviewed artifact) was **left untouched and remains stale** (no `OnboardingVerification` types). Consequence: **all `OnboardingVerification` data access uses parameterized raw SQL** (`$queryRaw`/`$executeRaw`) — the approach explicitly anticipated by approval §4. No generated type was referenced or fabricated.

## 4. Feature flag — fail-closed, env-validated, OFF by default

`backend/src/config/env.ts`: `readOnboardingVerificationConfig()` enables the flow **only** when `ONBOARDING_VERIFICATION_ENABLED === 'true'` (literal) AND `ONBOARDING_DELIVERY_ADAPTER` is a known adapter (`mock`) AND `ONBOARDING_ACTION_URL_BASE` is a valid http(s) origin. Flag-on with an invalid adapter or base is a **hard validation problem (boot refused)**. `EnvSummary.onboardingVerificationEnabled` surfaces the resolved boolean; `app.module.ts` registers `OnboardingModule` only when enabled — with the flag off the routes are **not registered** (verified at HTTP level, item 14). The flag cannot stay anything but disabled by default, satisfying the STOP-condition.

## 5. Route throttling — integrated into the existing families

`backend/src/auth/throttle.helpers.ts`: `ONBOARDING_START_PATH` and `ONBOARDING_COMPLETE_PATH` join the `auth-ip` IP-family set (`isAuthIpPathNormalized`), so both unauthenticated routes inherit the existing named-throttler behavior (suffixed `Retry-After`, object-form `forRoot`, unthrottled health endpoint — unchanged from the approved rate-limit mandate). No new throttle tiers were invented; no existing behavior was modified.

## 6. Issuance (`POST /api/onboarding/start`) — approved flow, generic zero-oracle response

`backend/src/onboarding/onboarding.service.ts` `start()`: hash-lookup of the invitation (token hash only) → `pg_advisory_xact_lock(hashtext('nabra:onboarding-verification:<invitationId>'))::text AS locked` (the required `::text` cast) → re-validation (PENDING, unexpired, **no existing account**) → cap check → supersede UPDATE → INSERT new PENDING row. Every outcome — success, unknown/revoked/expired invitation, existing account, over-cap — returns the **same generic 202 body** `{ status: 'received' }`. `@HttpCode(HttpStatus.ACCEPTED)` is set (a defect found in e2e — POST defaulted to 201 — and fixed to match the approved 202 contract).

## 7. Issuance cap — ≤3 per invitation per rolling hour, counting ALL statuses

The cap query counts `COUNT(*)::int` with **no status filter** over `issuedAt >= now() - interval '1 hour'` inside the locked transaction, exactly as approved (§5/§6 of the proposal; P2f §5 alignment). The 4th issuance within the hour returns the identical generic body, writes **no row** and sends **no email** (proven in e2e, item 13). Retained rows are the counter — no deletion, no window bookkeeping.

## 8. Supersede-not-delete + hash-only storage

Re-issue supersedes the previous PENDING row (`status='SUPERSEDED', supersededAt=now()`) and inserts the new one in the same transaction; rows are **never deleted by any code path**. Only `tokenHash` (SHA-256 of a 256-bit random token) is persisted; the raw token exists solely in the rendered email. E2E asserts the raw token appears in **no table value**, and the unit suite asserts the INSERT binds only the hash while the invitation-token lookup binds only the invitation hash.

## 9. Delivery — MailerPort only, after commit; failure semantics

The email (`templateKey 'email-verification'`, action URL `<base>/onboarding/verify?token=<raw>`) is rendered and handed to `MailerPort` **after commit**. On send failure: the row **stays PENDING**, the caller gets the same generic family, and the only ops surface is a single safe log line `Onboarding verification delivery failed templateKey=email-verification reason=<message>` — **no token, hash, or email** in the log (asserted in e2e). Recovery is exclusively re-issue, which consumes the cap budget and supersedes the undelivered challenge (proven e2e, item 13). **No outbox, retry queue, or token-recovery infrastructure was built** (approved boundary).

## 10. Completion (`POST /api/onboarding/complete`) — one atomic transaction

Phase A pre-transaction lookup (non-authoritative fast-fail, same generic families) → Argon2 hash **before** the tx → single `$transaction`: conditional consume of the verification (`WHERE id AND tokenHash AND status='PENDING' AND expiresAt > now()`, count ≠ 1 ⇒ generic 409) → conditional invitation consume (PENDING→ACCEPTED with expiry predicate) → `user.create` (duplicate email ⇒ P2002 ⇒ full rollback) → `clinicMembership.create` (ACTIVE, **role and clinic taken exclusively from the invitation row**) → both audit writes in the same tx. Role/clinic fields do not exist on the DTO — self-escalation is structurally impossible.

## 11. Generic failure families — no enumeration

Unknown/expired verification token ⇒ one generic 400 (`ONBOARDING_INVALID_VERIFICATION_MESSAGE`); CONSUMED and SUPERSEDED answer the **identical** generic 409 (`ONBOARDING_NOT_PENDING_MESSAGE`); unknown invitation at start ⇒ identical generic 202. No response distinguishes which condition failed.

## 12. Privacy — token/hash/email never exposed

E2E assertions: start response contains no token (body is exactly `{status:'received'}`); completion response contains no token; audit metadata contains neither verification token nor invitation token nor password; the ops log line contains none of them; the only raw-token surface is the mail body itself (asserted parsed-and-never-elsewhere). Storage leak probe: zero rows where `tokenHash = <raw token>`.

## 13. E2E — 22 tests across 3 new files, all §12 scenarios covered

- `backend/test/onboarding-verification.e2e-spec.ts` (2): full HTTP happy path — 202 issue, MockMailer delivery, hash-only storage, atomic completion (user + ACTIVE membership with invitation role, verification CONSUMED, invitation ACCEPTED, `USER_ONBOARDED` + `INVITATION_ACCEPT`), real Argon2 re-login.
- `backend/test/onboarding-verification-lifecycle.e2e-spec.ts` (17): invalid/expired verification (generic 400 + predicate-level proofs), superseded terminal state, consumed-token reuse rejection, concurrent issuance (exactly one PENDING; history retained), concurrent completion (exactly one success/one user/audits once), 4th-issuance cap rejection (no row, no email), duplicate-email mid-tx rollback (zero residue; baseline audit `INVITATION_CREATE` unchanged), issuance-after-completion no-op, invitation-expired mid-flow (completion generic + issuance no-op), mail-send-failure recovery (forced provider failure via overridden port: row PENDING, generic response, secret-free log, re-issue supersedes and completes), §4 catalog gates (partial index `indisunique=true AND indpred IS NOT NULL`; both CHECK names) and behavioral SQLSTATE probes (2nd PENDING ⇒ **23505**; CONSUMED with NULL consumedAt ⇒ **23514**; `expiresAt <= issuedAt` ⇒ **23514**; CONSUMED sibling allowed; all probes rolled back — zero residue).
- `backend/test/onboarding-flag-off.e2e-spec.ts` (3): flag off (shipped default) ⇒ both routes 404, app healthy, mailer bound, zero rows.

## 14. E2E protocol compliance

Every e2e run used a **fresh, uniquely-named, CREATE-only database** (per-file per-run); migrations applied by the deploy-equivalent script; synthetic data only; runs sequential. The old `DROP DATABASE`-based recipe was not used. Bootstrap fixtures exercised the real HTTP auth surface (part 1) or the real service layer (part 2/3).

## 15. Unit suite — 20 P2d tests + 10 env-flag tests

`backend/src/onboarding/onboarding.service.spec.ts` (20): token generation entropy/path, hashing discipline, action-URL building, generic responses, cap window constants, supersede semantics, hash-only INSERT/lookup binding, delivery success/failure with secret-free logging, invitation-state validation, atomic completion incl. audit-rollback propagation (mocked tx). `backend/src/config/env.spec.ts` (+10): flag defaults off; strict `'true'` literal; known-adapter requirement; invalid adapter/base as hard problems; `validateEnv` integration (summary flag + boot refusal).

## 16. Full gates — all green

| Gate | Result |
|---|---|
| Backend unit (vitest) | **219/219** (23 files) |
| `tsc --noEmit` (backend) | clean |
| oxlint (src+test) | 0 warnings, 0 errors |
| `nest build` | OK |
| `typecheck:web` | clean |
| Web vitest | **47/47** |
| `vite build` | OK |
| E2E (10 files, fresh DBs) | **65/65** — prior 7 files 43/43 (app 1, auth-security 5, clinical-workflows 6, invitation-security 12, membership-lifecycle 3, phase6-persistence 10, session-security 6) + new P2d 22/22 |

## 17. Defects found and fixed during execution (all within approved scope)

1. **Start route returned 201** (Nest POST default) — the approved contract is 202; fixed with `@HttpCode(HttpStatus.ACCEPTED)` + test tightened. 2. **Unquoted camelCase SQL aliases folded to lowercase by PostgreSQL** (`AS vexpiresAt` → `vexpiresat`) broke Phase A timestamp reads — fixed by quoting aliases (`AS "vexpiresAt"`); a pure SQL-correctness fix. 3. Test-infrastructure-only fixes (mock completeness, INSERT channel assertions, expiry-fixture shape respecting the expiry CHECK, Prisma `P2010` wrapper unwrapping for SQLSTATE probes). No unrelated feature was modified; no auth/authz/validation/throttle/audit behavior was weakened.

## 18. Deferred / explicitly not built

Terminal-freeze trigger (rule 5b) — **deferred by default** per approval; not added. Real email provider — gate (b) forbids; MockMailer only. Outbox/retry/token-recovery infra — forbidden. P2f and every other phase — **not started**. The `(clinicId, email)` partial-unique invitation dedup remains queued for the FIRST separately-approved migration with its dedup pre-step.

## 19. Constraints honored (self-audit)

`migrate deploy`-only ✔; target positively verified as isolated synthetic PostgreSQL before each run ✔; no `migrate reset`/`DROP DATABASE`/`TRUNCATE` ✔; no commits/pushes/branch changes (84 uncommitted items preserved, including all prior-phase work) ✔; no `.env` values read or printed ✔; no real email ✔; no Oracle contact ✔; synthetic data only ✔; no production-readiness claim is made anywhere ✔; risk register unchanged (no silent drops) ✔; audit-rollback-under-injected-failure remains covered only by the mocked-tx test — **real-PostgreSQL injected-audit-failure rollback is still not claimed as tested** (standing carry-forward, see also item 13's duplicate-email rollback which IS proven on real PG).

## 20. STOP — awaiting separate approval

Per the approval's explicit condition: this report ends P2d execution. **No further action is taken.** P2f (session hardening design-only deliverables already delivered and pending) requires its own review and separate explicit approval of final SQL/diffs before any implementation; likewise any future migration requires its own gate. Blanket permission is neither assumed nor requested implicitly — the next step belongs to the reviewer.
