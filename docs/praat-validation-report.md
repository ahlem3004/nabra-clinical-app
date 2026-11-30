# Praat Integration — Scientific & Clinical Validation Report (M5)

- **Date:** 2026-11-30 (sandbox validation run; deploy-host items explicitly pending)
- **Engine under validation:** Parselmouth 0.4.7 binding Praat 6.1.38 (`algorithmId: praat-voice-1.0.0`)
- **Code path exercised:** `services/praat-analysis/analysis.py::analyze_wav_bytes` — the *same* function the FastAPI sidecar exposes to the NestJS backend
- **Evidence file (machine-readable, strict JSON):** [`docs/praat-validation-evidence.json`](./praat-validation-evidence.json) (M5.1 revision; original M5.0 preserved at [`docs/praat-validation-evidence-m5.0.json`](./praat-validation-evidence-m5.0.json))
- **Runner (validation tooling only, not production code):** `services/praat-analysis/validation/validate_metrics.py`
- **Verdict in one line (M5.1 revision):** 64 automated checks under the unified accounting — **56 PASS, 8 FAIL, 0 CHECK-MANUAL**, every FAIL attributed with the fixture verified first (§4.5, §6.2); **no production-implementation defect found**; **clinical validation with human recordings: PENDING** (no consented data — explicitly not claimed).

---

## M5.1 revision note (validation integrity corrections, 2026-11-30)

Two integrity issues found in review were corrected **inside the validation artifacts only** (no production file touched; git working-tree scope verified):

1. **Shimmer fixture clipping (substantive).** The M5.0 shimmer fixtures used base pulse amplitude 1.0 with positive perturbations up to +15 %; `wav_bytes()` clips to [-1, 1], so the encoded WAVs did not preserve the declared amplitude modulation (positive peaks 1.05/1.10/1.15 were flattened). **The M5.0 shimmer measurements were therefore contaminated and their §4.5 interpretation has been withdrawn and replaced.** Fixtures now use base amplitude 0.5 (max peak 0.575), with three explicit verification checks per fixture (no clipping, encoded-peak fidelity ≤ 1 LSB, modulation preservation ≤ 0.5 %), and expected shimmer values are derived from the **actual encoded signal** (decoded PCM16 → per-pulse peaks → Praat definitions) rather than the pre-encoding construction. Before/after: §4.5. The corrected battery shows the M5.0 clipping was the dominant error at ±5 % (now measured 10.0007 % vs 9.997 % encoded-derived — essentially exact), partially at ±10 %, and minor at ±15 % — where a genuine tracker/construct underestimate (−27.5 %) remains, now attributable with a verified fixture.
2. **Verdict accounting (counting).** The M5.0 summary counted only nested dicts containing a `verdict` field, missing 8 row-level verdict strings (3 HNR rows whose `verdict()` result was merged into the row, contour, jitter-steady, silence, noise, interface). One collector now defines accounting for runner summary, evidence JSON (`verdictAccounting`), this report, and regression tests: `services/praat-analysis/validation/verdicts.py` + `tests/test_validation_verdicts.py` (5 tests; suite 51 → 56). **M5.0 evidence recounted retroactively under the unified definition: 52 checks — 44 PASS, 8 FAIL, 0 CHECK-MANUAL (the same 8 FAIL locations).** M5.1 battery: **64 checks — 56 PASS, 8 FAIL, 0 CHECK-MANUAL** (12 new fixture-verification checks); all totals derived from the evidence, none hardcoded.

Reproducibility: the full battery was re-run through the production `analyze_wav_bytes` path (same seed 20261130); **all 9 non-shimmer sections reproduced byte-identically to M5.0** (verified by JSON equality) — only the shimmer section and the accounting/revision metadata changed. Original M5.0 evidence preserved verbatim: [`docs/praat-validation-evidence-m5.0.json`](./praat-validation-evidence-m5.0.json) (SHA-256 `51ef510c…` identical to the committed M5.0 artifact).

---

## 1. Scope, restrictions, and what this report is not

