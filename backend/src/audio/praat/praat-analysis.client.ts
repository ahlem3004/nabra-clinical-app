/**
 * HTTP client for the NABRA Praat-analysis sidecar (services/praat-analysis,
 * Parselmouth/Praat via Python/FastAPI).
 *
 * Contract (verified against the real FastAPI endpoint):
 *   POST {baseUrl}/v1/analyze
 *     multipart/form-data with EXACTLY the field names the endpoint accepts:
 *       audio  — file part, Content-Type audio/wav (16-bit PCM WAV)
 *       params — OPTIONAL text part, a JSON object string (snake_case keys)
 *     Authorization: Bearer <PRAAT_ANALYSIS_TOKEN>
 *   200 → JSON measurement payload (see schemas.py);
 *   403/503 → auth/config failures; 422 → invalid audio or params;
 *   413/415 → size / media-type rejections.
 *
 * HARD RULES (M2 requirements):
 *   - ONE attempt per call: NO automatic retries (a retry would duplicate
 *     work and mask a broken deployment; the worker records UNAVAILABLE).
 *   - Timeout enforced via AbortSignal — the call never hangs the DSP worker.
 *   - Audio bytes and the token are NEVER logged; error messages carry only
 *     status codes and error codes from the sidecar envelope.
 *   - The response shape is validated before it reaches the metrics mapper —
 *     a malformed sidecar response can never be mistaken for measurements.
 */
import type { PraatAnalysisResult } from './praat-types.js';

export type PraatAnalysisErrorCode =
  | 'auth'
  | 'unavailable'
  | 'timeout'
  | 'invalid_response'
  | 'request_rejected'
  | 'config';

export class PraatAnalysisError extends Error {
  constructor(
    message: string,
    public readonly code: PraatAnalysisErrorCode,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'PraatAnalysisError';
  }
}

/** Parameters sent to the sidecar (camelCase here; converted to the
 *  sidecar's snake_case `params` JSON part inside this client — the FastAPI
 *  model `AnalyzeParamsModel` uses snake_case fields with extra='forbid', so
 *  camelCase keys would be REJECTED with 422 invalid_params). */
export interface PraatAnalyzeParams {
  pitchFloorHz?: number;
  pitchCeilingHz?: number;
  pointProcessCeilingHz?: number;
  intensityMinimumPitchHz?: number;
  formantCeilingHz?: number;
  contourSampleHz?: number;
  contourMaxPoints?: number;
}

/** Explicit (not reflective) camelCase → snake_case conversion so the wire
 *  format is pinned to the sidecar contract and cannot drift silently. */
