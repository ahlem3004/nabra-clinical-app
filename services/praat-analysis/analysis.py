"""
NABRA Praat analysis service — pure Parselmouth/Praat measurement extraction.

STATELESSNESS & PRIVACY CONTRACT:
  - This module is a pure function of (WAV bytes, parameters). It holds no
    database, no audio-storage access, no patient identifiers, no session
    state. The NestJS API is the sole owner of data; this service receives
    bytes for a job that NestJS has already authorized and returns JSON.
  - Every number is computed by the bundled Praat engine (via Parselmouth);
    nothing is mocked or interpolated by this module. Where Praat returns
    "undefined", the measurement is reported as UNAVAILABLE with a note —
    values are NEVER fabricated, defaulted, or imputed.

LICENSING: Parselmouth is GPL-3.0-or-later and binds Praat's C/C++ code
(Praat GPL-2.0-or-later; the combination as shipped is GPL-3.0-or-later).
This service therefore carries GPL-3 notices — see LICENSE-NOTICE.md.
"""
from __future__ import annotations

import io
import math
import wave
from dataclasses import dataclass

import numpy as np
import parselmouth
from parselmouth.praat import call

ALGORITHM_ID = "praat-voice-1.0.0"

# Physiological plausibility bands for formant medians (Hz). Values outside
# the band are still reported (honesty over censorship) but flagged
# low-confidence — a specialist may legitimately see rare values outside.
FORMANT_BANDS_HZ = {
    1: (200.0, 1200.0),
    2: (600.0, 3000.0),
    3: (1500.0, 4000.0),
    4: (2000.0, 5000.0),
}

# Minimum valid (non-NaN) readings per formant before the median is reported.
MIN_FORMANT_READINGS = 5