M5 is evidence-gathering, not feature development. Honored constraints:

- No algorithm or parameter changes to production code during validation. Validation artifacts only: the runner (`validation/validate_metrics.py`), the unified accounting module + regression tests (M5.1: `validation/verdicts.py`, `tests/test_validation_verdicts.py`), and this report + evidence JSON (M5.1 revision; M5.0 preserved alongside). Git working-tree scope confirms no production file was modified by M5/M5.1.
- No production enablement, no consent/auth/storage/Prisma changes, no commit/push (awaiting explicit approval).
- No human recordings were used (none ethically sourced/consented were available). **Every result below comes from deterministic synthetic signals with properties known by construction.** That validates the pipeline and tracker against mathematical truth; it does **not** establish clinical validity on real voices, and this report makes no such claim.
- Passing unit tests (M1) ≠ scientific validity — that gap is what this battery addresses.

## 2. Implementation audit (summary)

Audited before testing (M5 step 1):

| Component | Finding |
|---|---|
| `services/praat-analysis/analysis.py` (413 lines) | Formant bands table; `MIN_FORMANT_READINGS = 5` gate on formant statistics; `AnalysisInputError('invalid_audio', …)` for undecodable input; digital-silence fast path (max \|sample\| < 1e-6 → every section UNAVAILABLE with note, no Praat calls); honest-unavailable `_metric` wrapper (missing/NaN Praat values → `available: false` + note, never zero) |
| `services/praat-analysis/schemas.py` (176 lines) | Snake_case wire format, `extra='forbid'` (camelCase → 422), bounded contour endpoints |
| `backend/src/audio/praat/praat-metrics.ts` (241 lines) | 25 `praat_*` codes; UNAVAILABLE carries reason + note; display status derivation |
| `backend/src/audio/dsp-worker.service.ts` quality gate | `MIN_SAMPLE_RATE = 16000`, `VOICING_THRESHOLD = 0.35`, `SILENCE_RMS = 0.005` (≈ −46 dBFS), `CLIP_LEVEL = 0.99`; quality FAILED ⇒ Praat SKIPPED (sidecar never called); sidecar failure ⇒ job COMPLETED with limitation note, DSP rows untouched |

Exact Praat invocations audited in `analysis.py` (fixed during M1, unchanged in M5): pitch statistics/contour via `To Pitch (filtered ac)` with floor 75 Hz / ceiling 500 Hz (sex-adjustable formant ceiling 5000/5500 Hz per `formantCeilingHz`); perturbation via `To PointProcess (periodic, cc)` 75–600 Hz; jitter `Get jitter (local|local, absolute|rap|ppq5|ddp)` with (0, 0, 0.0001 s, 0.02 s, 1.3); shimmer variants with max-amplitude factor 1.6; `To Harmonicity (cc)` (0.01 s, 75 Hz, 0.1, 1.0); `To Formant (burg)` (0.01 s, 5, ceiling, 0.025 s, 50).

## 3. Methodology

### 3.1 Signal provenance

Every signal is generated by explicit formulas in `validation/validate_metrics.py` (NumPy; seeded `default_rng(20261130)` where stochasticity is needed). No external data, no recordings. Signals are PCM16-encoded in-memory and fed through `analyze_wav_bytes` — no sidecar bypass. Constructions:

