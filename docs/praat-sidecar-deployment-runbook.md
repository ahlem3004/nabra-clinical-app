# Praat-analysis sidecar — deployment runbook (M4)

**Status: RUNBOOK ONLY. Nothing was deployed, enabled, or migrated to produce
this document. Production activation of the Praat integration remains BLOCKED
pending M5 (scientific/clinical validation + deployment review). The feature
ships DISABLED everywhere and must stay disabled until M5 sign-off.**

Scope: wiring `services/praat-analysis` (M1) into the Docker Compose
architecture (M4) for the NestJS backend (M2 client). No Prisma schema change,
no migration, no consent/auth/storage change, no new public endpoint.

---

## 1. What runs where (design) — per-mode connectivity matrix

```
┌── compose network "nabra-internal" (bridge) ────────────────┐
│  nabra-postgres        (127.0.0.1:5432 published — unchanged)│
│  nabra-praat-analysis  (NO published port — internal only;   │
│                         opt-in via --profile praat)          │
└──────────────────────────────────────────────────────────────┘
        ▲                              ▲
        │ 5432                         │ http://praat-analysis:8000 (in-network ONLY)
┌── backend (NestJS) ─────────────────────────────┐
│  PRAAT_ANALYSIS_ENABLED=false   (default; off)  │
└──────────────────────────────────────────────────┘
```

The sidecar **publishes no port** in the committed base compose — the HTTP
port is bound NOWHERE (not to the host, not to a public interface), and every
`/v1/analyze` call additionally requires the shared bearer token. The sidecar
is opt-in: the default stack starts postgres only (compose `praat` profile).

**Exact connectivity configuration per supported backend mode:**

| Backend mode | Sidecar connectivity | `PRAAT_ANALYSIS_URL` | Notes |
|---|---|---|---|
| **Backend as a container on `nabra-internal`** (the target production shape; requires a backend Dockerfile — none exists yet, do not silently change the current architecture) | Docker-network-only. Service DNS `http://praat-analysis:8000` resolves because both containers share the network. | `http://praat-analysis:8000` | This is the ONLY mode with private Docker-network-only connectivity — **containerized backend deployment is required for it**. |
| **Backend as a host process (current documented shape)** | **A host process CANNOT resolve the Docker service DNS name `praat-analysis`** — no claim is made otherwise. Without extra configuration the host backend cannot reach the sidecar at all, and the Praat feature (disabled by default) must stay off. | — | See the local-dev option below; it is LOCAL-ONLY and never committed. |
| **Host backend + local-only loopback override (development only)** | The override publishes the sidecar on the host **loopback interface only**: `127.0.0.1:8001:8000` (never `0.0.0.0`, never a LAN/public address; the token still gates every call). | `http://127.0.0.1:8001` | The override file is named `docker-compose.praat-loopback.yml`, **gitignored (see `.gitignore`) and never committed**. Create it locally only, and only for development. |

Local-only override file contents (create manually, never commit):

```yaml
# docker-compose.praat-loopback.yml — LOCAL DEVELOPMENT ONLY, gitignored.
# Loopback-only publication of the sidecar for a HOST-process backend.
# Never use 0.0.0.0; never use this in production (use a containerized backend).
services:
  praat-analysis:
    ports:
      - "127.0.0.1:8001:8000"
```

```bash
# development with a host backend:
export PRAAT_ANALYSIS_TOKEN=<generated-token>
docker compose --profile praat -f docker-compose.yml -f docker-compose.praat-loopback.yml up -d praat-analysis
# backend env (host process): PRAAT_ANALYSIS_URL=http://127.0.0.1:8001
```

The sidecar is stateless (no volumes): audio exists only inside request
memory. It has no database credentials, no storage credentials, and learns
nothing about patients (even the formant ceiling preset is computed by the
backend from patient sex before the call).

## 2. Environment variables (backend — fail closed)

| Variable | Rule | Default |
|---|---|---|
| `PRAAT_ANALYSIS_ENABLED` | exact literal `true` to enable; anything else = OFF | **unset (OFF)** |
| `PRAAT_ANALYSIS_URL` | required iff enabled; internal base URL, http(s) | — |
| `PRAAT_ANALYSIS_TOKEN` | required iff enabled; **≥ 32 chars**; a set-but-short value refuses boot even when disabled | — |
| `PRAAT_ANALYSIS_TIMEOUT_MS` | 1000–60000 | `15000` |

Incomplete enabling configuration **refuses backend boot** (all problems listed
at once).

**Compose startup behavior (M4.1):** the sidecar is opt-in via the `praat`
compose profile and reads `PRAAT_ANALYSIS_TOKEN: ${PRAAT_ANALYSIS_TOKEN:-}` —
the default-empty interpolation form can NEVER block startup. With no token
configured the base stack (`docker compose up -d`) starts postgres only; even
an opted-in sidecar with an empty token starts but is **fail-closed**: it
answers `/health` and refuses EVERY `/v1/analyze` call with
`503 service_unconfigured` (missing/empty token never permits analysis).
Enabling real analysis therefore requires BOTH: a ≥32-char token in the
backend env (validated at boot) and the same token in the sidecar env.