class AnalysisInputError(Exception):
    """Raised for input that is not a usable 16-bit PCM WAV file."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class AnalysisParams:
    """Analysis parameters — Voice-Report conventions by default.

    The NestJS caller computes `formant_ceiling_hz` from patient sex
    (5000 Hz male / 5500 Hz female-or-unspecified) so this service never
    receives a patient attribute.
    """

    pitch_floor_hz: float = 75.0
    pitch_ceiling_hz: float = 500.0
    # Praat's Voice report uses a 600 Hz ceiling for the periodic point
    # process from which jitter/shimmer/timing are derived.
    point_process_ceiling_hz: float = 600.0
    intensity_minimum_pitch_hz: float = 100.0
    formant_ceiling_hz: float = 5500.0
    contour_sample_hz: float = 100.0
    contour_max_points: int = 800

    def validated(self) -> "AnalysisParams":
        _require(50.0 <= self.pitch_floor_hz <= 150.0, "pitch_floor_hz must be within [50, 150]")
        _require(200.0 <= self.pitch_ceiling_hz <= 800.0, "pitch_ceiling_hz must be within [200, 800]")
        _require(self.pitch_floor_hz < self.pitch_ceiling_hz, "pitch_floor_hz must be below pitch_ceiling_hz")
        _require(4000.0 <= self.formant_ceiling_hz <= 6000.0, "formant_ceiling_hz must be within [4000, 6000]")
        _require(50.0 <= self.point_process_ceiling_hz <= 800.0, "point_process_ceiling_hz must be within [50, 800]")
        _require(50.0 <= self.intensity_minimum_pitch_hz <= 200.0, "intensity_minimum_pitch_hz must be within [50, 200]")
        _require(50.0 <= self.contour_sample_hz <= 200.0, "contour_sample_hz must be within [50, 200]")
        _require(50 <= self.contour_max_points <= 2000, "contour_max_points must be within [50, 2000]")
        return self


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def _defined(value) -> bool:
    """Praat 'undefined' reaches Python as None or NaN — both mean UNAVAILABLE."""
    if value is None:
        return False
    if isinstance(value, float) and math.isnan(value):
        return False
    if isinstance(value, complex):
        return False
    return True


def _metric(value, note: str | None = None) -> dict:
    """Package a raw Praat result as an explicit available/unavailable metric."""
    if _defined(value):
        return {"available": True, "value": float(value), "note": note}
    return {"available": False, "value": None, "note": note}


def decode_wav_bytes(data: bytes) -> tuple[np.ndarray, int]:
    """Strict in-memory 16-bit PCM WAV decode (no temp files, no disk I/O).

    The NestJS audio pipeline uploads exactly RIFF/WAVE 16-bit PCM (mono, or
    multichannel which is mean-downmixed to mono exactly like the NestJS
    parser). Anything else is rejected with a precise error — fail closed,
    never guess. Returns (mono samples in [-1, 1), sample_rate).
    """
    if len(data) < 44:
        raise AnalysisInputError("invalid_audio", "File too small to be a WAV file")
    if data[0:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise AnalysisInputError("invalid_audio", "Not a RIFF/WAVE file")
    try:
        with wave.open(io.BytesIO(data), "rb") as reader:
            channels = reader.getnchannels()
            sample_width = reader.getsampwidth()
            sample_rate = reader.getframerate()
            frame_count = reader.getnframes()
            if sample_width != 2:
                raise AnalysisInputError(
                    "unsupported_encoding",
                    f"Unsupported bit depth ({sample_width * 8}-bit); expected 16-bit PCM",
                )
            if channels < 1 or channels > 8:
                raise AnalysisInputError("invalid_audio", f"Invalid channel count {channels}")
            if sample_rate < 8000 or sample_rate > 192000:
                raise AnalysisInputError("invalid_audio", f"Invalid sample rate {sample_rate}")
            if frame_count <= 0:
                raise AnalysisInputError("invalid_audio", "No audio frames in data chunk")
            raw = reader.readframes(frame_count)
    except wave.Error as exc:
        raise AnalysisInputError("invalid_audio", f"Invalid WAV structure: {exc}") from exc

    expected_bytes = frame_count * channels * 2
    if len(raw) < expected_bytes:
        raise AnalysisInputError("invalid_audio", "Truncated WAV: data chunk shorter than declared")
    samples = np.frombuffer(raw[:expected_bytes], dtype="<i2").astype(np.float64) / 32768.0
    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)
    return samples, sample_rate


def _praat_version() -> str:
    """Runtime Praat version of the engine bundled inside Parselmouth."""
    import contextlib

    import sys as _sys
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            from parselmouth.praat import run

            run("writeInfoLine: praatVersion$")
        version = buf.getvalue().strip()
        return version if version else "unknown"
    except Exception:  # pragma: no cover — version reporting must never crash analysis
        return "unknown"


def engine_versions() -> dict:
    return {
        "parselmouth": str(parselmouth.VERSION),
        "praat": _praat_version(),
        "algorithmId": ALGORITHM_ID,
    }


def _sample_grid(start: float, end: float, sample_hz: float, max_points: int) -> list[float]:
    """Evenly spaced grid with an even-decimation cap (bounding JSON size)."""
    if end <= start:
        return []
    step = 1.0 / sample_hz
    count = int((end - start) / step) + 1
    grid = [start + i * step for i in range(count)]
    if len(grid) > max_points:
        grid = [grid[int(i * (len(grid) - 1) / (max_points - 1))] for i in range(max_points)]
    return grid


def _pitch_contour(pitch, params: AnalysisParams) -> dict:
    """Pitch contour on an even grid; unvoiced instants are null (never
    interpolated silently). Strength comes from the pitch frame's top
    candidate (Praat's strength of periodicity)."""
    grid = _sample_grid(
        float(pitch.xmin) + float(pitch.dx), float(pitch.xmax), params.contour_sample_hz, params.contour_max_points,
    )
    points = []
    frame_count = int(pitch.n_frames)
    dx = float(pitch.dx)
    t1 = float(pitch.t1)
    for t in grid:
        frame_idx = int(round((t - t1) / dx))
        strength = None
        if 0 <= frame_idx < frame_count:
            try:
                strength = float(pitch.selected[frame_idx].strength)
            except Exception:  # pragma: no cover — strength is auxiliary
                strength = None
        value = pitch.get_value_at_time(t)
        points.append(
            {
                "tMs": round(t * 1000.0, 3),
                "f0Hz": round(float(value), 3) if _defined(value) else None,
                "strength": round(strength, 6) if strength is not None else None,
            }
        )
    return {
        "available": len(points) > 0,
        "sampleRateHz": params.contour_sample_hz,
        "pointCount": len(points),
        "points": points,
        "note": None if points else "no pitch frames in recording",
    }


def analyze_wav_bytes(data: bytes, params: AnalysisParams | None = None) -> dict:
    """Pure Praat analysis of a 16-bit PCM WAV. Returns a JSON-serializable
    dict; every measurement is explicit about availability; notes explain
    every omission. Raises AnalysisInputError for unusable input and
    ValueError for invalid parameters — never fabricates values."""
    p = (params or AnalysisParams()).validated()
    samples, sample_rate = decode_wav_bytes(data)
    notes: list[str] = [
        "Intensity/HNR values are uncalibrated dB (no microphone calibration chain) — not sound pressure level.",
        "Measurements are clinical decision-support, not a diagnosis; interpret only with the audio and clinical exam.",
    ]
    result: dict = {"engine": engine_versions(), "algorithmId": ALGORITHM_ID, "params": p.__dict__.copy(), "notes": notes}

    duration_s = len(samples) / sample_rate
    result["duration"] = {"available": True, "value": round(duration_s * 1000.0, 3), "note": None}

    # Digital-silence fast path: max |sample| below ~-120 dBFS means there is
    # nothing to analyze — report it honestly instead of returning Praat's
    # degenerate numbers for silence.
    if float(np.max(np.abs(samples))) < 1e-6:
        note = "input is digital silence — voicing, intensity, and spectral measurements omitted"
        notes.append(note)
        result["f0"] = {"available": False, "note": note}
        result["pitchContour"] = {"available": False, "points": [], "sampleRateHz": p.contour_sample_hz, "pointCount": 0, "note": note}
        result["intensity"] = {"available": False, "note": note}
        result["jitter"] = {"available": False, "note": note}
        result["shimmer"] = {"available": False, "note": note}
        result["hnr"] = {"available": False, "note": note}
        result["formants"] = {"available": False, "note": note}
        result["timing"] = {"available": False, "note": note}
        return result

    sound = parselmouth.Sound(samples, float(sample_rate))

    # ---------------- pitch (F0 statistics + voiced fraction) ----------------
    try:
        pitch = sound.to_pitch(None, p.pitch_floor_hz, p.pitch_ceiling_hz)
        f0_mean = call(pitch, "Get mean", 0, 0, "Hertz")
        f0_min = call(pitch, "Get minimum", 0, 0, "Hertz", "parabolic")
        f0_max = call(pitch, "Get maximum", 0, 0, "Hertz", "parabolic")
        f0_std = call(pitch, "Get standard deviation", 0, 0, "Hertz")
        total_frames = int(pitch.n_frames)
        voiced_frames = int(pitch.count_voiced_frames())
        if total_frames <= 0 or voiced_frames < 3:
            note = f"fewer than 3 voiced pitch frames ({voiced_frames}/{total_frames}) — F0 statistics omitted"
            notes.append(note)
            result["f0"] = {"available": False, "note": note}
        else:
            result["f0"] = {
                "available": True,
                "meanHz": _metric(f0_mean, None if _defined(f0_mean) else "undefined by Praat (no voiced frames)"),
                "minHz": _metric(f0_min),
                "maxHz": _metric(f0_max),
                "stdHz": _metric(f0_std),
                "voicedFractionPct": _metric(100.0 * voiced_frames / total_frames),
            }
            if _defined(f0_min) and _defined(f0_max) and not (
                p.pitch_floor_hz <= f0_min <= f0_max <= p.pitch_ceiling_hz
            ):
                notes.append("F0 min/max outside the analysis floor/ceiling — treat with caution.")
        result["pitchContour"] = _pitch_contour(pitch, p)
    except parselmouth.PraatError as exc:
        note = f"pitch analysis failed in Praat: {exc}"
        notes.append(note)
        result["f0"] = {"available": False, "note": note}
        result["pitchContour"] = {"available": False, "points": [], "sampleRateHz": p.contour_sample_hz, "pointCount": 0, "note": note}

    # ---------------- intensity (uncalibrated dB) ----------------
    try:
        intensity = call(sound, "To Intensity", p.intensity_minimum_pitch_hz, 0.0)
        i_mean = call(intensity, "Get mean", 0, 0, "energy")
        i_min = call(intensity, "Get minimum", 0, 0, "parabolic")
        i_max = call(intensity, "Get maximum", 0, 0, "parabolic")
        note = None
        if _defined(i_min) and i_min < -100.0:
            note = "minimum includes silence intervals (Praat reports their floor)"
        result["intensity"] = {
            "meanDb": _metric(i_mean),
            "minDb": _metric(i_min, note),
            "maxDb": _metric(i_max),
        }
    except parselmouth.PraatError as exc:
        note = f"intensity analysis failed in Praat: {exc}"
        notes.append(note)
        result["intensity"] = {"available": False, "note": note}

    # ---------------- periodicity: jitter / shimmer / pulse timing ----------------
    try:
        point_process = call(sound, "To PointProcess (periodic, cc)", p.pitch_floor_hz, p.point_process_ceiling_hz)
        pulse_count = call(point_process, "Get number of points")
        jitter_args = (0, 0, 0.0001, 0.02, 1.3)
        shimmer_args = (0, 0, 0.0001, 0.02, 1.3, 1.6)
        jitter_local = call(point_process, "Get jitter (local)", *jitter_args)
        jitter_local_abs = call(point_process, "Get jitter (local, absolute)", *jitter_args)
        shimmer_pairs = [sound, point_process]
        shimmer_local = call(shimmer_pairs, "Get shimmer (local)", *shimmer_args)
        shimmer_local_db = call(shimmer_pairs, "Get shimmer (local_dB)", *shimmer_args)
        shimmer_apq3 = call(shimmer_pairs, "Get shimmer (apq3)", *shimmer_args)
        shimmer_apq5 = call(shimmer_pairs, "Get shimmer (apq5)", *shimmer_args)
        shimmer_apq11 = call(shimmer_pairs, "Get shimmer (apq11)", *shimmer_args)
        shimmer_dda = call(shimmer_pairs, "Get shimmer (dda)", *shimmer_args)
        mean_period = call(point_process, "Get mean period", *jitter_args)
        stdev_period = call(point_process, "Get stdev period", *jitter_args)

        n_periods_note = None
        if _defined(pulse_count) and pulse_count < 4:
            n_periods_note = f"only {int(pulse_count)} pulses detected — cycle-to-cycle measures unreliable"
        result["jitter"] = {
            "localPct": _metric(100.0 * jitter_local if _defined(jitter_local) else None),
            "localAbsoluteUs": _metric(1_000_000.0 * jitter_local_abs if _defined(jitter_local_abs) else None),
            "note": n_periods_note,
        }
        result["shimmer"] = {
            "localPct": _metric(100.0 * shimmer_local if _defined(shimmer_local) else None),
            "localDb": _metric(shimmer_local_db),
            "apq3Pct": _metric(100.0 * shimmer_apq3 if _defined(shimmer_apq3) else None),
            "apq5Pct": _metric(100.0 * shimmer_apq5 if _defined(shimmer_apq5) else None),
            "apq11Pct": _metric(100.0 * shimmer_apq11 if _defined(shimmer_apq11) else None),
            "ddaPct": _metric(100.0 * shimmer_dda if _defined(shimmer_dda) else None),
            "note": n_periods_note,
        }
        result["timing"] = {
            "pulseCount": _metric(pulse_count),
            "meanPeriodMs": _metric(1000.0 * mean_period if _defined(mean_period) else None),
            "stdevPeriodMs": _metric(1000.0 * stdev_period if _defined(stdev_period) else None),
        }
    except parselmouth.PraatError as exc:
        note = f"periodicity analysis failed in Praat: {exc}"
        notes.append(note)
        result["jitter"] = {"available": False, "note": note}
        result["shimmer"] = {"available": False, "note": note}
        result["timing"] = {"available": False, "note": note}

    # ---------------- harmonicity (HNR) ----------------
    try:
        harmonicity = call(sound, "To Harmonicity (cc)", 0.01, p.pitch_floor_hz, 0.1, 1.0)
        hnr_mean = call(harmonicity, "Get mean", 0, 0)
        result["hnr"] = {"meanDb": _metric(hnr_mean)}
        if _defined(hnr_mean) and (hnr_mean < -10.0 or hnr_mean > 60.0):
            notes.append("HNR mean outside the usual [-10, 60] dB range — verify against the audio.")
    except parselmouth.PraatError as exc:
        note = f"harmonicity analysis failed in Praat: {exc}"
        notes.append(note)
        result["hnr"] = {"available": False, "note": note}

    # ---------------- formants F1–F4 ----------------
    try:
        formant = call(sound, "To Formant (burg)", 0.0, 5, p.formant_ceiling_hz, 0.025, 50)
        pulse_times = []
        try:
            point_process_ff = call(sound, "To PointProcess (periodic, cc)", p.pitch_floor_hz, p.point_process_ceiling_hz)
            n_points = call(point_process_ff, "Get number of points")
            if _defined(n_points):
                pulse_times = [float(call(point_process_ff, "Get time from index", i)) for i in range(1, int(n_points) + 1)]
        except parselmouth.PraatError:
            pass  # fall back to the even grid for medians
        sample_times = pulse_times if len(pulse_times) >= 5 else _sample_grid(0.0, duration_s, p.contour_sample_hz, p.contour_max_points)
        grid = _sample_grid(0.0, duration_s, p.contour_sample_hz, p.contour_max_points)

        medians = {}
        contours = {}
        for n in (1, 2, 3, 4):
            readings = [call(formant, "Get value at time", n, t, "Hertz", "Linear") for t in sample_times]
            valid = [float(v) for v in readings if _defined(v)]
            if len(valid) < MIN_FORMANT_READINGS:
                note = f"F{n}: fewer than {MIN_FORMANT_READINGS} valid readings ({len(valid)}) — median omitted"
                notes.append(note)
                medians[n] = {"available": False, "value": None, "note": note}
            else:
                median_value = float(np.median(valid))
                band = FORMANT_BANDS_HZ[n]
                note = None
                if not (band[0] <= median_value <= band[1]):
                    note = f"F{n} median {median_value:.1f} Hz outside the usual {band[0]:.0f}–{band[1]:.0f} Hz band — low confidence"
                medians[n] = _metric(median_value, note)
            contour_values = [call(formant, "Get value at time", n, t, "Hertz", "Linear") for t in grid]
            contours[n] = [round(float(v), 3) if _defined(v) else None for v in contour_values]
        result["formants"] = {
            "available": True,
            "f1Hz": medians[1],
            "f2Hz": medians[2],
            "f3Hz": medians[3],
            "f4Hz": medians[4],
            "contoursHz": {"sampleRateHz": p.contour_sample_hz, "pointCount": len(grid), "f1": contours[1], "f2": contours[2], "f3": contours[3], "f4": contours[4]},
        }
    except parselmouth.PraatError as exc:
        note = f"formant analysis failed in Praat: {exc}"
        notes.append(note)
        result["formants"] = {"available": False, "note": note}

    return result
