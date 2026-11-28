/**
 * Phase 1 end-to-end pipeline: real recording upload → integrity gate → DSP
 * worker → persisted measurements.
 *
 * Runs against a REAL PostgreSQL (isolated fresh DB, never nabra_db) and a
 * REAL local-filesystem storage adapter. The audio is a SYNTHETIC sine WAV —
 * used to verify the machinery (parse → analyze → persist), never to claim
 * clinical validity of any measurement.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { AudioService } from '../src/audio/audio.service.js';
import { LocalAudioStorageAdapter } from '../src/audio/audio-storage.adapter.js';
import { DspWorkerService } from '../src/audio/dsp-worker.service.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

/** 16-bit PCM sine WAV builder. */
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

describeDb('voice recording + DSP pipeline (real PostgreSQL + real storage)', () => {
  let prisma: PrismaService;
  let auth: AuthService;
  let patients: PatientsService;
  let audio: AudioService;
  let worker: DspWorkerService;
  let audit: AuditService;
  const storageRoot = `/tmp/nabra-e2e-audio-voice/${process.pid}-${Date.now()}`;

  const ownerSession: SessionPayload = {
    userId: '',
    membershipId: '',
    clinicId: '',
    role: 'OWNER',
    sessionId: 'voice-test-session',
  };
  const otherSession: SessionPayload = { ...ownerSession };
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    const storage = new LocalAudioStorageAdapter(storageRoot);
    audio = new AudioService(prisma, audit, storage, undefined);
    // Direct worker reference for deterministic processing (no polling).
    worker = new DspWorkerService(prisma, storage);

    try {
      const bootstrapped = await auth.bootstrapOwner({
        email: `voice-owner-${suffix}@nabra.test`,
        password: 'correct-horse-battery-staple',
        firstName: 'Voice',
        lastName: 'Owner',
        clinicName: `Voice Test ${suffix}`,
      });
      const membership = await prisma.clinicMembership.findFirst({
        where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
      });
      ownerSession.userId = bootstrapped.userId;
      ownerSession.clinicId = bootstrapped.clinicId;
      ownerSession.membershipId = membership!.id;
    } catch {
      // Already-bootstrapped DB (fresh-DB protocol violated on re-run):
      // fall back to the stored initial owner so the file still runs.
      const state = await prisma.bootstrapState.findFirst({ where: { key: 'initial-owner' } });
      const ownerUser = state
        ? await prisma.user.findUnique({ where: { id: state.ownerUserId } })
        : null;
      const membership = await prisma.clinicMembership.findFirst({
        where: { userId: ownerUser!.id, role: 'OWNER' },
      });
      ownerSession.userId = ownerUser!.id;
      ownerSession.clinicId = membership!.clinicId;
      ownerSession.membershipId = membership!.id;
    }

    // A second clinic for isolation checks.
    const other = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: `voice-other-${suffix}@nabra.test`,
          passwordHash: 'x',
          firstName: 'Other',
          lastName: 'Clinic',
          status: 'ACTIVE',
        },
      });
      const clinic = await tx.clinic.create({
        data: { name: `Voice Other ${suffix}`, slug: `voice-other-${suffix}`, status: 'ACTIVE' },
      });
      const m = await tx.clinicMembership.create({
        data: { clinicId: clinic.id, userId: user.id, role: 'OWNER', status: 'ACTIVE' },
      });
      return { clinicId: clinic.id, membershipId: m.id, userId: user.id };
    });
    Object.assign(otherSession, ownerSession, other);
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function setupPatientWithConsent(): Promise<{ patientId: string; assessmentId: string }> {
    const patient = await patients.create(ownerSession, {
      firstName: 'Voice',
      lastName: `Pipeline ${suffix}`,
      sex: 'FEMALE',
    });
    await patients.grantConsent(ownerSession, patient.id, { consentType: 'AUDIO_RECORDING' });
    const assessment = await prisma.assessment.create({
      data: {
        clinicId: ownerSession.clinicId,
        patientId: patient.id,
        clinicianMembershipId: ownerSession.membershipId,
        status: 'IN_PROGRESS',
      },
    });
    return { patientId: patient.id, assessmentId: assessment.id };
  }

  it('rejects a non-audio MIME type before creating any row', async () => {
    const { assessmentId } = await setupPatientWithConsent();
    await expect(
      audio.requestUploadUrl(ownerSession, assessmentId, {
        mimeType: 'text/html',
        fileSizeBytes: 100,
      }),
    ).rejects.toThrow('Unsupported media type');
  });

  it('rejects oversized uploads before creating any row', async () => {
    const { assessmentId } = await setupPatientWithConsent();
    await expect(
      audio.requestUploadUrl(ownerSession, assessmentId, {
        mimeType: 'audio/wav',
        fileSizeBytes: 200 * 1024 * 1024,
      }),
    ).rejects.toThrow('upload limit');
  });

  it('rejects a non-RIFF upload with a precise error', async () => {
    const { assessmentId } = await setupPatientWithConsent();
    const slot = await audio.requestUploadUrl(ownerSession, assessmentId, {
      mimeType: 'audio/wav',
      fileSizeBytes: 5000,
      speechSampleType: 'SUSTAINED_VOWEL',
    });
    expect(slot.uploadUrl).toBe(`/api/recordings/${slot.recordingId}/binary`);
    expect(slot.storageProvider).toBe('local-dev-filesystem');
    await expect(
      audio.storeBinary(ownerSession, slot.recordingId, Buffer.from('definitely not audio')),
    ).rejects.toThrow('expected RIFF/WAVE');
  });

  it('rejects a second upload after the recording left UPLOADING', async () => {
    const { assessmentId } = await setupPatientWithConsent();
    const slot = await audio.requestUploadUrl(ownerSession, assessmentId, {
      mimeType: 'audio/wav',
      fileSizeBytes: 5000,
      speechSampleType: 'AMR',
    });
    await audio.storeBinary(ownerSession, slot.recordingId, makeWav(0.5, 200));
    const confirmed = await audio.confirm(ownerSession, slot.recordingId, { durationMs: 500 });
    expect(confirmed.dspJobId).toBeTruthy();
    await expect(
      audio.storeBinary(ownerSession, slot.recordingId, makeWav(0.5, 200)),
    ).rejects.toThrow('UPLOADING');
  });

  it('runs the full DSP pipeline: upload → confirm → worker → real measurements', async () => {
    const { assessmentId } = await setupPatientWithConsent();
    const slot = await audio.requestUploadUrl(ownerSession, assessmentId, {
      mimeType: 'audio/wav',
      fileSizeBytes: 64000,
      speechSampleType: 'SUSTAINED_VOWEL',
    });
    // 2 s at 16 kHz: a HARMONIC complex at F0 = 150 Hz (10 harmonics) whose
    // amplitude envelope peaks near 700 Hz (F1) and 1200 Hz (F2) — the
    // realistic structure of a glottal source shaped by the vocal tract.
    const makeVowelishWav = (): Buffer => {
      const sampleRate = 16000;
      const f0 = 150;
      const amps = [0.5, 0.35, 0.25, 0.42, 0.35, 0.25, 0.2, 0.3, 0.2, 0.15];
      const scale = 0.28; // keeps peak < 1 (no clipping)
      const frames = Math.round(2 * sampleRate);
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
        const t = i / sampleRate;
        let v = 0;
        for (let h = 1; h <= amps.length; h++) {
          v += amps[h - 1] * scale * Math.sin(2 * Math.PI * f0 * h * t);
        }
        buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2);
      }
      return buf;
    };
    const wav = makeVowelishWav();
    await audio.storeBinary(ownerSession, slot.recordingId, wav);
    const confirmed = await audio.confirm(ownerSession, slot.recordingId, { durationMs: 2000 });
    expect(confirmed.dspJobId).toBeTruthy();

    // Process the job directly (deterministic; the real worker logic).
    await (worker as unknown as { process(jobId: string): Promise<void> }).process(confirmed.dspJobId);

    const dsp = await audio.dspResults(ownerSession, assessmentId);
    expect(dsp.recordings.some((r) => r.id === slot.recordingId)).toBe(true);
    const job = dsp.jobs.find((j) => j.id === confirmed.dspJobId);
    expect(job?.status).toBe('COMPLETED');
    expect(job?.algorithmVersion).toMatch(/^nabra-dsp-\d+\.\d+\.\d+$/);

    const result = dsp.results.find((r) => r.audioRecordingId === slot.recordingId);
    expect(result).toBeDefined();
    expect(result!.qualityStatus).toBe('QUALITY_OK');
    expect(result!.algorithmVersion).toBeTruthy();
    expect(result!.limitations.some((l) => l.includes('dBFS'))).toBe(true);
    expect(result!.spectrogram).not.toBeNull();
    expect(result!.waveformPeaks.length).toBeGreaterThan(100);

    const f0 = result!.measurements.find((m) => m.metricCode === 'f0_mean');
    expect(f0).toBeDefined();
    expect(f0!.unit).toBe('Hz');
    expect(Math.abs(f0!.value - 150)).toBeLessThan(2);
    const voiced = result!.measurements.find((m) => m.metricCode === 'voiced_fraction');
    expect(voiced!.value).toBeGreaterThan(90);
    const hnr = result!.measurements.find((m) => m.metricCode === 'hnr_mean');
    expect(hnr!.unit).toBe('dB');
    // Formants are honestly omitted in this build (LPC unreliable on
    // synthetic signals) — the limitation must be surfaced instead.
    expect(result!.measurements.some((m) => m.metricCode === 'f1_mean')).toBe(false);
    expect(result!.limitations.some((l) => l.includes('Formant estimation'))).toBe(true);
    // AMR timing must NOT exist for a sustained vowel.
    expect(result!.measurements.some((m) => m.metricCode.startsWith('amr_'))).toBe(false);

    // The recording row reflects the completed state.
    const row = dsp.recordings.find((r) => r.id === slot.recordingId)!;
    expect(row.status).toBe('COMPLETED');
    expect(row.speechSampleType).toBe('SUSTAINED_VOWEL');
  });

  it('marks quality FAILED for a too-short sample with NO measurements', async () => {
    const { assessmentId } = await setupPatientWithConsent();
    const slot = await audio.requestUploadUrl(ownerSession, assessmentId, {
      mimeType: 'audio/wav',
      fileSizeBytes: 5000,
      speechSampleType: 'SUSTAINED_VOWEL',
    });
    await audio.storeBinary(ownerSession, slot.recordingId, makeWav(0.25, 150));
    const confirmed = await audio.confirm(ownerSession, slot.recordingId, { durationMs: 250 });
    await (worker as unknown as { process(jobId: string): Promise<void> }).process(confirmed.dspJobId);

    const dsp = await audio.dspResults(ownerSession, assessmentId);
    const result = dsp.results.find((r) => r.audioRecordingId === slot.recordingId);
    expect(result).toBeDefined();
    expect(result!.qualityStatus).toBe('FAILED');
    expect(result!.measurements).toHaveLength(0);
    const quality = result!.quality as { issues?: string[] } | null;
    expect(quality?.issues?.some((i: string) => i.includes('below the minimum'))).toBe(true);
  });

  it('enforces clinic isolation on binary download and dsp results', async () => {
    const { assessmentId } = await setupPatientWithConsent();
    const slot = await audio.requestUploadUrl(ownerSession, assessmentId, {
      mimeType: 'audio/wav',
      fileSizeBytes: 5000,
      speechSampleType: 'CONNECTED_SPEECH',
    });
    await audio.storeBinary(ownerSession, slot.recordingId, makeWav(2, 170));
    await audio.confirm(ownerSession, slot.recordingId, { durationMs: 2000 });

    // Another clinic: recording invisible.
    await expect(
      audio.storeBinary(otherSession, slot.recordingId, makeWav(2, 170)),
    ).rejects.toThrow('Recording not found');
    const headers: Record<string, string> = {};
    await expect(
      audio.getBinary(otherSession, slot.recordingId, {
        setHeader: (name, value) => {
          headers[name] = value;
        },
      }),
    ).rejects.toThrow('Recording not found');
    await expect(audio.dspResults(otherSession, assessmentId)).rejects.toThrow('Assessment not found');

    // Same clinic, read access: authorized download works and audited.
    const stream = await audio.getBinary(ownerSession, slot.recordingId, {
      setHeader: (name, value) => {
        headers[name] = value;
      },
    });
    expect(headers['Content-Type']).toBe('audio/wav');
    expect(stream).toBeTruthy();
  });

  it('audits upload and download events', async () => {
    const events = await prisma.auditLog.findMany({
      where: { clinicId: ownerSession.clinicId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    expect(events.some((e) => e.action === 'AUDIO_RECORDING_UPLOAD')).toBe(true);
    expect(events.some((e) => e.action === 'AUDIO_RECORDING_DOWNLOAD')).toBe(true);
  });
});