Secrets live in the deployment secret store / gitignored `.env` — **never in
committed files, never in logs, never in URLs**.

## 3. Token generation and configuration

```bash
# on the deployment host (never on a shared machine, never commit the value):
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# → put the SAME value in BOTH the sidecar container env (PRAAT_ANALYSIS_TOKEN)
#   and the backend env (PRAAT_ANALYSIS_TOKEN), then start/restart both.
```

## 4. Start and verify the sidecar

```bash
cd backend
export PRAAT_ANALYSIS_TOKEN=<generated-token>
# The sidecar is opt-in (compose profile "praat") — the base stack is unaffected:
docker compose config                       # default stack: postgres only, no sidecar
docker compose --profile praat up -d praat-analysis
docker compose --profile praat ps praat-analysis   # State: Up (healthy)
docker inspect --format '{{json .State.Health.Status}}' nabra-praat-analysis   # "healthy"
```

The compose healthcheck calls the sidecar's `GET /health` (no auth, no audio):
it reports `{"status":"ok","service":"praat-analysis","ready":true,
"engine":{"parselmouth":"0.4.7","praat":"6.x.x","algorithmId":"praat-voice-1.0.0"},"python":"3.12.x"}`.
Version strings are persisted into every result (`metadata.praat.versions`) for
scientific reproducibility. These are the only fields surfaced — no request
content is ever logged by the sidecar or the backend client.

## 5. Verify backend ↔ sidecar connectivity

```bash
# from INSIDE the backend's network position (URL depends on the mode in §1:
# http://praat-analysis:8000 for a containerized backend on nabra-internal,
# http://127.0.0.1:8001 for the host-process dev loopback override):
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $PRAAT_ANALYSIS_TOKEN" \
  -F "audio=@/dev/null;filename=probe.wav;type=audio/wav" \
  http://praat-analysis:8000/v1/analyze
# 422 (empty_audio)  ⇒ connectivity + auth OK (the endpoint answered)
# 403                ⇒ token mismatch between backend and sidecar envs
# connection refused ⇒ wrong network/URL (sidecar not reachable from here)
```

End-to-end proof: the backend integration is covered by
`backend/test/voice-praat.e2e-spec.ts` (real NestJS client ↔ real HTTP server
on loopback, 10 scenarios) — run it before trusting a deployment wiring change.

## 6. Enable / disable

Enable (ONLY after M5 approval + deployment review):

```bash
# backend env:
PRAAT_ANALYSIS_ENABLED=true
PRAAT_ANALYSIS_URL=http://praat-analysis:8000
PRAAT_ANALYSIS_TOKEN=<same token as the sidecar>
# restart the backend; verify one recording's dsp-results carries
# "praat": {"status": "OK", ...} with praat_* measurements.
```

**Disable immediately (no restart ordering concerns):** set
`PRAAT_ANALYSIS_ENABLED=false` (or remove it) and restart the backend. The
sidecar container may keep running unused (healthcheck only) — the backend
makes no calls, adds no `praat` metadata, and results are identical to the
pre-Praat pipeline (verified by e2e scenario 1). For a full stop:
`docker compose --profile praat stop praat-analysis`. If the sidecar token is
ever removed/emptied while the container runs, it stays fail-closed (every
analyze call refused with 503) — it can never serve unauthenticated analysis.

## 7. Security precautions

- Sidecar: internal network only, non-root container user, no volumes, no
  disk writes, no audio logging; bearer-token auth enforced on every analyze
  call (constant-time compare); 25 MiB request cap; strict 16-bit-PCM WAV
  validation; no automatic retries from the backend (one attempt, then an
  honest UNAVAILABLE record).
- Backend: the client logs only error CODES (`auth`/`timeout`/`unavailable`/
  `invalid_response`/`request_rejected`) — never audio bytes, tokens, or URLs
  with credentials. Results record `reason` codes, not payloads.
- Isolation: sidecar processing sits inside the consent-gated,
  clinic-isolated DSP job pipeline; cross-clinic access to recordings or
  results (Praat or otherwise) is refused by the same guards (e2e scenario 6).

## 8. Rollback

1. Set `PRAAT_ANALYSIS_ENABLED=false` on the backend, restart it.
2. Optionally `docker compose stop praat-analysis` (stateless — safe to stop).
3. No data cleanup is required: existing results keep their `metadata.praat`
   provenance and `praat_*` measurement rows, which simply stop growing. No
   migration, no schema change, no data rewrite.
4. To remove the sidecar entirely: `docker compose --profile praat rm -f praat-analysis`
   (it holds no state) and drop its env vars.

## 9. Activation gate (do not skip)

Production activation requires, in order:
1. **M5 scientific/clinical validation** (synthetic ground truth, Praat-GUI
   agreement, clinician double-entry protocol) — not started.
2. Deployment review of this runbook by the platform owner.
3. Explicit approval to set `PRAAT_ANALYSIS_ENABLED=true` in the target
   environment.

Until then the feature must remain OFF everywhere (default).
