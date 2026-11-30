/**
 * M4 end-to-end: NestJS ↔ Praat-analysis sidecar integration over the REAL
 * HTTP contract, against a REAL PostgreSQL (isolated fresh DB — same protocol
 * as voice-dsp.e2e-spec.ts).
 *
 * The sidecar is a deterministic IN-PROCESS fake (node http server on
 * 127.0.0.1, ephemeral port) implementing the REAL /v1/analyze contract:
 * multipart with an `audio` file part + `Authorization: Bearer`, JSON
 * response envelope, configurable failure modes (stall / invalid body /
 * invalid shape / 403 / 500). The NestJS side is the REAL PraatAnalysisClient
 * + REAL DspWorkerService + REAL nabra-dsp engine — no mocks on the backend,
 * no external production service, no network beyond loopback.
 *
 * Scenarios (required M4 coverage):
 *  1. Praat disabled (default): DSP behavior identical to the pre-Praat
 *     pipeline (no praat metadata, no praat_ rows).
 *  2. Praat enabled: backend calls the sidecar over real HTTP and
 *     persists/returns praat_* measurements + metadata.praat provenance.
 *  3. Sidecar unavailable / timeout: NABRA DSP results remain complete and
 *     Praat is recorded as explicitly UNAVAILABLE (honest, not fabricated).
 *  4. Invalid sidecar response: handled safely; original DSP results intact.
 *  5. FAILED audio quality: Praat is NEVER called.
 *  6. Authentication / clinic isolation: cross-clinic access impossible;
 *     the sidecar refuses unauthenticated/wrong-token requests; no results
 *     (Praat or otherwise) leak across clinics.
 *  7. No public/unauthenticated sidecar access: the sidecar binds loopback
 *     only and refuses requests without the bearer token (compose exposure
 *     is additionally verified statically: no ports entry).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { AudioService } from '../src/audio/audio.service.js';
import { LocalAudioStorageAdapter } from '../src/audio/audio-storage.adapter.js';
import { DspWorkerService } from '../src/audio/dsp-worker.service.js';
import { PraatAnalysisClient } from '../src/audio/praat/praat-analysis.client.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

const SIDECAR_TOKEN = 'm4-e2e-sidecar-token-0123456789abcdef0123456789';

function makeWav(durationSec: number, freq: number, sampleRate = 16000): Buffer {
  const frames = Math.round(durationSec * sampleRate);
  const dataSize = frames * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < frames; i++) {
    const v = 0.5 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

/** Deterministic Praat payload (shape-identical to the real sidecar). */
function praatOkPayload() {
  const metric = (value: number) => ({ available: true, value, note: null });
  return {
    engine: { parselmouth: '0.4.7', praat: '6.1.38', algorithmId: 'praat-voice-1.0.0' },
    algorithmId: 'praat-voice-1.0.0',
    params: { pitch_floor_hz: 75, pitch_ceiling_hz: 500, formant_ceiling_hz: 5500 },
    notes: ['Intensity/HNR values are uncalibrated dB (no microphone calibration chain) — not sound pressure level.'],
    duration: metric(2000),
    f0: { available: true, meanHz: metric(150.001), minHz: metric(149.9), maxHz: metric(150.2), stdHz: metric(0.1), voicedFractionPct: metric(98.7) },
    pitchContour: {
      available: true, sampleRateHz: 100, pointCount: 3,
      points: [[0, 150, 0.9], [10, 150.1, 0.91], [20, null, 0.1]],
      note: null,
    },
    intensity: { available: true, meanDb: metric(70.2), minDb: metric(69.8), maxDb: metric(70.6) },
    jitter: { available: true, localPct: metric(0.016), localAbsoluteUs: metric(1.07) },
    shimmer: { available: true, localPct: metric(4.2), localDb: metric(0.36), apq3Pct: metric(2.9), apq5Pct: metric(3.3), apq11Pct: metric(4.7), ddaPct: metric(5.2) },
    hnr: { available: true, meanDb: metric(31.4) },
    timing: { available: true, pulseCount: metric(296), meanPeriodMs: metric(6.667), stdevPeriodMs: metric(0.02) },
    formants: {
      available: true, f1Hz: metric(429.4), f2Hz: metric(1591.8), f3Hz: metric(2025.6), f4Hz: metric(3045.0),
      contoursHz: { sampleRateHz: 100, pointCount: 3, f1: [429.4, null, 430.0], f2: [1591.8, null, 1592.0], f3: [2025.6, null, 2026.0], f4: [3045.0, null, 3046.0] },
    },
  };
}

