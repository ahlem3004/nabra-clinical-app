# P2d — Prisma Verification Plan (PREPARED ONLY — NOTHING EXECUTED)

**Status: plan only. No Prisma CLI command was run while preparing this document, and none may be run until a separate explicit approval in a network-unblocked environment. This plan exists because `prisma validate` / `prisma generate` failed during P2d execution (TLS to `binaries.prisma.sh`), leaving the generated client stale (no `OnboardingVerification` types) while the app runs correctly against the tracked client via parameterized raw SQL.**

All commands run from `backend/`. All database targets must satisfy the isolation checklist in §3 BEFORE any command that touches a database.

---

## 1. Exact commands, in safe order (each step gated on the previous one succeeding)

| # | Command | Purpose | Pass criterion | Abort criterion |
|---|---|---|---|---|
| 0 | `curl -sSI https://binaries.prisma.sh/ -o /dev/null -w '%{http_code}'` | Connectivity precheck (read-only) | Any HTTP response code (even 403/404) = TLS reachable | TLS handshake failure / timeout ⇒ STOP, go to §6 |
| 1 | `npx prisma validate` | Machine-validate `prisma/schema.prisma` | `The schema at prisma/schema.prisma is valid 🚀` | Any error ⇒ STOP and report; do not edit the schema to satisfy the validator without a new approval |
| 2 | `npx prisma generate` | Regenerate the client into `src/generated/prisma` (31 tracked TS files) | `Generated Prisma Client (v7.x) to ./src/generated/prisma` | Failure ⇒ STOP; never hand-edit generated files (standing prohibition) |
| 3 | `git diff --numstat -- src/generated/prisma` + `git status --porcelain` | Confirm ONLY generated files changed (§5) | Exactly the 31 tracked generated files, nothing else | Any file outside `src/generated/prisma` changed ⇒ STOP, investigate before continuing |
| 4 | `npx tsc --noEmit` | Backend typecheck against the regenerated client | exit 0 | Errors mentioning `OnboardingVerification` ⇒ report (indicates schema/client divergence needing review, not a silent fix) |
| 5 | `npx vitest run` | Full backend unit suite (no DB required) | 219/219 (or 219+ if tests were lawfully added since) | Any failure ⇒ STOP |
| 6 | `npm run build` (`nest build`) | Production build | success | Any failure ⇒ STOP |
| 7 | Fresh isolated synthetic PostgreSQL + `DATABASE_URL=<fresh-db-url> npx prisma migrate deploy` | REAL Prisma migration deployment (first time; the e2e applier was test-only) | `5 migrations found ... applied 5 migrations` (fresh DB) / `already applied` semantics on rerun | Any error ⇒ STOP; never `migrate dev`, `db push`, `migrate diff`, `migrate reset` |
| 8 | `npx prisma migrate status` (same `DATABASE_URL`) | History-table sanity via the CLI itself | `5 migrations ... up to date` / no pending | Mismatch with §4 expectations ⇒ STOP |
| 9 | SQL probe (node+pg, read-only): `SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY migration_name;` | Verify the REAL Prisma history table (§4) | 5 rows, all `finished_at` set, all `rolled_back_at NULL` | Missing rows / rolled-back entries ⇒ STOP |
| 10 | Catalog gates (read-only SQL, same DB): partial index + CHECK query from `docs/migration-proposal-p2d.md` §4c | Confirm deploy produced the raw-SQL objects | 1 partial unique row (`indisunique=true`, `indpred IS NOT NULL`); both CHECK constraint names | Absent objects ⇒ STOP (deploy output differs from the approved SQL) |
| 11 | `DATABASE_URL=<same fresh db> npx vitest run --config ./vitest.config.e2e.ts test/onboarding-verification.e2e-spec.ts` then, on a SECOND fresh DB, `test/onboarding-verification-lifecycle.e2e-spec.ts`, then a THIRD fresh DB, `test/onboarding-flag-off.e2e-spec.ts` | Onboarding E2E against a database migrated by the REAL `prisma migrate deploy` | 2/2, 17/17, 3/3 | Any failure ⇒ STOP |
| 12 | Remaining 7 e2e files (each on its own fresh DB) | Full e2e regression | 43/43 | Any failure ⇒ STOP |