- **Pure tones:** `A·sin(2πf t)`, f ∈ {100, 150, 220, 300} Hz, 2 s, A = 0.5.
- **Click trains (jitter/shimmer/timing):** sharp half-sine² pulses (1 ms, 150 Hz nominal period). Alternating perturbations use **index-parity** signs (`±k` on even/odd pulse index), not time-parity — see §6.2 for why the first run's time-parity fixtures were invalid and corrected. Expected jitter(local) for ±k period alternation = 2k·100 % (pp). Shimmer fixtures (M5.1): base amplitude 0.5 with alternating peaks 0.5·(1±k) — explicitly verified against clipping and PCM16 quantization (§4.5); expected shimmer values are derived from the **actual encoded signal** (decoded per-pulse peaks fed through Praat's local/APQ3 definitions), not from the pre-encoding construction. `dda ≡ 3 × APQ3` (Praat definition, checked as internal consistency).
- **Vowel-like formants:** parallel source-filter synthesis — 150/120/100 Hz impulse trains through 2-pole resonators (r = exp(−π·BW/Fsr)) with speech-like gain weighting; three constructed formant sets.
- **HNR:** 150 Hz sine + Gaussian white noise scaled to exact constructed SNR ∈ {10, 20, 30} dB.
- **Contour:** 150 Hz 1 s + 300 ms digital silence + 200 Hz 1 s.
- **Honesty probes:** digital silence; aperiodic Gaussian white noise.

### 3.2 Tolerances (pre-declared in the runner, before measurement)

| Family | Tolerance |
|---|---|
| F0 (pure tone) | max(2 Hz, 1 %); std ≤ 2 Hz |
| Contour segments | ≤ 3 Hz per point; ≥ 80 % of grid points inside constructed silence must be unvoiced-null |
| Intensity | relative Δ within ±0.3 dB of 20·log₁₀(ratio); absolute dB **not** validated (uncalibrated) |
| Jitter | ±25 % relative to construct (boundary effects expected and reported) |
| Shimmer local | ±25 % relative to the expectation **derived from the actual encoded signal** (M5.1); APQ3 ±40 %; dda identity ±0.01 pp; fixture-verification gates: no clipping, ≤ 1 LSB peak fidelity, ≤ 0.5 % modulation loss |
| HNR | ±3 dB of constructed SNR |
| Formants | medians within 10 % of constructed resonance |
| Timing | pulse count within ±2; mean period within 1 % |

## 4. Results — actual measured values

Engine: Parselmouth 0.4.7 / Praat 6.1.38. Full per-check data in the evidence JSON; the tables below reproduce the decisive numbers.

**Verdict accounting (M5.1 unified definition — nested check dicts + row-level verdict strings, statuses PASS/FAIL/CHECK-MANUAL, collector `validation/verdicts.py`): total 64 — PASS 56, FAIL 8, CHECK-MANUAL 0.** All totals are derived from the evidence JSON (`verdictAccounting`), never hardcoded. Exact locations of every non-PASS result:

1. `jitter[0] (…±1 %…)/localCheck` — small-perturbation construct at the sample-grid quantization limit (§4.4)
2. `jitter[2] (…±5 %…)/localCheck` and `jitter[2] …/absoluteCheck` — deep-perturbation tracker collapse (§4.4)
3. `shimmer[2] (…±15 %…)/localCheck` — deep-perturbation underestimate, fixture verified first (§4.5)
4. `formants[0]/f1HzCheck`, `formants[1]/f2HzCheck`, `formants[2]/f1HzCheck`, `formants[2]/f3HzCheck` — construct/tracker limits on sparse-support poles (§4.7)

### 4.1 F0 statistics — VALIDATED (4/4 signals, all checks PASS)

| Construct | Expected | Mean error | Min/Max error | Std |
|---|---|---|---|---|
| 100 Hz | 100 | +0.0120 Hz | +0.0120 Hz | 0.0 |
| 150 Hz | 150 | +0.0014 Hz | +0.0014 Hz | 0.0 |
| 220 Hz | 220 | −0.0004 Hz | −0.0004 Hz | 0.0 |
| 300 Hz | 300 | +0.0005 Hz | +0.0005 Hz | 0.0 |

Sub-0.02 Hz errors on pure tones; std exactly 0 (tracker stability on stationary input).

### 4.2 Pitch contour — VALIDATED (PASS)

150 Hz (1 s) + 300 ms silence + 200 Hz (1 s): 97 voiced points per tonal segment, max per-point error 0.001 Hz (seg 1) / 0.002 Hz (seg 2). Inside the constructed silence (grid points at 1010–1290 ms): **100 % null coverage** — Praat marks unvoiced frames as undefined and the sidecar surfaces them as `f0Hz: null` (never zero, never interpolated). 32 nulls total: 29 in the gap + 3 at recording edges (window-edge behavior; documented, not an error).

