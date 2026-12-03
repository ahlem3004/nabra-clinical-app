import type { AssessmentRecord, PatientRecord, TherapySession } from '../../types/clinical';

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

export interface ClinicalNotification {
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

export interface NotificationsFeed {
  enabled: boolean;
  unreadCount: number;
  items: ClinicalNotification[];
}

const DEMO_READS_STORAGE_KEY = 'nabra.demo-notification-reads.v1';
const DEMO_DISMISSED_STORAGE_KEY = 'nabra.demo-notification-dismissed.v1';

function loadKeySet(storageKey: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

function saveKeySet(storageKey: string, keys: Set<string>): void {
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify(Array.from(keys).slice(-200)),
    );
  } catch {
    // Ignore storage errors in sandboxed/private mode
  }
}

export function loadDemoReadKeys(): Set<string> {
  return loadKeySet(DEMO_READS_STORAGE_KEY);
}

export function saveDemoReadKeys(keys: Set<string>): void {
  saveKeySet(DEMO_READS_STORAGE_KEY, keys);
}

export function loadDemoDismissedKeys(): Set<string> {
  return loadKeySet(DEMO_DISMISSED_STORAGE_KEY);
}

export function saveDemoDismissedKeys(keys: Set<string>): void {
  saveKeySet(DEMO_DISMISSED_STORAGE_KEY, keys);
}

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Pure notification derivation for Demo mode. Never invents static fake items:
 * derives operational reminders strictly from real in-memory store records.
 */
export function deriveDemoNotifications(params: {
  patients: PatientRecord[];
  assessments: AssessmentRecord[];
  therapySessions: TherapySession[];
  readKeys: Set<string>;
  dismissedKeys?: Set<string>;
  enabled: boolean;
  todayIso?: string;
}): NotificationsFeed {
  if (!params.enabled) {
    return { enabled: false, unreadCount: 0, items: [] };
  }

  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const dismissedKeys = params.dismissedKeys ?? new Set<string>();
  const windowEndIso = addDaysIso(todayIso, 7);
  const patientMap = new Map(params.patients.map((p) => [p.id, p]));
  const items: ClinicalNotification[] = [];

  for (const session of params.therapySessions) {
    const followUp = session.followUpDate?.trim();
    if (!followUp || !/^\d{4}-\d{2}-\d{2}$/.test(followUp)) continue;
    if (followUp > windowEndIso) continue;
    const patient = patientMap.get(session.patientId);
    if (!patient) continue;
    const id = `therapy-followup:${session.id}:${followUp}`;
    items.push({
      id,
      type: 'therapy_followup',
      severity: followUp < todayIso ? 'overdue' : 'upcoming',
      patientId: patient.id,
      patientCode: patient.code || patient.id,
      patientName: patient.displayName,
      route: `/therapy?patientId=${encodeURIComponent(patient.id)}`,
      date: followUp,
      read: params.readKeys.has(id),
      sortTimestamp: `${followUp}T00:00:00.000Z`,
    });
  }

  for (const assessment of params.assessments) {
    if (assessment.status !== 'draft' && assessment.status !== 'inProgress') continue;
    const patient = patientMap.get(assessment.patientId);
    if (!patient) continue;
    const id = `assessment-pending:${assessment.id}`;
    items.push({
      id,
      type: 'assessment_pending',
      severity: 'pending',
      patientId: patient.id,
      patientCode: patient.code || patient.id,
      patientName: patient.displayName,
      assessmentId: assessment.id,
      route: `/assessments/${assessment.id}`,
      date: assessment.date,
      read: params.readKeys.has(id),
      sortTimestamp: `${assessment.date}T00:00:00.000Z`,
    });
  }

  const priorityRank: Record<NotificationSeverity, number> = {
    overdue: 0,
    failed: 1,
    upcoming: 2,
    pending: 3,
    ready: 4,
  };

  const sorted = items
    .filter((item) => !dismissedKeys.has(item.id))
    .sort((a, b) => {
      if (a.read !== b.read) return a.read ? 1 : -1;
      const rankDiff = priorityRank[a.severity] - priorityRank[b.severity];
      if (rankDiff !== 0) return rankDiff;
      return b.sortTimestamp.localeCompare(a.sortTimestamp);
    })
    .slice(0, 30);

  return {
    enabled: true,
    unreadCount: sorted.filter((item) => !item.read).length,
    items: sorted,
  };
}
