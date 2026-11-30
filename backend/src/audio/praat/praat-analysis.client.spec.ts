/**
 * Praat-analysis sidecar client tests.
 *
 * Part 1 (mocked fetch): auth mapping, timeout, no-retry guarantee, response
 * validation, and the EXACT HTTP contract (multipart field names `audio` +
 * optional `params`, Bearer header, audio/wav part content type).
 * Part 2 (live contract): when the M1 Python sidecar venv exists on this
 * machine, the REAL client is pointed at the REAL FastAPI service and the
 * full contract is exercised end-to-end (this is the "verify the exact HTTP
 * contract" requirement). When the venv is absent the group is SKIPPED with
 * the reason visible — never silently.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'fs';
import { spawn, type ChildProcess } from 'child_process';
import path from 'path';
import { PraatAnalysisClient, PraatAnalysisError, validatePraatAnalysisPayload } from './praat-analysis.client.js';
import type { PraatAnalysisResult } from './praat-types.js';

const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';

function validPayload(): PraatAnalysisResult {
  const metric = (value: number) => ({ available: true, value, note: null });
  return {
    engine: { parselmouth: '0.4.7', praat: '6.1.38', algorithmId: 'praat-voice-1.0.0' },
    algorithmId: 'praat-voice-1.0.0',
    params: { pitch_floor_hz: 75 },
    notes: ['note'],
    duration: metric(2000),
    f0: { available: true, meanHz: metric(150) },
    pitchContour: { available: true, sampleRateHz: 100, pointCount: 2, points: [{ tMs: 0, f0Hz: 150, strength: 0.9 }], note: null },
    intensity: { available: true, meanDb: metric(70) },
    jitter: { available: true, localPct: metric(1.2) },
    shimmer: { available: true, localPct: metric(3.4) },
    hnr: { available: true, meanDb: metric(30) },
    timing: { available: true, pulseCount: metric(290) },
    formants: { available: true, f1Hz: metric(429) },
  };
}

function makeClient(fetchImpl: typeof fetch): PraatAnalysisClient {
  return new PraatAnalysisClient({ baseUrl: 'http://praat-internal:8000', token: TOKEN, timeoutMs: 5000, fetchImpl });
}

/** A tiny but real 16-bit PCM WAV (100 ms of a 150 Hz sine). */
function tinyWav(): Uint8Array {
  const sampleRate = 16000;
  const seconds = 0.1;
  const frames = Math.round(sampleRate * seconds);
  const data = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i++) {
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 150 * i) / sampleRate) * 0.5 * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return new Uint8Array(Buffer.concat([header, data]));
}

describe('PraatAnalysisClient — construction is fail-closed', () => {
  it('rejects a non-URL base', () => {
    expect(() => new PraatAnalysisClient({ baseUrl: 'not a url', token: TOKEN, timeoutMs: 5000 })).toThrow(PraatAnalysisError);
  });
  it('rejects a non-http(s) scheme', () => {
    expect(() => new PraatAnalysisClient({ baseUrl: 'ftp://host:8000', token: TOKEN, timeoutMs: 5000 })).toThrow(/http or https/);
  });
  it('rejects a short token', () => {
    expect(() => new PraatAnalysisClient({ baseUrl: 'http://host:8000', token: 'short', timeoutMs: 5000 })).toThrow(/at least 32/);
  });
  it('rejects an out-of-range timeout', () => {
    expect(() => new PraatAnalysisClient({ baseUrl: 'http://host:8000', token: TOKEN, timeoutMs: 100 })).toThrow(/1000 and 60000/);
  });
});