### 4.3 Intensity — VALIDATED for relative deltas; absolute dB UNCALIBRATED (2/2 PASS)

| Construct | Expected Δ | Measured Δ | Error |
|---|---|---|---|
| amplitude ×2 | +6.0206 dB | +6.0208 dB | +0.0002 dB |
| amplitude ×0.5 | −6.0206 dB (magnitude compared) | −6.0208 dB | 0.0002 dB |

Absolute mean-dB for unit-scaled PCM is a Praat-internal reference (base reading recorded in evidence), **not** a calibrated SPL. The implementation presents it as-is; the UI must never label it SPL/dB HL. Only ratio-based claims are validated.

### 4.4 Jitter — LIMITED (2 PASS / 2 FAIL on construct boundary; floor characterized)

| Construct (index-parity) | Expected local | Measured local | Error | Expected abs | Measured abs | Verdict |
|---|---|---|---|---|---|---|
| ±1 % period | 2.0 % | 1.2239 % | −0.776 pp | 133.33 µs | 115.81 µs (−17.5 µs) | local FAIL / abs PASS |
| ±2 % period | 4.0 % | 3.3523 % | −0.648 pp | 266.67 µs | 254.16 µs (−12.5 µs) | PASS |
| ±5 % period | 10.0 % | 0.175 % | −9.825 pp | 666.67 µs | 23.33 µs (−643.3 µs) | FAIL |
| no perturbation | 0 % | 0.6265 % | — | — | — | PASS (floor) |

Reading: the cross-correlation tracker is **monotonic and directionally correct in the physiologically common band** (±1–2 %; local-absolute within ~7–13 % of construct) but (a) carries a construction-dependent quantization floor (~0.6 % for this pulse geometry at 16 kHz; the M1 unit fixture measures 0.0161 % with a cleaner geometry — both are fixture-specific floors, not claims about real voices), and (b) **collapses near ±5 % alternating perturbation**, where Praat's periodicity window re-selects peaks and underestimates badly. Pathological-voice jitter values (> 5 %) must therefore be treated as **unreliable lower bounds**, and no clinical thresholding may be built on them.

M5.1 attribution note (numbers unchanged — this section reproduced byte-identically; the interpretation is refined): the pulse-start grid of a 16 kHz PCM16 signal is integer samples, so the construct's own positions are quantized to ±0.5 sample ≈ ±0.47 % of the 6.67 ms period. That **fixture-side encoding limit** accounts for the measured ~0.6 % floor on the unperturbed train and is a plausible contributor at ±1 % (where the construct itself is only ±1 % per pulse). The residual at ±1 % is therefore not attributable to the tracker alone; the ±5 % collapse (measured 0.175 % against a 10 % construct) cannot be a grid artifact and remains tracker-side.

### 4.5 Shimmer — LIMITED (M5.1: fixture verified, then measured)

> **M5.0 results in this subsection were contaminated by fixture clipping and are withdrawn.** The M5.0 fixtures modulated pulse amplitudes around base 1.0 (positive peaks up to 1.15) and `wav_bytes()` clipped to [-1, 1], so the encoded WAVs flattened the loud pulses. The corrected fixture (base amplitude 0.5) is explicitly verified before any tracker comparison is interpreted.

**Fixture verification (all three constructs PASS — evidence `shimmer[i].noClipCheck / encodingFidelityCheck / modulationPreservationCheck`):**

| Check | ±5 % | ±10 % | ±15 % |
|---|---|---|---|
| No clipping (max \|sample\|, headroom to clip) | 0.525, 5.6 dB | 0.550, 5.19 dB | 0.575, 4.81 dB |
| Encoded peak fidelity vs intended (max deviation, PCM16 LSB) | 0.675 LSB | 0.850 LSB | 0.975 LSB |
| Modulation preservation (encoded-derived local vs declared 2k·100) | 9.997 % vs 10 % (err 0.030 %) | 19.9917 % vs 20 % (err 0.041 %) | 29.9964 % vs 30 % (err 0.012 %) |

