/**
 * Types for the Praat-analysis sidecar response (mirrors
 * services/praat-analysis/schemas.py). The response is validated
 * structurally by praat-analysis.client.ts before use; every individual
 * measurement is still treated as possibly-unavailable by the mapper.
 */

export interface PraatMetricJson {
  available: boolean;
  value: number | null;
  note: string | null;
}

export interface PraatEngineVersionsJson {
  parselmouth: string;
  praat: string;
  algorithmId: string;
}

export interface PraatContourPointJson {
  tMs: number;
  f0Hz: number | null;
  strength: number | null;
}

export interface PraatPitchContourJson {
  available: boolean;
  sampleRateHz: number;
  pointCount: number;
  points: PraatContourPointJson[];
  note: string | null;
}

export interface PraatAnalysisResult {
  engine: PraatEngineVersionsJson;
  algorithmId: string;
  params: Record<string, number>;
  notes: string[];
  duration: PraatMetricJson;
  f0: {
    available: boolean;
    note?: string | null;
    meanHz?: PraatMetricJson;
    minHz?: PraatMetricJson;
    maxHz?: PraatMetricJson;
    stdHz?: PraatMetricJson;
    voicedFractionPct?: PraatMetricJson;
  };
  pitchContour: PraatPitchContourJson;
  intensity: {
    available: boolean;
    note?: string | null;
    meanDb?: PraatMetricJson;
    minDb?: PraatMetricJson;
    maxDb?: PraatMetricJson;
  };
  jitter: {
    available: boolean;
    note?: string | null;
    localPct?: PraatMetricJson;
    localAbsoluteUs?: PraatMetricJson;
  };
  shimmer: {
    available: boolean;
    note?: string | null;
    localPct?: PraatMetricJson;
    localDb?: PraatMetricJson;
    apq3Pct?: PraatMetricJson;
    apq5Pct?: PraatMetricJson;
    apq11Pct?: PraatMetricJson;
    ddaPct?: PraatMetricJson;
  };
  hnr: {
    available: boolean;
    note?: string | null;
    meanDb?: PraatMetricJson;
  };
  timing: {
    available?: boolean;
    note?: string | null;
    pulseCount?: PraatMetricJson;
    meanPeriodMs?: PraatMetricJson;
    stdevPeriodMs?: PraatMetricJson;
  };
  formants: {
    available: boolean;
    note?: string | null;
    f1Hz?: PraatMetricJson;
    f2Hz?: PraatMetricJson;
    f3Hz?: PraatMetricJson;
    f4Hz?: PraatMetricJson;
    contoursHz?: {
      sampleRateHz: number;
      pointCount: number;
      f1: (number | null)[];
      f2: (number | null)[];
      f3: (number | null)[];
      f4: (number | null)[];
    };
  };
}
