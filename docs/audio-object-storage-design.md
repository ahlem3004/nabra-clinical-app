# Phase 4 — Private Audio Object Storage: Architecture Proposal (design only)

Status: **DIRECTION APPROVED FOR DESIGN ONLY.** Nothing provisioned, no credentials, no buckets, no schema change, no upload path enabled. This document is the implementation proposal awaiting explicit approval. **Revision note:** §9/§12.4 retention language revised per review — the 7-year figure is a proposal pending legal review, multi-copy deletion behavior is specified, and the authorization matrix and provider consequences are documented. Design-only status unchanged.

## 1. Current state (inspected)

- `AudioRecording` rows are consent-gated metadata (`POST /assessments/:id/recordings/upload-url` requires an ACTIVE `AUDIO_RECORDING` consent for an assigned patient) with `storageKey` planned as `nabra/<clinicId>/<assessmentId>/<uuid>.webm`.
- **No audio binary is stored today**: the service returns `uploadUrl: null` with the explicit note "Object storage is not provisioned. No audio binary is stored by this build." DSP models (`DspJob`/`DspResult`/`DspMeasurement`) exist and the health/controller surfaces are complete. Privacy exposure of recordings is currently zero.

## 2. Storage options considered

| Option | Fit | Notes |
|---|---|---|
| **S3-compatible object storage (AWS S3 / Cloudflare R2 / MinIO self-hosted)** | **Recommended** | Presigned PUT/GET are native; private-by-default; SSE-S3/at-rest encryption; lifecycle rules for retention; R2/MinIO remove egress cost / external dependency respectively. Adapter pattern keeps the provider swappable. |
| Database BLOB (Postgres bytea/large object) | Rejected | Audio (tens of MB) in Postgres bloats backups, slows restores, competes with clinical query load. |
| Server filesystem | Rejected | Not multi-instance-safe, no presigned URLs, backup/restore complexity, container-host coupling. |

## 3. Bucket / container configuration (when provisioned)

- **Private only** — no public ACLs, no static website hosting, no anonymous verbs; bucket policy denies non-TLS (`aws:SecureTransport = false` deny) and non-HTTPS presigns.
- Server-side encryption at rest (SSE-S3 or provider-equivalent); TLS 1.2+ in transit (enforced by the deny policy + HTTPS-only app).
- Versioning **off** (recordings are immutable once confirmed; deletion is a lifecycle/consent action, not version churn) — avoids orphaned versions retaining patient audio.
- Separate bucket per environment (dev/staging/prod); never shared.

## 4. Clinic-scoped object keys

`nabra/<clinicId>/<assessmentId>/<recordingUuid>.webm` (as already modeled). Clinic id in the key makes cross-clinic key confusion visible and enables per-clinic lifecycle/export tooling. Keys are **never** exposed to clients — clients only ever receive short-lived presigned URLs; the API maps recording id → key server-side after authorization.

## 5. Upload & download authorization (all server-enforced)

- **Upload URL:** existing consent + assignment checks remain the gate; `POST upload-url` also validates mime/size/duration (below) BEFORE presigning; records the `storageKey` and returns a presigned **PUT** restricted to that exact key, a fixed content-type, and a maximum `Content-Length` (presigned condition headers), valid **10 minutes**.
- **Confirm:** `POST recordings/:id/confirm` verifies the object exists (HEAD via server credentials) and that reported size matches the presigned cap before flipping state; a mismatched/missing object fails the confirm and keeps the recording row quarantined for cleanup.
- **Download/playback:** `GET recordings/:id/play-url` (new, gated identically: active assignment + consent + clinic context) returns a presigned **GET** valid **5 minutes**, response-content-type forced; no key listing ever exposed.
- **Delete:** clinician-initiated delete keeps the existing consent-gated flow; storage deletion is server-side with credentials, audited, and the DB row transitions first (status tombstone) so a failed object deletion is retried, never silently dropped.