**Measured vs the expectation derived from the actual encoded signal (Praat local = mean\|ΔA\|/meanA, APQ3 = mean\|A − 3-point smooth\|/meanA, computed on the decoded per-pulse peaks):**

| Construct | Encoded-derived expected | M5.1 measured | Error | M5.0 measured (clipped fixture, withdrawn) |
|---|---|---|---|---|
| ±5 % | 9.997 % | **10.0007 %** | +0.0037 pp (**essentially exact**) | 8.8559 % |
| ±10 % | 19.9917 % | **18.2923 %** | −1.699 pp (−8.5 % rel, PASS) | 16.675 % |
| ±15 % | 29.9964 % | **21.7351 %** | −8.261 pp (−27.5 % rel, **FAIL**) | 18.8841 % |

APQ3 follows the same pattern (derived 6.665/13.328/19.998 vs measured 6.667/12.222/14.585; within the ±40 % APQ3 tolerance in all rows, FAIL-free). Internal consistency: `dda ≡ 3 × APQ3` holds **exactly** on the measured series in all rows, and `dda` also matches 3 × encoded-derived APQ3 within tolerance.

Interpretation, in order of confidence:

1. The M5.0 shimmer discrepancies were **dominated by the fixture-clipping artifact** — with the verified fixture, the ±5 % construct is measured essentially exactly (error +0.004 pp). No "tracker limitation" may be inferred from the M5.0 numbers.
2. With the fixture now proven correct (≤ 1 LSB peak fidelity, modulation preserved to ≤ 0.04 %), the **residual underestimation that grows with perturbation depth** (−8.5 % at ±10 %, −27.5 % at ±15 %) is a genuine tracker/construct interaction: at deep amplitude modulation, Praat's amplitude/periodicity extraction systematically compresses the measured modulation. Local shimmer values at high pathology must be treated as **unreliable lower bounds**.
3. These are synthetic-construct results; they do not by themselves establish accuracy on real voiced speech (no consented recordings — §9).

### 4.6 HNR — VALIDATED (3/3 PASS)

| Constructed SNR | Measured HNR | Error |
|---|---|---|
| 10 dB | 10.390 dB | +0.390 dB |
| 20 dB | 20.095 dB | +0.095 dB |
| 30 dB | 30.058 dB | +0.058 dB |

Well inside the ±3 dB tolerance. Caveat found by the honesty probe: on aperiodic white noise Praat's `Harmonicity (cc)` returns a **defined, near-zero** value (−5.91 dB measured) rather than undefined — while F0/jitter/shimmer correctly go UNAVAILABLE on the same input. HNR is therefore displayed only alongside voicing context (the backend gate already suppresses the whole Praat block when DSP quality fails; the residual risk is voiced-flag noise, covered by the display recommendation in §7).

### 4.7 Formants F1–F3 — LIMITED (5/9 within 10 %; 4 FAILs documented)

| Construct | Expected | Measured median | Error | Verdict |
|---|---|---|---|---|
| Set A, F0 = 120: F1 | 400 Hz | 440.82 Hz | +10.2 % | FAIL |
| Set A: F2 | 2000 Hz | 2064.84 Hz | +3.2 % | PASS |
| Set A: F3 | 2900 Hz | 3172.48 Hz | +9.4 % | PASS |
| Set B, F0 = 150: F1 | 700 Hz | 712.31 Hz | +1.8 % | PASS |
| Set B: F2 | 1200 Hz | 1328.98 Hz | +10.7 % | FAIL |
| Set B: F3 | 2600 Hz | 2759.94 Hz | +6.2 % | PASS |
| Set C, F0 = 100: F1 | 300 Hz | 352.20 Hz | +17.4 % | FAIL |
| Set C: F2 | 2300 Hz | 2346.97 Hz | +2.0 % | PASS |
| Set C: F3 | 3000 Hz | 3344.85 Hz | +11.5 % | FAIL |

