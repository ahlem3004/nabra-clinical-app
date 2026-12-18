# NABRA — Phase 2.2 Implementation Progress & Decision Ledger

Persistent tracker for the master implementation program (Phases 2.2-B…G),
maintained per the owner's §15 reporting requirement. Updated after each phase.

## Decision ledger (classes: [C] owner-approved · [D] technical proposal · [P] clinical validation pending)

### [C] Owner-approved decisions
- ONE unified clinical-sign system: 65 signs / D01–D07 replace the legacy 42-sign + six-subtype workflow after safe retirement; no parallel active clinical workflows.
- Historical data: never deleted, never automatically converted/reinterpreted; finalized reports unchanged; legacy rendered as legacy.
- Never invent clinical content (definitions, Arabic names, thresholds, justifications, approvals, equivalences).
- Missing source information stays explicitly pending.
- Fiche↔assessment: every fiche belongs to exactly one assessment (`assessmentId NOT NULL`, one fiche per assessment) — owner-directed architectural correction (formal approval of D-1 wording still pending).
- Evidence rules stated for the profiling engine (master brief §8): only confirmed PRESENT observations contribute; a newer status-bearing observation supersedes prior confirmation even at equal status value; a confirmation identifies the exact observation it confirms.
- AMR/SMR stays examination context (no clinical interpretation without an explicitly approved rule).
- Phase gating: work sequentially; stop at unresolved owner decisions; never activate unvalidated mappings.

### [D] Technical proposals implemented or pending
- D-1 fiche dependence: implemented as `FicheEvaluation.assessmentId NOT NULL` + unique-per-assessment (pending formal owner sign-off of wording).
- D-2 historical import assistant: NOT implemented (pending).
- D-5 global definitions + clinic-scoped activation: implemented (2.2-A).
- D-7 legacy API disposition (read-only then remove): pending.
- D-8 clinical acts restricted to ORTHOPHONISTE: conservative default applied (confirmations/decisions = ORTHOPHONISTE only); final role matrix pending.
- D-9 two-layer registry (immutable event log + projection): implemented (2.2-B).
- D-12 three-state write guard / rollback machine: NOT implemented (pending).
- D-13 sources-on-event + read-time union: implemented (2.2-B).
- D-14 fiche creation timing: lazy-on-first-access chosen (conservative default; pending).
- D-14 fiche creation timing: **implemented** — lazy-on-first-access within the assessment lifecycle (conservative default chosen at 2.2-C build time; explicit sign-off still pending).
- D-15 withdrawn (superseded by observation-scoped coverage).
- D-16 evidence = sources of the current confirmed observation only: implemented as stated in master brief §8 (evidence tracing); explicit sign-off still pending.
- D-17 duplicate-confirmation policy: NOT implemented — multiple confirmations of the same observation are stored as distinct immutable events; effectiveness = newest confirmation covering the current status-bearing observation (mechanically deterministic). Same-actor idempotency convenience deferred pending D-17.
- D-18 ConfirmationLifecycle metadata separation: NOT implemented — effective-confirmation state is derived from the immutable event log at read time (single source of truth); metadata-cache optimization deferred pending D-18.

### Phase 2.2-C ledger additions (12-stage fiche)
- Fiche content: transplanted VERBATIM from the verified clinical source document (Cahier des charges V2.0; content-only import of the historical V2 reference commit) — original Arabic/French wording untouched; nothing invented; 12 stages; stage keys are kebab-case French (1 informations-patient … 12 intelligibilite); AMR/SMR live INSIDE stage 9 'ddk' as examination context only.
- Pending-source items (PDF-only lists p10–p15, stage-11 images, AMR [ra-ra-ra] notation) stay explicitly marked pending — never fabricated; 'non évalué' never equals 'absent'.
- One fiche per assessment (assessmentId NOT NULL + unique + composite (assessmentId, clinicId)); NO standalone fiche creation endpoint; fiche lifecycle strictly inside the assessment workflow; RESTRICT on clinical history.
- Lifecycle: sanitized per-stage drafts (original item ids only, 64 KiB cap, nothing defaulted), explicit per-stage completion, termination requires ALL 12 stages explicitly completed (no inference), reopen flips the SAME row (audited + counted) and is blocked once a report is finalized (2.2-E contract).
- Item-id uniqueness: 157 unique ids / 158 references — 'monotonie' legitimately reused across stages 3+8 (answers stored per-stage row); documented, not a defect.
- Fiche answers are NOT auto-propagated into the registry (item→sign mapping needs clinical validation; FICHE_STAGE origin reserved for 2.2-D evidence rules pending approval).
- Frontend: UnifiedFicheScreen (Arabic RTL default; FR/EN interface chrome via ficheMessages.ts; original bilingual item wording per locale), launch card in ClinicalWorkspaceScreen, honest 404 'unavailable' state when the unified flag is off — never a simulated fiche.

