import { describe, expect, it, vi } from 'vitest';
import { AudioService } from './audio.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

const session = {
  userId: 'user-1',
  membershipId: 'membership-1',
  clinicId: 'clinic-1',
  role: 'ORTHOPHONIST',
  sessionId: 'session-1',
};

function mockPrisma() {
  const assessment = { findFirst: vi.fn() };
  const consent = { findFirst: vi.fn() };
  const queryRaw = vi.fn();
  const prisma = {
    assessment,
    consent,
    $queryRaw: queryRaw,
  } as unknown as PrismaService;
  return { prisma, assessment, consent, queryRaw };
}

const audit = { recordFor: vi.fn().mockResolvedValue(undefined) };

describe('AudioService.requestUploadUrl (consent-gated)', () => {
  it('throws ForbiddenException when no active AUDIO_RECORDING consent exists', async () => {
    const { prisma, assessment, consent, queryRaw } = mockPrisma();
    const service = new AudioService(prisma, audit as never);
    assessment.findFirst.mockResolvedValue({
      id: 'assessment-1',
      clinicId: 'clinic-1',
      patientId: 'patient-1',
    });
    consent.findFirst.mockResolvedValue(null);

    await expect(
      service.requestUploadUrl(
        session,
        'assessment-1',
        { mimeType: 'audio/webm', fileSizeBytes: 1024 } as never,
      ),
    ).rejects.toThrow('AUDIO_RECORDING consent required');
    // No recording should be created without consent.
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('creates a recording (with explicit id + updatedAt) when consent is granted', async () => {
    const { prisma, assessment, consent, queryRaw } = mockPrisma();
    const service = new AudioService(prisma, audit as never);
    assessment.findFirst.mockResolvedValue({
      id: 'assessment-1',
      clinicId: 'clinic-1',
      patientId: 'patient-1',
    });
    consent.findFirst.mockResolvedValue({ id: 'consent-1' });
    queryRaw.mockResolvedValue([
      {
        id: 'rec-1',
        clinicId: 'clinic-1',
        assessmentId: 'assessment-1',
        taskId: null,
        consentId: 'consent-1',
        storageKey: 'nabra/clinic-1/assessment-1/x.webm',
        mimeType: 'audio/webm',
        fileSizeBytes: '1024',
        durationMs: null,
        status: 'UPLOADING',
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const result = await service.requestUploadUrl(
      session,
      'assessment-1',
      { mimeType: 'audio/webm', fileSizeBytes: 1024 } as never,
    );

    expect(result.recordingId).toBe('rec-1');
    expect(result.uploadUrl).toBeNull();
    // The INSERT must supply id and updatedAt (no DB defaults for these).
    const sql = (queryRaw.mock.calls[0][0] as { text: string }).text;
    expect(sql).toContain('"id"');
    expect(sql).toContain('NOW()');
    expect(sql).toContain('"updatedAt"');
  });
});

describe('AudioService.confirm (access-gated)', () => {
  it('throws NotFound when the recording is not in the clinic', async () => {
    const { prisma, queryRaw } = mockPrisma();
    const service = new AudioService(prisma, audit as never);
    // assertRecordingAccess loads the recording first; none found -> NotFound.
    queryRaw.mockResolvedValue([]);

    await expect(
      service.confirm('session' as never, 'rec-x', { durationMs: 100 } as never),
    ).rejects.toThrow('Recording not found');
  });
});
