# NABRA Praat analysis service (M1)

Stateless **Praat/Parselmouth acoustic-measurement sidecar** for the NABRA
clinical platform. The NestJS API (sole owner of all data) sends an authorized
WAV recording; this service returns Praat-based measurements as JSON. It has
**no database, no audio storage, no patient data, no state** — audio bytes
exist only in request memory and are never written to disk or logged.

> Clinical-safety contract: measurements are **decision support only, never a
> diagnosis**. Undefined measurements are reported as explicitly **unavailable**
> with an explanatory note — values are never fabricated, defaulted, or imputed.

## Layout

| File | Purpose |
|---|---|
| `analysis.py` | Pure Parselmouth/Praat extraction (no HTTP code, no state) |
| `schemas.py` | Strict pydantic request/response models (extra fields forbidden) |
| `app.py` | FastAPI surface: `/health`, `POST /v1/analyze`, auth, size/media guards |
| `tests/` | Synthetic ground-truth tests + API error-handling tests (pytest) |
| `Dockerfile` | python:3.12-slim, non-root, memory-only, internal-network service |
| `LICENSE-NOTICE.md` | GPL licensing compliance information (Parselmouth/Praat) |

## Run (local development)

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
export PRAAT_ANALYSIS_TOKEN=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8001
```

Run tests:

```bash
.venv/bin/python -m pytest
```

## API

### `GET /health` (no auth; orchestration probes)
```json
{"status": "ok", "service": "praat-analysis", "ready": true,
 "engine": {"parselmouth": "0.4.7", "praat": "6.1.38", "algorithmId": "praat-voice-1.0.0"},
 "python": "3.12.x"}
```

### `POST /v1/analyze`
- **Auth**: `Authorization: Bearer $PRAAT_ANALYSIS_TOKEN` (constant-time compare).
  If the token is not configured the endpoint refuses with **503** (fail closed).
- **Body**: multipart, `audio` = 16-bit PCM WAV (the NestJS upload contract;
  multichannel is mean-downmixed exactly like the NestJS parser).
- **Optional form field** `params` (JSON): `pitch_floor_hz` (default 75),
  `pitch_ceiling_hz` (500), `point_process_ceiling_hz` (600),
  `intensity_minimum_pitch_hz` (100), `formant_ceiling_hz` (5500;
  NestJS computes 5000/5500 from patient sex — **no patient data reaches this
  service**), `contour_sample_hz` (100), `contour_max_points` (800).
  Unknown fields are rejected (fail closed).
- **Guards**: 25 MiB body cap (`PRAAT_ANALYSIS_MAX_BYTES`), media-type allowlist,
  strict WAV validation (PCM16 only; truncated data rejected).
- **Response**: per-measurement blocks; every metric is
  `{available: bool, value: number|null, note: string|null}`.

Measurement blocks: `duration`, `f0` (mean/min/max/std/voicedFraction),
`pitchContour` (even grid, unvoiced = null, strength per point), `intensity`
(mean/min/max, uncalibrated dB), `jitter` (local %, local-absolute µs),
`shimmer` (local %, local dB, apq3/apq5/apq11/dda %), `hnr` (mean dB),
`timing` (pulseCount, meanPeriodMs, stdevPeriodMs), `formants` (F1–F4 medians
at pulse times + contours), plus `notes[]` (uncalibrated-dB disclaimer,
low-confidence flags, every omission reason) and `engine` provenance.

## Methods (Voice-Report conventions)

| Block | Praat method | Defaults |
|---|---|---|
| F0 | `Sound: To Pitch (filtered ac)` → Get mean/min/max/std | floor 75 Hz, ceiling 500 Hz |
| Contour | `Pitch: Get value at time` on an even grid | 100 Hz sampling, ≤800 points |
| Intensity | `Sound: To Intensity` → Get mean (energy) / min / max (parabolic) | min pitch 100 Hz |
| Jitter | `Sound: To PointProcess (periodic, cc)` → Get jitter (local), (local, absolute) | 0.0001–0.02 s, ×1.3 |
| Shimmer | `Sound & PointProcess: Get shimmer (local, local_dB, apq3, apq5, apq11, dda)` | ×1.6 amplitude factor |
| HNR | `Sound: To Harmonicity (cc)` → Get mean | 0.01 s step, silence 0.1 |
| Formants | `Sound: To Formant (burg)` → Get value at time (Hertz, Linear) | 5 formants, 0.025 s window, pre-emphasis 50 Hz, ceiling 5500 Hz |
| Timing | PointProcess Get number of points / mean period / stdev period | same period window |

Known limitations are stored verbatim in `notes[]` per result: uncalibrated dB
(no microphone calibration chain), tracker-based contours (not ground truth),
LPC degradation on aperiodic/aphonic voices, ceiling presets materially affecting
formant values, jitter/shimmer requiring ≥3 consecutive qualifying periods.

## Environment

| Variable | Meaning | Default |
|---|---|---|
| `PRAAT_ANALYSIS_TOKEN` | Service token (required for /v1/analyze; unset ⇒ 503) | — |
| `PRAAT_ANALYSIS_MAX_BYTES` | Request body cap in bytes | `26214400` (25 MiB) |

## Deployment (M4 scope — not enabled yet)

Internal-network sidecar only: compose service without published ports; the
NestJS worker calls it over the internal network. **M1 does not touch NestJS,
compose, the frontend, or any existing DSP code, and production integration
remains disabled.**