### Phase 2.2-D ledger additions (profiling engine)
- Engine = PURE decision support: no scores, no thresholds, no severity, no minimum-evidence/category-diversity rules (CV-08/09 NOT applied — pending clinical validation).
- Evidence = ONLY confirmed-PRESENT current observations; each entry traceable to the EXACT observation event (id + sources + documentation date) and the EXACT CONFIRMED event covering it; sources read from the observed event (confirmation rows carry none by design); unconfirmed / superseded / non-PRESENT signs never contribute; new observations never inherit confirmation (re-observation at equal status auto-clears via VALIDATION_CLEARED — proven in e2e).
- Proposals = transparent matched/missing sign lists per type; only clinic-activated correspondences (ClinicalTypeCorrespondenceActivation status=VALIDATED + activatedAt) are considered; with no activation → structured BLOCKED result (never a guessed proposal).
- D07 derived-only: zero correspondences in reference data (asserted in e2e); engine refuses direct D07 proposals; no derivation rule approved or invented.
- Decision = orthophoniste's separate single FINAL clinical act: one decision per result (409 on second attempt); VALIDATED/MODIFIED require retained type code (D01–D07 validated); REFUSED allows comment; decision NEVER edits the immutable proposal snapshot; proposal ≠ diagnosis (requiresClinicalReview=true always).
- Engine inputs collected SERVER-SIDE (registry evidence + clinic activations) — the run endpoint takes no body; the client can never inject or fabricate evidence.
- Immutable snapshot: ProfilingResult stores engineVersion ('nabra-profiling-2.2-D'), evidenceSnapshot, activatedTypesSnapshot, proposals, blockedReason; written once, never updated; PROFILING_PROPOSED / PROFILING_DECIDED audit rows in-tx; clinic isolation + patient assignment on every operation; writes ORTHOPHONIST-only.
- D-16 evidence semantics implemented as stated in master brief §8 (exact-observation confirmation coverage); explicit sign-off still pending.

### [P] Clinical validation dependencies (blocked operations)
- Chaimaa's client source document: Arabic sign names, definitions, type descriptions, per-mapping justifications, PDF-only fiche items (p10–p15), stage-11 images/sequences.
- D-3 clinical approval of the 70 correspondences (all PENDING_CLINICAL_VALIDATION).
- D-4 structural sign-offs (no normal-signs; AMR→context semantics).
- CV-08/09 engine-rule alignment (minimum support / category diversity constants NOT applied).
- D-6 retirement sign-off procedure; D-16/D-17/D-18 sign-offs.

### Phase 2.2-E ledger additions (reports & history)
- Historical preservation: existing ClinicalReport rows keep snapshotVersion=1 and their legacy snapshots are returned VERBATIM — legacy 42-sign classification vocabulary is NEVER reinterpreted as D01–D07, by any code path.
- Unified reports (snapshotVersion=2, additive migration): immutable snapshot of assessment + unified registry + profiling state at generation time; provenance block (author membership, generation date, engine version, profiling result reference, immutability note); confirmed evidence carries EXACT observation+confirmation event references and sources.
- Proposed vs approved: the snapshot stores the engine's PROPOSAL (labeled decision support, requiresClinicalReview=true) SEPARATELY from the orthophoniste's DECISION (labeled clinician-approved) — never merged; UI renders them in distinct, labeled blocks.
- No silent change: snapshots are frozen at creation (e2e: registry writes + a NEW profiling run + a decision AFTER generation leave the stored snapshot byte-identical).
- Legacy-structure data of an assessment is preserved verbatim under a clearly labeled 'ANNEXE SYSTÈME HISTORIQUE' with the explicit non-reinterpretation note; no annex is fabricated when no legacy data exists.
- Finalization reuses the shared contract (clinician conclusion required, frozen forever); a finalized unified report blocks fiche reopen (shared table contract, verified in e2e with ConflictException).
- History endpoint: full per-patient history (legacy + unified), newest first, honest kind labels, clinic isolation + patient assignment; draft creation ORTHOPHONIST-only; REPORT_DRAFT_CREATE audit carries snapshotVersion.
- Frontend: UnifiedReportsScreen (/patients/:id/reports) — history with honest badges, unified snapshot rendering (provenance, registry, evidence count, proposal vs decision, annex notice), finalization gate (conclusion + explicit confirmation checkbox); legacy screen flows untouched; honest 404 'unavailable' state when the flag is off.

