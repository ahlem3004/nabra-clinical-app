"""Shared fixtures: synthetic-signal builders (16 kHz mono 16-bit PCM WAV,
matching the NestJS upload contract) and an API client with auth configured."""
from __future__ import annotations

import io
import math
import os
import wave

import numpy as np
import pytest
from fastapi.testclient import TestClient

SERVICE_TOKEN = "test-service-token-0123456789abcdef0123456789abcdef"

SR = 16000


def _wav(samples: np.ndarray, sr: int = SR, channels: int = 1) -> bytes:
    """Encode float samples [-1, 1] as 16-bit PCM WAV (mono or stereo)."""
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
    if channels == 2:
        pcm = np.repeat(pcm.reshape(1, -1), 2, axis=0).reshape(-1)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return bytes(buf.getvalue())


def sine(freq_hz: float, dur_s: float, sr: int = SR, amp: float = 0.5) -> np.ndarray:
    t = np.arange(int(sr * dur_s)) / sr
    return amp * np.sin(2 * np.pi * freq_hz * t)


def with_silence(sig: np.ndarray, silence_s: float, sr: int = SR) -> np.ndarray:
    return np.concatenate([sig, np.zeros(int(sr * silence_s))])


def click_train(
    period_s: float,
    dur_s: float,
    jitter_fn=None,
    amp_fn=None,
    pulse_ms: float = 1.0,
    sr: int = SR,
) -> np.ndarray:
    """Sharp, well-separated glottal-style pulses with per-pulse period and
    amplitude control — unambiguous peaks for cycle-to-cycle measures."""
    out = np.zeros(int(dur_s * sr))
    t = 0.5 * pulse_ms / 1000
    while t < dur_s - pulse_ms / 1000:
        p = period_s * (1.0 + (jitter_fn(t) if jitter_fn else 0.0))
        a = amp_fn(t) if amp_fn else 1.0
        n = max(2, int(pulse_ms / 1000 * sr))
        start = int(t * sr)
        for i in range(min(n, len(out) - start)):
            out[start + i] += a * math.sin(math.pi * i / n) ** 2
        t += p
    return out


def _resonator(sig: np.ndarray, f: float, bw: float, sr: int) -> np.ndarray:
    """Two-pole digital resonator (standard source-filter building block)."""
    r = math.exp(-math.pi * bw / sr)
    theta = 2 * math.pi * f / sr
    a1 = 2 * r * math.cos(theta)
    a2 = -(r * r)
    y = np.zeros_like(sig)
    for i in range(2, len(sig)):
        y[i] = sig[i] + a1 * y[i - 1] + a2 * y[i - 2]
    return y


def two_formant_vowel(f0: float = 100.0, f1: float = 400.0, f2: float = 2000.0, dur_s: float = 2.0, sr: int = SR) -> np.ndarray:
    """Impulse train at f0 through two resonances — F1/F2 are KNOWN ground
    truth because we built the filter; Burg LPC must recover them."""
    out = np.zeros(int(dur_s * sr))
    period = int(sr / f0)
    for start in range(period, len(out) - period, period):
        out[start] = 1.0
    y = _resonator(_resonator(out, f1, 70.0, sr), f2, 180.0, sr)
    peak = np.max(np.abs(y))
    return y / peak * 0.5 if peak > 0 else y


@pytest.fixture(scope="session")
def sine_wav() -> bytes:
    return _wav(sine(150.0, 2.0))


@pytest.fixture(scope="session")
def gap_wav() -> bytes:
    """0.5 s tone + 0.3 s silence + 0.5 s tone (unvoiced gap for the contour)."""
    return _wav(with_silence(sine(150.0, 0.5), 0.3))


@pytest.fixture(scope="session")
def silence_wav() -> bytes:
    return _wav(np.zeros(int(SR * 1.0)))


@pytest.fixture(scope="session")
def jitter_wav() -> bytes:
    """Alternating ±1% period perturbation → expected jitter (local) ≈ 2%."""
    return _wav(click_train(1 / 150.0, 3.0, jitter_fn=lambda t: 0.01 if round(t * 150) % 2 else -0.01))


@pytest.fixture(scope="session")
def steady_wav() -> bytes:
    return _wav(click_train(1 / 150.0, 3.0))


@pytest.fixture(scope="session")
def shimmer_wav() -> bytes:
    """Alternating ±10% amplitude → expected shimmer (local) ≈ 20%."""
    return _wav(click_train(1 / 150.0, 3.0, amp_fn=lambda t: 1.1 if round(t * 150) % 2 else 0.9))


@pytest.fixture(scope="session")
def vowel_wav() -> bytes:
    return _wav(two_formant_vowel())


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("PRAAT_ANALYSIS_TOKEN", SERVICE_TOKEN)
    from app import create_app

    return TestClient(create_app())


@pytest.fixture()
def unconfigured_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.delenv("PRAAT_ANALYSIS_TOKEN", raising=False)
    from app import create_app

    return TestClient(create_app())
