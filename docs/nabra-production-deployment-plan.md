# NABRA — Production Hosting Preparation Plan (PLANNING ONLY)

**Status: PLAN. Nothing was deployed, configured, migrated, or changed to produce
this document. Every requirement below was verified against the actual source
(evidence paths cited). No secrets are included — placeholders only.**

Scope: NestJS API + PostgreSQL production deployment and secure Vercel
frontend↔backend connectivity, for real clinics and patient data.
Excludes DSP/voice (final phase) and real email sending (approval-gated, §9).

---

## 1. Verified backend requirements (from the repository)

### Build & runtime

| Item | Verified value | Evidence |
|---|---|---|
| Build command | `npm run build` → `nest build` → `backend/dist` | `backend/package.json` scripts |
| Start command | `npm run start:prod` → `node dist/main` | `backend/package.json` |
| Module system | ESM (`.js` import specifiers) — run with Node, not ts-node | `backend/src/**.ts` imports |
| Node version | **Not pinned** (no `engines`, no `.nvmrc`). NestJS 12 + Prisma 7 require **Node ≥ 20.19** (LTS 20/22). Recommend pinning `NODE_VERSION=20 LTS` on the host | `package.json` (absence of engines) |
| Native module | `argon2` (password hashing) needs a native binary — hosts with normal build images (Render/Fly/Railway/VPS) ship prebuilds; avoid exotic runtimes | `backend/package.json` deps |
| Process model | **Always-on HTTP server + nightly cron** (`@Cron('0 3 * * *')` session cleanup, `session-cleanup.service.ts:71`) → **must be a long-running process, NOT serverless functions** | `backend/src/auth/session-cleanup.service.ts` |
| Rate limiting | Global `ThrottlerGuard`, tuned via `THROTTLE_GLOBAL_PER_MIN` | `backend/src/app.module.ts:84,126` |
| Reverse proxy | `TRUST_PROXY` validated at boot; the platform proxy MUST overwrite (not append) `X-Forwarded-For` | `backend/src/main.ts:26-33` |

### Prisma / migrations

| Item | Verified value | Evidence |
|---|---|---|
| ORM | Prisma **7.10.1** with **driver adapter** (`@prisma/adapter-pg` + `pg`) | `backend/package.json`, `prisma.service.ts` |
| Generated client | **Tracked in git** (31 files, `backend/src/generated/prisma`) — builds do NOT need `prisma generate`; driver-adapter mode needs **no query-engine binary at runtime** | `git ls-files backend/src/generated/prisma` |
| Migrations | 5 hand-written, additive, ordered SQL migrations in `backend/prisma/migrations/` | directory listing |
| Deploy procedure | `npx prisma migrate deploy` from `backend/` with `DATABASE_URL` set (applies pending migrations in order; never `db push`, never `reset`) — **approval-gated, §6** | repo convention |
| Known repo-side caveat | The sandbox used for development cannot reach `binaries.prisma.sh` (TLS-cut), so `prisma validate/generate` were never run there — the deploy host has normal egress and is not affected. Record this as a known dev-environment note, not a product defect | `docs/phase7-deployment-readiness.md` §blocked |

### Environment variables (validated fail-closed at boot — `backend/src/config/env.ts`)

Production refuses to start listing ALL problems at once. Names and rules only:

| Variable | Rule (verified) |
|---|---|
| `DATABASE_URL` | **Required always** (PostgreSQL). Parsed by the pg adapter |
| `NODE_ENV` | `production` switches on the strict rules below |
| `CORS_ORIGIN` | **Required in production.** Comma-separated **exact** http(s) origins; anything else → boot refused (`parseCorsOrigins`) |
| `PORT` | Integer 1–65535 |
| `TRUST_PROXY` | Validated expression; default 0 = never trust forwarded headers blindly |
| `THROTTLE_GLOBAL_PER_MIN` | Integer 1–100000 |
| `BOOTSTRAP_TOKEN` | Optional operator secret, **≥ 32 chars** (boot refused if shorter). While set, `POST /api/auth/bootstrap-owner` is available **once** (permanent 409 afterwards); unset ⇒ bootstrap endpoint refuses with 403 |
| `ONBOARDING_VERIFICATION_ENABLED` | Only `true` enables; must pair with a known adapter or boot is refused |
| `ONBOARDING_DELIVERY_ADAPTER` | **Only `mock` exists today** (MockMailer — no network, no real email). A real provider requires implementing `MailerPort` (backend code change → approval gate §9) |
| `ONBOARDING_ACTION_URL_BASE` | Required when onboarding enabled; must be a valid http(s) URL (invitation/verify link base) |
| `OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` | Optional telemetry; both required together, never echoed |

### Health check

- `GET /api/health` (`backend/src/health/health.controller.ts:33,38`) — use as the platform's HTTP health probe.
- Boot itself is a health gate: fail-closed env validation runs **before** port binding (`main.ts:14-17`).

---

## 2. Verified PostgreSQL requirements

| Requirement | Verified basis | Recommendation |
|---|---|---|
| Version | Migrations use `gen_random_uuid()` as column default — built-in since **PostgreSQL 13**; no `CREATE EXTENSION` anywhere | **PostgreSQL ≥ 13** (use current LTS 15/16/17) |
| Schema features in use | Composite unique indexes (e.g. `Patient_id_clinicId_key`), composite **CHECK constraints** (`OnboardingVerification_status_timestamps_chk`, `_expiry_chk`) | Managed PG is fine; **never re-create the schema via `prisma db push`** (it would drop CHECK constraints) — migrations only |
| Persistence | Real patient data → durable block storage / managed instance with **automated daily backups + PITR** | Enable 30-day retention; test restore before go-live |
| Connection pooling | App creates ONE pg pool per process via `PrismaPg({ connectionString })` (`prisma.service.ts`) | 1–2 backend instances ⇒ pool defaults are fine; if you later scale horizontally, put **PgBouncer (transaction mode)** between app and DB and keep per-instance pool small. Note: server-side sessions make the app stateless (cookie `sid` maps to `UserSession` row) so horizontal scaling is safe |
| Isolation | Clinical data must live in its own database; the project's own dev DB `nabra_db` must never be used for tests | Dedicated production database + separate synthetic test databases only |
| Clinic-scoping | Every clinical row carries `clinicId` (verified unique-index pattern) — no multi-tenant schema work needed | Single production DB is correct |

---

## 3. Recommended hosting options

### Backend (NestJS) — must be always-on, HTTPS, persistent filesystem not required

| Option | Fit | Notes |
|---|---|---|
| **Render (Web Service)** | ★ recommended simplest | Native Node builds, `npm run build && npm run start:prod`, auto-HTTPS, health-check path `/api/health`, managed PostgreSQL with PITR in the same region |
| **Railway** | ★ equally good | Same model; managed PG add-on; always-on service |
| **Fly.io** | good | More control (VMs, regions); needs a small Dockerfile (repo currently has none — adding one is a normal, approval-gated code change) |
| **Managed VPS + systemd + Caddy/Nginx** | good | Full control; you own TLS renewal, backups, monitoring |
| ❌ Vercel Functions / Lambda for the API | **not suitable** | Cron + always-on assumptions + native `argon2` + Prisma runtime: serverless would break the nightly session cleanup and add cold starts |

**Backend must run with `NODE_ENV=production`.** That single flag: requires `CORS_ORIGIN`, forces `secure` + `SameSite=strict` session cookies (`auth.controller.ts:82-83`), and enables fail-closed boot.

### PostgreSQL — managed, same region as the backend

Any managed provider meeting §2 works (Render PG, Railway PG, Neon, Supabase, RDS, Cloud SQL). Decision drivers: PITR availability, private networking to the backend, maintenance windows. Connection string goes **only** into the backend's `DATABASE_URL` secret — never into the frontend.