### Phase 2.2-F ledger additions (legacy retirement)
- **Retirement NOT executed** — 3 of 8 prerequisite gates unmet: clinical validation (D-3 + Chaimaa sources), owner decisions (D-2/D-12/D-17/D-18/D-8/cutover), and clinical-use authorization (flag fail-closed OFF). All are explicit owner/clinical decisions; none chosen for the owner.
- Deliverable produced FIRST as required: docs/legacy-retirement-report.md — complete legacy inventory (backend routes/services/tables, frontend screens/routes, shared components), migration mapping from the 2.1 matrix (21 EXACT/7 PARTIAL/14 ABSENT; 9 category shifts; 39/65 no legacy equivalent; NEU001 excluded), historical-preservation guarantees, DRAFT retirement procedure (9 reversible gated steps, none executed), and the exact blocker list.
- No legacy route, screen, service, or table disabled/deleted/weakened; historical clinical data untouched and readable (2.2-E e2e-verified); no auto-conversion performed (D-2 import remains unimplemented pending decision).

### Phase 2.2-G ledger additions (final hardening)
- Verified, not rewritten: auth/session (fail-fast validated env, HttpOnly+Secure cookies, SameSite policy, proxy-trust hardening, global ValidationPipe whitelist+forbidNonWhitelisted), RBAC (ORTHOPHONIST-only clinical acts with conservative D-8 default), clinic isolation + patient assignment on every unified read/write, audit-in-transaction everywhere, immutable history/snapshots (RESTRICT FKs + append-only log), no demo/auth-bypass in API mode, no sensitive logging (only non-secret startup hints).
- Concrete fixes applied (minimal, no behavior change): removed an unused constant in unified-reports.service.ts and an unused import in registry.service.ts (lint 11→7 pre-existing warnings, 0 errors; remaining warnings are in untouched legacy files and intentionally left to avoid untested changes).
- docs/deployment.md delivered: env matrix, offline migration loop (psql fallback for the documented Prisma CLI TLS blocker), offline client-generate recipe, backup rules (never delete clinical history), clinical-safety deployment gates (fail-closed flag; enabling ≠ validation), logging posture, verified test batteries.
- Final regression on the hardened tree: backend unit 39 files / 404 passed / 3 skipped; web 22 files / 221 passed; web typecheck + web build + nest build + tsc clean; e2e suites all green earlier on fresh DBs (registry 9/9, flag 5, fiche 7/7, profiling 8/8, reports 7/7).

## §16 — Final deliverable (master implementation summary)

Branch state at completion (all local commits, NOT pushed — push/merge require separate authorization):

| Phase | Commit | Outcome |
|---|---|---|
| 2.2-A Reference data | `8c41731` | 65 signs / 7 types / 70 correspondences, all PENDING_CLINICAL_VALIDATION |
| 2.2-B Registry | `171db77` | Immutable event log + reducer projection, flag-gated routes, D-17/D-18 safely deferred |
| 2.2-C Fiche | `5125749` | ONE assessment-scoped 12-stage fiche, verbatim source content, honest gates, pending items never invented |
| 2.2-D Profiling | `47adc24` | Pure decision-support engine; server-side evidence collection; blocked without clinical activation; single FINAL decision; D07 derived-only |
| 2.2-E Reports | `2753f10` | snapshotVersion 1 (legacy, verbatim) / 2 (unified, immutable, provenance); proposal ≠ decision; no silent change |
| 2.2-F Retirement | `3a0d330` | NOT executed (3/8 gates unmet by design); dependency/migration report + blockers delivered |
| 2.2-G Hardening | (this commit) | Verified security/config posture; minimal fixes; deployment guide; full regression green |

Standing owner/clinical dependencies (unchanged, all documented in the ledger): D-3 correspondence validation + Chaimaa's client-source content, D-2 import assistant, D-12 write guard, D-17/D-18 sign-offs, D-8 role matrix, and the cutover/clinical-use authorization.

