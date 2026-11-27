/**
 * Specs for the real dashboard metrics derivation (static-data elimination
 * mission). Pure node tests — no DOM runner (R13).
 *
 * Mission acceptance criteria covered:
 *  - Empty clinic => honest zeros / empty lists (never invented demo numbers).
 *  - Every dashboard value derives from the REAL store lists.
 *  - The directory period filter is relative to today (no frozen dates).
 */
import { describe, expect, it } from 'vitest';
import {
  deriveDashboardStats,
  deriveWorkflowCounts,
  latestAssessmentStatusForPatient,
  periodStartDate,
  toRecentAssessments,
  toRecentPatients,
} from './dashboardMetrics';
import type { AssessmentRecord, PatientRecord } from '../../types/clinical';

function patient(overrides: Partial<PatientRecord> & { id: string }): PatientRecord {
  return {
    code: overrides.id,
    displayName: 'مريض',
    birthDate: '1990-01-01',
    sex: 'unspecified',
    phone: '',
    email: '',
    address: '',
    consultReason: '',
    referralReason: '',
    medicalHistory: '',
    priorConditions: '',
    medications: '',
    neurologicalHistory: '',
    knownDiagnosis: '',
    knownLesionLocation: '',
    specialistNotes: '',
    audioConsent: false,
    clinicalDataConsent: true,
    active: true,
    lastActivity: '2026-11-20',
    demo: false,
    ...overrides,
  };
}

function assessment(overrides: Partial<AssessmentRecord> & { id: string; patientId: string }): AssessmentRecord {
  return { date: '2026-11-20', status: 'draft', ...overrides };
}

describe('deriveDashboardStats (real data, honest zeros)', () => {
  it('returns honest zeros for an EMPTY clinic (no fake seed numbers)', () => {
    const [patients, completed, inProgress, reports] = deriveDashboardStats([], []);
    expect(patients.value).toBe('0');
    expect(completed.value).toBe('0');
    expect(inProgress.value).toBe('0');
    expect(reports.value).toBe('0');
    expect(patients.detail).toBe('ملف مسجل'); // no invented "مؤرشف" detail
  });

  it('derives counts from the real lists (active vs archived, statuses, reports)', () => {
    const patients = [
      patient({ id: 'p1' }),
      patient({ id: 'p2', active: false }),
      patient({ id: 'p3', active: false }),
    ];
    const assessments = [
      assessment({ id: 'a1', patientId: 'p1', status: 'completed', reportCount: 2 }),
      assessment({ id: 'a2', patientId: 'p1', status: 'inProgress' }),
      assessment({ id: 'a3', patientId: 'p2', status: 'completed', reportCount: 1 }),
    ];
    const stats = deriveDashboardStats(patients, assessments);
    expect(stats.map((s) => s.value)).toEqual(['3', '2', '1', '3']);
    expect(stats[0].detail).toBe('2 مؤرشف');
  });
});

describe('deriveWorkflowCounts', () => {
  it('counts real statuses (replaces the fake 124/7/12 demo distribution)', () => {
    const counts = deriveWorkflowCounts([
      assessment({ id: 'a1', patientId: 'p1', status: 'completed' }),
      assessment({ id: 'a2', patientId: 'p1', status: 'completed' }),
      assessment({ id: 'a3', patientId: 'p2', status: 'inProgress' }),
    ]);
    expect(counts.map((c) => c.value)).toEqual([2, 1, 0]);
  });

  it('is empty-safe', () => {
    expect(deriveWorkflowCounts([]).map((c) => c.value)).toEqual([0, 0, 0]);
  });
});

describe('toRecentPatients', () => {
  it('sorts by real lastActivity (newest first) and respects the limit', () => {
    const patients = [
      patient({ id: 'p1', lastActivity: '2026-11-01' }),
      patient({ id: 'p2', lastActivity: '2026-11-25' }),
      patient({ id: 'p3', lastActivity: '2026-11-10' }),
      patient({ id: 'p4', lastActivity: '2026-11-12' }),
      patient({ id: 'p5', lastActivity: '2026-11-15' }),
    ];
    const recent = toRecentPatients(patients, [], 4);
    expect(recent.map((p) => p.id)).toEqual(['p2', 'p5', 'p4', 'p3']);
  });

  it('reflects the LATEST real assessment status per patient', () => {
    const patients = [patient({ id: 'p1', active: false })];
    const assessments = [
      assessment({ id: 'a1', patientId: 'p1', date: '2026-11-01', status: 'completed' }),
      assessment({ id: 'a2', patientId: 'p1', date: '2026-11-20', status: 'inProgress' }),
    ];
    const recent = toRecentPatients(patients, assessments);
    expect(recent[0].status).toBe('inProgress');
  });

  it('falls back to notStarted for archived patients without assessments', () => {
    const recent = toRecentPatients([patient({ id: 'p1', active: false })], []);
    expect(recent[0].status).toBe('notStarted');
  });
});

describe('toRecentAssessments', () => {
  it('sorts real assessments newest first and strips to the row shape', () => {
    const rows = toRecentAssessments([
      assessment({ id: 'a1', patientId: 'p1', date: '2026-11-10', status: 'draft', reportCount: 3 }),
      assessment({ id: 'a2', patientId: 'p2', date: '2026-11-22', status: 'completed' }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(['a2', 'a1']);
    expect(rows[1]).toEqual({ id: 'a1', patientId: 'p1', date: '2026-11-10', status: 'draft' });
  });
});

describe('latestAssessmentStatusForPatient', () => {
  it('maps each patient to the status of their newest assessment only', () => {
    const map = latestAssessmentStatusForPatient([
      assessment({ id: 'a1', patientId: 'p1', date: '2026-11-01', status: 'completed' }),
      assessment({ id: 'a2', patientId: 'p1', date: '2026-11-05', status: 'inProgress' }),
      assessment({ id: 'a3', patientId: 'p2', date: '2026-10-30', status: 'draft' }),
    ]);
    expect(map.get('p1')).toBe('inProgress');
    expect(map.get('p2')).toBe('draft');
    expect(map.has('p3')).toBe(false);
  });
});

describe('periodStartDate (relative windows replace frozen dates)', () => {
  const now = new Date('2026-11-27T12:00:00.000Z');

  it('no lower bound for "جميع التواريخ"', () => {
    expect(periodStartDate(now, 'جميع التواريخ')).toBeNull();
  });

  it('week window = last 7 days (ISO date string)', () => {
    expect(periodStartDate(now, 'هذا الأسبوع')).toBe('2026-11-20');
  });

  it('month window = last 30 days', () => {
    expect(periodStartDate(now, 'هذا الشهر')).toBe('2026-10-28');
  });

  it('quarter window = last 90 days', () => {
    expect(periodStartDate(now, 'آخر 3 أشهر')).toBe('2026-08-29');
  });

  it('unknown labels never filter anything out', () => {
    expect(periodStartDate(now, 'غير معروف')).toBeNull();
  });
});
