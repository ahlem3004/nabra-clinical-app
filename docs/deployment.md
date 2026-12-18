# Deployment & Operations Guide (Phase 2.2-G hardening deliverable)

This guide consolidates the operational facts verified during the master
implementation (Phases 2.2-A…G). It describes a production deployment of the
NABRA clinical system as it exists on this branch.

---

## 1. Configuration (fail-fast, never echo secrets)

All configuration is validated at startup by `backend/src/config/env.ts`
BEFORE the app binds a port; invalid configuration exits non-zero. Secrets
are never logged.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string (backend; Prisma) |
| `SESSION_SECRET` | yes | Session signing secret (random ≥32 bytes) |
| `NODE_ENV` | prod: `production` | Production enforces secure cookies + CORS |
| `CORS_ORIGIN` | required in production | Explicit allow-list; production refuses to start without it |
| `TRUST_PROXY` | optional | Hop count / proxy CIDRs; the proxy MUST overwrite (not append) `X-Forwarded-For` |
| `PRAAT_ANALYSIS_TOKEN` | for Praat workers | ≥ minimum length, validated at startup |
| `BOOTSTRAP_TOKEN` | one-time bootstrap | One-time owner registration lifecycle |
| `UNIFIED_CLINICAL_WORKFLOW_ENABLED` | optional | **Fail closed**: unified clinical routes exist only when set to exactly `true`. Enabling is a deployment-owner authorization act, NOT a clinical validation. |
| `PORT` | optional | Defaults per env.ts |

Cookies: `sid` is HttpOnly + Secure in production (`SameSite=None` behind a
cross-origin frontend, `Lax` in development). Session auth is cookie-first
with a centrally handled Bearer fallback for the desktop client.

## 2. Database migrations

- Prisma migrations live in `backend/prisma/migrations/` (all additive;
  nothing destructive; historical clinical tables keep RESTRICT FKs).
- **In restricted network environments** the Prisma CLI migrate engine may be
  unable to reach its binary endpoint (TLS-intercepted hosts). The verified
  fallback is a plain psql loop, equivalent to `prisma migrate deploy` for
  these migrations:

  ```bash
  PGBIN=<path-to-postgres-bin>
  for f in $(ls backend/prisma/migrations | grep -v migration_lock.toml | sort); do
    $PGBIN/psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
      -f "backend/prisma/migrations/$f/migration.sql"
  done
  ```

- Regenerating the Prisma client offline (verified recipe):
  ```bash
  cd backend && PRISMA_SCHEMA_ENGINE_BINARY=/bin/true npx prisma generate
  ```
- **Deployment blocker note (verified)**: `npx prisma migrate deploy/diff`
  could not be exercised in the build sandbox (engine binary TLS-blocked).
  Parity was verified manually instead (39 models / 349 column checks / 0
  real mismatches at 2.2-B). First production deployment must run the psql
  loop above and record the outcome.

## 3. Backups

- PostgreSQL logical backups (`pg_dump`) on a schedule; the database is the
  sole source of truth for clinical history.
- NEVER delete or "clean" historical clinical tables (patients, assessments,
  findings, classifications, reports, audit log, registry event log, fiche
  rows, profiling snapshots). Several carry `RESTRICT` foreign keys precisely
  so clinical history cannot be silently destroyed.
- The unified clinical event log (`PatientClinicalSignObservation`) is
  append-only; backups must never be "compacted" into projections only.

## 4. Clinical-safety deployment gates

1. The unified clinical workflow is DISABLED by default (fail-closed flag).
2. Enabling the flag still does not authorize clinical conclusions: the
   profiling engine returns a structured BLOCKED state until the clinic's
   correspondences are clinically activated (VALIDATED + activation date),
   and every profiling output is a proposal requiring
   `requiresClinicalReview` — the orthophoniste's decision is separate.
3. Reference data ships `PENDING_CLINICAL_VALIDATION` everywhere; clinical
   validation (D-3) and the missing client-source content (Arabic sign
   names, definitions, fiche p10–p15 items, stage-11 images) must be
   supplied by the clinic before the system is used clinically.
4. Legacy retirement is gated — see `docs/legacy-retirement-report.md`
   (3 of 8 gates unmet as of Phase 2.2-F; nothing was disabled).

## 5. Logging & safety posture

- No secrets or clinical payloads are logged; startup failures print only
  error messages, never secret values.
- Global `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`) rejects
  unexpected client input on every route.
- Every clinical write is audited in the same transaction as the operation
  (`REGISTRY_SIGN_*`, `PROFILING_*`, `REPORT_DRAFT_CREATE`, fiche actions).
- Role model: clinical acts (registry writes/confirmations, fiche writes,
  profiling runs/decisions, unified report drafts) are ORTHOPHONIST-only
  pending the D-8 final role matrix; reads are assignment-based for clinical
  roles, clinicwide administrative read for OWNER/ADMIN (never clinical
  approval rights).

## 6. Test batteries (verified on this branch)

| Suite | Command | Latest result |
|---|---|---|
| Backend unit | `cd backend && npx vitest run --config vitest.config.ts` | 39 files / 404 passed / 3 skipped |
| Backend e2e (one spec per FRESH database) | `DATABASE_URL=postgresql://…/<fresh> npx vitest run --config ./vitest.config.e2e.ts test/<spec>` | unified-registry 9/9, flag 5, fiche 7/7, profiling 8/8, reports 7/7, heritage suites green |
| Web typecheck | `npm run typecheck:web` | clean |
| Web unit | `npx vitest run --config vitest.config.web.ts` | 22 files / 221 passed |
| Backend build | `npx nest build` + `npx tsc -p tsconfig.build.json --noEmit` | clean |
| Lint | `npx oxlint src` | 0 errors (7 pre-existing warnings in untouched files) |
| Web build | `npm run build` | clean |

## 7. Known operational notes

- `pgdata/` (local dev Postgres) is untracked and must never be committed.
- `backend/.env` is intentionally absent from Git; supply real secrets via
  the deployment secret manager.
- The e2e harness rule "one spec per fresh database" exists because several
  specs bootstrap their own clinic/owner state; re-running on a used database
  fails honestly (bootstrap conflict) rather than corrupting state.