describe('PraatAnalysisClient — HTTP contract (mocked fetch)', () => {
  function captureFetch(response: Response): { impl: typeof fetch; calls: { url: string; init: RequestInit }[] } {
    const calls: { url: string; init: RequestInit }[] = [];
    const impl = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return response;
    }) as typeof fetch;
    return { impl, calls };
  }

  async function readFormDataParts(init: RequestInit): Promise<Map<string, { contentType: string; text: string }>> {
    const body = init.body as FormData;
    const parts = new Map<string, { contentType: string; text: string }>();
    for (const [key, value] of body.entries()) {
      if (typeof value === 'string') {
        parts.set(key, { contentType: 'text/plain', text: value });
      } else {
        parts.set(key, { contentType: value.type, text: `blob:${value.size}` });
      }
    }
    return parts;
  }

  it('sends exactly the multipart contract: audio file part (audio/wav) + params JSON + Bearer header', async () => {
    const { impl, calls } = captureFetch(new Response(JSON.stringify(validPayload()), { status: 200 }));
    const client = makeClient(impl);
    const result = await client.analyzeWav(tinyWav(), { formantCeilingHz: 5500, pitchFloorHz: 75, pitchCeilingHz: 500 });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('http://praat-internal:8000/v1/analyze');
    expect(calls[0].init.method).toBe('POST');
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe(`Bearer ${TOKEN}`);
    const parts = await readFormDataParts(calls[0].init);
    expect([...parts.keys()].sort()).toEqual(['audio', 'params']);
    expect(parts.get('audio')!.contentType).toBe('audio/wav');
    expect(parts.get('audio')!.text).toBe(`blob:${tinyWav().byteLength}`);
    // Wire format is the SIDECAR contract: snake_case keys (verified live
    // against the real FastAPI model which forbids unknown/camelCase fields).
    const params = JSON.parse(parts.get('params')!.text) as Record<string, number>;
    expect(params).toEqual({ formant_ceiling_hz: 5500, pitch_floor_hz: 75, pitch_ceiling_hz: 500 });
    expect(Object.keys(params).every((k) => k === k.toLowerCase())).toBe(true);
    expect(result.f0.meanHz!.value).toBe(150);
  });

  it('omits the params part entirely when no parameters are given (endpoint default applies)', async () => {
    const { impl, calls } = captureFetch(new Response(JSON.stringify(validPayload()), { status: 200 }));
    await makeClient(impl).analyzeWav(tinyWav());
    const parts = await readFormDataParts(calls[0].init);
    expect([...parts.keys()]).toEqual(['audio']);
  });

  it('maps 403 to an auth error carrying the sidecar code (no content echoed)', async () => {
    const { impl } = captureFetch(new Response(JSON.stringify({ error: { code: 'forbidden', message: 'Invalid service token.' } }), { status: 403 }));
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error).toBeInstanceOf(PraatAnalysisError);
    expect(error.code).toBe('auth');
    expect(error.status).toBe(403);
    expect(error.message).toContain('403');
    expect(error.message).toContain('forbidden');
  });

  it('maps 503 to a config/unavailable error', async () => {
    const { impl } = captureFetch(new Response(JSON.stringify({ error: { code: 'service_unconfigured', message: 'x' } }), { status: 503 }));
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error.code).toBe('config');
  });

  it('maps 422 (invalid audio) to request_rejected', async () => {
    const { impl } = captureFetch(new Response(JSON.stringify({ error: { code: 'invalid_audio', message: 'x' } }), { status: 422 }));
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error.code).toBe('request_rejected');
    expect(error.status).toBe(422);
  });

  it('maps a 500 with a non-JSON body to unavailable (no crash, no echo)', async () => {
    const { impl } = captureFetch(new Response('<html>boom</html>', { status: 500 }));
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error.code).toBe('unavailable');
    expect(error.message).toContain('500');
  });

  it('NEVER retries: exactly one fetch call even after failures', async () => {
    const { impl, calls } = captureFetch(new Response('{"error":{"code":"internal_error","message":"x"}}', { status: 500 }));
    await makeClient(impl).analyzeWav(tinyWav()).catch(() => undefined);
    expect(calls).toHaveLength(1);
  });

  it('maps fetch aborts to a timeout error', async () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError');
    const impl = (async () => {
      throw abort;
    }) as typeof fetch;
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error.code).toBe('timeout');
    expect(error.message).toContain('timed out');
  });

  it('maps network failures to unavailable', async () => {
    const impl = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error.code).toBe('unavailable');
    expect(error.message).not.toContain('fetch failed');
  });

  it('rejects malformed JSON bodies as invalid_response', async () => {
    const { impl } = captureFetch(new Response('not-json{', { status: 200 }));
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error.code).toBe('invalid_response');
  });

  it('rejects structurally invalid payloads (missing blocks / bad metric envelopes)', async () => {
    const missingFormants = validPayload() as unknown as Record<string, unknown>;
    delete missingFormants.formants;
    const { impl } = captureFetch(new Response(JSON.stringify(missingFormants), { status: 200 }));
    const error = await makeClient(impl).analyzeWav(tinyWav()).catch((e) => e);
    expect(error.code).toBe('invalid_response');
    expect(error.message).toContain('formants');
  });

  it('rejects a metric envelope with a non-finite available value', () => {
    const bad = validPayload();
    bad.hnr = { available: true, meanDb: { available: true, value: Number.NaN, note: null } };
    expect(() => validatePraatAnalysisPayload(bad)).toThrow(/hnr\.meanDb/);
  });

  it('rejects a response without engine provenance', () => {
    const bad = { ...validPayload(), engine: {} };
    expect(() => validatePraatAnalysisPayload(bad)).toThrow(/engine/);
  });
});

