/**
 * Integration tests for the clinical workflow backend.
 *
 * These tests run against a REAL PostgreSQL instance and are skipped
 * automatically when DATABASE_URL is not configured. They must only be run
 * after the migrations have been applied (see `prisma migrate deploy`).
 *
 * Run with:
 *   DATABASE_URL=postgresql://user:pass@localhost:5432/nabra_test \
 *     npx vitest run --config ./vitest.config.e2e.ts
 *
 * They were NOT executed in the build sandbox (no PostgreSQL available); see
 * the PR review notes for the exact commands and the blocker.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { ClinicsService } from '../src/clinics/clinics.service.js';
import { AudioService } from '../src/audio/audio.service.js';
import { LocalAudioStorageAdapter } from '../src/audio/audio-storage.adapter.js';
import { TemplatesService } from '../src/templates/templates.service.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

/** Isolated temp dir for audio binaries during this e2e file (never nabra_db data). */
function e2eAudioDir(): string {
  return `/tmp/nabra-e2e-audio/${process.pid}-${Date.now()}`;
}

/** Builds a minimal but valid 16-bit PCM WAV buffer (sine wave) for upload tests. */
function makeWavBytes(durationSec: number, sampleRate = 16000): Buffer {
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
    const v = 0.5 * Math.sin((2 * Math.PI * 200 * i) / sampleRate);
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('clinical workflows (integration, real PostgreSQL)', () => {
  let prisma: PrismaService;
  let auth: AuthService;
  let patients: PatientsService;
  let clinics: ClinicsService;
  let audio: AudioService;
  let templates: TemplatesService;
  let audit: AuditService;

  const ownerSession: SessionPayload = {
    userId: '',
    membershipId: '',
    clinicId: '',
    role: 'OWNER',
    sessionId: 'test-session',
  };

  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    clinics = new ClinicsService(prisma, audit);
    audio = new AudioService(prisma, audit, new LocalAudioStorageAdapter(e2eAudioDir()));
    templates = new TemplatesService(prisma, audit);

    // Bootstrap the initial owner once. If the DB is already bootstrapped,
    // load the existing owner instead.
    try {
      const bootstrapped = await auth.bootstrapOwner({
        email: `owner-${suffix}@nabra.test`,
        password: 'correct-horse-battery-staple',
        firstName: 'Owner',
        lastName: 'Test',
        clinicName: `Nabra Test ${suffix}`,
      });
      const membership = await prisma.clinicMembership.findFirst({
        where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
      });
      ownerSession.userId = bootstrapped.userId;
      ownerSession.clinicId = bootstrapped.clinicId;
      ownerSession.membershipId = membership!.id;
    } catch {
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
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('authenticates the bootstrapped owner', async () => {
    const result = await auth.login({
      email: `owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
    });
    expect(result.user.email).toBe(`owner-${suffix}@nabra.test`);
    expect(result.rawToken).toBeTruthy();
  });

  it('enforces clinic isolation across clinics', async () => {
    // Create a second clinic + owner in a separate clinic.
    const other = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: `other-${suffix}@nabra.test`,
          passwordHash: 'x',
          firstName: 'Other',
          lastName: 'Clinic',
          status: 'ACTIVE',
        },
      });
      const clinic = await tx.clinic.create({
        data: { name: `Other ${suffix}`, slug: `other-${suffix}`, status: 'ACTIVE' },
      });
      const membership = await tx.clinicMembership.create({
        data: { clinicId: clinic.id, userId: user.id, role: 'OWNER', status: 'ACTIVE' },
      });
      return { clinicId: clinic.id, membershipId: membership.id, userId: user.id };
    });

    const otherSession: SessionPayload = { ...ownerSession, ...other };

    // Owner creates a patient in their own clinic.
    const patient = await patients.create(ownerSession, {
      firstName: 'Isolation',
      lastName: 'Patient',
      sex: 'MALE',
    });

    // The other clinic's owner must NOT see it.
    const otherList = await patients.list(otherSession);
    expect(otherList.items.find((p) => p.id === patient.id)).toBeUndefined();

    // And must not be able to fetch it directly.
    await expect(patients.get(otherSession, patient.id)).rejects.toThrow();
  });

  it('restricts clinical roles to ACTIVE assignments', async () => {
    // Create an ORTHOPHONIST membership in the owner's clinic.
    const ortho = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: `ortho-${suffix}@nabra.test`,
          passwordHash: 'x',
          firstName: 'Ortho',
          lastName: 'Phono',
          status: 'ACTIVE',
        },
      });
      const clinic = await tx.clinic.findUniqueOrThrow({ where: { id: ownerSession.clinicId } });
      const membership = await tx.clinicMembership.create({
        data: { clinicId: clinic.id, userId: user.id, role: 'ORTHOPHONIST', status: 'ACTIVE' },
      });
      return { membershipId: membership.id, userId: user.id };
    });
    const orthoSession: SessionPayload = { ...ownerSession, ...ortho, role: 'ORTHOPHONIST' };

    const patient = await patients.create(ownerSession, {
      firstName: 'Assigned',
      lastName: 'Patient',
      sex: 'FEMALE',
    });

    // Before assignment, the orthophonist cannot see the patient.
    const beforeList = await patients.list(orthoSession);
    expect(beforeList.items.find((p) => p.id === patient.id)).toBeUndefined();

    // Assign the patient to the orthophonist.
    await patients.assign(ownerSession, patient.id, {
      assigneeMembershipId: ortho.membershipId,
    });

    // Now they can see it.
    const afterList = await patients.list(orthoSession);
    expect(afterList.items.find((p) => p.id === patient.id)).toBeTruthy();
  });

  it('gates audio recording on a valid AUDIO_RECORDING consent', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'Audio',
      lastName: 'Patient',
      sex: 'MALE',
    });
    const assessment = await prisma.assessment.create({
      data: {
        clinicId: ownerSession.clinicId,
        patientId: patient.id,
        clinicianMembershipId: ownerSession.membershipId,
        status: 'IN_PROGRESS',
      },
    });

    // Without consent, requestUploadUrl must throw Forbidden.
    await expect(
      audio.requestUploadUrl(
        ownerSession,
        assessment.id,
        { mimeType: 'audio/webm', fileSizeBytes: 1024 },
      ),
    ).rejects.toThrow('AUDIO_RECORDING consent required');

    // Grant audio consent.
    await patients.grantConsent(ownerSession, patient.id, {
      consentType: 'AUDIO_RECORDING',
    });

    // Now the upload request succeeds and creates an AudioRecording row.
    const result = await audio.requestUploadUrl(
      ownerSession,
      assessment.id,
      { mimeType: 'audio/webm', fileSizeBytes: 1024 },
    );
    expect(result.recordingId).toBeTruthy();

    // Integrity gate: confirming WITHOUT stored bytes must fail (the upload
    // never happened) and the recording must honestly stay UPLOADING.
    await expect(
      audio.confirm(ownerSession, result.recordingId, { durationMs: 1500 }),
    ).rejects.toThrow();

    // Upload real WAV bytes (octet-stream path is exercised via storeBinary),
    // then confirm — now the job is created.
    const wav = makeWavBytes(0.5);
    await audio.storeBinary(ownerSession, result.recordingId, wav);
    const confirmed = await audio.confirm(ownerSession, result.recordingId, {
      durationMs: 500,
    });
    expect(confirmed.dspJobId).toBeTruthy();
    expect(confirmed.durationMs).toBe(500);

    // dspResults returns the recording + job with the safety caveat.
    const dsp = await audio.dspResults(ownerSession, assessment.id);
    expect(dsp.recordings.some((r) => r.id === result.recordingId)).toBe(true);
    expect(dsp.jobs.some((j) => j.id === confirmed.dspJobId)).toBe(true);
    expect(dsp.caveat).toContain('cannot measure airflow or nasalance');
  });

  it('creates assessment templates and versions (raw SQL tables)', async () => {
    const template = await templates.createTemplate(ownerSession, {
      code: `TPL-${suffix}`,
      name: `Template ${suffix}`,
      description: 'integration test',
    });
    expect(template.id).toBeTruthy();

    const version = await templates.createVersion(ownerSession, template.id, {
      version: 1,
      definition: { domains: [] },
      published: true,
    });
    expect(version.id).toBeTruthy();
    expect(version.version).toBe(1);

    const versions = await templates.listVersions(template.id);
    expect(versions.some((v) => v.id === version.id)).toBe(true);

    // Reject a duplicate template code.
    await expect(
      templates.createTemplate(ownerSession, {
        code: `TPL-${suffix}`,
        name: 'dup',
      }),
    ).rejects.toThrow('Template code already exists');
  });

  it('audit log entries are clinic-scoped', async () => {
    const logs = await clinics.listAuditLogs(ownerSession, 200);
    expect(logs.length).toBeGreaterThan(0);
    for (const log of logs) {
      expect(log.clinicId).toBe(ownerSession.clinicId);
    }
  });
});
