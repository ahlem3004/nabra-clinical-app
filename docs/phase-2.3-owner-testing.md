# Phase 2.3 — TEST/STAGING Environment for Owner Testing

**Purpose:** let the owner inspect and test every technically implemented
feature of NABRA after Phases 2.2-A…G — without any clinical-use
authorization, without touching production, and without inventing clinical
content. Everything below was executed and verified against the running
staging environment (curl transcripts + real API responses).

---

## 1. The TEST/STAGING URL

**https://5173-ir0ebcv6mef2w6sifwbw9.e2b.app**

- This is the live preview of the web app (Vite dev server, port 5173) in
  the sandbox. The backend API (port 3000) is reached **only** through the
  same-origin `/api` proxy of that URL — the browser never talks to the
  backend directly, and the backend is not separately exposed.
- Arabic RTL is the default interface language (FR/EN switchable), matching
  the product identity.
- The environment is **isolated**: a dedicated database `nabra_staging`
  (fresh, migrated, seeded) — production data (if any) is untouched and the
  default deployment remains fail-closed.

## 2. Test login accounts (synthetic, staging-only)

All accounts share the synthetic staging password **`Test-Nabra-2026`**
(test-only credential for this disposable environment — not a real secret).

| Login | Role | What this account can do |
|---|---|---|
| `owner@test.nabra.local` | OWNER | Everything clinic-wide (administrative); clinical writes allowed by role but this is the admin lane |
| `admin@test.nabra.local` | ADMIN | Clinic-wide administrative read/write like OWNER |
| `ortho@test.nabra.local` | **ORTHOPHONIST** | The clinician lane: assigned patients (أمين، سارة، يوسف); registry documentation/confirmation, fiche writes, profiling runs + decisions, unified report drafts, legacy findings/classification |
| `assist@test.nabra.local` | ASSISTANT | Read-only on assigned patients; **all clinical writes return 403** (verified) |

- **Parent role: not applicable** — no parent role or parent portal exists
  in the implemented system (documented honestly; not silently faked).
- **Secretary:** the system's role model is OWNER / ADMIN / ORTHOPHONIST /
  ASSISTANT — ASSISTANT is the secretary-equivalent lane.
- All four accounts were verified by real `POST /api/auth/login` calls
  (HTTP 200 each).

## 3. Navigation guide — where every feature lives

**Sidebar (all pages):** لوحة التحكم (`/`) · المرضى (`/patients`) ·
التقييمات السريرية (`/assessments`) · تحليل الصوت (`/audio-analysis`) ·
الملفات والتقارير (`/reports`) · **المرجع السريري (`/reference` — new)** ·
متابعة العلاج (`/therapy`) · الإعدادات (`/settings`).

| Feature | Where to click |
|---|---|
| Reference catalogue (65 signs · D01–D07 · 70 correspondences, all with pending labels) | Sidebar → «المرجع السريري» |
| Patient file (synthetic patients أمين/سارة/يوسف) | Sidebar → المرضى → open a patient |
| **Unified registry — 65 signs, documentation + confirmation + immutable timeline** | Patient file → section «النظام السريري الموحّد» → «السجل السريري الموحّد — 65 علامة» (also from any assessment screen) |
| **D01–D07 profiling (run, blocked reason, evidence, decision)** | Patient file → «البروفيل D01–D07 — دعم القرار» (also from any assessment screen) |
| **Reports & history (legacy + unified)** | Patient file → «التقارير والتاريخ السريري»; assessment screen → same card |
| **12-stage clinical fiche** | Open an assessment (patient file → سجل التقييمات، or sidebar التقييمات) → card «الاستمارة السريرية — 12 مرحلة» |
| Legacy profile comparison / severity / dysarthria classification | Assessment screen → «مقارنة الأنماط السريرية» / «تقييم الشدة» / card «تصنيف عسر النطق (دعم القرار)» |
| Legacy findings module | Assessment screen → card «ملخص العلامات السريرية» |
| Legacy report preview + finalize flow | Assessment screen → «معاينة التقرير» |
| Questionnaire, voice recording, results/DSP | Assessment screen cards (DSP requires a real uploaded recording — none provided) |

