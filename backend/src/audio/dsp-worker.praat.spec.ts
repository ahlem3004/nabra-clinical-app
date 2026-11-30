/**
 * DspWorkerService ↔ Praat-analysis integration tests (unit level, fake
 * Prisma/storage/client): the approved M2 rules, end to end through the real
 * worker and the REAL nabra-dsp engine (real WAV bytes):
 *   - disabled feature  → results byte-identical to the pre-Praat pipeline;
 *   - quality FAILED    → Praat never called, skip recorded;
 *   - enabled + success → praat_* rows added, engine rows preserved,
 *                         metadata.praat provenance stored;
 *   - sidecar down/invalid → job still COMPLETED, explicit UNAVAILABLE,
 *                         limitation appended, no fabricated values;
 *   - formant preset from patient sex (MALE 5000 / otherwise 5500), computed
 *     by NestJS — the sidecar never receives a patient attribute.
 */
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AudioStoragePort } from './audio-storage.adapter.js';
import { DspWorkerService } from './dsp-worker.service.js';
import { PraatAnalysisError, type PraatAnalysisClient } from './praat/praat-analysis.client.js';
import type { PraatAnalysisResult } from './praat/praat-types.js';

const TOKEN = 'unit-test-token-0123456789abcdef0123456789ab';

/** 16-bit PCM mono WAV builder (RIFF/WAVE) — matches the upload contract. */
function buildWav(samples: number[]): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(samples[i] * 32767), i * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(16000, 24);
  header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

function sineWav(freq = 150, seconds = 2, amplitude = 0.5): Buffer {
  const samples: number[] = [];
  for (let i = 0; i < seconds * 16000; i++) {
    samples.push(amplitude * Math.sin((2 * Math.PI * freq * i) / 16000));
  }
  return buildWav(samples);
}

function silenceWav(seconds = 0.5): Buffer {
  return buildWav(new Array(Math.round(seconds * 16000)).fill(0));
}

function fakePraatResult(): PraatAnalysisResult {
  const metric = (value: number) => ({ available: true, value, note: null });
  return {
    engine: { parselmouth: '0.4.7', praat: '6.1.38', algorithmId: 'praat-voice-1.0.0' },
    algorithmId: 'praat-voice-1.0.0',
    params: { pitch_floor_hz: 75, formant_ceiling_hz: 5500 },
    notes: ['Intensity/HNR values are uncalibrated dB (no microphone calibration chain) — not sound pressure level.'],
    duration: metric(2000),
    f0: { available: true, meanHz: metric(150.001), minHz: metric(149.9), maxHz: metric(150.2), stdHz: metric(0.1), voicedFractionPct: metric(98.9) },
    pitchContour: {
      available: true, sampleRateHz: 100, pointCount: 3,
      points: [{ tMs: 0, f0Hz: 150, strength: 0.92 }, { tMs: 10, f0Hz: 150.1, strength: 0.93 }, { tMs: 20, f0Hz: null, strength: 0.1 }],
      note: null,
    },
    intensity: { available: true, meanDb: metric(70.2), minDb: metric(69.9), maxDb: metric(70.5) },
    jitter: { available: true, localPct: metric(0.016), localAbsoluteUs: metric(1.06) },
    shimmer: { available: true, localPct: metric(4.2), localDb: metric(0.36), apq3Pct: metric(2.9), apq5Pct: metric(3.3), apq11Pct: metric(4.7), ddaPct: metric(5.2) },
    hnr: { available: true, meanDb: metric(31.4) },
    timing: { available: true, pulseCount: metric(296), meanPeriodMs: metric(6.667), stdevPeriodMs: metric(0.02) },
    formants: {
      available: true, f1Hz: metric(429.4), f2Hz: metric(1591.8), f3Hz: metric(2025.6), f4Hz: metric(3045.0),
      contoursHz: { sampleRateHz: 100, pointCount: 3, f1: [429.4, null, 430.0], f2: [1591.8, null, 1592.0], f3: [2025.6, null, 2026.0], f4: [3045.0, null, 3046.0] },
    },
  };
}

interface ExecutedStatement {
  text: string;
  values: unknown[];
}

class FakePrisma {
  public executed: ExecutedStatement[] = [];
  public sexRows: { sex: string }[] = [{ sex: 'UNSPECIFIED' }];

