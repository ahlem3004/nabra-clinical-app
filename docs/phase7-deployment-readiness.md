# NABRA — Phase 7 Deployment Readiness Report

**Status: DOCUMENTATION ONLY. This report inventories verified facts as of 2026-11-27 and explicitly makes NO production-readiness claim. It is not a go-live authorization. Nothing was executed, migrated, deployed, or modified to produce it.**

Status vocabulary used throughout: **IMPLEMENTED** (code exists) · **IMPLEMENTED + TESTED** (code exists with passing automated evidence, context stated) · **PARTIALLY VERIFIED** (some evidence exists, named gaps remain) · **BLOCKED (environment)** · **DESIGN-ONLY** · **NOT STARTED** · **GATE** (requires explicit approval before any work).

---

## 1. Architecture and implemented modules

**Stack:** NestJS 12 API (`backend/`, ESM, `nest build` → `dist/`), Prisma 7.10.1 ORM over PostgreSQL (tracked generated client in `backend/src/generated/prisma`), React 19 + Vite 8 web client (`src/web/`, `vite build`, SPA routing via `vercel.json`), shared monorepo tooling (vitest, oxlint, tsc). An Expo/React-Native shell remains in the repo from the original scaffold; the shipping web client is the Vite one.

**Backend modules (all present in `backend/src/`):** `auth` (bootstrap-owner, login/logout/me/status, sessions, session-cleanup cron, throttling helpers, bootstrap token), `users` (me, active-clinic switch, preferences), `clinics` (current clinic, members, invitations + revoke, ownership transfer), `invitations` (accept), `patients` (CRUD, contacts, assignments, consents + withdraw, history), `assessments` (CRUD, domains/tasks, complete, questionnaire next/responses), `findings` (signs/observations), `clinical` (comparison, severity), `reports` (draft, finalize), `therapy` (sessions), `audio` (upload-url → always null, dsp-results, recordings confirm/delete), `templates` (global shared library, versions), `onboarding` (P2d — flag-gated), `mail` (P2g), `health` (unauthenticated liveness + DB check), `common` (AuditService, guards, PrismaExceptionFilter), `config` (fail-closed env validation), `prisma` (driver adapter), `generated` (Prisma client output — reviewed artifact).

**Frontend:** `src/web/` — App shell, `state/` (AuthStore, ApiClinicalStore, DemoClinicalStore, clinicalMappings, clinicalPersistence controller, reportFinalize), `services/` (api client, authApi), `screens/` (Login, SessionGate, Dashboard, Patient, Assessment, Results, Operational). Demo mode preserved end-to-end (`VITE_USE_API=false`) alongside API mode.

**Data model:** PostgreSQL migrations (5, hand-reviewed, additive): `20261123231654_init_core`, `20261125183815_add_bootstrap_state`, `20261126173000_core_clinical_workflows`, `20261126190000_add_audio_dsp_templates_therapy_notes`, `20261127150000_p2d_onboarding_verification`. **No migration has ever been applied by the real `prisma migrate deploy` binary** — test environments used a test-only node+pg SQL applier against ephemeral synthetic databases (see §10).

## 2. Authentication and authorization security

**IMPLEMENTED + TESTED.**

