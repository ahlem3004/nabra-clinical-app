"""Pydantic schemas for the NABRA Praat analysis service (M1 API surface).

Extra fields are FORBIDDEN everywhere (fail-closed, mirroring the NestJS
validation-pipe conventions) so a caller can never smuggle parameters the
service has not audited.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AnalyzeParamsModel(BaseModel):
    """Request-side analysis parameters (all optional; Voice-Report defaults)."""

    model_config = ConfigDict(extra="forbid")

    pitch_floor_hz: float = Field(default=75.0, ge=50.0, le=150.0)
    pitch_ceiling_hz: float = Field(default=500.0, ge=200.0, le=800.0)
    point_process_ceiling_hz: float = Field(default=600.0, ge=50.0, le=800.0)
    intensity_minimum_pitch_hz: float = Field(default=100.0, ge=50.0, le=200.0)
    formant_ceiling_hz: float = Field(default=5500.0, ge=4000.0, le=6000.0)
    contour_sample_hz: float = Field(default=100.0, ge=50.0, le=200.0)
    contour_max_points: int = Field(default=800, ge=50, le=2000)

    @model_validator(mode="after")
    def _floor_below_ceiling(self) -> "AnalyzeParamsModel":
        if self.pitch_floor_hz >= self.pitch_ceiling_hz:
            raise ValueError("pitch_floor_hz must be below pitch_ceiling_hz")
        return self


class Metric(BaseModel):
    """A single measurement: either available with a numeric value, or
    explicitly unavailable with an explanatory note. Never fabricated."""

    model_config = ConfigDict(extra="forbid")

    available: bool
    value: float | None = None
    note: str | None = None


class ContourPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tMs: float
    f0Hz: float | None = None
    strength: float | None = None


class PitchContour(BaseModel):
    model_config = ConfigDict(extra="forbid")

    available: bool
    sampleRateHz: float
    pointCount: int
    points: list[ContourPoint]
    note: str | None = None


class F0Block(BaseModel):
    model_config = ConfigDict(extra="forbid")

    meanHz: Metric | None = None
    minHz: Metric | None = None
    maxHz: Metric | None = None
    stdHz: Metric | None = None
    voicedFractionPct: Metric | None = None
    available: bool = True
    note: str | None = None


class IntensityBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    meanDb: Metric | None = None
    minDb: Metric | None = None
    maxDb: Metric | None = None
    available: bool = True
    note: str | None = None


class JitterBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    localPct: Metric | None = None
    localAbsoluteUs: Metric | None = None
    available: bool = True
    note: str | None = None


class ShimmerBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    localPct: Metric | None = None
    localDb: Metric | None = None
    apq3Pct: Metric | None = None
    apq5Pct: Metric | None = None
    apq11Pct: Metric | None = None
    ddaPct: Metric | None = None
    available: bool = True
    note: str | None = None


class HnrBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    meanDb: Metric | None = None
    available: bool = True
    note: str | None = None


class TimingBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pulseCount: Metric | None = None
    meanPeriodMs: Metric | None = None
    stdevPeriodMs: Metric | None = None
    available: bool = True
    note: str | None = None


class FormantBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    f1Hz: Metric | None = None
    f2Hz: Metric | None = None
    f3Hz: Metric | None = None
    f4Hz: Metric | None = None
    contoursHz: dict | None = None
    available: bool = True
    note: str | None = None


class EngineVersions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    parselmouth: str
    praat: str
    algorithmId: str


class AnalyzeResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    engine: EngineVersions
    algorithmId: str
    params: dict
    notes: list[str]
    duration: Metric
    f0: F0Block | None = None
    pitchContour: PitchContour | None = None
    intensity: IntensityBlock | None = None
    jitter: JitterBlock | None = None
    shimmer: ShimmerBlock | None = None
    hnr: HnrBlock | None = None
    timing: TimingBlock | None = None
    formants: FormantBlock | None = None


class HealthResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ok"]
    service: Literal["praat-analysis"]
    ready: bool
    engine: EngineVersions
    python: str


class ErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    error: dict
