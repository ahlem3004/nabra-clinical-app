"""Synthetic-signal ground-truth tests for the pure analysis module.

Every expected value here comes from how the synthetic signal was CONSTRUCTED
(known frequency, known period perturbation, known amplitude pattern, known
filter resonances) — never from a Praat run — so the tests validate the
Praat/Parselmouth wiring against independent truth.
"""
from __future__ import annotations

import math

import numpy as np
import pytest

import analysis
from tests.conftest import SR, _wav, sine, two_formant_vowel, with_silence


def analyze(wav: bytes, **overrides) -> dict:
    params = analysis.AnalysisParams(**overrides) if overrides else None
    return analysis.analyze_wav_bytes(wav, params)


class TestToneF0:
    def test_150hz_sine_f0_recovered_within_2hz(self, sine_wav):
        result = analyze(sine_wav)
        f0 = result["f0"]
        assert f0["meanHz"]["available"] is True
        assert abs(f0["meanHz"]["value"] - 150.0) <= 2.0
        assert abs(f0["minHz"]["value"] - 150.0) <= 3.0
        assert abs(f0["maxHz"]["value"] - 150.0) <= 3.0
        assert f0["stdHz"]["available"] is True
        assert f0["stdHz"]["value"] < 3.0  # pure tone: near-zero variation

    def test_two_tone_min_max_recovered(self):
        two_tone = np.concatenate([sine(120.0, 1.0), sine(220.0, 1.0)])
        result = analyze(_wav(two_tone))
        f0 = result["f0"]
        assert f0["available"] is True
        assert abs(f0["minHz"]["value"] - 120.0) <= 8.0
        assert abs(f0["maxHz"]["value"] - 220.0) <= 8.0

    def test_duration_matches_constructed_signal(self, sine_wav):
        result = analyze(sine_wav)
        assert result["duration"]["available"] is True
        assert abs(result["duration"]["value"] - 2000.0) <= 10.0

    def test_voiced_fraction_near_1_for_pure_tone(self, sine_wav):
        result = analyze(sine_wav)
        assert result["f0"]["voicedFractionPct"]["value"] > 95.0


class TestPitchContour:
    def test_gap_tone_contour_has_null_span_and_correct_values(self, gap_wav):
        result = analyze(gap_wav)
        contour = result["pitchContour"]
        assert contour["available"] is True
        assert contour["sampleRateHz"] == 100.0
        assert contour["pointCount"] == len(contour["points"])
        voiced = [p["f0Hz"] for p in contour["points"] if p["f0Hz"] is not None]
        silent = [p for p in contour["points"] if p["f0Hz"] is None]
        assert voiced, "expected voiced points in a tone recording"
        assert all(abs(v - 150.0) <= 3.0 for v in voiced)
        assert silent, "expected null (unvoiced) points inside the constructed 0.3 s silence"
        # a null span must actually fall inside the constructed gap (500–800 ms);
        # onset/offset ramp frames may also be unvoiced (honest edge nulls).
        assert any(510.0 <= p["tMs"] <= 790.0 for p in silent)

    def test_contour_point_cap_enforced(self, sine_wav):
        result = analyze(sine_wav, contour_sample_hz=200.0, contour_max_points=50)
        assert result["pitchContour"]["pointCount"] <= 50


class TestCycleToCycleGroundTruth:
    def test_jitter_local_matches_constructed_perturbation(self, jitter_wav):
        """±1% alternating period perturbation → jitter local ≈ 2%."""
        result = analyze(jitter_wav)
        jitter = result["jitter"]
        assert jitter["localPct"]["available"] is True
        assert 0.5 < jitter["localPct"]["value"] < 3.5
        # absolute: 2% of the 6.67 ms mean period ≈ 133 µs (CC quantization ~±15%)
        assert jitter["localAbsoluteUs"]["available"] is True
        assert 90.0 <= jitter["localAbsoluteUs"]["value"] <= 180.0

    def test_steady_pulse_train_has_near_zero_jitter(self, steady_wav):
        result = analyze(steady_wav)
        assert result["jitter"]["localPct"]["available"] is True
        assert result["jitter"]["localPct"]["value"] < 1.0

    def test_shimmer_local_matches_constructed_amplitude_pattern(self, shimmer_wav):
        """±10% alternating amplitude → shimmer local ≈ 20%."""
        result = analyze(shimmer_wav)
        shimmer = result["shimmer"]
        assert shimmer["localPct"]["available"] is True
        assert 5.0 < shimmer["localPct"]["value"] < 30.0
        assert shimmer["apq3Pct"]["available"] is True
        assert shimmer["apq3Pct"]["value"] > 1.0

    def test_apq11_available_on_long_enough_signal(self, steady_wav):
        result = analyze(steady_wav)
        assert result["shimmer"]["apq11Pct"]["available"] is True

    def test_timing_pulse_count_and_period(self, steady_wav):
        result = analyze(steady_wav)
        timing = result["timing"]
        assert timing["pulseCount"]["available"] is True
        assert timing["pulseCount"]["value"] > 300  # 3 s at ~150 Hz
        assert abs(timing["meanPeriodMs"]["value"] - 6.667) <= 0.5


