import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { assignedPatientsWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';

export type NotificationType =
  | 'therapy_followup'
  | 'assessment_pending'
  | 'dsp_ready'
  | 'dsp_failed';

export type NotificationSeverity =
  | 'overdue'
  | 'upcoming'
  | 'pending'
  | 'ready'
  | 'failed';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  severity: NotificationSeverity;
  patientId: string;
  patientCode: string;
  patientName: string;
  assessmentId?: string;
  route: string;
  date: string;
  read: boolean;
  sortTimestamp: string;
}

export interface NotificationsFeedResponse {
  enabled: boolean;
  unreadCount: number;
  items: NotificationItem[];
}

export interface NotificationSourcePatient {
  id: string;
  patientCode: string | null;
  firstName: string;
  lastName: string;
}

export interface NotificationSourceTherapyFollowUp {
  id: string;
  patientId: string;
  followUpDate: Date | null;
  patient: NotificationSourcePatient;
}

export interface NotificationSourcePendingAssessment {
  id: string;
  patientId: string;
  status: string;
  assessmentDate: Date;
  updatedAt: Date;
  patient: NotificationSourcePatient;
}

export interface NotificationSourceDspJob {
  id: string;
  status: string;
  completedAt: Date | null;
  recording: {
    assessmentId: string;
    assessment: {
      patientId: string;
      patient: NotificationSourcePatient;
    };
  };
}

function formatPatientCode(patient: NotificationSourcePatient): string {
  return patient.patientCode?.trim() || patient.id.slice(0, 8);
}

function formatPatientName(patient: NotificationSourcePatient): string {
  const full = `${patient.firstName} ${patient.lastName}`.trim();
  return full || formatPatientCode(patient);
}

function toIsoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/**
 * Pure notification feed builder shared between production queries and unit
 * tests. Emits ONLY operational reminders (follow-up dates, unfinished
 * assessments, completed/failed DSP jobs) — never clinical or diagnostic claims.
 */