## 6. Validation (upload-time, presign conditions, and confirm re-check)

- **MIME:** allow-list `audio/webm`, `audio/ogg`, `audio/wav` only (matches the recording pipeline).
- **Size:** hard cap 25 MB (configurable via env-validated setting), enforced by presigned `Content-Length` condition AND re-checked at confirm.
- **Duration:** client-reported durationMs capped at 10 minutes and cross-checked post-upload during DSP-job creation; a mismatch quarantines the object.
- **Magic bytes:** the DSP ingest step validates the container header (WebM/EBML, OggS, RIFF) before processing; failures quarantine. (Full antivirus scanning is listed under open decisions — see §12.)

## 7. Encryption

- In transit: TLS only (bucket policy + HTTPS app + presigned HTTPS URLs).
- At rest: provider SSE (SSE-S3/KMS-equivalent). Optional client-side encryption is an open decision (§12) — it would complicate server-side DSP ingestion.

## 8. Consent enforcement

Unchanged and strictly pre-existing: no upload URL without an ACTIVE `AUDIO_RECORDING` consent for the assigned patient (already implemented and e2e-tested). Consent **withdrawal** triggers: revoke future upload/download presigns (the API check), delete the object + row per the retention policy, and audit the deletion. Playback URLs are never cached client-side beyond their 5-minute life.

## 9. Retention & deletion — REVISED (design-only; retention values are PROPOSALS, not approved policy)

**Status of the "7 years" figure:** seven years is a **proposal to be confirmed, not an approved policy**. No retention duration in this document is a commitment. The actual window must be derived per deployment from (a) the applicable Algerian legal framework for medical-record and personal-data retention (to be confirmed by legal review — this document does not assert any specific legal duration as fact), (b) contractual commitments with each clinic, (c) the clinic's own clinical-record policy, and (d) the scope of the consent under which the recording was made. Implementation exposes the window as env-validated configuration (`AUDIO_RETENTION_DAYS` style) with **no default enabled until legal review signs off**; a deployment that cannot state its window keeps recordings only while consent is active and must not enable auto-deletion.

**Deletion behavior across every copy of the audio** (a deletion is only complete when all of these are handled — stated honestly, this is *eventual*, not instantaneous):

| Copy | Deletion mechanism | Timing caveat |
|---|---|---|
| Primary object | Server-credential `DELETE` by the nightly sweeper (existing `@nestjs/schedule` infrastructure), audited with the recording id (never key contents) | Immediate, with retry for transient provider failures (the `deletedAt` tombstone row is the retry marker — a failed object deletion is retried, never silently dropped) |
| Replicas / noncurrent versions | Provider lifecycle rules must cover noncurrent/replicated copies; versioning stays **off** (§3) specifically to avoid orphaned versions retaining patient audio | Deletion propagates within the provider's own replication/lifecycle timing |
| Lifecycle-policy copies | The bucket lifecycle rule is a *safety net* for sweeper failures, not the primary mechanism — the sweeper remains authoritative and audited | Lifecycle evaluation is periodic (daily granularity) |
| Backups / snapshots | Object-storage backups and database backups are excluded from the sweep by nature: an audio object inside a provider backup or replicated snapshot survives until that backup's own retention expires | **Residual exposure stated explicitly:** a deleted recording can reappear if a pre-deletion backup is restored. Mitigations (design-level): short backup retention for the audio bucket, documented restore procedure that re-runs the sweeper immediately after any restore, and keeping the `deletedAt` tombstones in the DB so a restored orphan is identifiable and re-deletable. |