Attribution (honest): the constructs are **parallel resonator sums with approximate gains, not true vocal-tract transfer functions**, so pole frequencies of the sum are not exactly the designed resonator frequencies — part of each error is construct bias, part is Burg estimation on a synthetic spectrum. The direction and magnitude of the failures (10–17 %, worst on low F1 with sparse harmonic support at F0 = 100) are documented as the practical reliability envelope rather than hidden behind a lenient pass. F4 has no constructed truth in these signals (3 resonances built) — its values are recorded in the evidence JSON but deliberately **not compared**. The `MIN_FORMANT_READINGS = 5` gate was not separately exercised at its boundary in this battery (all vowel signals exceed it); boundary behavior is covered by unit tests, not re-claimed here.

### 4.8 Timing / pulses — VALIDATED (2/2 PASS, edge behavior documented)

3 s click train, exact pulse count by construction: expected 435, measured 433 (error 2 ≤ tolerance; residual caused by first/last pulse window-edge margin — with a 0.1 s end margin the count lands within tolerance; without it the last pulse is clipped and the error was 3, which is why the margin is now standard fixture practice). Mean period: relative error 0.0007 % → rounds to 0.0 % at 4-decimal reporting.

### 4.9 Honesty probes — VALIDATED (2/2 PASS)

- **Digital silence (1 s):** every section UNAVAILABLE with note (fast path). PASS.
- **Aperiodic white noise (1 s):** F0, jitter, shimmer all UNAVAILABLE with notes — never zero. HNR available at −5.91 dB (real Praat behavior on noise — see §4.6 caveat). PASS with documented caveat.

### 4.10 Interface consistency — PASS (not an independent-engine check)

Same `Sound` object, two channels: Parselmouth pythonic API (`Sound.to_pitch` + `call(pitch, "Get mean", …)`) vs Praat script channel (`run(sound, 'To Pitch... 0 75 500' ⏎ 'Get mean... 0 0 Hertz')` executed in an isolated child process, value parsed from the Info-window output). Result: **150.001354 Hz on both channels — absolute difference 0.0 Hz.** This guards API-layer drift only; it is explicitly *not* a cross-engine comparison (§5).

## 5. Reference-comparison status: direct Praat cross-execution — PENDING (infeasible in this sandbox)

A central Praat manual-aligned validation step is comparing Parselmouth output against **standalone Praat** running the identical commands on identical audio. This was attempted and is **impossible in this sandbox**, with three independent blockers:

1. The prebuilt Linux release tarball for v6.1.38 is **blocked by egress policy** (download returns a 9-byte error body).
2. The v6.1.38 source tag downloaded via codeload (33,571,457 B, verified) is the **website repo layout** (`praat.github.io-6.1.38` with EEG/FFNet/LPC/… top level; no buildable `praat/` sources present).
3. Even with full sources, v6.1.38 has **no headless build target** and the sandbox lacks GTK3/GTK2 development libraries.

**Never fabricated:** no reference numbers are quoted anywhere in this report. Parselmouth executes Praat's actual C/C++ code in-process (pybind11), so the values in §4 *are* Praat-engine outputs; what is missing is the *cross-binary* confirmation.

**Procedure for the deploy host (documented so M5.1 or the reviewer can execute it):**

1. Obtain standalone Praat 6.1.38 (or any pinned ≥ 6.1.38; record exact version) — e.g. `apt install praat` or the release tarball from a host with normal egress.
2. Regenerate the battery signals: `../.venv-praat/bin/python services/praat-analysis/validation/validate_metrics.py` already writes every WAV-producing construction; extend the runner with `--dump-wavs DIR` (new tooling, still not production code) to persist the exact PCM16 files.
3. In Praat's script editor, run the audited command sequence (§2 parameters) on each WAV; copy the Info-window outputs.
4. Compare per metric against `docs/praat-validation-evidence.json`; tolerance for cross-binary equality is 1e-6 relative for statistics derived from identical Praat code paths (any larger deviation indicates a version or parameter mismatch, not engine noise).

