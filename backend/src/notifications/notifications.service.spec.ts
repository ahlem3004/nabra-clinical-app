import { describe, expect, it, vi } from 'vitest';
import {
  NotificationsService,
  buildClinicNotifications,
} from './notifications.service.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';

const mockSession: SessionPayload = {
  sessionId: 'sess-1',
  userId: '11111111-1111-1111-1111-111111111111',
  clinicId: '22222222-2222-2222-2222-222222222222',
  membershipId: '33333333-3333-3333-3333-333333333333',
  role: 'CLINICIAN',
};

describe('buildClinicNotifications', () => {
  it('builds operational notifications sorted with unread and overdue first', () => {
    const items = buildClinicNotifications({
      now: new Date('2026-12-03T12:00:00Z'),
      readKeys: new Set(['assessment-pending:asm-read']),
      therapyFollowUps: [
        {
          id: 'th-1',
          patientId: 'pat-1',
          followUpDate: new Date('2026-12-01T00:00:00Z'),
          patient: {
            id: 'pat-1',
            patientCode: 'PAT-001',
            firstName: 'سارة',
            lastName: 'م.',
          },
        },
        {
          id: 'th-2',
          patientId: 'pat-2',
          followUpDate: new Date('2026-12-05T00:00:00Z'),
          patient: {
            id: 'pat-2',
            patientCode: 'PAT-002',
            firstName: 'كريم',
            lastName: 'ب.',
          },
        },
      ],
      pendingAssessments: [
        {
          id: 'asm-unread',
          patientId: 'pat-3',
          status: 'IN_PROGRESS',
          assessmentDate: new Date('2026-12-02T09:00:00Z'),
          updatedAt: new Date('2026-12-02T10:00:00Z'),
          patient: {
            id: 'pat-3',
            patientCode: 'PAT-003',
            firstName: 'نادية',
            lastName: 'ح.',
          },
        },
        {
          id: 'asm-read',
          patientId: 'pat-4',
          status: 'DRAFT',
          assessmentDate: new Date('2026-12-01T09:00:00Z'),
          updatedAt: new Date('2026-12-01T10:00:00Z'),
          patient: {
            id: 'pat-4',
            patientCode: 'PAT-004',
            firstName: 'يوسف',
            lastName: 'ع.',
          },
        },
      ],
      recentDspJobs: [
        {
          id: 'job-1',
          status: 'COMPLETED',
          completedAt: new Date('2026-12-03T11:00:00Z'),
          recording: {
            assessmentId: 'asm-unread',
            assessment: {
              patientId: 'pat-3',
              patient: {
                id: 'pat-3',
                patientCode: 'PAT-003',
                firstName: 'نادية',
                lastName: 'ح.',
              },
            },
          },
        },
      ],
    });

    expect(items).toHaveLength(5);
    expect(items[0]).toMatchObject({
      id: 'therapy-followup:th-1:2026-12-01',
      type: 'therapy_followup',
      severity: 'overdue',
      read: false,
      route: '/therapy?patientId=pat-1',
    });
    expect(items[1]).toMatchObject({
      id: 'therapy-followup:th-2:2026-12-05',
      type: 'therapy_followup',
      severity: 'upcoming',
      read: false,
    });
    expect(items[2]).toMatchObject({
      id: 'assessment-pending:asm-unread',
      type: 'assessment_pending',
      route: '/assessments/asm-unread',
      read: false,
    });
    expect(items[3]).toMatchObject({
      id: 'dsp-job:job-1:COMPLETED',
      type: 'dsp_ready',
      route: '/assessments/asm-unread/voice',
      read: false,
    });
    expect(items[4]).toMatchObject({
      id: 'assessment-pending:asm-read',
      read: true,
    });
  });

  it('excludes pending DSP jobs that are neither COMPLETED nor FAILED', () => {
    const items = buildClinicNotifications({
      readKeys: new Set(),
      therapyFollowUps: [],
      pendingAssessments: [],
      recentDspJobs: [
        {
          id: 'job-pending',
          status: 'PENDING',
          completedAt: null,
          recording: {
            assessmentId: 'asm-1',
            assessment: {
              patientId: 'pat-1',
              patient: {
                id: 'pat-1',
                patientCode: 'PAT-001',
                firstName: 'A',
                lastName: 'B',
              },
            },
          },
        },
      ],
    });

    expect(items).toEqual([]);
  });
});

