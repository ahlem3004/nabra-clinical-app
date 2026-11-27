/**
 * Real dashboard metrics (static-data elimination mission).
 *
 * Pure derivation of dashboard counters/lists from the ACTUAL store data so
 * the dashboard never renders hardcoded demo numbers in API mode. Demo mode
 * keeps `src/services/demoDashboardData.ts` (classification D: demo data may
 * never appear in API mode; demo mode stays a clearly labeled separate mode).
 *
 * All inputs are the real clinic-scoped lists already loaded by
 * `ApiClinicalStore` (GET /patients, GET /assessments with `_count.reports`).
 * An empty clinic therefore yields honest zeros — never invented activity.
 */
import type { PatientRecord, AssessmentRecord } from '../../types/clinical';
import type { DashboardStat, DemoAssessment, DemoPatient } from '../../types/dashboard';

export interface WorkflowCount {
  label: string;
  value: number;
  color: string;
}

/** Latest assessment status per patient id (undefined = no assessments). */
export function latestAssessmentStatusForPatient(
  assessments: readonly AssessmentRecord[],
): Map<string, AssessmentRecord['status']> {
  const latest = new Map<string, AssessmentRecord['status']>();
  const latestDate = new Map<string, string>();
  for (const assessment of assessments) {
    const prev = latestDate.get(assessment.patientId);
    if (prev === undefined || assessment.date > prev) {
      latestDate.set(assessment.patientId, assessment.date);
      latest.set(assessment.patientId, assessment.status);
    }
  }
  return latest;
}

/** Maps real patient records to the dashboard's recent-patients row shape. */
export function toRecentPatients(
  patients: readonly PatientRecord[],
  assessments: readonly AssessmentRecord[],
  limit = 4,
): DemoPatient[] {
  const statusByPatient = latestAssessmentStatusForPatient(assessments);
  return [...patients]
    .sort((a, b) => b.lastActivity.localeCompare(a.lastActivity))
    .slice(0, limit)
    .map((patient) => ({
      id: patient.id,
      displayName: patient.displayName,
      lastActivity: patient.lastActivity,
      status: statusByPatient.get(patient.id) ?? (patient.active ? 'draft' : 'notStarted'),
    }));
}

/** Real assessments, newest first, limited (dashboard recent list). */
export function toRecentAssessments(
  assessments: readonly AssessmentRecord[],
  limit = 4,
): DemoAssessment[] {
  return [...assessments]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit)
    .map(({ id, patientId, date, status }) => ({ id, patientId, date, status }));
}

/**
 * The four metric cards, derived from real data. An empty clinic produces
 * honest zeros with no invented detail text beyond the archived count.
 */
export function deriveDashboardStats(
  patients: readonly PatientRecord[],
  assessments: readonly AssessmentRecord[],
): DashboardStat[] {
  const activePatients = patients.filter((p) => p.active).length;
  const archivedPatients = patients.length - activePatients;
  const completed = assessments.filter((a) => a.status === 'completed').length;
  const inProgress = assessments.filter((a) => a.status === 'inProgress').length;
  const reports = assessments.reduce((sum, a) => sum + (a.reportCount ?? 0), 0);
  return [
    {
      label: 'إجمالي المرضى',
      value: String(patients.length),
      detail: archivedPatients > 0 ? `${archivedPatients} مؤرشف` : 'ملف مسجل',
      icon: 'account-group-outline',
      tone: 'blue',
    },
    {
      label: 'التقييمات المكتملة',
      value: String(completed),
      detail: 'مكتمل',
      icon: 'check-circle-outline',
      tone: 'teal',
    },
    {
      label: 'التقييمات قيد الإنجاز',
      value: String(inProgress),
      detail: 'قيد المتابعة',
      icon: 'progress-clock',
      tone: 'amber',
    },
    {
      label: 'التقارير',
      value: String(reports),
      detail: 'تقرير على الخادم',
      icon: 'file-chart-outline',
      tone: 'slate',
    },
  ];
}

/** Workflow donut counts derived from REAL assessment statuses (demo had 124/7/12). */
export function deriveWorkflowCounts(assessments: readonly AssessmentRecord[]): WorkflowCount[] {
  const count = (status: AssessmentRecord['status']) =>
    assessments.filter((a) => a.status === status).length;
  return [
    { label: 'مكتمل', value: count('completed'), color: '#0F766E' },
    { label: 'قيد الإنجاز', value: count('inProgress'), color: '#B45309' },
    { label: 'مسودة', value: count('draft'), color: '#475569' },
  ];
}

/**
 * Relative period window for the directory filter (replaces the hardcoded
 * absolute dates). 'week' = last 7 days, 'month' = last 30, 'quarter' = last
 * 90, 'all' = no lower bound. ISO date strings compare lexically.
 */
export function periodStartDate(now: Date, period: string): string | null {
  // Keys are the directory filter's option labels (verbatim Arabic).
  const days =
    period === 'هذا الأسبوع'
      ? 7
      : period === 'هذا الشهر'
        ? 30
        : period === 'آخر 3 أشهر'
          ? 90
          : null; // 'جميع التواريخ' and any unknown label = no lower bound
  if (days === null) return null;
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return from.toISOString().slice(0, 10);
}