Substitute performed here: §4.10 interface consistency (two API channels, one engine, 0.0 Hz difference).

## 6. Defects found

### 6.1 Production implementation

**None.** All 8 FAIL verdicts are attributable to construct/tracker interaction limits (jitter/shimmer underestimation at large perturbations; formant construct bias), not to implementation errors. The honesty probes confirm the implementation's unavailable-semantics work as designed. No corrective milestone is *required*; the reliability limits translate into display recommendations (§7), which the current UI already partially implements (limitations + non-diagnostic messaging) and should fully adopt.

### 6.2 Validation-runner corrections (provenance of the tool itself, for reproducibility)

The first battery run produced 8 different failures that were **runner bugs**, each fixed and re-run before any verdict was recorded:

1. **Time-parity perturbation fixtures were mathematically wrong** — alternating ±k applied by `round(t·f0)` parity scrambles once accumulated period jitter drifts pulse starts off the ideal grid (±5 % construct measured 0.17 % jitter, exposing the bug). Fixed with index-parity alternation.
2. Intensity ×0.5 check compared a −6.02 dB delta against +6.02 dB expectation (sign bug in the *check*, not the metric) → magnitude comparison.
3. Contour-gap window (510–790 ms) was a stale carryover from the M3 fixture layout; the constructed silence sits at 1000–1300 ms → window corrected (the implementation had been right all along: 29/30 gap grid points null).
4. Timing fixture lacked an end margin, clipping the last pulse → `tail_margin_s` added.
5. Praat's Info-window output is buffered in a way that defeats in-process `redirect_stdout` and fd-level `dup2` capture → script channel moved to an isolated subprocess.
6. Verdict dict keys collided with metric keys (`error`/`verdict` overwriting measured values) → unique `*Check` keys.
7. **(M5.1)** Shimmer fixtures clipped during PCM16 encoding (base amplitude 1.0 + positive perturbations) → safe base amplitude 0.5, `wav_bytes()` now **refuses to encode a clipping fixture** (loud failure instead of silent distortion), three explicit fixture-verification checks added per shimmer fixture, expectations re-derived from the decoded signal.
8. **(M5.1)** The summary counted only nested verdict dicts, missing 8 row-level verdict strings → one collector (`validation/verdicts.py`) now defines accounting for runner summary, evidence JSON, report, and 5 regression tests; totals embedded in the evidence as `verdictAccounting`.

None of these touched production code; they are listed because a validation tool whose own defects are hidden is worthless.

## 7. Per-metric reliability status and clinical-display recommendations

| Metric | Technical status (this battery) | Clinical display recommendation |
|---|---|---|
| F0 mean/min/max/std | **VALIDATED** (≤ 0.012 Hz on stationary constructs) | Suitable as primary display; show alongside voicing/silence context |
| Pitch contour | **VALIDATED** (≤ 0.002 Hz; unvoiced = null, 100 % gap coverage) | Suitable as chart; nulls must stay null (already implemented), never interpolate |
| Intensity (relative) | **VALIDATED** (Δ within 0.0003 dB) | Suitable for before/after comparisons |
| Intensity (absolute) | **UNCALIBRATED** by construction | Never label dB SPL/HL; present as session-relative only |
| Jitter (local / local-abs / rap / ppq5 / ddp) | **LIMITED** (correct monotonic range ±1–2 %; floor ~0.6 % fixture-dependent; collapses near ±5 %) | Display raw values with "limited reliability" note; **never** auto-classify pathology or threshold |
| Shimmer (local / apq3 / apq5 / apq11 / dda) | **LIMITED** (M5.1, verified fixture: exact at ±5 %, −8.5 % at ±10 %, −27.5 % underestimate at ±15 %; dda≡3×apq3 exact) | Same as jitter |
| HNR | **VALIDATED** (±0.4 dB of constructed SNR) but defined near zero on aperiodic input | Display only with voicing context; suppress or annotate when voicing is weak |
| Formants F1–F4 | **LIMITED** (5/9 constructs within 10 %; errors 10–17 % on sparse-support poles) | Show medians + bandwidths with "estimated" framing; rely on `MIN_FORMANT_READINGS` gate; do not present as ground truth |
| Pulses / mean period / timing | **VALIDATED** (count within ±2; period error 0.0007 %) | Suitable; keep unavailable semantics at edges |
| Unavailable semantics | **VALIDATED** (silence → all unavailable; noise → F0/jitter/shimmer unavailable; never zero) | Keep; is the load-bearing clinical-safety property |
| Cross-binary Praat equality | **PENDING** (deploy-host procedure in §5) | — |
| Clinical validity on real voices | **PENDING** (no consented recordings; explicitly not claimed) | — |

