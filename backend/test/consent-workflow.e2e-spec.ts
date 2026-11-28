/**
 * Consent workflow end-to-end (real PostgreSQL, isolated fresh DB).
 *
 * Covers the corrected consent semantics:
 *  - patient creation does NOT silently grant DATA_PROCESSING;
 *  - explicit grant → list → withdraw with withdrawnAt;
 *  - duplicate-active grant is rejected (no duplicate consent records);
 *  - expired consents are not "active" (audio gate closes) and re-granting
 *    after expiry is allowed (renewal path);
 *  - the audio upload gate follows the persisted AUDIO_RECORDING consent.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { AudioService } from '../src/audio/audio.service.js';
import { LocalAudioStorageAdapter } from '../src/audio/audio-storage.adapter.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('consent workflow (grant / withdraw / expiry, no silent grants)', () => {
  let prisma: PrismaService;
  let auth: AuthService;
  let patients: PatientsService;
  let audio: AudioService;
  let audit: AuditService;
  const storage = new LocalAudioStorageAdapter(`/tmp/nabra-e2e-consent/${process.pid}-${Date.now()}`);

  const ownerSession: SessionPayload = {
    userId: '',
    membershipId: '',
    clinicId: '',
    role: 'OWNER',
    sessionId: 'consent-test-session',
  };
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    audio = new AudioService(prisma, audit, storage, undefined);
    try {
      const bootstrapped = await auth.bootstrapOwner({
        email: `consent-owner-${suffix}@nabra.test`,
        password: 'correct-horse-battery-staple',
        firstName: 'Consent',
        lastName: 'Owner',
        clinicName: `Consent Test ${suffix}`,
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

  async function newPatient(): Promise<string> {
    const patient = await patients.create(ownerSession, {
      firstName: 'Consent',
      lastName: `Case ${suffix}`,
      sex: 'FEMALE',
    });
    return patient.id;
  }

  it('does NOT silently grant DATA_PROCESSING on patient creation', async () => {
    const patientId = await newPatient();
    const consents = await patients.listConsents(ownerSession, patientId);
    expect(consents).toHaveLength(0);
    // And the audio gate is closed by default.
    expect(await patients.hasActiveAudioConsent(ownerSession.clinicId, patientId)).toBe(false);
  });

  it('grants explicitly, lists with dates, and records the audit event', async () => {
    const patientId = await newPatient();
    const granted = await patients.grantConsent(ownerSession, patientId, {
      consentType: 'AUDIO_RECORDING',
    });
    expect(granted.status).toBe('GRANTED');
    expect(granted.grantedAt).toBeTruthy();
    expect(granted.withdrawnAt).toBeNull();
    expect(granted.expiresAt).toBeNull();

    const list = await patients.listConsents(ownerSession, patientId);
    expect(list).toHaveLength(1);
    expect(list[0].consentType).toBe('AUDIO_RECORDING');
    expect(list[0].grantedAt).toBeTruthy();

    const events = await prisma.auditLog.findMany({
      where: { clinicId: ownerSession.clinicId, action: 'CONSENT_GRANT' },
    });
    expect(events.some((e) => e.resourceId === granted.id)).toBe(true);

    expect(await patients.hasActiveAudioConsent(ownerSession.clinicId, patientId)).toBe(true);
  });

  it('rejects a duplicate-active grant of the same type (409 Conflict)', async () => {
    const patientId = await newPatient();
    await patients.grantConsent(ownerSession, patientId, { consentType: 'DATA_PROCESSING' });
    await expect(
      patients.grantConsent(ownerSession, patientId, { consentType: 'DATA_PROCESSING' }),
    ).rejects.toThrow('already exists');
    // Exactly one record — no duplicates.
    expect(await patients.listConsents(ownerSession, patientId)).toHaveLength(1);
  });

  it('withdraws with withdrawnAt, closes the audio gate, and audits the withdrawal', async () => {
    const patientId = await newPatient();
    const granted = await patients.grantConsent(ownerSession, patientId, {
      consentType: 'AUDIO_RECORDING',
    });
    const withdrawn = await patients.withdrawConsent(ownerSession, patientId, granted.id, 'patient request');
    expect(withdrawn.status).toBe('WITHDRAWN');
    expect(withdrawn.withdrawnAt).toBeTruthy();

    const list = await patients.listConsents(ownerSession, patientId);
    expect(list[0].status).toBe('WITHDRAWN');
    expect(await patients.hasActiveAudioConsent(ownerSession.clinicId, patientId)).toBe(false);

    const events = await prisma.auditLog.findMany({
      where: { clinicId: ownerSession.clinicId, action: 'CONSENT_WITHDRAW' },
    });
    expect(events.some((e) => e.resourceId === granted.id)).toBe(true);
  });

  it('treats an expired consent as inactive but allows re-granting (renewal)', async () => {
    const patientId = await newPatient();
    const past = new Date(Date.now() - 60_000).toISOString();
    const expired = await patients.grantConsent(ownerSession, patientId, {
      consentType: 'AUDIO_RECORDING',
      expiresAt: past,
    });
    expect(expired.status).toBe('GRANTED');
    // GRANTED but expired → the audio gate stays CLOSED.
    expect(await patients.hasActiveAudioConsent(ownerSession.clinicId, patientId)).toBe(false);

    // Expiry is not "active", so the duplicate guard must NOT block renewal.
    const renewed = await patients.grantConsent(ownerSession, patientId, {
      consentType: 'AUDIO_RECORDING',
    });
    expect(renewed.status).toBe('GRANTED');
    expect(await patients.hasActiveAudioConsent(ownerSession.clinicId, patientId)).toBe(true);
  });

  it('keeps the audio upload gate on the persisted consent end-to-end', async () => {
    const patientId = await newPatient();
    const assessment = await prisma.assessment.create({
      data: {
        clinicId: ownerSession.clinicId,
        patientId,
        clinicianMembershipId: ownerSession.membershipId,
        status: 'IN_PROGRESS',
      },
    });
    // No consent yet → upload request forbidden.
    await expect(
      audio.requestUploadUrl(ownerSession, assessment.id, {
        mimeType: 'audio/wav',
        fileSizeBytes: 1024,
      }),
    ).rejects.toThrow('AUDIO_RECORDING consent required');

    // Grant WITH an expiry in the future → gate opens.
    await patients.grantConsent(ownerSession, patientId, {
      consentType: 'AUDIO_RECORDING',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    const slot = await audio.requestUploadUrl(ownerSession, assessment.id, {
      mimeType: 'audio/wav',
      fileSizeBytes: 1024,
    });
    expect(slot.uploadUrl).toBe(`/api/recordings/${slot.recordingId}/binary`);

    // Withdraw → gate closes again.
    const list = await patients.listConsents(ownerSession, patientId);
    await patients.withdrawConsent(ownerSession, patientId, list[0].id);
    await expect(
      audio.requestUploadUrl(ownerSession, assessment.id, {
        mimeType: 'audio/wav',
        fileSizeBytes: 1024,
      }),
    ).rejects.toThrow('AUDIO_RECORDING consent required');
  });
});