---

## 4. Secure Vercel frontend ↔ backend communication

The session cookie decides the architecture. Verified cookie behavior in production
(`backend/src/auth/auth.controller.ts:80-83`): `sid` is **HttpOnly + Secure +
SameSite=Strict**. SameSite=Strict means the browser attaches the cookie **only to
same-site requests** (same registrable domain). Two supported topologies:

### Option A — same-origin proxy via Vercel (RECOMMENDED; zero auth-behavior change)

```
Browser ──(same origin)──> Vercel (nabra-*.vercel.app or your domain)
                             │  vercel.json rewrite /api/* → https://<BACKEND-HOST>/api/*
                             ▼
                          NestJS (any host, HTTPS)
```

- Frontend keeps `VITE_API_BASE` **unset** → `api.ts` calls relative `/api/...`
  on the Vercel origin (`src/web/services/api.ts:11`).
- `vercel.json` must (a) exclude `api/` from the SPA rewrite (today it would
  serve `index.html` for every API call — masked failure!) and (b) add the proxy
  rewrite. Exact proposed diff (placeholder host — approval-gated, §9):

```json
{ "source": "/((?!api/|assets/|icons/|manifest\\.json|manifest\\.webmanifest|service-worker\\.js).*)", "destination": "/index.html" }
```
```json
{ "source": "/api/(.*)", "destination": "https://<BACKEND-HOST>/api/$1" }
```

- Cookies stay `SameSite=strict` (the proxy makes everything same-origin) — **no
  weakening of production authentication**. Backend `CORS_ORIGIN` still set
  (harmless; requests arrive same-origin).
- Verify with the host that `X-Forwarded-For` is overwritten by the proxy chain
  (Vercel → backend platform) and set `TRUST_PROXY` accordingly.

### Option B — custom domain + API subdomain (also keeps `SameSite=strict` intact)

- Frontend on `https://app.<your-domain>.com` (Vercel custom domain), backend on
  `https://api.<your-domain>.com`.
- Both share the registrable domain ⇒ **same site** ⇒ `SameSite=strict` cookies
  flow cross-origin without weakening. Direct calls, no proxy.
- Requires: `VITE_API_BASE=https://api.<your-domain>.com` (Vercel Production env)
  and backend `CORS_ORIGIN=https://app.<your-domain>.com`.

### NOT acceptable without explicit approval

`nabra-*.vercel.app` frontend + `api.<different-domain>` backend with the cookie
as-is: that is cross-site, and `SameSite=strict` will silently drop the cookie on
every API call (login "succeeds" then bounces back to login). Making that
topology work would require `sameSite:'none'` — a production-authentication
weakening that will only be done with your explicit approval.

### Transport & client behavior (verified)

- `credentials: 'include'` on every request; `Content-Type: application/json`
  (`api.ts:20-26`).
- Global 401 hook transitions to the login screen (session expiry), with
  login-401 deliberately excluded (`api.ts:41-45`) — do not change this when
  wiring the deployment.
- PWA service worker caches only icons/manifests; app bundles and API are
  network-only (`public/service-worker.js`) — no cache layer will fight the API.

---

## 5. CORS / cookies / HTTPS / env / health — verification matrix

| Check | Expected production state | Where to verify |
|---|---|---|
| CORS allowlist | `CORS_ORIGIN` contains the EXACT frontend origin (scheme+host, no trailing slash). Fail-closed at boot if missing | backend boot logs; then browser preflight |
| Cookie flags | `sid`: HttpOnly ✓ Secure ✓ SameSite=Strict ✓ Path=/ ; cleared on logout | login response headers |
| HTTPS | Vercel auto-TLS; backend host must serve HTTPS (or terminate TLS at the platform proxy). No mixed content | browser padlock + HSTS on both origins |
| Env validation | Boot prints aggregated problems and exits non-zero when misconfigured — a running instance implies valid env | first deploy logs |
| Health probe | `GET /api/health` → 200; wire it as the platform health check + external uptime monitor | curl / dashboard |
| Rate limiting | Global throttle active; per-IP identity depends on correct `TRUST_PROXY` | 429 responses under load |
| Frontend mode | `VITE_USE_API=true` MUST be set in Vercel Production (otherwise a flag-less build now defaults to API mode anyway — but set it explicitly to make intent auditable). `VITE_ENABLE_DEMO` must be **absent** from production | Vercel env panel |

