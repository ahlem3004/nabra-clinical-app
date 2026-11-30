"""
NABRA Praat analysis service — FastAPI application (M1).

Shape (per the approved architecture):
  - Stateless HTTP sidecar: bytes in (WAV), JSON out (measurements).
  - No database, no audio storage, no patient data of any kind. The NestJS
    API is the sole owner of data and calls this service only for jobs it
    has already authorized (consent + clinic isolation enforced THERE).
  - Auth: static service token via `Authorization: Bearer <token>` compared
    in constant time. The token comes from PRAAT_ANALYSIS_TOKEN; if it is
    not configured the analyze endpoint REFUSES (fail closed) — /health
    stays open for orchestration probes.
  - The service binds inside the internal container network only; it is
    never exposed publicly (compose responsibility, M4).
  - Audio bytes live only in request memory; they are never written to
    disk and never logged.
"""
from __future__ import annotations

import hmac
import os
import sys

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse

import analysis
from schemas import AnalyzeParamsModel, AnalyzeResponse, HealthResponse

SERVICE_NAME = "praat-analysis"
DEFAULT_MAX_BYTES = 26_214_400  # 25 MiB — mirrors AUDIO_MAX_UPLOAD_BYTES on the NestJS side

ACCEPTED_CONTENT_TYPES = {"audio/wav", "audio/x-wav", "application/octet-stream"}


def _max_bytes() -> int:
    raw = os.environ.get("PRAAT_ANALYSIS_MAX_BYTES", "")
    if raw.strip():
        try:
            value = int(raw)
            if value > 0:
                return value
        except ValueError:
            pass
    return DEFAULT_MAX_BYTES


def _service_token() -> str | None:
    token = os.environ.get("PRAAT_ANALYSIS_TOKEN", "")
    token = token.strip()
    return token or None


def create_app() -> FastAPI:
    app = FastAPI(
        title="NABRA Praat analysis service",
        description=(
            "Stateless Praat/Parselmouth acoustic-measurement sidecar for NABRA. "
            "Clinical decision-support measurements only — not a diagnosis."
        ),
        version="1.0.0",
    )

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            service=SERVICE_NAME,
            ready=True,
            engine=analysis.engine_versions(),
            python=sys.version.split()[0],
        )

    @app.post("/v1/analyze", response_model=AnalyzeResponse)
    async def analyze(
        request: Request,
        audio: UploadFile = File(...),
        params: str | None = Form(default=None),
    ) -> AnalyzeResponse:
        # ---- auth (fail closed when unconfigured) ----
        token = _service_token()
        if token is None:
            raise HTTPException(
                status_code=503,
                detail={"code": "service_unconfigured", "message": "Service token not configured; analysis disabled."},
            )
        authorization = request.headers.get("authorization", "")
        scheme, _, presented = authorization.partition(" ")
        if scheme.lower() != "bearer" or not presented or not hmac.compare_digest(presented.strip(), token):
            raise HTTPException(
                status_code=403,
                detail={"code": "forbidden", "message": "Invalid service token."},
            )

        # ---- size guard ----
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > _max_bytes():
            raise HTTPException(
                status_code=413,
                detail={"code": "payload_too_large", "message": f"Audio exceeds the {_max_bytes()} byte limit."},
            )

        # ---- media type guard ----
        content_type = (audio.content_type or "").split(";")[0].strip().lower()
        if content_type not in ACCEPTED_CONTENT_TYPES:
            raise HTTPException(
                status_code=415,
                detail={"code": "unsupported_media_type", "message": f"Unsupported media type '{content_type}'; expected audio/wav."},
            )

        # ---- parameter parsing (strict) ----
        try:
            parsed_params = AnalyzeParamsModel.model_validate_json(params) if params else AnalyzeParamsModel()
        except Exception as exc:
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_params", "message": f"Invalid analysis parameters: {exc}"},
            ) from exc

        # ---- audio bytes (memory only) ----
        data = await audio.read()
        if len(data) == 0:
            raise HTTPException(
                status_code=422,
                detail={"code": "empty_audio", "message": "Empty upload — no audio bytes received."},
            )
        if len(data) > _max_bytes():
            raise HTTPException(
                status_code=413,
                detail={"code": "payload_too_large", "message": f"Audio exceeds the {_max_bytes()} byte limit."},
            )

        # ---- analysis ----
        try:
            result = analysis.analyze_wav_bytes(data, analysis.AnalysisParams(**parsed_params.model_dump()))
        except analysis.AnalysisInputError as exc:
            raise HTTPException(status_code=422, detail={"code": exc.code, "message": exc.message}) from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"code": "invalid_params", "message": str(exc)}) from exc

        return AnalyzeResponse(**result)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        # Uniform error envelope: {"error": {"code", "message"}} — detail dicts
        # raised inside handlers are preserved; plain strings get a code by status.
        detail = exc.detail
        if isinstance(detail, dict) and "code" in detail:
            payload = detail
        else:
            codes = {403: "forbidden", 413: "payload_too_large", 415: "unsupported_media_type", 422: "invalid_request", 503: "service_unconfigured"}
            payload = {"code": codes.get(exc.status_code, "request_failed"), "message": str(detail)}
        return JSONResponse(status_code=exc.status_code, content={"error": payload})

    @app.exception_handler(Exception)
    async def unhandled(_: Request, exc: Exception) -> JSONResponse:
        # Never echo audio content or internals; log only the exception type.
        print(f"praat-analysis: unhandled error ({type(exc).__name__}) — no content logged", flush=True)
        return JSONResponse(
            status_code=500,
            content={"error": {"code": "internal_error", "message": "Internal analysis error."}},
        )

    return app


app = create_app()