/**
 * LIVE CONTRACT — real FastAPI sidecar (M1) + real NestJS client (M2).
 * Skipped openly when the Python venv from M1 is not present on this machine.
 */
const VENV_PYTHON = path.resolve(process.cwd(), '../services/.venv-praat/bin/python');
const SIDECAR_DIR = path.resolve(process.cwd(), '../services/praat-analysis');
const LIVE_PORT = 8102;
const LIVE_TOKEN = 'live-contract-token-0123456789abcdef0123456789';
const liveAvailable = existsSync(VENV_PYTHON) && existsSync(SIDECAR_DIR);

const describeLive = liveAvailable ? describe : describe.skip;

describeLive('PraatAnalysisClient — LIVE contract against the real Python sidecar', () => {
  let child: ChildProcess | null = null;

  beforeAll(async () => {
    child = spawn(VENV_PYTHON, ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', String(LIVE_PORT)], {
      cwd: SIDECAR_DIR,
      env: { ...process.env, PRAAT_ANALYSIS_TOKEN: LIVE_TOKEN },
      stdio: 'ignore',
    });
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`http://127.0.0.1:${LIVE_PORT}/health`);
        if (response.ok) return;
      } catch {
        // not up yet
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error('live sidecar did not become healthy within 20 s');
  }, 30_000);

  afterAll(() => {
    child?.kill('SIGKILL');
  });

  it('the real NestJS client sends a request the real FastAPI endpoint accepts, and parses the real response', async () => {
    const client = new PraatAnalysisClient({ baseUrl: `http://127.0.0.1:${LIVE_PORT}`, token: LIVE_TOKEN, timeoutMs: 15_000 });
    const result = await client.analyzeWav(tinyWav(), { formantCeilingHz: 5500 });
    expect(result.engine.parselmouth).toBe('0.4.7');
    expect(result.engine.praat).not.toBe('unknown');
    expect(result.f0.meanHz!.available).toBe(true);
    const f0Mean = result.f0.meanHz!.value;
    expect(f0Mean).not.toBeNull();
    expect(Math.abs((f0Mean as number) - 150)).toBeLessThanOrEqual(2);
    expect(result.pitchContour.points.length).toBeGreaterThan(0);
    expect(result.jitter.localPct).toBeDefined();
    expect(result.formants.available).toBe(true);
  });

  it('a wrong token is rejected by the real endpoint with an auth error', async () => {
    const wrongToken = `${LIVE_TOKEN.slice(0, -1)}X`;
    const client = new PraatAnalysisClient({ baseUrl: `http://127.0.0.1:${LIVE_PORT}`, token: wrongToken, timeoutMs: 15_000 });
    const error = await client.analyzeWav(tinyWav()).catch((e) => e);
    expect(error).toBeInstanceOf(PraatAnalysisError);
    expect(error.code).toBe('auth');
    expect(error.status).toBe(403);
  });

  it('a non-WAV body is rejected by the real endpoint with request_rejected', async () => {
    const client = new PraatAnalysisClient({ baseUrl: `http://127.0.0.1:${LIVE_PORT}`, token: LIVE_TOKEN, timeoutMs: 15_000 });
    const error = await client.analyzeWav(new Uint8Array(Buffer.from('definitely not a wav file'.repeat(20)))).catch((e) => e);
    expect(error.code).toBe('request_rejected');
    expect(error.status).toBe(422);
  });

});
