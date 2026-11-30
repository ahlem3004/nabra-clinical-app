"""
M5 scientific validation runner — NABRA Praat integration.

Evidence-gathering ONLY: deterministic synthetic signals with properties KNOWN
BY CONSTRUCTION are analyzed through the SAME code path as production
(analysis.analyze_wav_bytes), and measured values are compared against the
mathematically derived expectations. Nothing here changes the implementation;
tolerances are pre-declared below and verdicts are computed, never asserted by
hand. Output: JSON evidence file + markdown table on stdout.

PROVENANCE: every signal is generated from explicit formulas in this file
(numpy, seeded RNG for noise). No human recordings are used — clinical
validation with consented human recordings is explicitly OUT OF SCOPE here and
marked PENDING in docs/praat-validation-report.md.

LIMITATIONS OF THIS EVIDENCE (stated up front, not hidden):
  - Standalone-Praat cross-execution was attempted and is INFEASIBLE in this
    sandbox (release binary download blocked by egress policy; source build
    requires GTK dev libraries that are absent; no headless build target in
    v6.1.38). Parselmouth executes Praat's actual C/C++ code, so the values
    below are Praat-engine outputs; the cross-binary comparison remains
    PENDING for a deploy host (procedure in the report).
  - Synthetic constructions validate the PIPELINE and the tracker against
    known truth; they do NOT establish clinical validity on real voices.

M5.1 REVISION (validation integrity corrections, 2026-11-30):
  - Shimmer fixtures previously used base pulse amplitude 1.0 with positive
    perturbations up to +15% — those peaks were CLIPPED during PCM16 encoding,
    so the encoded signals did not preserve the declared amplitude modulation.
    Base amplitude is now 0.5 with explicit fixture-verification checks
    (no clipping; encoded peak ratios preserved within PCM16 quantization;
    expectations derived from the ACTUAL encoded signal).
  - Verdict accounting is unified in validation/verdicts.py and embedded in
    the evidence JSON (verdictAccounting); totals are derived, never hardcoded.
  - Original M5.0 evidence preserved verbatim at
    docs/praat-validation-evidence-m5.0.json.

M6.1 ADDITION (deterministic WAV export, 2026-11-30):
  - Opt-in `--dump-wavs DIR` writes every analyzed WAV to DIR (named by stable
    case id) plus DIR/manifest.json, so standalone Praat can later be run over
    the EXACT files that produced the recorded metrics (deploy-host
    cross-validation; no Praat version is assumed — see the manifest note).
  - Each case's WAV bytes are created exactly once (validation/wav_export.py
    run_case) and are the same bytes passed to analysis.analyze_wav_bytes.
  - Default mode (no flag) is unchanged M5.1 behavior: no files or directories
    are created, evidence output identical. The in-memory API-vs-script
    consistency Sound is NOT exported (not part of the production WAV
    pipeline).

M6.1.1 HARDENING (import-safe CLI, 2026-11-30):
  - argparse + exporter initialization happen ONLY inside main(); the battery
    lives in run_battery(exporter); execution is behind
    `if __name__ == "__main__":`. Importing this module parses no arguments,
    runs no battery, and creates no files (regression-tested from a separate
    process with unrelated sys.argv).
  - Scientific content unchanged: same constructions, RNG sequence, tolerances,
    verdicts, and evidence structure as M5.1/M6.1.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import parselmouth
from parselmouth.praat import call, run

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import analysis  # noqa: E402  (the production code path under validation)
import verdicts  # noqa: E402  (M5.1: the only counting definition)
from wav_export import (  # noqa: E402  (M6.1: encoding/export/single-encode case pipeline)
    SR,
    ValidationWavExporter,
    decode_wav_pcm16,
    run_case,
    wav_bytes,
)

SEED = 20261130
TOL = {
    "f0_hz": 2.0,           # absolute Hz tolerance for pure-tone F0 (max with 1%)
    "f0_rel": 0.01,         # 1% relative
    "f0_std_abs": 2.0,      # pure tone std must be ~0; generous 2 Hz ceiling
    "contour_rel": 0.01,    # contour voiced points vs segment truth
    "intensity_delta_db": 0.3,   # +6.02 dB doubling must be reproduced within 0.3 dB
    "jitter_rel": 0.25,     # relative error vs construct expectation (2k)
    "shimmer_local_rel": 0.25,
    "shimmer_apq_rel": 0.40,  # moving-window constructs are subtler; generous, recorded honestly
    "hnr_db": 3.0,          # constructed SNR vs measured HNR (cc method)
    "formant_rel": 0.10,    # constructed formant medians
    "pulse_count_abs": 2,
    "period_rel": 0.01,
}

rng = np.random.default_rng(SEED)


def sine(freq: float, dur_s: float, amp: float = 0.5) -> np.ndarray:
    t = np.arange(int(SR * dur_s)) / SR
    return amp * np.sin(2 * np.pi * freq * t)


def click_train(period_s: float, dur_s: float, jitter_fn=None, amp_fn=None, pulse_ms: float = 1.0, tail_margin_s: float = 0.0, base_amplitude: float = 1.0) -> tuple[np.ndarray, int, list[int]]:
    """Sharp separated pulses; returns (signal, exact pulse count, pulse start
    sample indices). tail_margin_s reserves silence at the END of the recording
    so the LAST pulse is never clipped by an analysis window edge.
    base_amplitude is the pulse peak when amp_fn is None. M5.1: callers that
    modulate amplitude must keep the LARGEST peak far below the PCM16 clip
    level (wav_bytes now refuses to encode clipping fixtures)."""
    out = np.zeros(int(dur_s * SR))
    t = 0.5 * pulse_ms / 1000
    count = 0
    starts: list[int] = []
    while t < dur_s - tail_margin_s - pulse_ms / 1000:
        p = period_s * (1.0 + (jitter_fn(count) if jitter_fn else 0.0))
        a = amp_fn(count) if amp_fn else base_amplitude
        n = max(2, int(pulse_ms / 1000 * SR))
        start = int(t * SR)
        for i in range(min(n, len(out) - start)):
            out[start + i] += a * math.sin(math.pi * i / n) ** 2
        starts.append(start)
        t += p
        count += 1
    return out, count, starts


def alternator(amplitude: float) -> callable:
    """Exact index-parity alternation (±amplitude). Time-parity versions are
    WRONG once jitter accumulates: the pulse-start times drift off the ideal
    grid and the sign pattern scrambles (first M5 run documented this)."""
    return lambda index: amplitude if index % 2 == 0 else -amplitude


def resonator(sig: np.ndarray, f: float, bw: float) -> np.ndarray:
    r = math.exp(-math.pi * bw / SR)
    theta = 2 * math.pi * f / SR
    a1 = 2 * r * math.cos(theta)
    a2 = -(r * r)
    y = np.zeros_like(sig)
    for i in range(2, len(sig)):
        y[i] = sig[i] + a1 * y[i - 1] + a2 * y[i - 2]
    return y


def multi_formant_vowel(f0: float, formants: list[tuple[float, float]], gains: list[float], dur_s: float = 2.0) -> np.ndarray:
    """PARALLEL source-filter synthesis: impulse train -> each resonator -> weighted sum.
    Gains approximate speech-like spectral balance so LPC pole assignment is not
    dominated by one resonance."""
    out = np.zeros(int(dur_s * SR))
    period = int(SR / f0)
    for start in range(period, len(out) - period, period):
        out[start] = 1.0
    y = np.zeros_like(out)
    for (f, bw), g in zip(formants, gains):
        y += g * resonator(out.copy(), f, bw)
    peak = np.max(np.abs(y))
    return y / peak * 0.5 if peak > 0 else y


def verdict(measured: float, expected: float, tol_kind: str, tol_value: float) -> dict:
    error = measured - expected
    if tol_kind == "abs":
        ok = abs(error) <= tol_value
    elif tol_kind == "rel":
        ok = abs(error) <= tol_value * abs(expected) if expected != 0 else abs(error) <= tol_value
    elif tol_kind == "max_abs_or_rel":
        ok = abs(error) <= max(tol_value, TOL["f0_rel"] * abs(expected))
    else:
        raise ValueError(tol_kind)
    return {"error": round(error, 6), "verdict": "PASS" if ok else "FAIL"}


def run_battery(exporter: "ValidationWavExporter") -> dict:
    """M5.1 battery: generate every deterministic signal, encode each ONCE,
    export iff enabled, analyze the exact bytes, and assemble the evidence dict
    (including the unified verdict accounting). RNG draws happen HERE, in the
    same order as before — importing the module draws nothing."""
    evidence: dict = {"generatedAt": "", "engine": analysis.engine_versions(), "tolerances": TOL, "seed": SEED, "sections": {}}

    def analyze_case(case_id: str, samples: np.ndarray, description: str = "", on_bytes=None, **overrides) -> dict:
        """M6.1 case pipeline: encode ONCE, export the same bytes (iff --dump-wavs),
        analyze those exact bytes. on_bytes(wav_data) lets a fixture verify the
        ACTUAL encoded bytes (shimmer) without a second encode."""

        def _analyze_encoded(wav_data: bytes, **ov) -> dict:
            return analysis.analyze_wav_bytes(wav_data, analysis.AnalysisParams(**ov) if ov else None)

        return run_case(exporter, _analyze_encoded, wav_bytes, case_id, samples, description=description, on_bytes=on_bytes, **overrides)

    def section(name: str) -> list:
        evidence["sections"].setdefault(name, [])
        return evidence["sections"][name]


    # ---------------------------------------------------------------- F0 statistics
    for freq, case_id in ((100.0, "f0_100hz"), (150.0, "f0_150hz"), (220.0, "f0_220hz"), (300.0, "f0_300hz")):
        f0_signal_desc = f"pure sine {freq:.0f} Hz, 2 s, amp 0.5"
        result = analyze_case(case_id, sine(freq, 2.0), description=f0_signal_desc)
        f0 = result["f0"]
        row: dict = {"signal": f0_signal_desc, "expectedHz": freq}
        for key, label in (("meanHz", "mean"), ("minHz", "min"), ("maxHz", "max")):
            measured = f0[key]["value"]
            row[label] = measured
            row[f"{label}Check"] = verdict(measured, freq, "max_abs_or_rel", TOL["f0_hz"])
        std = f0["stdHz"]["value"]
        row["std"] = std
        row["stdCheck"] = {"error": round(std, 4), "verdict": "PASS" if std <= TOL["f0_std_abs"] else "FAIL"}
        section("f0_stats").append(row)

    # ---------------------------------------------------------------- pitch contour
    composite = np.concatenate([sine(150.0, 1.0), np.zeros(int(SR * 0.3)), sine(200.0, 1.0)])
    result = analyze_case("pitch_contour_150_200_gap", composite, description="150 Hz 1 s + 300 ms silence (at 1000-1300 ms) + 200 Hz 1 s")
    contour = result["pitchContour"]
    points = contour["points"]
    seg1 = [p for p in points if p["tMs"] < 990 and p["f0Hz"] is not None]
    seg2 = [p for p in points if p["tMs"] > 1310 and p["f0Hz"] is not None]
    nulls = [p for p in points if p["f0Hz"] is None]
    GAP_LO, GAP_HI = 1010.0, 1290.0  # the constructed 300 ms silence spans 1000-1300 ms
    gap_grid_points = [p for p in points if GAP_LO <= p["tMs"] <= GAP_HI]
    gap_nulls = [p for p in gap_grid_points if p["f0Hz"] is None]
    row = {
        "signal": "150 Hz 1 s + 300 ms silence (at 1000-1300 ms) + 200 Hz 1 s",
        "seg1Points": len(seg1),
        "seg1MaxAbsErrorHz": round(max(abs(p["f0Hz"] - 150.0) for p in seg1), 4) if seg1 else None,
        "seg2Points": len(seg2),
        "seg2MaxAbsErrorHz": round(max(abs(p["f0Hz"] - 200.0) for p in seg2), 4) if seg2 else None,
        "nullPointsTotal": len(nulls),
        "nullPointsInsideConstructedGap": len(gap_nulls),
        "gapNullCoverage": round(len(gap_nulls) / max(1, len(gap_grid_points)), 4),
        "verdict": "PASS" if (
            len(seg1) > 50 and len(seg2) > 50
            and max(abs(p["f0Hz"] - 150.0) for p in seg1) <= 3.0
            and max(abs(p["f0Hz"] - 200.0) for p in seg2) <= 3.0
            and len(gap_nulls) >= 0.8 * len(gap_grid_points)
        ) else "FAIL",
    }
    section("pitch_contour").append(row)

    # ------------------------------------------------- intensity (RELATIVE validation)
    # Absolute Praat intensity dB is uncalibrated for unit-scaled PCM; the
    # mathematically valid check is the RELATIVE difference for known amplitude ratios.
    base = sine(150.0, 2.0, amp=0.5)
    i_base = analyze_case("intensity_base", base, description="pure sine 150 Hz, 2 s, amp 0.5 (reference)")["intensity"]["meanDb"]["value"]
    i_dbl = analyze_case("intensity_double", base * 2.0, description="pure sine 150 Hz, amplitude x2")["intensity"]["meanDb"]["value"]
    i_half = analyze_case("intensity_half", base * 0.5, description="pure sine 150 Hz, amplitude x0.5")["intensity"]["meanDb"]["value"]
    expected_delta = 20.0 * math.log10(2.0)  # 6.0206 dB
    for label, delta in (("amp x2 (expected +6.0206 dB)", i_dbl - i_base), ("amp x0.5 (expected -6.0206 dB)", i_half - i_base)):
        row = {"signal": f"pure sine 150 Hz, {label}", "expectedMagnitudeDb": round(expected_delta, 4), "measuredDeltaDb": round(delta, 4)}
        row["magnitudeCheck"] = verdict(abs(delta), expected_delta, "abs", TOL["intensity_delta_db"])
        row["absoluteBaseDb"] = round(i_base, 4)
        row["note"] = "absolute dB is UNCALIBRATED (no microphone calibration chain) — only relative deltas are validated"
        section("intensity_relative").append(row)

    # ---------------------------------------------------------------- jitter
    for k, case_id in ((0.01, "jitter_1pct"), (0.02, "jitter_2pct"), (0.05, "jitter_5pct")):
        sig, _, _ = click_train(1 / 150.0, 3.0, jitter_fn=alternator(k), tail_margin_s=0.1)
        result = analyze_case(case_id, sig, description=f"click train 150 Hz, alternating period perturbation ±{k * 100:.0f}% (index-parity)")
        measured = result["jitter"]["localPct"]["value"]
        expected_pct = 2 * k * 100
        row = {"signal": f"click train 150 Hz, alternating period perturbation ±{k * 100:.0f}% (index-parity)", "expectedLocalPct": expected_pct, "measuredLocalPct": round(measured, 4)}
        row["localCheck"] = verdict(measured, expected_pct, "rel", TOL["jitter_rel"])
        abs_us = result["jitter"]["localAbsoluteUs"]["value"]
        expected_us = expected_pct / 100 * (1000 / 150) * 1000
        row["expectedAbsoluteUs"] = round(expected_us, 2)
        row["measuredAbsoluteUs"] = round(abs_us, 3)
        row["absoluteCheck"] = verdict(abs_us, expected_us, "rel", TOL["jitter_rel"])
        section("jitter").append(row)

    steady, pulse_count_expected, _ = click_train(1 / 150.0, 3.0, tail_margin_s=0.1)
    result = analyze_case("jitter_steady", steady, description="click train 150 Hz, NO perturbation")
    row = {"signal": "click train 150 Hz, NO perturbation", "expectedLocalPct": 0.0, "measuredLocalPct": round(result["jitter"]["localPct"]["value"], 5),
           "note": "quantization floor of the cross-correlation tracker; must be far below the perturbed values"}
    row["verdict"] = "PASS" if result["jitter"]["localPct"]["value"] < 1.0 else "FAIL"
    section("jitter").append(row)

    # ---------------------------------------------------------------- shimmer
    # M5.1 FIXTURE CORRECTION: the M5.0 fixtures used base amplitude 1.0 with
    # positive perturbations up to +15%, so positive peaks (1.05/1.10/1.15) were
    # CLIPPED during PCM16 encoding and the encoded signals did NOT preserve the
    # declared modulation. Base amplitude is now 0.5 (max peak 0.575 at k=15%),
    # and three explicit checks verify the fixture on the ACTUAL encoded signal
    # BEFORE any tracker comparison is interpreted:
    #   1. noClipCheck            — max |sample| strictly below the clip level
    #   2. encodingFidelityCheck  — decoded per-pulse peaks match the intended
    #                               amplitudes within PCM16 quantization (< 1 LSB)
    #   3. modulationPreservationCheck — shimmer(local) expected value derived
    #                               from the decoded series matches the declared
    #                               2k construction within quantization tolerance
    # Expected shimmer values below are derived from the DECODED signal, not from
    # the pre-encoding construction (Praat's local = mean|ΔA|/meanA, APQ3 =
    # mean|A − 3-point smooth|/meanA over interior periods).
    SHIM_BASE_AMP = 0.5
    PULSE_SAMPLES = max(2, int(0.001 * SR))  # 16 samples at 16 kHz — keep in sync with click_train pulse_ms
    for k, case_id in ((0.05, "shimmer_5pct"), (0.10, "shimmer_10pct"), (0.15, "shimmer_15pct")):
        sig, _, starts = click_train(
            1 / 150.0, 3.0,
            amp_fn=lambda index, k=k, b=SHIM_BASE_AMP: b * (1 + k) if index % 2 == 0 else b * (1 - k),
            tail_margin_s=0.1, base_amplitude=SHIM_BASE_AMP,
        )
        intended = np.array([SHIM_BASE_AMP * (1 + k) if i % 2 == 0 else SHIM_BASE_AMP * (1 - k) for i in range(len(starts))])

        pre_max = float(np.max(np.abs(sig)))
        no_clip = {
            "preEncodeMaxAbsSample": round(pre_max, 6),
            "headroomToClipDb": round(20 * math.log10(1.0 / pre_max), 2),
            "verdict": "PASS" if pre_max < 1.0 else "FAIL",
        }
        captured = {}

        def _capture_encoded(wav_data):
            # M6.1: fixture verification runs on the SAME bytes that feed the analysis
            decoded = decode_wav_pcm16(wav_data)
            captured["peaks"] = np.array([decoded[s:s + PULSE_SAMPLES].max() for s in starts])

        result = analyze_case(
            case_id, sig,
            description=f"click train 150 Hz, alternating amplitude ±{k * 100:.0f}% (index-parity, base amp {SHIM_BASE_AMP}, M5.1 fixture)",
            on_bytes=_capture_encoded,
        )
        peaks = captured["peaks"]
        max_dev_lsb = float(np.max(np.abs(peaks - intended)) * 32767.0)
        fidelity = {"maxDeviationLsb": round(max_dev_lsb, 4), "thresholdLsb": 1.0, "verdict": "PASS" if max_dev_lsb < 1.0 else "FAIL"}

        mean_amp = float(np.mean(peaks))
        encoded_local_pct = float(np.mean(np.abs(np.diff(peaks))) / mean_amp * 100)
        interior = peaks[1:-1]
        smooth3 = (peaks[:-2] + peaks[1:-1] + peaks[2:]) / 3.0
        encoded_apq3_pct = float(np.mean(np.abs(interior - smooth3)) / mean_amp * 100)
        intended_local_pct = 2 * k * 100  # declared construction (2k·100, scale-invariant)
        modulation_rel_err = abs(encoded_local_pct - intended_local_pct) / intended_local_pct
        modulation = {"intendedLocalPct": round(intended_local_pct, 4), "encodedDerivedLocalPct": round(encoded_local_pct, 4),
                      "relativeErrorPct": round(modulation_rel_err * 100, 4), "verdict": "PASS" if modulation_rel_err <= 0.005 else "FAIL"}

        measured_local = result["shimmer"]["localPct"]["value"]
        apq3 = result["shimmer"]["apq3Pct"]["value"]
        row = {"signal": f"click train 150 Hz, alternating amplitude ±{k * 100:.0f}% (index-parity, base amp {SHIM_BASE_AMP}, M5.1 fixture)",
               "expectedLocalPct": round(encoded_local_pct, 4),
               "measuredLocalPct": round(measured_local, 4)}
        row["noClipCheck"] = no_clip
        row["encodingFidelityCheck"] = fidelity
        row["modulationPreservationCheck"] = modulation
        row["localCheck"] = verdict(measured_local, encoded_local_pct, "rel", TOL["shimmer_local_rel"])
        row["expectedApq3Pct"] = round(encoded_apq3_pct, 4)
        row["measuredApq3Pct"] = round(apq3, 4)
        row["apq3Check"] = verdict(apq3, encoded_apq3_pct, "rel", TOL["shimmer_apq_rel"])
        for variant in ("apq5Pct", "apq11Pct", "ddaPct"):
            row[variant] = round(result["shimmer"][variant]["value"], 4) if result["shimmer"][variant]["available"] else None
        # internal consistency: Praat defines dda = 3 × apq3
        if row["ddaPct"] is not None:
            row["ddaConsistencyCheck"] = {"expected": round(3 * apq3, 4), "measured": row["ddaPct"], "verdict": "PASS" if abs(row["ddaPct"] - 3 * apq3) <= 0.01 else "FAIL"}
            row["ddaVsEncodedCheck"] = {"expected": round(3 * encoded_apq3_pct, 4), "measured": row["ddaPct"], "verdict": "PASS" if abs(row["ddaPct"] - 3 * encoded_apq3_pct) <= 3 * TOL["shimmer_apq_rel"] * encoded_apq3_pct else "FAIL"}
        section("shimmer").append(row)

    # ---------------------------------------------------------------- HNR (constructed SNR)
    for target_snr_db, case_id in ((10.0, "hnr_snr_10db"), (20.0, "hnr_snr_20db"), (30.0, "hnr_snr_30db")):
        tone = sine(150.0, 2.0, amp=0.5)
        signal_rms = float(np.sqrt(np.mean(tone ** 2)))
        noise_rms = signal_rms * (10 ** (-target_snr_db / 20))
        noisy = tone + rng.normal(0.0, noise_rms, tone.shape)
        result = analyze_case(case_id, noisy, description=f"150 Hz sine + Gaussian white noise @ {target_snr_db:.0f} dB SNR (seeded rng)")
        measured = result["hnr"]["meanDb"]["value"]
        row = {"signal": f"150 Hz sine + Gaussian white noise @ {target_snr_db:.0f} dB SNR (seeded rng)", "expectedHnrDb": target_snr_db, "measuredHnrDb": round(measured, 4)}
        row.update(verdict(measured, target_snr_db, "abs", TOL["hnr_db"]))
        section("hnr_constructed_snr").append(row)

    # ---------------------------------------------------------------- formants
    FORMANT_SETS = [
        {"f0": 120.0, "formants": [(400.0, 80.0), (2000.0, 180.0), (2900.0, 300.0)], "gains": [1.0, 0.5, 0.25], "label": "parallel synth F1=400 F2=2000 F3=2900, f0=120"},
        {"f0": 150.0, "formants": [(700.0, 90.0), (1200.0, 110.0), (2600.0, 280.0)], "gains": [1.0, 0.6, 0.3], "label": "parallel synth F1=700 F2=1200 F3=2600, f0=150"},
        {"f0": 100.0, "formants": [(300.0, 70.0), (2300.0, 200.0), (3000.0, 320.0)], "gains": [1.0, 0.45, 0.22], "label": "parallel synth F1=300 F2=2300 F3=3000, f0=100"},
    ]
    for case_id, spec in zip(("formants_set_1", "formants_set_2", "formants_set_3"), FORMANT_SETS):
        sig = multi_formant_vowel(spec["f0"], spec["formants"], spec["gains"])
        result = analyze_case(case_id, sig, description=spec["label"])
        formants = result["formants"]
        row = {"signal": spec["label"], "expected": {f"F{i + 1}": spec["formants"][i][0] for i in range(3)}}
        for idx, key in ((0, "f1Hz"), (1, "f2Hz"), (2, "f3Hz")):
            metric = formants[key]
            if metric["available"]:
                expected = spec["formants"][idx][0]
                row[key] = metric["value"]
                row[f"{key}Check"] = verdict(metric["value"], expected, "rel", TOL["formant_rel"])
            else:
                row[key] = None
                row[f"{key}Check"] = {"verdict": "UNAVAILABLE", "note": metric.get("note")}
        f4 = formants["f4Hz"]
        row["f4Hz"] = f4["value"] if f4["available"] else None
        row["f4Note"] = "no constructed truth for F4 in this signal (only 3 resonances built) — value recorded, NOT compared"
        section("formants").append(row)

    # ---------------------------------------------------------------- timing
    sig, expected_count, _ = click_train(1 / 150.0, 3.0, tail_margin_s=0.1)
    result = analyze_case("timing_steady_150hz", sig, description="click train 150 Hz, 3 s (exact pulse count by construction)")
    timing = result["timing"]
    row = {"signal": "click train 150 Hz, 3 s (exact pulse count by construction)", "expectedPulseCount": expected_count, "measuredPulseCount": timing["pulseCount"]["value"]}
    count_error = abs(timing["pulseCount"]["value"] - expected_count)
    row["pulseCountCheck"] = {"error": count_error, "verdict": "PASS" if count_error <= TOL["pulse_count_abs"] else "FAIL"}
    row["expectedMeanPeriodMs"] = round(1000 / 150, 4)
    row["measuredMeanPeriodMs"] = round(timing["meanPeriodMs"]["value"], 4)
    row["meanPeriodCheck"] = verdict(timing["meanPeriodMs"]["value"], 1000 / 150, "rel", TOL["period_rel"])
    row["meanPeriodRelErrorPct"] = round(100 * abs(timing["meanPeriodMs"]["value"] - 1000 / 150) / (1000 / 150), 4)
    section("timing").append(row)

    # ------------------------------------------------- unavailable paths (honesty)
    silence = np.zeros(SR)
    result = analyze_case("silence_1s", silence, description="digital silence 1 s")
    row = {"signal": "digital silence 1 s", "allUnavailable": all(not result[s]["available"] for s in ("f0", "pitchContour", "intensity", "jitter", "shimmer", "hnr", "formants", "timing")),
           "notesPresent": bool(result["notes"])}
    row["verdict"] = "PASS" if row["allUnavailable"] else "FAIL"
    section("unavailable_paths").append(row)

    noise_only = rng.normal(0.0, 0.2, SR)  # aperiodic — no pitch, no pulses
    result = analyze_case("white_noise_1s", noise_only, description="Gaussian white noise 1 s (aperiodic, seeded rng)")
    hnr_metric = result["hnr"].get("meanDb", {})
    row = {
        "signal": "Gaussian white noise 1 s (aperiodic, seeded rng)",
        "f0Available": result["f0"]["available"],
        "jitterAvailable": bool(result["jitter"].get("localPct", {}).get("available")),
        "shimmerAvailable": bool(result["shimmer"].get("localPct", {}).get("available")),
        "hnrAvailable": bool(hnr_metric.get("available")),
        "hnrMeanDbIfAvailable": round(hnr_metric.get("value"), 4) if hnr_metric.get("available") else None,
        "note": "F0/jitter/shimmer must be UNAVAILABLE for aperiodic input (never zero). Praat's Harmonicity (cc) on noise returns a DEFINED near-zero value — recorded as evidence of real engine behavior; the UI must present HNR only alongside voicing context.",
    }
    row["verdict"] = "PASS" if (
        not result["f0"]["available"]
        and not row["jitterAvailable"]
        and not row["shimmerAvailable"]
        and (not row["hnrAvailable"] or row["hnrMeanDbIfAvailable"] < 10.0)
    ) else "CHECK-MANUAL"
    section("unavailable_paths").append(row)

    # --------------------------------------- interface consistency (API vs script channel)
    # Same engine, two interface channels: pythonic call() vs praat.run() script text
    # on the same Sound. Guards API-layer drift; NOT an independent-engine check.
    tone = sine(150.0, 2.0)
    sound = parselmouth.Sound(tone.astype(np.float64), float(SR))
    pitch = sound.to_pitch(None, 75.0, 500.0)
    api_mean = call(pitch, "Get mean", 0, 0, "Hertz")
    # Praat's C++ info stream is buffered in a way that defeats in-process
    # redirection (redirect_stdout and fd-dup2 both miss it), so the script
    # channel runs in an ISOLATED CHILD PROCESS and the value is parsed from the
    # child's stdout. Deterministic, same engine versions.
    import re as _re
    import subprocess as _subprocess
    CHILD_SNIPPET = '''
import numpy as np, parselmouth
from parselmouth.praat import run
t = np.arange(32000) / 16000
snd = parselmouth.Sound(0.5 * np.sin(2 * np.pi * 150 * t), 16000.0)
run(snd, 'To Pitch... 0 75 500' + chr(10) + 'Get mean... 0 0 Hertz')
'''
    child = _subprocess.run([sys.executable, '-c', CHILD_SNIPPET], capture_output=True, text=True, timeout=60)
    script_mean = float('nan')
    for line in child.stdout.splitlines():
        if line.strip().endswith('Hz'):
            script_mean = float(line.strip().removesuffix('Hz').strip())
            break
    row = {"signal": "150 Hz sine, 2 s", "apiChannelMeanHz": round(api_mean, 6), "scriptChannelMeanHz": round(script_mean, 6),
           "childReturnCode": child.returncode, "childStdoutHead": child.stdout[:120], "childStderrHead": child.stderr[:200]}
    diff = abs(api_mean - script_mean)
    row["absDiffHz"] = round(diff, 8)
    row["verdict"] = "PASS" if diff <= 1e-3 else "FAIL"
    row["note"] = "consistency between Parselmouth pythonic API and Praat script execution on identical objects — not an independent engine comparison"
    section("interface_consistency").append(row)

    # ---------------------------------------------------------------- summary
    # M5.1: ONE counting definition (validation/verdicts.py) feeds the runner
    # summary, the evidence JSON (verdictAccounting), and the report. Totals are
    # derived from the evidence itself — never hardcoded. The collector counts
    # nested check dicts AND row-level verdict strings (PASS/FAIL/CHECK-MANUAL).
    evidence["generatedAt"] = "2026-11-30 (sandbox run, M5.1 revision)"
    evidence["revision"] = {
        "id": "M5.1",
        "changes": [
            "shimmer fixture: safe base amplitude 0.5 — M5.0 fixtures clipped positive peaks (up to 1.15) during PCM16 encoding",
            "shimmer expectations derived from the actual encoded signal; explicit no-clip / encoding-fidelity / modulation-preservation checks added",
            "verdict accounting unified (nested checks + row-level verdicts; PASS/FAIL/CHECK-MANUAL) via validation/verdicts.py with regression tests",
        ],
        "preservedOriginalEvidence": "docs/praat-validation-evidence-m5.0.json",
    }
    accounting = verdicts.account(evidence["sections"])
    evidence["verdictAccounting"] = accounting

    return evidence


def main(argv=None) -> int:
    """CLI entry point. Argument parsing and exporter initialization happen
    HERE only — importing the module never touches argparse or the filesystem.
    Returns the process exit code (2 = safe refusal, e.g. non-empty dir)."""
    parser = argparse.ArgumentParser(description="M5/M6 validation battery — see module docstring")
    parser.add_argument(
        "--dump-wavs",
        metavar="DIR",
        default=None,
        help="opt-in: export every analyzed WAV to DIR (+ manifest.json) for standalone-Praat cross-validation",
    )
    args = parser.parse_args(argv)
    try:
        exporter = ValidationWavExporter(args.dump_wavs)
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    evidence = run_battery(exporter)
    accounting = evidence["verdictAccounting"]

    print(json.dumps(evidence, indent=2, ensure_ascii=False))
    print("\n=== VERDICT SUMMARY (M5.1 unified accounting) ===")
    print(f"total={accounting['total']} pass={accounting['pass']} fail={accounting['fail']} checkManual={accounting['checkManual']}")
    for item in accounting["nonPass"]:
        print(f"{item['verdict']}: {item['location']}")

    # M6.1: opt-in export — the manifest is written from the ACTUAL exported files.
    if exporter.enabled:
        _manifest = exporter.write_manifest(
            analysis.engine_versions(),
            generator="services/praat-analysis/validation/validate_metrics.py --dump-wavs",
            seed=SEED,
        )
        print("\n=== WAV EXPORT (M6.1) ===")
        print(f"directory: {exporter.export_dir.resolve()}")
        print(f"cases: {_manifest['caseCount']}")
        print(f"manifest: {(exporter.export_dir / 'manifest.json').resolve()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