Route-coverage verification: all 8 primary-nav targets resolve to
registered routes; 25 route paths are registered in `App.tsx`; every SPA
route returned HTTP 200 on the running staging server.

## 4. Feature-by-feature testing checklist

Suggested session (≈30 min), as the ORTHOPHONIST account unless noted:

**A. Reference catalogue (read-only)**
- [ ] `/reference`: see 65 signs in 6 subsystem groups (RESP/PHO/REZ/ART/PRO/NEU), Arabic names shown as «بانتظار المصدر» where the source document hasn't provided them (all 65, honest pending state)
- [ ] D01–D06 have correspondences; **D07 shows "no direct correspondences (derived)"** — nothing invented
- [ ] All 70 correspondences labeled «بانتظار الاعتماد»; justification column shows «بانتظار المصدر» (70/70 — the clinical sources are pending, and that is displayed, not hidden)

**B. Unified registry (evidence layer)**
- [ ] Patient أمين → registry: summary shows 1 confirmed evidence (RESP001, seeded)
- [ ] Expand RESP001: the immutable timeline shows `STATUS_OBSERVED → CONFIRMED → STATUS_OBSERVED → VALIDATION_CLEARED → CONFIRMED` (seeded demo of supersession: a re-observation at the SAME status cleared the old confirmation — exactly the registry invariant)
- [ ] Document a new sign (e.g. PHO006 → موجود, source text) → timeline appears; confirm it → status chip becomes «موجود ✓ مؤكدة»
- [ ] As ASSISTANT: same page is readable, «توثيق» still visible but every write returns 403 (verified)
- [ ] Note: «غير مُقيَّم» is displayed verbatim — never conflated with «غائب»