export function buildClinicNotifications(params: {
  therapyFollowUps: NotificationSourceTherapyFollowUp[];
  pendingAssessments: NotificationSourcePendingAssessment[];
  recentDspJobs: NotificationSourceDspJob[];
  readKeys: Set<string>;
  dismissedKeys?: Set<string>;
  now?: Date;
}): NotificationItem[] {
  const now = params.now ?? new Date();
  const todayIso = toIsoDate(now);
  const dismissedKeys = params.dismissedKeys ?? new Set<string>();
  const items: NotificationItem[] = [];

  for (const session of params.therapyFollowUps) {
    if (!session.followUpDate) continue;
    const dateIso = toIsoDate(session.followUpDate);
    const id = `therapy-followup:${session.id}:${dateIso}`;
    items.push({
      id,
      type: 'therapy_followup',
      severity: dateIso < todayIso ? 'overdue' : 'upcoming',
      patientId: session.patientId,
      patientCode: formatPatientCode(session.patient),
      patientName: formatPatientName(session.patient),
      route: `/therapy?patientId=${encodeURIComponent(session.patientId)}`,
      date: dateIso,
      read: params.readKeys.has(id),
      sortTimestamp: `${dateIso}T00:00:00.000Z`,
    });
  }

  for (const assessment of params.pendingAssessments) {
    const id = `assessment-pending:${assessment.id}`;
    items.push({
      id,
      type: 'assessment_pending',
      severity: 'pending',
      patientId: assessment.patientId,
      patientCode: formatPatientCode(assessment.patient),
      patientName: formatPatientName(assessment.patient),
      assessmentId: assessment.id,
      route: `/assessments/${assessment.id}`,
      date: toIsoDate(assessment.assessmentDate),
      read: params.readKeys.has(id),
      sortTimestamp: assessment.updatedAt.toISOString(),
    });
  }

  for (const job of params.recentDspJobs) {
    if (job.status !== 'COMPLETED' && job.status !== 'FAILED') continue;
    const isFailed = job.status === 'FAILED';
    const completed = job.completedAt ?? now;
    const id = `dsp-job:${job.id}:${job.status}`;
    const assessmentId = job.recording.assessmentId;
    const patient = job.recording.assessment.patient;
    items.push({
      id,
      type: isFailed ? 'dsp_failed' : 'dsp_ready',
      severity: isFailed ? 'failed' : 'ready',
      patientId: patient.id,
      patientCode: formatPatientCode(patient),
      patientName: formatPatientName(patient),
      assessmentId,
      route: `/assessments/${assessmentId}/voice`,
      date: toIsoDate(completed),
      read: params.readKeys.has(id),
      sortTimestamp: completed.toISOString(),
    });
  }

  const priorityRank: Record<NotificationSeverity, number> = {
    overdue: 0,
    failed: 1,
    upcoming: 2,
    pending: 3,
    ready: 4,
  };

  return items
    .filter((item) => !dismissedKeys.has(item.id))
    .sort((a, b) => {
      if (a.read !== b.read) return a.read ? 1 : -1;
      const rankDiff = priorityRank[a.severity] - priorityRank[b.severity];
      if (rankDiff !== 0) return rankDiff;
      return b.sortTimestamp.localeCompare(a.sortTimestamp);
    })
    .slice(0, 30);
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(session: SessionPayload): Promise<NotificationsFeedResponse> {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId: session.userId },
      select: { notifications: true },
    });
    const enabled = pref?.notifications ?? true;
    if (!enabled) {
      return { enabled: false, unreadCount: 0, items: [] };
    }

    const now = new Date();
    const sevenDaysAhead = new Date(now);
    sevenDaysAhead.setUTCDate(sevenDaysAhead.getUTCDate() + 7);
    const fourteenDaysAgo = new Date(now);
    fourteenDaysAgo.setUTCDate(fourteenDaysAgo.getUTCDate() - 14);

    const patientScope = assignedPatientsWhere(session);

    const [readRows, dismissedRows, therapyFollowUps, pendingAssessments, recentDspJobs] =
      await Promise.all([
        this.fetchReadKeys(session),
        this.fetchDismissedKeys(session),
        this.prisma.therapySession.findMany({
          where: {
            clinicId: session.clinicId,
            followUpDate: { not: null, lte: sevenDaysAhead },
            patient: patientScope,
          },
          orderBy: { followUpDate: 'asc' },
          take: 25,
          select: {
            id: true,
            patientId: true,
            followUpDate: true,
            patient: {
              select: {
                id: true,
                patientCode: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        }),
        this.prisma.assessment.findMany({
          where: {
            clinicId: session.clinicId,
            status: { in: ['DRAFT', 'IN_PROGRESS'] },
            patient: patientScope,
          },
          orderBy: { updatedAt: 'desc' },
          take: 25,
          select: {
            id: true,
            patientId: true,
            status: true,
            assessmentDate: true,
            updatedAt: true,
            patient: {
              select: {
                id: true,
                patientCode: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        }),
        this.prisma.dspJob.findMany({
          where: {
            clinicId: session.clinicId,
            status: { in: ['COMPLETED', 'FAILED'] },
            completedAt: { gte: fourteenDaysAgo },
            recording: {
              deletedAt: null,
              assessment: {
                patient: patientScope,
              },
            },
          },
          orderBy: { completedAt: 'desc' },
          take: 25,
          select: {
            id: true,
            status: true,
            completedAt: true,
            recording: {
              select: {
                assessmentId: true,
                assessment: {
                  select: {
                    patientId: true,
                    patient: {
                      select: {
                        id: true,
                        patientCode: true,
                        firstName: true,
                        lastName: true,
                      },
                    },
                  },
                },
              },
            },
          },
        }),
      ]);

    const readKeys = new Set(readRows.map((row) => row.notificationKey));
    const dismissedKeys = new Set(dismissedRows.map((row) => row.notificationKey));
    const items = buildClinicNotifications({
      therapyFollowUps,
      pendingAssessments,
      recentDspJobs,
      readKeys,
      dismissedKeys,
      now,
    });
    const unreadCount = items.filter((item) => !item.read).length;

    return { enabled: true, unreadCount, items };
  }

  async markRead(session: SessionPayload, notificationKey: string) {
    const trimmed = notificationKey.trim();
    await this.insertReadKeys(session, [trimmed]);
    return { ok: true, notificationKey: trimmed };
  }

  async markAllRead(session: SessionPayload, notificationKeys?: string[]) {
    let keys = (notificationKeys ?? [])
      .map((key) => key.trim())
      .filter((key) => key.length > 0 && key.length <= 160);

    if (keys.length === 0) {
      const feed = await this.list(session);
      keys = feed.items.filter((item) => !item.read).map((item) => item.id);
    }

    await this.insertReadKeys(session, keys);
    return { ok: true, markedCount: keys.length };
  }

  async dismiss(session: SessionPayload, notificationKey: string) {
    const trimmed = notificationKey.trim();
    await this.insertDismissalKeys(session, [trimmed]);
    return { ok: true, notificationKey: trimmed };
  }

  async dismissAll(session: SessionPayload, notificationKeys?: string[]) {
    let keys = (notificationKeys ?? [])
      .map((key) => key.trim())
      .filter((key) => key.length > 0 && key.length <= 160);

    if (keys.length === 0) {
      const feed = await this.list(session);
      keys = feed.items.map((item) => item.id);
    }

    await this.insertDismissalKeys(session, keys);
    return { ok: true, dismissedCount: keys.length };
  }

  private async fetchDismissedKeys(
    session: SessionPayload,
  ): Promise<Array<{ notificationKey: string }>> {
    if (!this.prisma.notificationDismissal?.findMany) return [];
    const query = () =>
      this.prisma.notificationDismissal.findMany({
        where: { userId: session.userId, clinicId: session.clinicId },
        select: { notificationKey: true },
      });
    try {
      return await query();
    } catch {
      await this.ensureDismissalTableExists();
      try {
        return await query();
      } catch {
        return [];
      }
    }
  }

  private async ensureDismissalTableExists() {
    if (typeof this.prisma.$executeRawUnsafe !== 'function') return;
    try {
      await this.prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "NotificationDismissal" (
          "id" UUID NOT NULL,
          "userId" UUID NOT NULL,
          "clinicId" UUID NOT NULL,
          "notificationKey" VARCHAR(160) NOT NULL,
          "dismissedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "NotificationDismissal_pkey" PRIMARY KEY ("id")
        );
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "NotificationDismissal_userId_clinicId_notificationKey_key"
          ON "NotificationDismissal"("userId", "clinicId", "notificationKey");
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "NotificationDismissal_userId_clinicId_idx"
          ON "NotificationDismissal"("userId", "clinicId");
      `);
    } catch {
      // Best-effort safeguard
    }
  }

  private async insertDismissalKeys(session: SessionPayload, keys: string[]) {
    const uniqueKeys = Array.from(new Set(keys)).filter(Boolean);
    if (uniqueKeys.length === 0) return;
    const write = () =>
      this.prisma.notificationDismissal.createMany({
        data: uniqueKeys.map((notificationKey) => ({
          userId: session.userId,
          clinicId: session.clinicId,
          notificationKey,
        })),
        skipDuplicates: true,
      });
    try {
      await write();
    } catch {
      await this.ensureDismissalTableExists();
      await write();
    }
  }

  private async fetchReadKeys(
    session: SessionPayload,
  ): Promise<Array<{ notificationKey: string }>> {
    const query = () =>
      this.prisma.$queryRaw<Array<{ notificationKey: string }>>`
        SELECT "notificationKey"
        FROM "NotificationRead"
        WHERE "userId" = ${session.userId}::uuid
          AND "clinicId" = ${session.clinicId}::uuid
      `;

    try {
      return await query();
    } catch {
      await this.ensureReadTableExists();
      try {
        return await query();
      } catch {
        return [];
      }
    }
  }

  private async ensureReadTableExists() {
    if (typeof this.prisma.$executeRawUnsafe !== 'function') return;
    try {
      await this.prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "NotificationRead" (
          "id" UUID NOT NULL,
          "userId" UUID NOT NULL,
          "clinicId" UUID NOT NULL,
          "notificationKey" VARCHAR(160) NOT NULL,
          "readAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "NotificationRead_pkey" PRIMARY KEY ("id")
        );
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "NotificationRead_userId_clinicId_notificationKey_key"
          ON "NotificationRead"("userId", "clinicId", "notificationKey");
      `);
      await this.prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "NotificationRead_userId_clinicId_idx"
          ON "NotificationRead"("userId", "clinicId");
      `);
    } catch {
      // Best-effort safeguard for deployments running without pre-start migrate deploy
    }
  }

  private async insertReadKeys(session: SessionPayload, keys: string[]) {
    const uniqueKeys = Array.from(new Set(keys));
    for (const key of uniqueKeys) {
      const write = () =>
        this.prisma.$executeRaw`
          INSERT INTO "NotificationRead" ("id", "userId", "clinicId", "notificationKey", "readAt")
          VALUES (${randomUUID()}::uuid, ${session.userId}::uuid, ${session.clinicId}::uuid, ${key}, CURRENT_TIMESTAMP)
          ON CONFLICT ("userId", "clinicId", "notificationKey")
          DO NOTHING
        `;
      try {
        await write();
      } catch {
        await this.ensureReadTableExists();
        await write();
      }
    }
  }
}