**Consent withdrawal × legal retention × tombstones** — the three interact in this order of authority:
1. Consent withdrawal (or retention expiry) sets the existing tombstone (`status='DELETED'`, `deletedAt=NOW()`, audio.service.ts:138) and schedules object deletion — this is the normal path: the AUDIO is permanently removed; the metadata row stays as the no-deletion-discipline audit trail (the sensitive content is the audio, not the row).
2. **A legal retention obligation overrides deletion**: if a deployment is under a documented legal hold (investigation, litigation, statutory record-keeping), the sweeper **defers** the object deletion for that recording, records the deferral + reason on the tombstone row, and access remains restricted (object stays encrypted-at-rest, no new play-URLs — the consent check already fails). Deferral entries are audited. When the hold expires, the tombstone is re-processed and deletion completes.
3. Tombstones are the single source of truth for deletion intent: a tombstoned recording with no legal hold MUST end with the object gone; the sweeper's idempotent re-run guarantees convergence even after provider errors or restores (see backups above).

**Authorization matrix — who may access, retrieve, and delete audio:**

| Action | Authorized | Enforcement |
|---|---|---|
| Upload (presign) | Assigned clinician with ACTIVE `AUDIO_RECORDING` consent for the patient | Existing consent + assignment checks (pre-existing, e2e-tested) |
| Retrieve / play (presign) | Same gate as upload; playback URLs live ≤5 minutes and are never cached client-side | Pre-existing + §5 |
| Delete (clinician-initiated) | Clinic-scoped clinical roles via the existing delete flow; row tombstones first, object deletion server-side | Existing audio delete path |
| Bulk/retention deletion (sweeper) | The system sweeper ONLY, with server credentials; every deletion audited with recording id | Scheduled job; no human CLI in production |
| Legal-hold deferral / release | Clinic OWNER role decision, audited | New sweeper config + audit entries (implementation detail at build time) |
| Platform administrators | **No direct object access.** All reads/writes go through server credentials and the audited API path; provider console access is break-glass only and logged provider-side | Bucket policy + ops procedure |

**Operational consequences of the provider choice (no provisioning performed; choice is reversible until credentials exist):**
- **Cloudflare R2 (recommended):** S3-compatible API ⇒ one adapter for all three options; zero egress fees matters for playback-heavy clinical review; lifecycle rules supported; no KMS-equivalent granularity beyond provider defaults; operational burden = manage one provider relationship.
- **AWS S3:** richest lifecycle/versioning/replication/KMS tooling and enterprise compliance certifications; cost = egress per playback (a real line item for repeated clinical review) + more configuration surface; strongest ecosystem for legal-hold tooling.
- **MinIO (self-hosted, air-gapped):** full data control and zero egress; **you own everything** — durability, replication, backup/restore, patching, capacity planning, and the honesty that a misconfigured self-hosted cluster is a bigger clinical-data risk than a managed provider; best fit where data must never leave the premises.
- The `AudioStoragePort` adapter pattern makes the operational choice independent of code; switching later = one new adapter + credentials, no schema or flow changes.

## 10. Access logging & audit