**C. 12-stage fiche**
- [ ] Open أمين's assessment **#2** (created for fiche testing) → fiche card
- [ ] Stage 1 already completed (seeded); stage navigation chips show 1 ✓; draft/resume works per stage
- [ ] Fill stage 2 fields (original bilingual wording; PDF-only items show the pending notice — pages 10–15 lists, stage-11 images, AMR notation are never invented)
- [ ] Try «إنهاء الاستمارة» with stages incomplete → blocked with the explicit missing-stage list (409, verified: `missing: 2,…,12`)
- [ ] (Optional) complete all 12 then terminate → TERMINEE; reopen flips the same row; note: reopen is blocked once a FINALIZED report exists (verified on assessment #1)
- [ ] Enter an unknown stage via API → 400 (verified with stage 13)

**D. Profiling D01–D07**
- [ ] Patient أمين → profiling: one seeded result — **BLOCKED with its exact reason** («Aucune correspondance cliniquement activée…»), evidence = 1 (RESP001 confirmed-PRESENT with its exact event ids + source), proposals = 0
- [ ] The seeded result already carries a REFUSED decision; a second decision attempt returns 409 (verified) — the UI explains the decision is final
- [ ] Run profiling again → another immutable snapshot (evidence count updates with your registry work)
- [ ] Correspondence status panel: per type counts, 0 «مفعّلة سريرياً» — nothing can be activated by the UI (no activation endpoint exists by design)
- [ ] Proposal ≠ diagnosis banner is always visible

**E. Reports & history**
- [ ] Patient أمين → reports: history shows **UNIFIED DRAFT v2** and **LEGACY FINALIZED v1** with honest kind labels
- [ ] Open the LEGACY report: legacy sections rendered verbatim (snapshotVersion 1) with the «never reinterpreted as D01–D07» notice
- [ ] Open the UNIFIED report: provenance (engine version `nabra-profiling-2.2-D`, profiling result reference), confirmed-evidence references, proposal block distinct from the recorded decision, legacy annex «ANNEXE SYSTÈME HISTORIQUE» with the 4 seeded legacy signs
- [ ] Finalize the unified draft yourself (conclusion + confirmation checkbox) — it freezes forever (then fiche reopen on that assessment becomes blocked — real contract behavior)
- [ ] Create another unified draft on assessment #2 if desired

**F. Legacy system (untouched)**
- [ ] Assessment #1: legacy findings module (4 signs + 1 observation seeded), profile comparison, severity, dysarthria classification (42-sign engine nabra-classification-1.0.0) — all operational
- [ ] Legacy report preview shows the finalized legacy report

**G. RBAC spot-checks (verified via API)**
- [ ] ASSISTANT: registry observe → 403; fiche write → 403; profiling run → 403; unified draft → 403
- [ ] ORTHOPHONIST cannot modify the OWNER-created assessment (404 — no existence leak)
- [ ] Unauthenticated API access → 401

## 5. Feature status report

**Implemented & verified working (tested in staging, real behavior):**
auth/session (4 roles, HttpOnly cookie), patients + assignments, assessments,
**unified registry** (observe/confirm/supersession/timeline, RBAC, audit),
**reference catalogue API + UI** (65/7/70 with pending labels),
**12-stage fiche** (lazy create, drafts, completion, honest terminate gate,
unknown-stage rejection, reopen-block-by-finalized-report),
**profiling engine** (server-side evidence, structured BLOCKED state with
reason, immutable snapshots, single final decision, D07 derived-only),
**reports** (unified immutable snapshots with provenance + proposal/decision
separation, legacy verbatim, history endpoint), legacy clinical modules
(findings, comparison, severity, classification engine, legacy reports),
dashboards/navigation, audit log.

**Implemented backend, exposed for testing via API + the screens above; no
activation path exists anywhere (by design):** correspondence clinical
activation (D-3) — the profiling BLOCKED state is therefore the expected,
honest result in staging.

**Blocked / pending owner-clinical decisions (working code, gated):** D-2
historical import assistant (not implemented — no auto-migration), D-12
write guard machine, D-17/D-18 sign-offs (safe deterministic defaults
active), D-8 final role matrix (conservative ORTHOPHONIST-only active), CV-08/09
engine rules (NOT applied — no scores/thresholds anywhere).

**Not implemented / not applicable (stated plainly):** parent portal & role
(no such role), real DSP measurements (require an actual uploaded
recording + Praat worker; the UI reports honest unavailability),
correspondence activation UI (must not exist before clinical validation),
production cutover (flag stays fail-closed outside staging).

**Production protection (verified):** staging runs its own DB
(`nabra_staging`) and its own flag value; the code default remains OFF;
production records untouched; legacy fully operational; no historical data
migrated; nothing deleted.

## 6. Deployment configuration (exact, reproducible)

```bash
# Database (isolated staging)
createdb nabra_staging   # via local pg instance on 127.0.0.1:54331
for f in $(ls backend/prisma/migrations | grep -v migration_lock.toml | sort); do
  psql "$STAGING_URL" -v ON_ERROR_STOP=1 -f "backend/prisma/migrations/$f/migration.sql"
done
cd backend && npx nest build
DATABASE_URL="$STAGING_URL" node dist/clinical/reference/seed-main.js   # 65/7/70

# Backend (staging) — the ONLY place the unified flag is enabled
DATABASE_URL="$STAGING_URL" UNIFIED_CLINICAL_WORKFLOW_ENABLED=true \
NODE_ENV=development PORT=3000 SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")" \
node dist/main.js

# Frontend (staging) — API mode against the real backend
cd .. && VITE_USE_API=true npm run dev   # port 5173, /api proxied to :3000
```

Production remains: no flag (fail-closed), CORS_ORIGIN required, secure
cookies — per `docs/deployment.md`. No production change or deployment was
made; enabling the flag here authorizes **testing**, not clinical use.

---

*Verification method: every behavior claimed above was exercised against
the running staging stack (real HTTP calls and responses — logins, RBAC
403/401s, fiche gates, profiling BLOCKED reason, decision 409, report
snapshots, history kinds) — not from page renders alone. Test suites: web
23 files / 228 tests, backend 39 files / 404 passed / 3 skipped, all
green.*
