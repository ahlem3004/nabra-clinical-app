"""HTTP-layer tests: health, auth (fail-closed), size/media guards, strict
parameter validation, and the analyze round-trip — via FastAPI TestClient."""
from __future__ import annotations

import io
import json
import os
import wave

import numpy as np
import pytest

from tests.conftest import SERVICE_TOKEN, SR, _wav, sine

ENGINE_TOP_LEVEL_KEYS = {
    "engine",
    "algorithmId",
    "params",
    "notes",
    "duration",
    "f0",
    "pitchContour",
    "intensity",
    "jitter",
    "shimmer",
    "hnr",
    "timing",
    "formants",
}


def _authed(client, wav: bytes, **extra):
    return client.post(
        "/v1/analyze",
        files={"audio": ("recording.wav", wav, "audio/wav")},
        **extra,
    )


class TestHealth:
    def test_health_reports_engine_versions(self, client):
        response = client.get("/health")
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "ok"
        assert body["service"] == "praat-analysis"
        assert body["ready"] is True
        assert body["engine"]["parselmouth"] == "0.4.7"
        assert body["engine"]["praat"] != "unknown"
        assert body["python"]

    def test_health_needs_no_auth(self, unconfigured_client):
        assert unconfigured_client.get("/health").status_code == 200


class TestAuth:
    def test_unconfigured_token_fails_closed_503(self, unconfigured_client, sine_wav):
        response = unconfigured_client.post(
            "/v1/analyze",
            files={"audio": ("r.wav", sine_wav, "audio/wav")},
        )
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "service_unconfigured"

    def test_missing_token_403(self, client, sine_wav):
        response = client.post("/v1/analyze", files={"audio": ("r.wav", sine_wav, "audio/wav")})
        assert response.status_code == 403

    def test_wrong_token_403(self, client, sine_wav):
        response = client.post(
            "/v1/analyze",
            files={"audio": ("r.wav", sine_wav, "audio/wav")},
            headers={"Authorization": "Bearer wrong-token"},
        )
        assert response.status_code == 403

    def test_correct_token_accepted(self, client, sine_wav):
        response = _authed(client, sine_wav, headers={"Authorization": f"Bearer {SERVICE_TOKEN}"})
        assert response.status_code == 200


class TestMediaAndSize:
    def test_wrong_media_type_415(self, client, sine_wav):
        response = client.post(
            "/v1/analyze",
            files={"audio": ("r.txt", sine_wav, "text/plain")},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 415
        assert response.json()["error"]["code"] == "unsupported_media_type"

    def test_empty_upload_422(self, client):
        response = client.post(
            "/v1/analyze",
            files={"audio": ("r.wav", b"", "audio/wav")},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "empty_audio"

    def test_oversize_413(self, monkeypatch, sine_wav):
        monkeypatch.setenv("PRAAT_ANALYSIS_TOKEN", SERVICE_TOKEN)
        monkeypatch.setenv("PRAAT_ANALYSIS_MAX_BYTES", "1000")
        from app import create_app

        client = __import__("fastapi.testclient", fromlist=["TestClient"]).TestClient(create_app())
        response = client.post(
            "/v1/analyze",
            files={"audio": ("r.wav", sine_wav, "audio/wav")},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 413
        assert response.json()["error"]["code"] == "payload_too_large"

    def test_corrupt_wav_422_invalid_audio(self, client):
        response = client.post(
            "/v1/analyze",
            files={"audio": ("r.wav", b"RIFFxxxxWAVEgarbage-not-a-real-wav-structure" * 5, "audio/wav")},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 422
        body = response.json()
        assert body["error"]["code"] == "invalid_audio"


class TestParamsValidation:
    def test_unknown_param_rejected_422(self, client, sine_wav):
        response = _authed(
            client,
            sine_wav,
            data={"params": json.dumps({"role": "OWNER"})},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 422

    def test_malformed_json_422(self, client, sine_wav):
        response = _authed(
            client,
            sine_wav,
            data={"params": "{not-json"},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 422

    def test_floor_above_ceiling_422(self, client, sine_wav):
        response = _authed(
            client,
            sine_wav,
            data={"params": json.dumps({"pitch_floor_hz": 500.0, "pitch_ceiling_hz": 75.0})},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 422

    def test_valid_params_echoed_for_provenance(self, client, sine_wav):
        params = {"formant_ceiling_hz": 5000.0, "pitch_floor_hz": 60.0}
        response = _authed(
            client,
            sine_wav,
            data={"params": json.dumps(params)},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 200
        assert response.json()["params"]["formant_ceiling_hz"] == 5000.0
        assert response.json()["params"]["pitch_floor_hz"] == 60.0


class TestAnalyzeRoundTrip:
    def test_success_response_structure(self, client, sine_wav):
        response = _authed(client, sine_wav, headers={"Authorization": f"Bearer {SERVICE_TOKEN}"})
        assert response.status_code == 200
        body = response.json()
        assert set(body.keys()) == ENGINE_TOP_LEVEL_KEYS
        assert body["engine"]["parselmouth"] == "0.4.7"
        assert body["duration"]["available"] is True
        assert body["f0"]["meanHz"]["available"] is True
        assert abs(body["f0"]["meanHz"]["value"] - 150.0) <= 2.0
        assert body["jitter"]["localPct"]["available"] is True
        assert body["shimmer"]["localPct"]["available"] is True
        assert body["hnr"]["meanDb"]["available"] is True
        assert body["formants"]["available"] is True
        assert any("not a diagnosis" in n for n in body["notes"])

    def test_silence_round_trip_is_explicitly_unavailable(self, client, silence_wav):
        response = _authed(client, silence_wav, headers={"Authorization": f"Bearer {SERVICE_TOKEN}"})
        assert response.status_code == 200
        body = response.json()
        assert body["f0"]["available"] is False
        assert body["jitter"]["available"] is False
        assert body["intensity"]["available"] is False

    def test_octet_stream_content_type_accepted(self, client, sine_wav):
        response = client.post(
            "/v1/analyze",
            files={"audio": ("r.wav", sine_wav, "application/octet-stream")},
            headers={"Authorization": f"Bearer {SERVICE_TOKEN}"},
        )
        assert response.status_code == 200

    def test_response_never_echoes_audio_bytes(self, client, sine_wav):
        response = _authed(client, sine_wav, headers={"Authorization": f"Bearer {SERVICE_TOKEN}"})
        raw = response.text
        # audio was a pure sine — its raw PCM bytes must not appear anywhere
        assert sine_wav[:64].hex() not in raw
        assert "RIFF" not in raw