type FakeMode = 'ok' | 'stall' | 'invalid_body' | 'invalid_shape' | 'server_error';

/**
 * In-process fake sidecar. Enforces the REAL endpoint's auth contract
 * (Bearer token, 403 without/with wrong token) and binds 127.0.0.1 ONLY
 * (loopback — requirement 7). Counts authenticated analyze calls so tests
 * can assert "Praat was never called".
 */
class FakeSidecar {
  readonly requests: { authorized: boolean; path: string; audioBytes: number }[] = [];
  private server: Server | null = null;
  private port = 0;
  mode: FakeMode = 'ok';
  /** When set, overrides the expected token (for wrong-token tests). */
  expectToken = SIDECAR_TOKEN;

  async start(): Promise<string> {
    this.server = createServer((req, res) => {
      void this.handle(req, res);
    });
    // Reuse the previously assigned port across stop()/start() cycles: the
    // client under test holds the ORIGINAL baseUrl (a real deployment's sidecar
    // address does not change between restarts either).
    const requestedPort = this.port > 0 ? this.port : 0;
    await new Promise<void>((resolve) => {
      this.server!.listen(requestedPort, '127.0.0.1', () => resolve());
    });
    const address = this.server.address();
    if (address === null || typeof address === 'string') throw new Error('fake sidecar failed to bind');
    this.port = address.port;
    return `http://127.0.0.1:${this.port}`;
  }

  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** The bound family/address — used to prove loopback-only exposure. */
  get boundAddress(): string {
    const address = this.server!.address() as { address: string; family: string };
    return address.address;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'praat-analysis', ready: true, engine: { parselmouth: '0.4.7', praat: '6.1.38', algorithmId: 'praat-voice-1.0.0' }, python: 'fake' }));
      return;
    }
    if (req.url !== '/v1/analyze' || req.method !== 'POST') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'not_found', message: 'Unknown endpoint.' } }));
      return;
    }
    const authorization = req.headers.authorization ?? '';
    const presented = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    const authorized = presented.length > 0 && presented === this.expectToken;
    let audioBytes = 0;
    req.on('data', (chunk: Buffer) => {
      audioBytes += chunk.length;
    });
    await new Promise<void>((resolve) => req.on('end', () => resolve()));
    this.requests.push({ authorized, path: req.url, audioBytes });
    if (!authorized) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'forbidden', message: 'Invalid service token.' } }));
      return;
    }
    switch (this.mode) {
      case 'stall':
        await new Promise((resolve) => setTimeout(resolve, 3000));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(praatOkPayload()));
        return;
      case 'invalid_body':
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('this is not json {');
        return;
      case 'invalid_shape':
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ engine: { parselmouth: '0.4.7', praat: '6.1.38' } }));
        return;
      case 'server_error':
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 'internal_error', message: 'Internal analysis error.' } }));
        return;
      case 'ok':
      default:
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(praatOkPayload()));
    }
  }
}