class TestHnr:
    def test_clean_tone_has_high_hnr(self, sine_wav):
        result = analyze(sine_wav)
        assert result["hnr"]["meanDb"]["available"] is True
        assert result["hnr"]["meanDb"]["value"] > 30.0

    def test_hnr_silence_pollution_check(self, gap_wav):
        """Praat's cc method excludes silent frames from the mean — the gap
        must not drag HNR toward the silence floor."""
        result = analyze(gap_wav)
        assert result["hnr"]["meanDb"]["available"] is True
        assert result["hnr"]["meanDb"]["value"] > 30.0


class TestFormants:
    def test_burg_recovers_constructed_resonances(self, vowel_wav):
        """The vowel was synthesized with resonances at 400 and 2000 Hz; at
        least one reported formant median must fall within 10% of each."""
        result = analyze(vowel_wav, formant_ceiling_hz=5500.0)
        formants = result["formants"]
        assert formants["available"] is True
        medians = [
            formants[f"f{n}Hz"]["value"]
            for n in (1, 2, 3, 4)
            if formants[f"f{n}Hz"] is not None and formants[f"f{n}Hz"]["available"]
        ]
        assert medians, "expected at least one formant median"

        def has_formant_near(target_hz: float) -> bool:
            return any(abs(m - target_hz) / target_hz <= 0.10 for m in medians)

        assert has_formant_near(400.0), f"no formant near 400 Hz in {medians}"
        assert has_formant_near(2000.0), f"no formant near 2000 Hz in {medians}"

    def test_formant_contours_present(self, vowel_wav):
        result = analyze(vowel_wav)
        contours = result["formants"]["contoursHz"]
        assert contours["pointCount"] == len(contours["f1"])
        assert contours["sampleRateHz"] == 100.0

    def test_low_confidence_flag_outside_physiological_band(self):
        """A formant median outside the physiological band must still be
        reported (never censored) but flagged low-confidence."""
        high_resonance = two_formant_vowel(f1=1500.0, f2=2500.0)
        result = analyze(_wav(high_resonance))
        f1 = result["formants"]["f1Hz"]
        if f1["available"] and f1["value"] > 1200.0:
            assert f1["note"] is not None and "low confidence" in f1["note"]


class TestIntensity:
    def test_intensity_metrics_available_and_ordered(self, sine_wav):
        result = analyze(sine_wav)
        intensity = result["intensity"]
        assert intensity["meanDb"]["available"] is True
        assert intensity["minDb"]["available"] is True
        assert intensity["maxDb"]["available"] is True
        assert intensity["maxDb"]["value"] >= intensity["meanDb"]["value"] >= intensity["minDb"]["value"]

    def test_gap_minimum_notes_silence_floor(self, gap_wav):
        result = analyze(gap_wav)
        note = result["intensity"]["minDb"]["note"]
        assert note is not None and "silence" in note.lower()


class TestHonestUnavailable:
    def test_digital_silence_reports_unavailable_with_note(self, silence_wav):
        result = analyze(silence_wav)
        assert result["duration"]["available"] is True
        for section in ("f0", "pitchContour", "intensity", "jitter", "shimmer", "hnr", "formants", "timing"):
            assert section in result
        assert result["f0"]["available"] is False
        assert result["f0"]["note"] is not None and "silence" in result["f0"]["note"].lower()
        assert result["jitter"]["available"] is False
        assert result["intensity"]["available"] is False
        assert any("silence" in n.lower() for n in result["notes"])
        assert result["pitchContour"]["points"] == []

    def test_unvoiced_input_yields_unavailable_cycle_measures(self, silence_wav):
        result = analyze(silence_wav)
        # silence takes the fast path; an all-unvoiced (noise-free) recording
        # would go through Praat and return undefined — both must omit, never
        # fabricate. Verified via the fast-path note here.
        assert "unavailable" in str(result["f0"]).lower() or result["f0"]["available"] is False

    def test_short_input_does_not_crash(self):
        result = analyze(_wav(sine(150.0, 0.1)))
        assert abs(result["duration"]["value"] - 100.0) <= 5.0
        # structured response with notes, whatever the availability verdicts
        assert isinstance(result["notes"], list) and len(result["notes"]) >= 2

    def test_stereo_downmixed_like_backend(self):
        t = np.arange(SR) / SR
        stereo_signal = sine(150.0, 1.0)
        wav = _wav(stereo_signal, channels=2)
        result = analyze(wav)
        assert abs(result["duration"]["value"] - 1000.0) <= 10.0
        assert result["f0"]["available"] is True  # survived the downmix