Rerun-safety: steps 7–11 use CREATE-only unique fresh database names per run (e.g. `p2d_deploy_<epoch>_<suffix>`). A second `migrate deploy` against an already-migrated database must report `already applied` and change nothing — that (and only that) is the re-application check; never clean up with `migrate reset`, `DROP DATABASE`, or `TRUNCATE`.

## 2. Scope guards during execution

- Run ONLY the commands in §1. No `prisma migrate dev`, `prisma db push`, `prisma migrate diff` (even read-only), `prisma migrate reset`, `prisma db seed`, `prisma studio`.
- The generated client is a reviewed artifact: if `generate` output would require manual adjustment for compilation, STOP — that is a review item, not an edit task.
- Do not commit the regenerated client; keep it as uncommitted workspace state like everything else.

## 3. Verifying the migration target is isolated (BEFORE step 7)

Positively verify ALL of these; any single failure ⇒ do not run deploy:

1. **Connection string audit** — the `DATABASE_URL` host/port/dbname must be the local synthetic harness (e.g. `postgresql://postgres@127.0.0.1:54331/<fresh-name>`). Reject any URL whose host is not `127.0.0.1`/`localhost`, whose port is not the harness port, or whose name matches a persistent/dev/prod/Oracle database (`nabra_db` must never appear).
2. **Positive freshness proof** — from the admin connection, `SELECT 1 FROM pg_database WHERE datname = '<name>'` must return **0 rows** for the chosen name immediately before `CREATE DATABASE "<name>"`; the name embeds the current epoch (`date +%s`) so reuse is structurally impossible.
3. **CREATE-only** — the database is brought into existence by `CREATE DATABASE` alone. No `DROP DATABASE`, no `TRUNCATE`, no `migrate reset` at any point, before or after.
4. **Synthetic-only data** — the database contains no rows at creation (fresh) and only synthetic test data afterwards.
5. **Server identity** — the target server is the local embedded PostgreSQL (verified via `SELECT version()` on the same connection before creating the database; Oracle is a different engine and cannot be reached by this connection string, but the check makes it explicit).

## 4. Verifying the real migration history table is Prisma-compatible

Two distinct situations:

- **Fresh database (the only sanctioned target):** `prisma migrate deploy` creates `_prisma_migrations` itself, in Prisma's own shape — no compatibility work is needed. Verify afterwards (step 9): the table exists, has columns `id, checksum, migration_name, logs, applied_steps_count, started_at, finished_at, rolled_back_at`, exactly 5 rows for the 5 directories under `prisma/migrations/`, every `finished_at` non-null, every `rolled_back_at` null, and `applied_steps_count > 0`.
- **Databases initialized by the test-only node+pg applier:** these are **NOT compatible** — the applier's `_prisma_migrations` lacks `rolled_back_at` (and is test scaffolding). Real `migrate deploy` must NEVER be pointed at them; a failed baseline could push the CLI into a repair flow (`migrate resolve`) which is out of scope. Verify by listing `information_schema.columns` if a database's provenance is unknown — if in doubt, it is not a sanctioned target; create a fresh one.

## 5. Expected generated-client changes vs unrelated changes

Expected `git diff` after step 2 — **only** `backend/src/generated/prisma/**`:

- `models.ts` / `models/OnboardingVerification.ts` (new): model type + `WhereUniqueInput`/`WhereInput`/`CreateInput`/`UpdateInput`/aggregate/order-by payloads.
- `enums.ts` / enums barrel: `OnboardingVerificationStatus { PENDING, CONSUMED, SUPERSEDED }` added and re-exported.
- `client.ts`: `PrismaClient` gains the `onboardingVerification` delegate; `Prisma` namespace re-exports the new model/enum types; `ModelName` union gains `OnboardingVerification`.
- `internal/` (class.ts, common.ts etc.): dmmf-derived maps, `Provider` unchanged (`postgresql`), relation-join artifacts for `Invitation.onboardingVerifications`.
- `commonInputTypes.ts`: only if the generator version surfaces input unions for the new model.

Sanity bounds: exactly the 31 already-tracked files remain tracked (no new/removed file count beyond what the generator shape dictates — if the generator splits per-model files, accept generator-canonical structure, but investigate anything outside the directory). `git diff --stat` must show **zero** changes outside `backend/src/generated/prisma`. Unrelated-change red flags: any edit to `prisma/schema.prisma`, `prisma/migrations/**`, application source, package.json/lockfile, or a client output whose `provider`/datasource block changed.