## 8. Clinical safety review

1. **Measurements are not diagnoses.** Nothing in the pipeline classifies, scores against pathology thresholds, or suggests dysarthria subtypes. The UI presents measurements with limitations and non-diagnostic messaging (M3, trilingual). This battery reinforces: jitter/shimmer/formant reliability limits mean any *future* thresholding feature would be scientifically unjustified without the pending clinical validation.
2. **Unavailable ≠ zero.** Verified end-to-end: Praat undefined values → `available: false` + note → UI "unavailable" state. Digital silence and aperiodic noise probes confirm no zero-filling anywhere.
3. **Quality failures skip Praat entirely.** DSP quality FAILED ⇒ sidecar never called (e2e scenario verified in M4); the Praat block shows "skipped — quality" rather than degraded numbers.
4. **Sidecar failure preserves DSP results.** Any sidecar failure mode (auth/timeout/invalid) ⇒ job still COMPLETED, limitation note added, engine rows untouched (M2/M4 evidence).
5. **Metrics with insufficient reliability for clinical-facing prominence:** jitter/shimmer at high perturbation, and formants on sparse-harmonic voices. Recommendation: keep them visible (clinicians asked for raw measurements) but always with the limitation note and never as summary/status-bearing highlights.
6. **HNR on weakly-voiced audio** returns defined near-zero values (§4.6) — pair with voicing context or suppress.

## 9. Human-data clinical validation — PENDING

No ethically sourced, consented recordings were available in this environment, and none were used. Consequently **no clinical validity is claimed from this report**. The synthetic battery establishes: pipeline correctness, tracker behavior against mathematical truth, honesty of unavailable semantics, and the reliability envelope of each metric family. Establishing diagnostic usefulness requires consented recordings and expert review — a separate, explicitly future workstream.

## 10. Pending items (beyond this sandbox)

| Item | Owner / where | Status |
|---|---|---|
| Docker compose runtime validation (build, health, profile activation) | Deploy host, runbook §4–§5 | PENDING (no docker in sandbox) |
| Python 3.12 runtime exercise (Dockerfile pins 3.12; sandbox runs 3.11.2) | Deploy host | PENDING |
| Direct-Praat cross-execution comparison | Deploy host, procedure in §5 | PENDING |
| Clinical validation with consented human recordings + expert review | Separate workstream | PENDING |

## 11. Reproduction

```bash
cd services && python3 -m venv .venv-praat \
  && ./.venv-praat/bin/pip install -r praat-analysis/requirements.txt -r praat-analysis/requirements-dev.txt
cd praat-analysis && ../.venv-praat/bin/python -m pytest          # 56 passed (51 M1 regression + 5 verdict-accounting tests)
../.venv-praat/bin/python validation/validate_metrics.py          # battery; strict JSON + unified verdict summary on stdout
```

Evidence: `docs/praat-validation-evidence.json` (engine versions, tolerances, per-check values and verdicts, seed 20261130, `revision` metadata, derived `verdictAccounting`). Original M5.0 evidence preserved verbatim: `docs/praat-validation-evidence-m5.0.json` (recounts to 52 checks — 44 PASS, 8 FAIL, 0 CHECK-MANUAL under the unified definition).