---

## 6. Migration procedure and approval gates

**Rule (mission-inherited, unchanged): never `migrate reset`, never `db push`,
never DROP/TRUNCATE, never touch `nabra_db`.**

First production deployment on a FRESH database:

1. **Approval gate 1 — schema:** present this plan's migration list (the 5
   migrations in `backend/prisma/migrations/`, all additive) and the exact target
   database. Proceed only on explicit approval.
2. Take/confirm a **backup/snapshot** exists (even for an empty DB — establishes
   the restore path).
3. From the backend host (normal egress): `npx prisma migrate deploy` with
   production `DATABASE_URL`. This applies the 5 migrations in order and records
   `_prisma_migrations` history. Expected output: 5 applied, no failures.
4. **Verify:** `GET /api/health` 200; `POST /api/auth/bootstrap-owner` with the
   header token creates clinic #1; `GET /api/patients` → `{items:[],total:0}`
   (empty-clinic baseline — proven by `backend/test/empty-clinic-baseline.e2e-spec.ts`).
5. Later releases: `migrate deploy` again (idempotent — applies only new
   migrations). **Approval gate 2 applies per future migration** with its exact
   SQL, compatibility and rollback notes (project convention).

Rollback policy: migrations are additive; rollback = restore the pre-migration
snapshot (point-in-time restore) — never hand-written downgrades.

---

## 7. First-clinic bootstrap & go-live sequence

1. Deploy backend with `BOOTSTRAP_TOKEN` set (≥32 chars, stored in the platform's
   secret store).
2. Onboard owner: `POST /api/auth/bootstrap-owner` with `X-Bootstrap-Token` —
   creates the clinic, owner user, OWNER membership. **Permanent 409 afterwards**
   (`BootstrapState_ownerUserId_key`) — one shot.
3. **Remove `BOOTSTRAP_TOKEN`** from the environment and redeploy/restart ⇒
   bootstrap endpoint becomes permanently unavailable (403).
4. Invite staff via the invitation flow (requires onboarding verification —
   see §9 mail-adapter gate) and configure clinic membership roles.
5. Smoke-test the empty clinic from the deployed frontend: 0 patients /
   0 assessments / 0 notifications / honest login errors when the backend is
   intentionally stopped.

---

## 8. Exact configuration templates (placeholders only — no secrets)

### Backend host — environment (e.g., Render/Railway/VPS)

```env
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://<DB_USER>:<DB_PASSWORD>@<DB_HOST>:<DB_PORT>/<DB_NAME>?sslmode=require
CORS_ORIGIN=https://<FRONTEND_ORIGIN>            # e.g. https://nabra.vercel.app or https://app.your-domain.com
TRUST_PROXY=1                                     # hop count of the platform proxy chain
THROTTLE_GLOBAL_PER_MIN=300                       # tune per clinic size
BOOTSTRAP_TOKEN=<openssl-rand-hex-32-or-longer>   # set ONLY for first bootstrap, then REMOVE
ONBOARDING_VERIFICATION_ENABLED=false             # until a real mail adapter is approved (§9)
ONBOARDING_DELIVERY_ADAPTER=mock
ONBOARDING_ACTION_URL_BASE=https://<FRONTEND_ORIGIN>
# OBSERVE_APP_KEY / OBSERVE_APP_SECRET: optional, only if telemetry is desired
```

### Vercel project — environment (Production scope)

```env
VITE_USE_API=true
# VITE_API_BASE: LEAVE UNSET for Option A (same-origin proxy).
#                 For Option B only: https://api.<your-domain>.com
# VITE_ENABLE_DEMO: DO NOT SET in Production.
```