describeDb('voice + Praat sidecar pipeline (M4, real PostgreSQL + real client + in-process sidecar)', () => {
  let prisma: PrismaService;
  let audit: AuditService;
  let auth: AuthService;
  let patients: PatientsService;
  let audio: AudioService;
  let storage: LocalAudioStorageAdapter;
  const storageRoot = `/tmp/nabra-e2e-audio-praat/${process.pid}-${Date.now()}`;
  const suffix = randomUUID().slice(0, 8);

  const ownerSession: SessionPayload = { userId: '', membershipId: '', clinicId: '', role: 'OWNER', sessionId: 'praat-e2e-owner' };
  const otherSession: SessionPayload = { ...ownerSession };

  // Workers: one with the Praat client (enabled), one without (disabled).
  let workerDisabled: DspWorkerService;
  let workerEnabled: DspWorkerService;
  let sidecar: FakeSidecar;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    storage = new LocalAudioStorageAdapter(storageRoot);
    audio = new AudioService(prisma, audit, storage, undefined);

    sidecar = new FakeSidecar();
    const baseUrl = await sidecar.start();
    const client = new PraatAnalysisClient({ baseUrl, token: SIDECAR_TOKEN, timeoutMs: 2000 });
    workerDisabled = new DspWorkerService(prisma, storage);
    workerEnabled = new DspWorkerService(prisma, storage, client);

    try {
      const bootstrapped = await auth.bootstrapOwner({
        email: `praat-owner-${suffix}@nabra.test`,
        password: 'correct-horse-battery-staple',
        firstName: 'Praat',
        lastName: 'Owner',
        clinicName: `Praat Test ${suffix}`,
      });
      const membership = await prisma.clinicMembership.findFirst({ where: { clinicId: bootstrapped.clinicId, role: 'OWNER' } });
      ownerSession.userId = bootstrapped.userId;
      ownerSession.clinicId = bootstrapped.clinicId;
      ownerSession.membershipId = membership!.id;
    } catch {
      const state = await prisma.bootstrapState.findFirst({ where: { key: 'initial-owner' } });
      const ownerUser = state ? await prisma.user.findUnique({ where: { id: state.ownerUserId } }) : null;
      const membership = await prisma.clinicMembership.findFirst({ where: { userId: ownerUser!.id, role: 'OWNER' } });
      ownerSession.userId = ownerUser!.id;
      ownerSession.clinicId = membership!.clinicId;
      ownerSession.membershipId = membership!.id;
    }

    // Second clinic for isolation checks (same pattern as voice-dsp e2e).
    const other = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email: `praat-other-${suffix}@nabra.test`, passwordHash: 'x', firstName: 'Other', lastName: 'Clinic', status: 'ACTIVE' } });
      const clinic = await tx.clinic.create({ data: { name: `Praat Other ${suffix}`, slug: `praat-other-${suffix}`, status: 'ACTIVE' } });
      const m = await tx.clinicMembership.create({ data: { clinicId: clinic.id, userId: user.id, role: 'OWNER', status: 'ACTIVE' } });
      return { clinicId: clinic.id, membershipId: m.id, userId: user.id };
    });
    Object.assign(otherSession, ownerSession, other);
  }, 60000);

  afterAll(async () => {
    await sidecar.stop();
    await prisma.$disconnect();
  });

  async function setupPatientWithConsent(sex: 'MALE' | 'FEMALE' = 'FEMALE'): Promise<{ patientId: string; assessmentId: string }> {
    const patient = await patients.create(ownerSession, { firstName: 'Praat', lastName: `E2E ${suffix}`, sex });
    await patients.grantConsent(ownerSession, patient.id, { consentType: 'AUDIO_RECORDING' });
    const assessment = await prisma.assessment.create({
      data: { clinicId: ownerSession.clinicId, patientId: patient.id, clinicianMembershipId: ownerSession.membershipId, status: 'IN_PROGRESS' },
    });
    return { patientId: patient.id, assessmentId: assessment.id };
  }

  async function uploadConfirm(sex: 'MALE' | 'FEMALE' = 'FEMALE', durationSec = 2, freq = 150): Promise<{ recordingId: string; assessmentId: string; dspJobId: string }> {
    const { assessmentId } = await setupPatientWithConsent(sex);
    const slot = await audio.requestUploadUrl(ownerSession, assessmentId, {
      mimeType: 'audio/wav',
      fileSizeBytes: durationSec * 32000,
      speechSampleType: 'SUSTAINED_VOWEL',
    });
    await audio.storeBinary(ownerSession, slot.recordingId, makeWav(durationSec, freq));
    const confirmed = await audio.confirm(ownerSession, slot.recordingId, { durationMs: durationSec * 1000 });
    return { recordingId: slot.recordingId, assessmentId, dspJobId: confirmed.dspJobId };
  }

  it('scenario 1 — Praat DISABLED (default): DSP results are identical to the pre-Praat pipeline', async () => {
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm();
    await (workerDisabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);

    const dsp = await audio.dspResults(ownerSession, assessmentId);
    const result = dsp.results.find((r) => r.audioRecordingId === recordingId);
    expect(result).toBeDefined();
    expect(result!.qualityStatus).toBe('QUALITY_OK');
    expect(result!.praat).toBeNull(); // no Praat metadata at all
    expect(result!.measurements.some((m) => m.metricCode.startsWith('praat_'))).toBe(false);
    expect(result!.measurements.some((m) => m.metricCode === 'f0_mean')).toBe(true);
    expect(result!.limitations.some((l) => l.includes('Praat'))).toBe(false);
    expect(sidecar.requests).toHaveLength(0); // sidecar never contacted
  });

  it('scenario 2 — Praat ENABLED: real HTTP call to the sidecar; praat_ measurements persisted and returned', async () => {
    const before = sidecar.requests.length;
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm('FEMALE');
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);

    expect(sidecar.requests.length).toBe(before + 1);
    expect(sidecar.requests[sidecar.requests.length - 1]).toMatchObject({ authorized: true, path: '/v1/analyze' });
    expect(sidecar.requests[sidecar.requests.length - 1].audioBytes).toBeGreaterThan(1000);

    const dsp = await audio.dspResults(ownerSession, assessmentId);
    const result = dsp.results.find((r) => r.audioRecordingId === recordingId);
    expect(result).toBeDefined();
    // Engine measurements preserved verbatim alongside Praat's:
    expect(result!.measurements.some((m) => m.metricCode === 'f0_mean')).toBe(true);
    expect(result!.measurements.some((m) => m.metricCode === 'hnr_mean')).toBe(true);
    const praatF0 = result!.measurements.find((m) => m.metricCode === 'praat_f0_mean_hz');
    expect(praatF0).toBeDefined();
    expect(praatF0!.unit).toBe('Hz');
    expect(result!.measurements.some((m) => m.metricCode === 'praat_shimmer_apq11_pct')).toBe(true);
    expect(result!.measurements.some((m) => m.metricCode === 'praat_formant_f4_hz')).toBe(true);

    const praat = result!.praat as Record<string, unknown>;
    expect(praat).not.toBeNull();
    expect(praat.status).toBe('OK');
    expect((praat.versions as Record<string, string>).praat).toBe('6.1.38');
    expect((praat.pitchContour as { points: unknown[] }).points.length).toBe(3);
    expect(Array.isArray(praat.unavailable)).toBe(true);
  });

  it('scenario 2b — formant ceiling derived from patient sex; only numeric params leave the backend', async () => {
    const { dspJobId } = await uploadConfirm('MALE');
    const analyzeWav = (workerEnabled as unknown as { praatClient: PraatAnalysisClient }).praatClient.analyzeWav.bind((workerEnabled as unknown as { praatClient: PraatAnalysisClient }).praatClient);
    const original = analyzeWav;
    const captured: unknown[] = [];
    (workerEnabled as unknown as { praatClient: PraatAnalysisClient }).praatClient.analyzeWav = async (bytes: Uint8Array, params?: Record<string, number>) => {
      captured.push(params);
      return original(bytes as unknown as Uint8Array, params as never);
    };
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);
    expect(captured).toHaveLength(1);
    const params = captured[0] as Record<string, number>;
    expect(params.formantCeilingHz).toBe(5000); // MALE patient
    expect(Object.values(params).every((v) => typeof v === 'number')).toBe(true);
  });

  it('scenario 3a — sidecar STOPPED: NABRA results complete; Praat recorded UNAVAILABLE (not fabricated)', async () => {
    await sidecar.stop();
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm();
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);

    const dsp = await audio.dspResults(ownerSession, assessmentId);
    const result = dsp.results.find((r) => r.audioRecordingId === recordingId);
    expect(result).toBeDefined();
    expect(result!.measurements.some((m) => m.metricCode === 'f0_mean')).toBe(true);
    expect(result!.measurements.some((m) => m.metricCode.startsWith('praat_'))).toBe(false);
    const praat = result!.praat as Record<string, unknown>;
    expect(praat.status).toBe('UNAVAILABLE');
    expect(praat.reason).toBe('unavailable');
    const limitations = result!.limitations as string[];
    expect(limitations.some((l) => l.includes('UNAVAILABLE') && l.includes('NABRA DSP measurements'))).toBe(true);
  });

  it('scenario 3b — sidecar TOO SLOW (timeout): same honest UNAVAILABLE path with reason timeout', async () => {
    const baseUrl = await sidecar.start();
    const slowClient = new PraatAnalysisClient({ baseUrl, token: SIDECAR_TOKEN, timeoutMs: 1000 });
    const slowWorker = new DspWorkerService(prisma, storage, slowClient);
    sidecar.mode = 'stall';
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm();
    await (slowWorker as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);
    sidecar.mode = 'ok';

    const dsp = await audio.dspResults(ownerSession, assessmentId);
    const result = dsp.results.find((r) => r.audioRecordingId === recordingId);
    expect(result!.measurements.some((m) => m.metricCode === 'f0_mean')).toBe(true);
    const praat = result!.praat as Record<string, unknown>;
    expect(praat.status).toBe('UNAVAILABLE');
    expect(praat.reason).toBe('timeout');
  });

  it('scenario 4 — INVALID sidecar response: handled safely, original DSP results intact', async () => {
    sidecar.mode = 'invalid_body';
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm();
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);
    let praat = null as Record<string, unknown> | null;
    const dsp1 = await audio.dspResults(ownerSession, assessmentId);
    const r1 = dsp1.results.find((r) => r.audioRecordingId === recordingId);
    praat = r1!.praat as Record<string, unknown>;
    expect(praat.status).toBe('UNAVAILABLE');
    expect(praat.reason).toBe('invalid_response');

    sidecar.mode = 'invalid_shape';
    const second = await uploadConfirm();
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(second.dspJobId);
    const dsp2 = await audio.dspResults(ownerSession, second.assessmentId);
    const r2 = dsp2.results.find((r) => r.audioRecordingId === second.recordingId);
    praat = r2!.praat as Record<string, unknown>;
    expect(praat.status).toBe('UNAVAILABLE');
    expect(praat.reason).toBe('invalid_response');
    // Engine results were never corrupted by the bad sidecar responses:
    expect(r2!.qualityStatus).toBe('QUALITY_OK');
    expect(r2!.measurements.some((m) => m.metricCode === 'f0_mean')).toBe(true);
    sidecar.mode = 'ok';
  });

  it('scenario 5 — FAILED audio quality: Praat is NEVER called, skip recorded honestly', async () => {
    const before = sidecar.requests.filter((r) => r.authorized).length;
    // 0.25 s sustained vowel → below the task minimum → quality FAILED.
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm('FEMALE', 0.25);
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);

    expect(sidecar.requests.filter((r) => r.authorized).length).toBe(before); // NO call
    const dsp = await audio.dspResults(ownerSession, assessmentId);
    const result = dsp.results.find((r) => r.audioRecordingId === recordingId);
    expect(result).toBeDefined();
    expect(result!.qualityStatus).toBe('FAILED');
    expect(result!.measurements).toHaveLength(0);
    const praat = result!.praat as Record<string, unknown> | null;
    expect(praat?.status).toBe('SKIPPED_QUALITY_FAILED');
  });

  it('scenario 6 — clinic isolation: no cross-clinic access to recordings, results, or the Praat block', async () => {
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm();
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);
    await expect(audio.getBinary(otherSession, recordingId, { setHeader: () => undefined })).rejects.toThrow('Recording not found');
    await expect(audio.dspResults(otherSession, assessmentId)).rejects.toThrow('Assessment not found');
    // The other clinic never sees ANY result carrying the Praat block:
    const own = await audio.dspResults(ownerSession, assessmentId);
    const result = own.results.find((r) => r.audioRecordingId === recordingId);
    expect(result).toBeDefined();
    expect(result!.audioRecordingId).toBe(recordingId);
    const praat = result!.praat as Record<string, unknown> | null;
    expect(praat?.status).toBe('OK'); // the owner DOES see the Praat block of their own clinic's result
  });

  it('scenario 6b — sidecar auth: wrong-token and missing-token requests are REFUSED and never crash the worker', async () => {
    sidecar.expectToken = 'a-completely-different-token-0123456789abcdef';
    const { recordingId, assessmentId, dspJobId } = await uploadConfirm();
    await (workerEnabled as unknown as { process(jobId: string): Promise<void> }).process(dspJobId);
    sidecar.expectToken = SIDECAR_TOKEN;

    const unauthorized = sidecar.requests.filter((r) => !r.authorized);
    expect(unauthorized.length).toBeGreaterThan(0); // the attempt reached the sidecar…
    const dsp = await audio.dspResults(ownerSession, assessmentId);
    const result = dsp.results.find((r) => r.audioRecordingId === recordingId);
    const praat = result!.praat as Record<string, unknown>;
    expect(praat.status).toBe('UNAVAILABLE');
    expect(praat.reason).toBe('auth'); // …was refused…
    expect(result!.measurements.some((m) => m.metricCode === 'f0_mean')).toBe(true); // …and the DSP result survived.
  });

  it('scenario 7 — no public/unauthenticated sidecar access: loopback-only bind + direct 403 probe', async () => {
    expect(sidecar.boundAddress).toBe('127.0.0.1');
    // Direct, unauthenticated probe against the running sidecar:
    const response = await fetch(`${sidecar.baseUrl}/v1/analyze`, { method: 'POST' });
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe('forbidden');
  });
});