- **Sessions:** opaque server-side sessions (`UserSession`, tokenHash `@unique`, `revokedAt`, `expiresAt`, `activeClinicId`), HTTP-only cookie (`sid`, Secure/SameSite in production per `IS_PROD`), conditional revocation via `updateMany { id, revokedAt: null }`; `SessionGuard` ignores revoked sessions; nightly `session-cleanup.service.ts` cron removes expired sessions.
- **Passwords:** Argon2id; min 12 chars (`RegisterInitialOwnerDto`, P2d completion DTO identical); generic-indistinguishable login failures with a `DUMMY_LOGIN_HASH` timing-equalizer path.
- **Bootstrap:** one-time OWNER bootstrap gated by `BOOTSTRAP_TOKEN` (≥32 chars or unset = disabled, fail closed); permanently closed once the initial owner exists.
- **Authorization:** role hierarchy OWNER > ADMIN > ORTHOPHONIST > ASSISTANT (`role-rank.ts`, `canGrantRole`); membership/clinic scoping on every clinic-context route; `AuthenticatedUserGuard` for auth-only routes; patients scoped by explicit `PatientAssignment` (decision TD-02's conservative option); global suspension kills sessions on every route (e2e-verified).
- **Rate limiting:** three named throttlers — global 300/min per IP, `auth-ip` 10/min per IP, `auth-account` 5/15min per IP+email — object-form `forRoot`, suffixed `Retry-After-*` headers, health endpoint unthrottled; P2d routes joined the `auth-ip` family.
- **Audit:** `AuditService.record({tx?})` — mutation+audit pairs transaction-atomic (P2a pattern); no tokens/hashes/PII in audit metadata; `AuditLog.action` is free `VarChar(80)`.
- **Env validation:** fail-closed aggregated-problem validation at boot (`config/env.ts`) — production refuses to start without CORS_ORIGIN; trust-proxy default 0 (X-Forwarded-For never trusted blindly).
- Evidence: `auth-security.e2e-spec.ts` 5/5, `session-security.e2e-spec.ts` 6/6, `invitation-security.e2e-spec.ts` 12/12, `membership-lifecycle.e2e-spec.ts` 3/3, auth/bootstrap/session unit specs — all green on 2026-11-27 (§8).

## 3. P2d onboarding verification — status and Prisma network blocker

**IMPLEMENTATION: IMPLEMENTED + TESTED (unit + real-PostgreSQL e2e). VERIFICATION CHAIN: BLOCKED (environment).**

- Implemented exactly per the approved scope: `OnboardingVerification` schema diff + hand-written migration `20261127150000_p2d_onboarding_verification` (partial unique index `OnboardingVerification_invitationId_pending_key`, both CHECK constraints, FK Restrict, **no trigger** — deferred by design); issuance (advisory lock → re-validation → no-account check → ≤3/h all-statuses cap → supersede → INSERT hash-only → mail after commit); completion (conditional consume → invitation consume → user + membership from invitation only → `USER_ONBOARDED` + `INVITATION_ACCEPT` in one tx); generic zero-oracle responses (202 `{status:'received'}`, one 400 family, unified 409 `Verification is no longer pending.` — follow-up unified the invitation-state branches); token = `randomBytes(32)` hex, only SHA-256 stored; delivery-failure semantics per design (row stays PENDING, safe log line, recovery = re-issue); flag fail-closed OFF (routes unregistered — e2e-proven).
- Test evidence (§8): 21 unit specs, 3 e2e files 22/22 incl. catalog gates (partial index `indisunique`+predicate, both CHECKs) and SQLSTATE probes (23505/23514) with zero residue.
- **BLOCKED (environment):** `prisma validate` and `prisma generate` fail with `Client network socket disconnected before secure TLS connection was established` against `https://binaries.prisma.sh/...` (engines commit `d1b3f377…`). Proven host-specific: allowlisted hosts (`registry.npmjs.org`, `api.github.com`) answer 200 while `binaries.prisma.sh:443` is TLS-cut. Prisma 7.10.1 ships WASM artifacts in-package yet still fetches the schema-engine for `validate` — offline validate/generate is not possible with this CLI version. **Consequences (all factual):** the generated client (31 tracked files) contains NO `OnboardingVerification` types; the schema has never been machine-validated; the migration has never been applied by the real `prisma migrate deploy`; `_prisma_migrations` state exists only in ephemeral applier-initialized test databases. **Non-consequence:** the application runs correctly with the stale client (live-verified: API boots, health 200, full e2e battery green) because all P2d data access is parameterized raw SQL. The approved recovery plan is `docs/p2d-prisma-verification-plan.md` (§1 steps 0–12, §3 isolation checklist, §4 history-table compatibility, §5 generated-diff bounds, §6 network fallback). Egress authorization is a platform-level change (Arena.ai account owner / support); see §11.

## 4. P2f Password Reset — DESIGN-ONLY

**DESIGN-ONLY — NOT IMPLEMENTED. No schema, migration, or code exists for it.** `docs/migration-proposal-p2f.md` carries the revised, review-answered design (header: "DESIGN ACCEPTED (this revision) … Awaiting SEPARATE explicit execution approval"): `PasswordResetToken` model with supersede-and-retain issuance (never delete — retained rows are the throttle counter), explicit lock ordering `User → PasswordResetToken` (deadlock-free) + partial unique index backstop, exact 3/h locked-tx count query, enumeration-safe response rules (account cap never 429), atomic concurrent confirmation, `INVITATION_ACCEPT`-style audit semantics, full IP/per-account/concurrency test spec (§11 of the proposal), clinical-vs-operational rollback distinction retained. The only existing artifact it reuses is `renderPasswordResetMail` (P2g). Risk register R8/R14 = GATE. **No implementation is authorized until its design+scope receive separate explicit execution approval — and its migration verification will require the same unblocked Prisma chain.**

## 5. P2g mail infrastructure — MockMailer limitation

**IMPLEMENTED + TESTED.** `MailerPort` (Symbol DI port), `MockMailer` (in-memory capture, `getSent()`/`clear()` test surface, never logs), @Global `MailModule` binding MailerPort→MockMailer, templates `email-verification` (P2d, consumed live) and `password-reset` (P2f design input). Unit-tested (`mail.spec.ts`). **Limitation (explicit):** the ONLY adapter is the in-process MockMailer — **no real email can be sent by this build**; going live requires implementing MailerPort with a provider SDK (credentials via secret management only) and replacing the binding, which is gated (master-prompt gate b) and additionally gated for P2d by its feature flag (the onboarding flow does not run at all while delivery is mock-only-and-flag-off).

## 6. P2h frontend authentication — remaining gaps

**IMPLEMENTED + TESTED (logic + HTTP level); PARTIALLY VERIFIED overall.** Web auth shell: `authApi.ts` (bootstrap/login/logout/me/active-clinic/current-probe), `AuthStore`, `LoginScreen`, `SessionGateScreens` (gate → clinic-context probe → switch → workspace); clinical screens untouched by design. Backend session-security surface e2e-verified 6/6. **Open gaps (carried at P2h acceptance, unchanged):** (1) **R13** — no DOM/component test runner: all frontend logic is tested as pure modules (authApi 9, clinicalMappings 8, clinicalPersistence 16, reportFinalize 13 specs) plus real-HTTP/PostgreSQL persistence e2e (10/10) and `typecheck:web` + `vite build`, but **no browser/component rendering test exists**; adding jsdom + testing-library is a devDependency decision requiring an approved proposal. (2) **FR-EN translations missing** — the UI is not internationalized; scope/sign-off pending product approval.

## 7. Phase 3 persistence — including G2

**G1, G3, G4: IMPLEMENTED + TESTED (API/store level + real-PostgreSQL E2E). G5: IMPLEMENTED + TESTED (approved strict scope). G2: NOT STARTED (open). R16 fixes: IMPLEMENTED + E2E-verified. INTENDED limitation: severity `notes` local-only** (no backend field; would need a schema change → STOP-AND-REPORT rule honored).
- G1 questionnaire answers persist via `PUT …/questionnaire/responses` (emptied answer = persisted clear, reload seeding skips nulls); G3 severity via `PUT …/severity` (debounced 800ms latest-form flush); G4 comparison via `PUT …/comparison` (nested evidence + confirmed); G5 report finalize (distinct draft creation, explicit irreversible `confirmed` flag, conclusion gated, duplicate guards, success only after backend confirmation).
- Real-PostgreSQL E2E (`backend/test/phase6-persistence.e2e-spec.ts`, 10/10): persist+reload for questionnaire/severity/comparison, debounced coalescing, independent timers, 401/404 honest error + retry, seed-failure error, foreign-id isolation. **NOT claimed: browser DOM rendering (R13).**
- **G2 (structured findings — signs/observations frontend surface): NOT STARTED.** Backend endpoints exist and are e2e-covered at API level (`clinical-workflows.e2e-spec.ts` 6/6); the frontend surface is new clinical UI requiring its own product/scope approval (R15).

## 8. Test evidence — exact counts and dates

All automated evidence below was lawfully executed on **2026-11-27** inside this workspace. Two evidence rounds are distinguished for honesty:

| Suite | Count | Last full run | Context |
|---|---|---|---|
| Backend unit (vitest, mocked) | **220/220** (23 files) | 2026-11-27, follow-up round — AFTER the final P2d code change (409-body unification) | no DB; includes onboarding 21 + env 36 |
| Backend `tsc --noEmit` | clean | 2026-11-27 (follow-up round) | after final P2d code change |
| oxlint (`src test`) | 0 warnings / 0 errors | 2026-11-27 (follow-up round) | — |
| E2E onboarding (3 files, real PostgreSQL 17.4, per-file fresh CREATE-only synthetic DBs) | **22/22** (2+17+3) | 2026-11-27 (follow-up round) | after final P2d code change |
| E2E audit-rollback fault injection (R3, real PostgreSQL, fresh CREATE-only synthetic DB) | **8/8** | 2026-11-27 (R3 implementation round) | approved final semantics (S-3/S-4); proves transaction-atomic audit rollback for invitation create/revoke/accept, membership update, ownership transfer, P2d completion; non-atomic flows excluded (R18/R19) |
| E2E regression (7 files: app 1, auth-security 5, clinical-workflows 6, invitation-security 12, membership-lifecycle 3, phase6-persistence 10, session-security 6) | **43/43** | 2026-11-27 (R3 implementation round — all 7 re-run sequentially on fresh DBs, plus onboarding 22/22 and audit-rollback 8/8; total e2e **73/73** across 11 files) | after the 409-unification edit (supersedes the earlier pre-edit caveat) |
| `nest build` / `typecheck:web` / web vitest **47/47** / `vite build` | all clean | 2026-11-27 (P2d execution round) | before the 409-unification edit (which touches no web code and no build config); not re-run afterward |
| Preview smoke (API + web dev server on :3111 via proxy, health 200, DB up, flag-off routes absent) | pass | 2026-11-27 | live preview session, stale generated client |

**Never claimed anywhere:** browser/DOM test evidence (R13); load/visual-regression evidence (R12); Prisma validate/generate success; real `prisma migrate deploy`; any persistent-database deployment. (Audit-rollback under injected real-DB failure WAS claimed as of 2026-11-27 — R3 VERIFIED, see §8; it does NOT extend to the non-atomic flows R18/R19.)

### 8a-3. Final completion & publication round (2026-11-27)

Verification round before publication: G2 claims re-verified against source; mail template contract hardened with 3 more specs (mail 30/30); frontend i18n dropdown defect fixed (ChoiceField options/value now translated via index-based reverse mapping; stored values verbatim) + `وضوح الكلام` dictionary gap closed; G2 limitation designs delivered (`docs/g2-limitations-design.md`); P2f design re-validated against current auth code (review note in the proposal); R18/R19 sites re-verified (zero drift) + final batch proposal §7; P2d still blocked (`binaries.prisma.sh` 000 / SSL_ERROR_SYSCALL). Full regression re-run — numbers in the mission report. Work published to the feature branch by explicit authorization.

### 8a-2. Batch-2 round (2026-11-27, later same day)

Gates re-run after batch 2 (G2 findings + screen-audit fixes + mail CRLF hardening): backend unit **242/242** (+8 mail hardening), web vitest **90/90** (+13 G2 persistence, +6 mapping, +6 uiFeedback, +5 vs prior), E2E **76/76 across 12 files** on fresh isolated synthetic DBs (gate20261127z01–z14, sequential; includes the NEW findings-persistence 3/3), backend `tsc`/`nest build`/`vite build`/`typecheck:web` clean, oxlint 0 errors. One regression caught and fixed during the gate (phase6 seeding harness needed the grown controller contract → 10/10 re-verified). Production change: ONLY the approved mail subject CRLF sanitization (`templates.ts`). See `docs/master-mission-ledger.md` batch-2 table.

### 8a. R-mission execution round (2026-11-27)

Gates re-run after the master-mission round (R3 + tasks A–G): backend unit **234/234** (220 + 14 new P2g mail error-path specs), web vitest **65/65** (47 + 4 i18n integrity + 14 report-draft-recovery), E2E **73/73** across 11 files on fresh isolated synthetic DBs (gate20261127c_01–11, sequential), backend `tsc`/`nest build`/`vite build`/`typecheck:web` clean, oxlint 0 errors. Changes this round: P2g error-path coverage; Settings real logout (API mode) + API-mode identity; FR/EN completion batch (156 strings) + i18n integrity specs; report-draft recovery (honest `draftRecovered` state, existing endpoints only); G2 design doc; R18/R19 full-inventory verification + unification design + prepared regression suite; P2d blocker recheck (binaries.prisma.sh still cut before TLS). No schema/migration/production-flow change. See `docs/master-mission-ledger.md`.

## 9. Open risks and gates (risk register preserved in full — none removed or downgraded)

Reproduced by reference from `docs/risk-register.md` (source of truth; statuses as of 2026-11-27):

- **R1** Templates are a global shared library; no clinic-level isolation — **OPEN (approved deferral)**; isolation needs a separately approved migration (ownership/backfill, `code` uniqueness scope, version ownership, rollback). Related product decision TD-05.
- **R2** Duplicate template-version insert returns 500, not 409 — **OPEN**; targeted error-mapping fix identified (safe to bundle with an approved migration round); valid payloads → 201, missing definition → 400.
- **R3** Audit rollback under injected failure — **VERIFIED (2026-11-27)** by `backend/test/audit-rollback.e2e-spec.ts` 8/8 on real PostgreSQL (approved fault-injection semantics; evidence in §8). Non-atomic flows are **NOT covered** — new findings R18/R19 record them as OPEN.
- **R4** `PATCH /api/users/me/preferences` is clinic-context scoped — **OPEN (conservative choice)**; one-line guard change if product prefers otherwise.
- **R5** Users with no eligible membership cannot log in — **OPEN (by design)**; recovery = P2d onboarding / P2e reactivation.
- **R6** E2E sequential / per-file fresh databases — **MITIGATED (protocol enforced)**; CI must encode it.
- **R7** P2d onboarding verification — **EXECUTED under approval; verification chain BLOCKED (environment)** (see §3).
- **R8** P2f password reset — **GATE** (design accepted; awaiting separate execution approval).
- **R9** Audio binaries not stored; `uploadUrl` always null — **DESIGN COMPLETE (retention revised); awaiting implementation approval**; 7-year retention is a PROPOSAL pending legal review; deletion/consent-withdrawal/legal-hold precedence defined; DB impact zero.
- **R10** `AuditLog` action-filtered queries lack an `action` index — **OPEN (minor)**; candidate for a later approved index migration.
- **R11** `MembershipStatus.INVITED` / `InvitationStatus.EXPIRED` written by no code path — **OPEN (informational)**.
- **R12** No automated visual/regression or load testing — **OPEN (Phase 7/8 scope)**; deployment-readiness claim withheld.
- **R13** No DOM/component test runner — **OPEN** (see §6).
- **R14** Gated migrations awaiting approval — **GATE** (P2d executed; P2f design-only; audio design-only).
- **R15** Phase 3 G5 implemented (approved, strict scope); **G2 OPEN**.
- **R16** Phase 3 severity-notes local-only / questionnaire clears / follow-up skip — **RESOLVED at API/store level + real-PG E2E; DOM rendering untested (R13)**.
- **R17** Partial unique indexes + CHECK constraints invisible to the Prisma DSL — **MITIGATED (procedure defined)**: hand-written migrations, `migrate deploy`-only, `migrate dev`/`db push`/`migrate diff`-as-authoring prohibited, post-migration catalog + SQLSTATE gates (executed in e2e for P2d).

**Clinical validation register (`docs/open-questions.md`) — all Pending Clinical Validation, blocking any scoring/interpretation work:** CV-01 task protocols; CV-02 patient instructions; CV-03 attempt counts; CV-04 recording conditions; CV-05 rating scales; CV-06 normative references; CV-07 severity method; CV-08 comparison criteria/weighting; CV-09 Undetermined/Mixed criteria; CV-10 Flaccid characteristics verification.

**Technical/product decisions (`docs/open-questions.md` §2):** TD-01 auth transport — implementation has since chosen the cookie-session option (P2b/P2h); TD-02 unassigned-patient access — conservative option implemented (explicit assignment); TD-06 multi-clinic switching — switcher implemented (P2c/P2h). Still pending confirmation where they gate future work: TD-03 audio retention after consent withdrawal; TD-04 DSP worker runtime/hosting; TD-05 template scope; TD-07 finalized-report export format.

## 10. Environment and deployment prerequisites

**Environment variables (documented in `backend/.env.example`; values are examples, never secrets):**
- `DATABASE_URL` — PostgreSQL connection string (provisioning a production database is its own task; nothing in this repo points at any production database).
- `POSTGRES_PASSWORD` (example-file placeholder), `PORT` (3000), `NODE_ENV` — **production refuses to boot without `CORS_ORIGIN`** (fail-closed).
- `CORS_ORIGIN` — explicit allow-list with credentials; same-origin or allow-listed frontend origins only.
- `THROTTLE_GLOBAL_PER_MIN` (300), `TRUST_PROXY` (0 default — must be set deliberately behind a reverse proxy that OVERWRITES X-Forwarded-For).
- `OBSERVE_APP_KEY`/`OBSERVE_APP_SECRET` — optional telemetry, both-or-nothing.
- `BOOTSTRAP_TOKEN` — deployment-time secret; generate locally, never commit, remove/rotate after the one bootstrap call; permanently closed afterwards.
- **P2d:** `ONBOARDING_VERIFICATION_ENABLED` (empty = disabled default; literal `true` only), `ONBOARDING_DELIVERY_ADAPTER` (only `mock` known; unknown = boot-refusing error), `ONBOARDING_ACTION_URL_BASE` (http(s) origin required when enabled; **HTTPS mandatory in deployment**, local `http://localhost` test allowance documented).

**Feature-flag defaults:** P2d routes are NOT REGISTERED unless the full valid configuration is present — a default deployment has no `/api/onboarding/*` surface at all (HTTP-404 proven in e2e).

**Migration-history provenance (critical operational rule):** the reviewed migration history (5 directories) must be applied **only** via `npx prisma migrate deploy`. Databases initialized by the test-only node+pg applier (all sandbox/e2e databases, including the ephemeral preview DB `nabra_preview_1795807337`) have a `_prisma_migrations` table that lacks Prisma's `rolled_back_at` column and are **never** sanctioned deploy targets. Deploy verification happens on a fresh, isolated, synthetic database (positively verified: local host/port, name absent from `pg_database` immediately before CREATE-only creation, synthetic data only) — never `migrate dev`, `db push`, `migrate diff`-as-authoring, never `migrate reset`/DROP/TRUNCATE.

**Frontend deployment:** static `vite build` output; SPA fallback (`vercel.json` present); API base via same-origin `/api` proxy (dev) or `VITE_API_BASE` (deployed); cookie-based sessions require same-site hosting or CORS allow-list with credentials; cookies are Secure/SameSite-restricted in production.

**Oracle:** the application has zero Oracle dependency or integration; the sandbox's `oracle-data` container is unrelated to this codebase and was never accessed.

## 11. Explicit blockers and required approvals

1. **BLOCKED (environment):** Arena egress to `binaries.prisma.sh:443` — requires an **Arena.ai platform-level change** (account owner via Arena settings/support). Unblocks: `prisma validate`, `prisma generate`, and the deploy-verification step of the approved plan.
2. **GATE:** P2d post-execution Prisma verification steps 3–12 (generated-diff bounds, post-generation tsc/unit/build, real `migrate deploy` on a fresh isolated DB, `migrate status`, history probe, catalog gates, e2e re-run) — requires separate explicit approval after egress exists.
3. **GATE:** P2f execution (design accepted; separate approval required; its migration needs the same verification chain).
4. **GATE:** real email provider implementation (master-prompt gate b) — and P2d enablement additionally requires the flag configuration with the approved adapter.
5. **GATE:** R1 templates-isolation migration; audio object-storage implementation (R9, incl. legal review of retention); R13 DOM test-stack devDependencies; FR-EN translation scope; G2 findings UI scope; R12 visual/load testing scope.
6. **Pending clinical validation:** CV-01…CV-10 (block any automated scoring/comparison engine work).
7. **Pending product/technical confirmation:** TD-03, TD-04, TD-05, TD-07 (TD-01/02/06 have de-facto implemented options; formal confirmation recommended, not blocking).

## 12. Pre-production checklist (all items must be closed BEFORE any production deployment)

**Prisma / schema integrity**
- [ ] Egress to `binaries.prisma.sh:443` granted via the authorized Arena process.
- [ ] `docs/p2d-prisma-verification-plan.md` §1 steps 1–6 executed: `prisma validate` ✓, `prisma generate` ✓, generated diff confined to `backend/src/generated/prisma`, `tsc --noEmit` ✓, unit suite ✓, `nest build` ✓.
- [ ] Real `npx prisma migrate deploy` executed against a FRESH isolated synthetic database (§3 isolation checklist passed), `prisma migrate status` clean, `_prisma_migrations` probe + catalog gates + onboarding e2e green on that database (plan steps 7–12).
- [ ] Standing prohibitions encoded in deploy tooling/CI: no `migrate dev`/`db push`/`migrate diff`-as-authoring/`migrate reset` anywhere.

**Security configuration**
- [ ] `NODE_ENV=production` with `CORS_ORIGIN` allow-list (fail-closed boot verified).
- [ ] `TRUST_PROXY` set correctly for the actual proxy topology (proxy overwrites X-Forwarded-For).
- [ ] `BOOTSTRAP_TOKEN` lifecycle executed (generate → deploy → bootstrap once → remove/rotate); bootstrap permanently closed.
- [ ] P2d flag decision made explicitly: OFF (default) or ON only with an approved real mail adapter and HTTPS `ONBOARDING_ACTION_URL_BASE`.
- [ ] Secret management for any provider credentials (never in repo, never in chat).

**Functionality gates**
- [ ] Real mail delivery decided and implemented via MailerPort (or product accepts no-email operation with P2d flag OFF).
- [ ] P2f approved, implemented, migrated, and verified — or password-reset explicitly deferred with the operational recovery path documented.
- [ ] R2 (500→409) fixed or accepted; R10 index decision recorded; ~~R3 fault-injection seam~~ **DONE (VERIFIED 2026-11-27)**; R18/R19 tx-unification decision made (or explicitly accepted) before production deployment.
- [ ] R13 DOM/component testing decision made (proposal → approval) or explicitly accepted; FR-EN translations decision made.
- [ ] CV-01…CV-10 clinical validations resolved for anything that displays computed clinical interpretation (scoring/comparison remain untouched until then).
- [ ] TD-03/TD-04/TD-05/TD-07 decisions recorded where they gate deployment choices (DSP hosting, template scope, report export).

**Testing & operations**
- [ ] Full battery green on the final code: unit, tsc, oxlint, builds (backend + web), all 10 e2e files sequentially on fresh isolated synthetic databases.
- [ ] R6 protocol encoded in CI (sequential e2e, per-file fresh DBs).
- [ ] R12 decision: visual/regression + load testing scoped or explicitly deferred with the readiness claim bounded accordingly.
- [ ] Database backups/retention and session-cleanup cron behavior confirmed in the target environment.
- [ ] A re-issued readiness report stating exactly what was verified in the TARGET environment — this document's evidence is workspace-level and does not transfer automatically.

---

**Bottom line:** the application is feature-complete for the approved scopes (auth/sessions, clinics/invitations/memberships, patients/assignments/consents, assessments/questionnaire/findings/severity/comparison, reports incl. finalize, therapy, audio stubs, templates, health, P2d onboarding behind a fail-closed flag), with green automated evidence at workspace level. It is **not** production-ready by the honest definition this project uses: Prisma machine-verification is environment-blocked, no migration has been deployed by the real toolchain, no real email can be sent, and the register above still carries open gates and unvalidated clinical content. Every risk entry is preserved verbatim by reference; none was removed or downgraded by this report.