### Vercel — `vercel.json` (Option A, exact proposed diff — approval-gated)

```json
{
  "rewrites": [
    { "source": "/api/(.*)", "destination": "https://<BACKEND-HOST>/api/$1" },
    { "source": "/((?!api/|assets/|icons/|manifest\\.json|manifest\\.webmanifest|service-worker\\.js).*)", "destination": "/index.html" }
  ]
}
```

(Headers block for `service-worker.js` / manifests stays exactly as committed.)

### Build/start (backend host)

```
Build command:  npm ci && npm run build
Start command:  npm run start:prod
Health check:   GET /api/health   (HTTP 200)
Node version:   20 LTS (pin via NODE_VERSION / .nvmrc on the host)
```

---

## 9. Approval-gated items & known gaps (do NOT proceed without sign-off)

| # | Item | Why gated | What approval covers |
|---|---|---|---|
| 1 | Apply the 5 migrations to the production database | mission rule: migrations need explicit per-DB approval | exact DB + `prisma migrate deploy` run |
| 2 | `vercel.json` proxy rewrite (Option A) or `VITE_API_BASE` (Option B) | production deployment setting change | the exact diff/value + target environment |
| 3 | Real mail adapter (`MailerPort` implementation) | backend code change; only `MockMailer` exists today (`mail.module.ts:6-8`) — invitations/verification cannot send real email until approved and implemented | design + provider choice (no credentials in chat) |
| 4 | P2f Password Reset | documented design only; **not implemented** — do not assume it works in production | the P2f design + migration approval |
| 5 | SameSite=None cookie change | weakens production authentication — only needed if neither Option A nor B topology is chosen | explicit user sign-off |
| 6 | Adding a Dockerfile / IaC files | new repo artifacts | normal PR review |
| 7 | DSP/voice | excluded by mission charter | final dedicated phase |

## 10. Go-live checklist (ordered)

- [ ] PostgreSQL ≥13 provisioned; SSL required; backups + PITR enabled; restore tested
- [ ] Backend service created (Node 20 LTS, always-on); build & start commands from §8
- [ ] Backend env set from §8 template (secrets in the platform's secret store only)
- [ ] First deploy: boot logs show clean env validation; `GET /api/health` 200
- [ ] Approval gate 1 passed → `prisma migrate deploy` → verify 5 migrations + health
- [ ] Bootstrap owner once → verify empty-clinic baseline (`/api/patients` = 0)
- [ ] `BOOTSTRAP_TOKEN` removed → bootstrap endpoint verified refused
- [ ] Choose Option A or B; apply the gated Vercel/env changes (approval gate 2)
- [ ] Vercel Production env: `VITE_USE_API=true`, no demo flag, `VITE_API_BASE` per option
- [ ] Deploy frontend; verify login screen renders; verify login → dashboard with real (empty) data
- [ ] Cross-checks: CORS exact origin; cookie `HttpOnly/Secure/Strict` on `sid`; no mixed content
- [ ] External uptime monitor on `/api/health`; DB backup monitor on
- [ ] Create one synthetic patient/assessment in a training clinic, refresh + re-login, verify persistence; then archive the test data (never delete clinical rows casually)
- [ ] Remove any preview/demo environment access from clinical users; demo stays dev-only (`VITE_ENABLE_DEMO` absent everywhere except local)

---

*Prepared from source evidence only: `backend/package.json`, `backend/src/config/env.ts`,
`backend/src/main.ts`, `backend/src/auth/auth.controller.ts`, `backend/src/prisma/prisma.service.ts`,
`backend/src/health/health.controller.ts`, `backend/prisma/migrations/*`, `vercel.json`,
`public/service-worker.js`, `src/web/services/api.ts`, `src/web/state/appMode.ts`,
`docs/phase7-deployment-readiness.md`. No systems were accessed or modified.*