### Phase 2.3 ledger additions (owner-testing environment — no clinical authorization)
- Authorized scope honored: dedicated ISOLATED staging (DB `nabra_staging`, separate from any production data); unified flag enabled ONLY in staging (`UNIFIED_CLINICAL_WORKFLOW_ENABLED=true` in the staging process env) — the code default remains fail-closed; enabling authorizes testing, NOT clinical use; no production change or deployment.
- Interfaces made visible WITHOUT bypassing safety: new read-only reference catalogue controller (GET signs/types/correspondences — 65/7/70 with true pending status; still NO activation endpoint anywhere); new UI screens: ClinicalSignsRegistryScreen (observe/confirm/timeline, statuses verbatim, 'non évalué' ≠ 'absent'), ProfilingScreen (run → immutable snapshot; BLOCKED state shown with exact reason; proposal ≠ diagnosis; single FINAL decision UI), ReferenceCatalogueScreen (pending labels everywhere); launch cards on patient + assessment screens; sidebar entry «المرجع السريري»; routes verified (25 registered paths; all nav targets covered; every SPA route HTTP 200).
- Synthetic test data via REAL APIs only: owner registered via register-owner; ADMIN/ORTHOPHONIST/ASSISTANT accounts inserted with argon2 hashes (logins verified 200); 3 synthetic patients; assignments; assessments; legacy historical seed via legacy APIs (4 signs + observation + FINALIZED legacy report snapshotVersion=1); registry demo: observe→confirm→re-observe(equal status)→VALIDATION_CLEARED→re-confirm; profiling run → structured BLOCKED (reason recorded) + REFUSED decision (+ 409 on second); unified report draft v2 with legacy annex + provenance.
- Honest roles mapping: system has OWNER/ADMIN/ORTHOPHONIST/ASSISTANT — ASSISTANT = secretary-equivalent (all clinical writes 403, verified); PARENT not applicable (no role/portal — stated, not faked).
- Verification battery executed (real HTTP, not page renders): 4 logins 200; reference counts exact (65 pending signs, 70 correspondences 0 activated, 70 missing justifications, D07 derived-only); RBAC (assistant 403s; ortho cannot edit owner's assessment → 404; unauthenticated → 401); fiche (lazy create, draft save/complete, terminate gate with explicit missing list, stage-13 → 400); profiling (blocked reason, evidence=1, decision 409); reports (unified v2 snapshot provenance + annex + proposal/decision separation; legacy verbatim read; history kinds LEGACY/UNIFIED); suites green (web 23/228, backend 39 files/404P/3S).
- Deliverable: docs/phase-2.3-owner-testing.md (URL, accounts, navigation guide, testing checklist, feature status report, exact deployment config).

## Progress

| Phase | Status | Commits | Notes |
|---|---|---|---|
| 2.2-A Reference data layer | DONE | `8c41731` | 65/7/70 seeded, all pending; additive migration; 9+9 tests |
| Pre-B verification (§2, §3) | DONE | — | baseline verified; test-count discrepancy reconciled (V2-tree files); migration parity: 39 models / 349 checks / 0 real mismatches; Prisma CLI migrate = documented deployment blocker |
| 2.2-B Unified workflow (registry) | DONE | `171db77` | registry log+projection, flag-gated, e2e 9/9 + dual-mode 5; D-17/D-18 deferred |
| 2.2-C 12-stage fiche | DONE | `5125749` | verbatim content, assessment-scoped, honest gates; e2e 7/7; web 221/221 |
| 2.2-D Profiling engine | DONE | (this commit) | pure decision-support; blocked w/o activation; evidence-traceable; e2e 8/8; unit 404P/3S |
| 2.2-E Reports & history | DONE | (this commit) | snapshotVersion 1/2 preserved+unified; proposal≠decision; e2e 7/7; unit 404P/3S; web 221/221 |
| 2.2-F Legacy retirement | DONE (blocked as designed) | (this commit) | retirement NOT executed (3/8 gates unmet); dependency/migration report delivered; blockers documented |
| 2.2-G Hardening | DONE | (this commit) | posture verified, minimal fixes, deployment guide, full regression green |
| 2.3 Owner-testing staging | DONE | (this commit) | isolated staging live; all implemented interfaces visible; synthetic accounts+data; verified battery; docs delivered |