- Presign issuance (`UPLOAD_URL_REQUESTED`, `PLAY_URL_REQUESTED`), confirm, and delete are audited (existing AuditService patterns, clinic-scoped, no keys' patient-identifying content beyond the existing id fields).
- Provider-side access logs (S3 server access logging / R2 logs) retained 90 days, stored in a separate log bucket, and never mixed with application logs.

## 11. Cost & operational complexity

- Volume estimate (to confirm with product): modest — clinical voice samples are small; 25 MB cap × clinic throughput ⇒ storage costs are negligible at single-clinic scale (single-digit $/month on S3/R2; near-zero self-hosted MinIO but +ops burden).
- Ops: one new secret-pair (access key), one env-validated config block (`S3_ENDPOINT?/BUCKET/REGION/KEY_ID` — stored only in secret management), one adapter module, lifecycle rule. Complexity is deliberately confined to one port (`AudioStoragePort`) mirroring the P2g MailerPort pattern — the no-storage stub remains the default until credentials exist.

## 12. Open decisions — RESOLVED (recommendations; implementation still requires approval)

1. **Storage provider: Cloudflare R2 (S3-compatible API) recommended**, AWS S3 as the enterprise alternative, self-hosted MinIO as the air-gapped fallback. Rationale: S3-compatible API means the `AudioStoragePort` adapter is one implementation for all three; R2 eliminates egress fees for playback-heavy clinical review; the choice changes ONLY credentials/cost — code, keys, and validation are identical. Final pick is an operational decision that can be made at provisioning time without code changes.
2. **End-to-end encryption: NOT recommended for this phase.** Trade-off documented: client-side encryption would force decryption server-side anyway for DSP ingestion (the DSP pipeline needs the plaintext audio), so E2E would only protect playback-in-transit — which TLS + presigned HTTPS URLs already cover — while complicating key management (per-clinic keys, recovery, consent-withdrawal deletion of keys). Provider SSE (AES-256 at rest) + TLS 1.2+ in transit + private-only buckets is the approved-equivalent baseline. Revisit only if a deployment demands zero-plaintext-at-provider.
3. **Malware scanning: container/magic-byte validation + size/duration caps now; external AV later.** The recording pipeline's own format constraints (WebM/Ogg/Wav, ≤25 MB, ≤10 min) plus header validation at DSP ingest block the realistic vectors for voice-note uploads; a full AV pipeline (ICAP/ClamAV lambda) is a separate external service with its own approval, data-flow, and latency implications — proposed as a hardening follow-up, not a launch blocker. Quarantine state (below) contains anything suspicious.
4. **Retention/deletion: retention window is a PROPOSAL pending legal review (not an approved policy); consent withdrawal = delete object + tombstone row (not silent hard-delete of metadata).** No default duration is approved; the window is env-validated configuration derived per deployment from legal, contractual, and clinical-record requirements (§9). Deletion is executed by the nightly cleanup job with server credentials, audited with recording id, and covers primary objects, replicas/lifecycle copies, and the documented backup-residual procedure; the metadata row is kept with the existing `deletedAt` tombstone for audit integrity (consistent with the codebase's no-deletion discipline for records), while the AUDIO ITSELF is permanently removed — that satisfies privacy (the sensitive content is the audio, not the metadata row). A documented legal hold defers deletion (audited) until it expires.

## 13. Database schema impact — VERIFIED ZERO (claim validated against the actual models)

Re-verified against `schema.prisma`: the confirm/quarantine/tombstone lifecycle is already fully expressible with existing columns — **no schema change is required for the approved design**:
- `AudioRecording.status AudioStatus @default(UPLOADING)` (schema.prisma:650, enum at :111): confirm = `UPLOADING → AVAILABLE` after the server-side HEAD check; quarantine = row deliberately **stays** `UPLOADING` + is flagged through the DSP quality status (`DspResult.qualityStatus`) — no new column needed; `@@index([clinicId, status])` (:662) already supports the cleanup/monitoring queries.
- `deletedAt DateTime?` (:651): the tombstone-on-delete pattern is ALREADY IMPLEMENTED in `audio.service.ts` (`SET "status" = 'DELETED', "deletedAt" = NOW()` at :138) — retention enforcement reuses it.
- `DspJob.status` / `DspResult.qualityStatus` / `DspMeasurement` (:671-706) cover job-state and measurement bookkeeping without changes.
- **Separate schema changes identified: NONE for this design.** If a future product decision adds AV-scan results or per-object encryption metadata, those would be new additive-column proposals at that time — explicitly out of scope here.

## 14. Implementation plan (only after explicit approval)

1. `AudioStoragePort` + provider adapter (credentials from secret management only) + no-op stub preserved as default.
2. Validation layer (mime/size/duration/magic bytes) + presign issue/confirm/play/delete flows wired to the existing consent gates.
3. Env-validated config block; health check gains an optional storage probe (non-fatal when unconfigured).
4. Tests: unit (validation, key construction, adapter contract) + isolated-PostgreSQL e2e with the stub adapter (authorization, consent gating, confirm mismatch quarantine, audit pairing) + synthetic non-sensitive fixture audio only. No real audio, no live provider, no bucket creation.