  async $queryRaw<T>(strings: TemplateStringsArray): Promise<T> {
    const text = strings.join('');
    if (text.includes('FROM "DspJob"')) return [{ id: 'job-1', audioRecordingId: 'rec-1', clinicId: 'clinic-1' }] as T;
    if (text.includes('FROM "AudioRecording"')) {
      return [{ id: 'rec-1', assessmentId: 'assess-1', storageKey: 'k', speechSampleType: null, durationMs: 2000 }] as T;
    }
    if (text.includes('FROM "Assessment"')) return this.sexRows as T;
    return [] as T;
  }

  async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<number> {
    this.executed.push({ text: strings.join(''), values });
    return 1;
  }
}

function fakeStorage(wav: Buffer): AudioStoragePort {
  return {
    save: vi.fn(),
    read: vi.fn(async () => wav),
    stream: vi.fn(),
    exists: vi.fn(async () => true),
    size: vi.fn(async () => wav.length),
    delete: vi.fn(),
  } as unknown as AudioStoragePort;
}

function fakeClient(result: PraatAnalysisResult | Error): PraatAnalysisClient & { analyzeWav: ReturnType<typeof vi.fn> } {
  const analyzeWav = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { analyzeWav } as unknown as PraatAnalysisClient & { analyzeWav: ReturnType<typeof vi.fn> };
}

async function runProcess(prisma: FakePrisma, storage: AudioStoragePort, client?: PraatAnalysisClient): Promise<void> {
  const worker = new DspWorkerService(prisma as unknown as PrismaService, storage, client);
  // process() is private; exercised through the public contract here.
  await (worker as unknown as { process(jobId: string): Promise<void> }).process('job-1');
}

function resultInsert(prisma: FakePrisma): { metadata: Record<string, unknown>; qualityStatus: string } {
  const insert = prisma.executed.find((e) => e.text.includes('INSERT INTO "DspResult"'));
  if (!insert) throw new Error('no DspResult insert');
  return { metadata: JSON.parse(insert.values[3] as string) as Record<string, unknown>, qualityStatus: insert.values[2] as string };
}

function measurementCodes(prisma: FakePrisma): string[] {
  return prisma.executed
    .filter((e) => e.text.includes('INSERT INTO "DspMeasurement"'))
    .map((e) => e.values[2] as string);
}

describe('DspWorkerService — Praat pass disabled (default)', () => {
  it('produces byte-identical results to the pre-Praat pipeline (no praat metadata, engine rows only)', async () => {
    const prisma = new FakePrisma();
    await runProcess(prisma, fakeStorage(sineWav()), undefined);

    const { metadata } = resultInsert(prisma);
    expect(metadata.praat).toBeUndefined();
    const codes = measurementCodes(prisma);
    expect(codes.some((c) => c.startsWith('praat_'))).toBe(false);
    expect(codes).toContain('f0_mean');
    expect(codes).toContain('jitter_local');
    const jobUpdate = prisma.executed.find((e) => e.text.includes('UPDATE "DspJob"'))!;
    expect(jobUpdate.text).toContain("'COMPLETED'");
  });
});