describe('NotificationsService', () => {
  it('returns disabled empty feed when UserPreference.notifications is false', async () => {
    const prisma = {
      userPreference: {
        findUnique: vi.fn().mockResolvedValue({ notifications: false }),
      },
      therapySession: { findMany: vi.fn() },
      assessment: { findMany: vi.fn() },
      dspJob: { findMany: vi.fn() },
      $queryRaw: vi.fn(),
      $executeRaw: vi.fn(),
    };
    const service = new NotificationsService(prisma as never);

    const res = await service.list(mockSession);
    expect(res).toEqual({ enabled: false, unreadCount: 0, items: [] });
    expect(prisma.therapySession.findMany).not.toHaveBeenCalled();
    expect(prisma.assessment.findMany).not.toHaveBeenCalled();
    expect(prisma.dspJob.findMany).not.toHaveBeenCalled();
  });

  it('scopes queries to session clinicId + active patient assignments and computes unreadCount', async () => {
    const prisma = {
      userPreference: {
        findUnique: vi.fn().mockResolvedValue({ notifications: true }),
      },
      $queryRaw: vi
        .fn()
        .mockResolvedValue([{ notificationKey: 'assessment-pending:asm-1' }]),
      therapySession: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      assessment: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'asm-1',
            patientId: 'pat-1',
            status: 'DRAFT',
            assessmentDate: new Date('2026-12-01T00:00:00Z'),
            updatedAt: new Date('2026-12-02T00:00:00Z'),
            patient: {
              id: 'pat-1',
              patientCode: 'PAT-001',
              firstName: 'Sara',
              lastName: 'M',
            },
          },
          {
            id: 'asm-2',
            patientId: 'pat-2',
            status: 'IN_PROGRESS',
            assessmentDate: new Date('2026-12-03T00:00:00Z'),
            updatedAt: new Date('2026-12-03T00:00:00Z'),
            patient: {
              id: 'pat-2',
              patientCode: 'PAT-002',
              firstName: 'Karim',
              lastName: 'B',
            },
          },
        ]),
      },
      dspJob: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      $executeRaw: vi.fn().mockResolvedValue(1),
    };
    const service = new NotificationsService(prisma as never);

    const res = await service.list(mockSession);
    expect(res.enabled).toBe(true);
    expect(res.items).toHaveLength(2);
    expect(res.unreadCount).toBe(1);
    expect(prisma.assessment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          clinicId: mockSession.clinicId,
          patient: {
            clinicId: mockSession.clinicId,
            assignments: {
              some: {
                assigneeMembershipId: mockSession.membershipId,
                status: 'ACTIVE',
              },
            },
          },
        }),
      }),
    );

    const markOne = await service.markRead(
      mockSession,
      'assessment-pending:asm-2',
    );
    expect(markOne).toEqual({
      ok: true,
      notificationKey: 'assessment-pending:asm-2',
    });
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);

    const markAll = await service.markAllRead(mockSession);
    expect(markAll).toEqual({ ok: true, markedCount: 1 });
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('recovers via ensureReadTableExists when NotificationRead table is missing', async () => {
    const queryRaw = vi
      .fn()
      .mockRejectedValueOnce(new Error('relation "NotificationRead" does not exist'))
      .mockResolvedValueOnce([]);
    const prisma = {
      userPreference: { findUnique: vi.fn().mockResolvedValue({ notifications: true }) },
      $queryRaw: queryRaw,
      $executeRawUnsafe: vi.fn().mockResolvedValue(0),
      $executeRaw: vi.fn().mockResolvedValue(1),
      therapySession: { findMany: vi.fn().mockResolvedValue([]) },
      assessment: { findMany: vi.fn().mockResolvedValue([]) },
      dspJob: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new NotificationsService(prisma as never);
    const res = await service.list(mockSession);
    expect(res).toEqual({ enabled: true, unreadCount: 0, items: [] });
    expect(prisma.$executeRawUnsafe).toHaveBeenCalled();
  });

  it('filters out dismissed notifications and persists dismiss / dismissAll', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      userPreference: { findUnique: vi.fn().mockResolvedValue({ notifications: true }) },
      $queryRaw: vi.fn().mockResolvedValue([]),
      notificationDismissal: {
        findMany: vi.fn().mockResolvedValue([{ notificationKey: 'assessment-pending:asm-1' }]),
        createMany,
      },
      therapySession: { findMany: vi.fn().mockResolvedValue([]) },
      assessment: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'asm-1',
            patientId: 'pat-1',
            status: 'DRAFT',
            assessmentDate: new Date('2026-12-01T00:00:00Z'),
            updatedAt: new Date('2026-12-02T00:00:00Z'),
            patient: { id: 'pat-1', patientCode: 'PAT-001', firstName: 'Sara', lastName: 'M' },
          },
          {
            id: 'asm-2',
            patientId: 'pat-2',
            status: 'IN_PROGRESS',
            assessmentDate: new Date('2026-12-03T00:00:00Z'),
            updatedAt: new Date('2026-12-03T00:00:00Z'),
            patient: { id: 'pat-2', patientCode: 'PAT-002', firstName: 'Karim', lastName: 'B' },
          },
        ]),
      },
      dspJob: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new NotificationsService(prisma as never);
    const res = await service.list(mockSession);
    expect(res.items.map((item) => item.id)).toEqual(['assessment-pending:asm-2']);
    expect(res.unreadCount).toBe(1);

    await service.dismiss(mockSession, 'assessment-pending:asm-2');
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: mockSession.userId,
          clinicId: mockSession.clinicId,
          notificationKey: 'assessment-pending:asm-2',
        },
      ],
      skipDuplicates: true,
    });

    await service.dismissAll(mockSession);
    expect(createMany).toHaveBeenCalledTimes(2);
  });
});