export function toSidecarParams(params: PraatAnalyzeParams): Record<string, number> {
  const mapping: Record<keyof PraatAnalyzeParams, string> = {
    pitchFloorHz: 'pitch_floor_hz',
    pitchCeilingHz: 'pitch_ceiling_hz',
    pointProcessCeilingHz: 'point_process_ceiling_hz',
    intensityMinimumPitchHz: 'intensity_minimum_pitch_hz',
    formantCeilingHz: 'formant_ceiling_hz',
    contourSampleHz: 'contour_sample_hz',
    contourMaxPoints: 'contour_max_points',
  };
  const out: Record<string, number> = {};
  for (const [key, snake] of Object.entries(mapping) as [keyof PraatAnalyzeParams, string][]) {
    const value = params[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[snake] = value;
  }
  return out;
}

export interface PraatAnalysisClientOptions {
  baseUrl: string;
  token: string;
  timeoutMs: number;
  /** Injectable fetch for unit tests (defaults to the global fetch). */
  fetchImpl?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Valid metric envelope: {available, value, note} with a finite value when
 *  available — anything else is an invalid sidecar response. */
function isValidMetric(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.available !== 'boolean') return false;
  if (value.note !== null && typeof value.note !== 'string') return false;
  if (!value.available) return value.value === null;
  return typeof value.value === 'number' && Number.isFinite(value.value);
}

function requireMetric(container: Record<string, unknown>, key: string): void {
  if (!isValidMetric(container[key])) {
    throw new PraatAnalysisError(`Invalid sidecar response: '${key}' is not a valid measurement envelope.`, 'invalid_response');
  }
}

/** Structural validation of the sidecar payload (defensive; the mapper
 *  additionally treats every individual metric as optional). */
export function validatePraatAnalysisPayload(payload: unknown): PraatAnalysisResult {
  if (!isRecord(payload)) {
    throw new PraatAnalysisError('Invalid sidecar response: expected a JSON object.', 'invalid_response');
  }
  const engine = payload.engine;
  if (!isRecord(engine) || typeof engine.parselmouth !== 'string' || typeof engine.praat !== 'string') {
    throw new PraatAnalysisError("Invalid sidecar response: missing 'engine' provenance.", 'invalid_response');
  }
  for (const key of ['duration', 'f0', 'intensity', 'jitter', 'shimmer', 'hnr', 'formants']) {
    if (!isRecord(payload[key])) {
      throw new PraatAnalysisError(`Invalid sidecar response: missing '${key}' block.`, 'invalid_response');
    }
  }
  requireMetric(payload, 'duration');
  const hnr = payload.hnr as Record<string, unknown>;
  if (!isValidMetric(hnr.meanDb)) {
    throw new PraatAnalysisError("Invalid sidecar response: 'hnr.meanDb' is not a valid measurement envelope.", 'invalid_response');
  }
  const contour = payload.pitchContour;
  if (!isRecord(contour) || !Array.isArray(contour.points)) {
    throw new PraatAnalysisError("Invalid sidecar response: missing 'pitchContour.points'.", 'invalid_response');
  }
  return payload as unknown as PraatAnalysisResult;
}

export class PraatAnalysisClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PraatAnalysisClientOptions) {
    const baseUrl = options.baseUrl.trim().replace(/\/+$/, '');
    // Fail closed on construction: a client without a real token or URL must
    // never exist (the module factory only builds one when env validation
    // passed, but the client defends itself too).
    let parsed: URL;
    try {
      parsed = new URL(baseUrl);
    } catch {
      throw new PraatAnalysisError('PRAAT_ANALYSIS_URL is not a valid URL.', 'config');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new PraatAnalysisError('PRAAT_ANALYSIS_URL must use the http or https scheme.', 'config');
    }
    if (!options.token || options.token.length < 32) {
      throw new PraatAnalysisError('PRAAT_ANALYSIS_TOKEN must be at least 32 characters.', 'config');
    }
    if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 1000 || options.timeoutMs > 60_000) {
      throw new PraatAnalysisError('PRAAT_ANALYSIS_TIMEOUT_MS must be an integer between 1000 and 60000.', 'config');
    }
    this.baseUrl = baseUrl;
    this.token = options.token;
    this.timeoutMs = options.timeoutMs;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  /**
   * Sends ONE analysis request. The audio bytes travel only inside this
   * call's request body; nothing about them is logged, cached, or retried.
   */
  async analyzeWav(wavBytes: Uint8Array, params: PraatAnalyzeParams = {}): Promise<PraatAnalysisResult> {
    const form = new FormData();
    // Field name + content type MUST match the FastAPI endpoint
    // (files={"audio": ...}, accepted content types audio/wav | audio/x-wav |
    // application/octet-stream).
    // Runtime Blob accepts any TypedArray part; the cast satisfies the DOM
    // BlobPart typing (ArrayBufferLike vs ArrayBuffer variance only).
    form.append('audio', new Blob([wavBytes as unknown as BlobPart], { type: 'audio/wav' }), 'recording.wav');
    // params is an OPTIONAL TEXT part holding a JSON object string — exactly
    // what the endpoint's `params: str | None = Form(default=None)` accepts.
    const sidecarParams = toSidecarParams(params);
    if (Object.keys(sidecarParams).length > 0) {
      form.append('params', JSON.stringify(sidecarParams));
    }

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/v1/analyze`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}` },
        body: form,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'AbortError' || name === 'TimeoutError') {
        throw new PraatAnalysisError(`Praat analysis timed out after ${this.timeoutMs} ms.`, 'timeout');
      }
      // Network failure — one line, no content, no retry.
      throw new PraatAnalysisError('Praat analysis service is unreachable.', 'unavailable');
    }

    if (!response.ok) {
      const code: PraatAnalysisErrorCode =
        response.status === 401 || response.status === 403
          ? 'auth'
          : response.status === 503
            ? 'config'
            : response.status === 413 || response.status === 415 || response.status === 422
              ? 'request_rejected'
              : 'unavailable';
      // The sidecar error envelope is {"error": {"code", "message"}} — read
      // the CODE only; the message is generic and audio-blind on both sides.
      let detailCode = '';
      try {
        const body = (await response.json()) as { error?: { code?: unknown } };
        if (isRecord(body?.error) && typeof body.error.code === 'string') detailCode = body.error.code;
      } catch {
        // body not JSON — keep the status-code-based classification only.
      }
      throw new PraatAnalysisError(
        `Praat analysis failed with HTTP ${response.status}${detailCode ? ` (${detailCode})` : ''}.`,
        code,
        response.status,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new PraatAnalysisError('Invalid sidecar response: body is not JSON.', 'invalid_response');
    }
    return validatePraatAnalysisPayload(payload);
  }
}