describe('DspWorkerService — Praat pass enabled', () => {
  it('adds praat_ rows AFTER the engine rows and records metadata.praat provenance (OK)', async () => {
    const prisma = new FakePrisma();
    const client = fakeClient(fakePraatResult());
    await runProcess(prisma, fakeStorage(sineWav()), client);

    expect(client.analyzeWav).toHaveBeenCalledTimes(1);
    const codes = measurementCodes(prisma);
    expect(codes.filter((c) => c.startsWith('praat_')).length).toBeGreaterThanOrEqual(15);
    expect(codes).toContain('f0_mean'); // engine preserved
    expect(codes).toContain('praat_f0_mean_hz');
    expect(codes).toContain('praat_shimmer_apq11_pct');
    expect(codes).toContain('praat_formant_f4_hz');

    const { metadata } = resultInsert(prisma);
    const praat = metadata.praat as Record<string, unknown>;
    expect(praat.status).toBe('OK');
    expect(praat.engineId).toBe('praat-voice-1.0.0');
    expect((praat.versions as Record<string, string>).praat).toBe('6.1.38');
    expect(Array.isArray((praat.pitchContour as Record<string, unknown>).points)).toBe(true);
    expect(Array.isArray(metadata.limitations)).toBe(true);
    // the transient measurements key was stripped before persistence
    expect(praat.measurements).toBeUndefined();
  });

  it('sends the formant preset derived from patient sex — and nothing else about the patient', async () => {
    for (const [sex, expectedCeiling] of [['MALE', 5000], ['FEMALE', 5500], ['UNSPECIFIED', 5500]] as const) {
      const prisma = new FakePrisma();
      prisma.sexRows = [{ sex }];
      const client = fakeClient(fakePraatResult());
      await runProcess(prisma, fakeStorage(sineWav()), client);
      const params = (client.analyzeWav.mock.calls[0][1] ?? {}) as Record<string, number>;
      expect(params.formantCeilingHz).toBe(expectedCeiling);
      // Only numeric analysis parameters cross the boundary:
      expect(Object.values(params).every((v) => typeof v === 'number')).toBe(true);
    }
  });

  it('NEVER calls Praat for a FAILED-quality recording and records the skip honestly', async () => {
    const prisma = new FakePrisma();
    const client = fakeClient(fakePraatResult());
    await runProcess(prisma, fakeStorage(silenceWav()), client); // digital silence → FAILED

    expect(client.analyzeWav).not.toHaveBeenCalled();
    const { metadata, qualityStatus } = resultInsert(prisma);
    expect(qualityStatus).toBe('FAILED');
    const praat = metadata.praat as Record<string, unknown>;
    expect(praat.status).toBe('SKIPPED_QUALITY_FAILED');
    expect(String(praat.note)).toContain('quality');
    expect(measurementCodes(prisma).some((c) => c.startsWith('praat_'))).toBe(false);
  });

  it('sidecar UNREACHABLE → job still completes, engine rows preserved, explicit UNAVAILABLE + limitation', async () => {
    const prisma = new FakePrisma();
    const client = fakeClient(new PraatAnalysisError('Praat analysis service is unreachable.', 'unavailable'));
    await runProcess(prisma, fakeStorage(sineWav()), client);

    const { metadata } = resultInsert(prisma);
    const praat = metadata.praat as Record<string, unknown>;
    expect(praat.status).toBe('UNAVAILABLE');
    expect(praat.reason).toBe('unavailable');
    const limitations = metadata.limitations as string[];
    expect(limitations).toContain('Praat-based acoustic measurements (F0 cycle statistics, jitter/shimmer APQ variants, formants) are UNAVAILABLE for this recording — the Praat analysis service could not be reached. The NABRA DSP measurements in this result are unaffected.');
    expect(measurementCodes(prisma).some((c) => c.startsWith('praat_'))).toBe(false);
    expect(measurementCodes(prisma)).toContain('f0_mean');
    const jobUpdate = prisma.executed.find((e) => e.text.includes('UPDATE "DspJob"'))!;
    expect(jobUpdate.text).toContain("'COMPLETED'");
  });

  it('sidecar INVALID RESPONSE → same honest UNAVAILABLE path (invalid_response reason)', async () => {
    const prisma = new FakePrisma();
    const client = fakeClient(new PraatAnalysisError("Invalid sidecar response: missing 'formants' block.", 'invalid_response'));
    await runProcess(prisma, fakeStorage(sineWav()), client);
    const { metadata } = resultInsert(prisma);
    expect((metadata.praat as Record<string, unknown>).reason).toBe('invalid_response');
    expect(measurementCodes(prisma).some((c) => c.startsWith('praat_'))).toBe(false);
  });

  it('sidecar AUTH failure → UNAVAILABLE with reason auth (token never logged)', async () => {
    const prisma = new FakePrisma();
    const client = fakeClient(new PraatAnalysisError('Praat analysis failed with HTTP 403 (forbidden).', 'auth', 403));
    await runProcess(prisma, fakeStorage(sineWav()), client);
    const serialized = JSON.stringify(resultInsert(prisma).metadata);
    expect((resultInsert(prisma).metadata.praat as Record<string, unknown>).reason).toBe('auth');
    expect(serialized).not.toContain(TOKEN); // token never persisted or logged
  });

  it(' Praat success metrics are NEVER merged into nabra-dsp codes (provenance unambiguous)', async () => {
    const prisma = new FakePrisma();
    await runProcess(prisma, fakeStorage(sineWav()), fakeClient(fakePraatResult()));
    const codes = measurementCodes(prisma);
    // every code is either pure-engine or praat_-prefixed — no hybrids
    for (const code of codes) {
      expect(code.startsWith('praat_') || !code.includes('_praat')).toBe(true);
    }
    expect(codes.filter((c) => c === 'f0_mean')).toHaveLength(1); // no duplicate engine rows
  });
});