## 6. Network prerequisites and fallback if TLS stays unavailable

Prerequisites: outbound HTTPS to `binaries.prisma.sh` (schema + query engines; the engine download is a hard dependency of every `prisma` subcommand that needs engines — including `validate` and `migrate deploy`), plus the npm registry for any `npx` fetch. The sandbox currently permits only github.com/codeload/api.github.com/registry.npmjs.org/pypi.org/files.pythonhosted.org — hence the standing blocker.

If TLS access remains unavailable after approval:

1. Do **not** retry indefinitely; do **not** hand-edit or vendor-patch generated files (prohibition), and do **not** run migrations through any substitute for the real CLI in an environment that claims deploy verification.
2. The application remains fully functional with the tracked stale client (proven: build + 219 unit + 65 e2e green) — deferring generation carries no runtime risk; the only consequences are the §1-§4 verification gaps, documented as not-verified in the P2d report.
3. With NEW explicit approval, alternatives are: (a) run the §1 sequence in an environment with the required egress; (b) supply engines through `PRISMA_ENGINES_MIRROR` / `PRISMA_SCHEMA_ENGINE_BINARY` / `PRISMA_QUERY_ENGINE_LIBRARY` from a trusted, separately-approved source — each is a configuration change requiring its own sign-off, not an improvisation.
4. Whatever path is chosen, re-verify with §1 steps 3–4 (diff bounds + typecheck) before any e2e rerun.

---

## 7. Factual results — validation/generation run (authorized round)

**Date of run:** 2026-11-27. **Context:** branch `arena/df8ffa08-nabra-clinical-app`, HEAD `05fabcf0ba909594480af9fb836ed7b7ee9b80f6`, 87 uncommitted items before and after the run (0 deletions/renames, stash empty). Working directory: `backend/`, project's own configuration (`prisma7.config.ts` — schema `prisma/schema.prisma`, migrations path `prisma/migrations`, datasource URL from `DATABASE_URL`). `PRISMA_HIDE_UPDATE_MESSAGE=1` was set for output hygiene only.

| Command | Result |
|---|---|
| `npx prisma validate` | **FAILED, exit 1.** Loaded `prisma7.config.ts`, then: `Error: request to https://binaries.prisma.sh/all_commits/d1b3f377ca835d73fd50954a5e22128b9ebdd6b8/debian-openssl-3.0.x/schema-engine.gz.sha256 failed, reason: Client network socket disconnected before secure TLS connection was established` |
| `npx prisma generate` | **FAILED, exit 1.** Identical error, same URL (`schema-engine.gz.sha256`, same pinned engines commit `d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`) |

**Generated files:** NONE changed — `git status --porcelain src/generated/prisma` = 0 entries before and after; the tracked client (31 files) remains the stale-but-working artifact with no `OnboardingVerification` types.

**Post-generation checks:** NOT RUN — the plan's gate (successful generation) was never reached; per the mandate, no TypeScript/unit/lint/build result is claimed from this round. (The last lawfully recorded green results remain those of the P2d follow-up: unit 220/220, tsc clean, oxlint 0/0, e2e 22/22 onboarding + 43/43 regression.)

**New factual finding (updates §6):** Prisma 7.10.1 ships WASM artifacts inside the CLI package (`node_modules/prisma/build/prisma_schema_build_bg.wasm`, `query_compiler_fast_bg.postgresql.wasm`, etc.), **yet the CLI still fetches the schema-engine artifact from `binaries.prisma.sh` even for `validate`** — offline validate/generate is therefore not possible with this CLI version, regardless of the locally present WASM. The failing host is outside this environment's egress allowlist (github.com, codeload.github.com, api.github.com, registry.npmjs.org, pypi.org, files.pythonhosted.org), and the connection fails during the TLS handshake (socket disconnected before establishment) — a network policy block, not a certificate or DNS error.

**No bypass was attempted** (no proxy/TLS/certificate/dependency-version change, no engine env-var override), per the failure-handling mandate. Steps 1–12 of §1 remain blocked at step 1 until egress to `binaries.prisma.sh` is available; §6's fallback options still require their own explicit approval.

---

*Prepared as part of the P2d follow-up (STRICT SCOPE); §7 appended from the authorized validation/generation-only round. Execution of the remaining plan (steps 3–12) is NOT authorized by that round — in particular NO migration command was run and none may be run without separate explicit approval.*