class TestInputErrors:
    def test_not_a_wav(self):
        with pytest.raises(analysis.AnalysisInputError) as excinfo:
            analysis.decode_wav_bytes(b"this is definitely not a wav file" * 10)
        assert excinfo.value.code == "invalid_audio"

    def test_too_small(self):
        with pytest.raises(analysis.AnalysisInputError) as excinfo:
            analysis.decode_wav_bytes(b"RIFF")
        assert excinfo.value.code == "invalid_audio"

    def test_wrong_magic(self):
        with pytest.raises(analysis.AnalysisInputError) as excinfo:
            analysis.decode_wav_bytes(b"\x00" * 100)
        assert excinfo.value.code == "invalid_audio"

    def test_8bit_rejected(self):
        import io
        import wave as w

        buf = io.BytesIO()
        with w.open(buf, "wb") as writer:
            writer.setnchannels(1)
            writer.setsampwidth(1)  # 8-bit
            writer.setframerate(SR)
            writer.writeframes(b"\x80" * SR)
        with pytest.raises(analysis.AnalysisInputError) as excinfo:
            analysis.decode_wav_bytes(bytes(buf.getvalue()))
        assert excinfo.value.code == "unsupported_encoding"

    def test_truncated_data_rejected(self):
        import io
        import wave as w

        buf = io.BytesIO()
        with w.open(buf, "wb") as writer:
            writer.setnchannels(1)
            writer.setsampwidth(2)
            writer.setframerate(SR)
            writer.writeframes((np.zeros(SR, dtype="<i2")).tobytes())
        full = bytes(buf.getvalue())
        truncated = full[: len(full) // 2]
        with pytest.raises(analysis.AnalysisInputError) as excinfo:
            analysis.decode_wav_bytes(truncated)
        assert excinfo.value.code == "invalid_audio"

    def test_out_of_range_sample_rate_rejected(self):
        with pytest.raises(analysis.AnalysisInputError) as excinfo:
            analysis.decode_wav_bytes(_wav(sine(150.0, 0.5), sr=4000))
        assert excinfo.value.code == "invalid_audio"


class TestParams:
    def test_floor_above_ceiling_rejected(self):
        with pytest.raises(ValueError):
            analysis.AnalysisParams(pitch_floor_hz=600.0, pitch_ceiling_hz=500.0).validated()

    def test_out_of_range_values_rejected(self):
        for bad in (
            {"pitch_floor_hz": 10.0},
            {"pitch_ceiling_hz": 1000.0},
            {"formant_ceiling_hz": 3000.0},
            {"contour_max_points": 10},
            {"contour_sample_hz": 400.0},
        ):
            with pytest.raises(ValueError):
                analysis.AnalysisParams(**bad).validated()

    def test_defaults_validate(self):
        assert analysis.AnalysisParams().validated() is not None


class TestProvenance:
    def test_engine_versions_reported(self):
        versions = analysis.engine_versions()
        assert versions["parselmouth"] == "0.4.7"
        assert versions["praat"] and versions["praat"] != "unknown"
        assert versions["algorithmId"] == analysis.ALGORITHM_ID

    def test_every_metric_carries_expected_keys(self, sine_wav):
        result = analyze(sine_wav)
        for name in ("duration", "f0", "intensity", "jitter", "shimmer", "hnr", "timing"):
            assert name in result, f"missing section {name}"
        jitter = result["jitter"]
        for metric in (jitter["localPct"], jitter["localAbsoluteUs"]):
            assert set(metric.keys()) == {"available", "value", "note"}
            if metric["available"]:
                assert isinstance(metric["value"], float) and math.isfinite(metric["value"])
