import { describe, expect, it, vi } from 'vitest';
import { AudioService } from './audio.service.js';
import type { AudioStoragePort } from './audio-storage.adapter.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** In-memory storage stub: satisfies the port without touching the disk. */
function makeStorage(): AudioStoragePort {
  const files = new Map<string, Buffer>();
  return {
    save: async (k, b) => void files.set(k, Buffer.from(b)),
    read: async (k) => {
      const b = files.get(k);
      if (!b) throw new Error('file missing');
      return b;
    },
    stream: (k) => {
      throw new Error('not used in unit tests');
    },
    exists: async (k) => files.has(k),
    size: async (k) => files.get(k)?.length ?? 0,
    delete: async (k) => void files.delete(k),
  };
}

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
    const service = new AudioService(prisma, audit as never, makeStorage());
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
    const service = new AudioService(prisma, audit as never, makeStorage());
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
    // Real storage contract (Phase 1): an authorized, relative upload URL and
    // a concrete storage provider — never a null URL.
    expect(result.uploadUrl).toBe('/api/recordings/rec-1/binary');
    expect(result.storageProvider).toBe('local-dev-filesystem');
    // The INSERT must supply id and updatedAt (no DB defaults for these).
    const sql = (queryRaw.mock.calls[0][0] as { text: string }).text;
    expect(sql).toContain('"id"');
    expect(sql).toContain('NOW()');
    expect(sql).toContain('"updatedAt"');
  });

  it('rejects non-audio MIME types and oversized uploads before creating rows', async () => {
    const { prisma, assessment, consent, queryRaw } = mockPrisma();
    const service = new AudioService(prisma, audit as never, makeStorage());
    assessment.findFirst.mockResolvedValue({
      id: 'assessment-1',
      clinicId: 'clinic-1',
      patientId: 'patient-1',
    });
    consent.findFirst.mockResolvedValue({ id: 'consent-1' });

    await expect(
      service.requestUploadUrl(session, 'assessment-1', {
        mimeType: 'text/html',
        fileSizeBytes: 1024,
      } as never),
    ).rejects.toThrow('Unsupported media type');

    await expect(
      service.requestUploadUrl(session, 'assessment-1', {
        mimeType: 'audio/wav',
        fileSizeBytes: 100 * 1024 * 1024,
      } as never),
    ).rejects.toThrow('upload limit');

    // No recording row may be created for invalid uploads.
    expect(queryRaw).not.toHaveBeenCalled();
  });
});

describe('AudioService.confirm (access-gated)', () => {
  it('throws NotFound when the recording is not in the clinic', async () => {
    const { prisma, queryRaw } = mockPrisma();
    const service = new AudioService(prisma, audit as never, makeStorage());
    // assertRecordingAccess loads the recording first; none found -> NotFound.
    queryRaw.mockResolvedValue([]);

    await expect(
      service.confirm('session' as never, 'rec-x', { durationMs: 100 } as never),
    ).rejects.toThrow('Recording not found');
  });
});

describe('AudioService.dspResults (JSON-safe response)', () => {
  it('serializes BigInt fileSizeBytes as a decimal string', async () => {
    const { prisma, assessment, queryRaw } = mockPrisma();
    const service = new AudioService(prisma, audit as never, makeStorage());

    assessment.findFirst.mockResolvedValue({
      id: 'assessment-1',
      clinicId: 'clinic-1',
    });

    queryRaw
      .mockResolvedValueOnce([
        {
          id: 'rec-1',
          clinicId: 'clinic-1',
          assessmentId: 'assessment-1',
          taskId: null,
          speechSampleType: 'SUSTAINED_VOWEL',
          consentId: 'consent-1',
          storageKey: 'nabra/clinic-1/assessment-1/test.wav',
          mimeType: 'audio/wav',
          fileSizeBytes: 1234n,
          durationMs: 4000,
          status: 'READY',
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const response = await service.dspResults(session, 'assessment-1');

    expect(response.recordings[0].fileSizeBytes).toBe('1234');
    expect(() => JSON.stringify(response)).not.toThrow();
  });
});
