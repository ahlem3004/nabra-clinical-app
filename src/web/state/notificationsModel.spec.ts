import { describe, expect, it } from 'vitest';
import { deriveDemoNotifications } from './notificationsModel';
import type { AssessmentRecord, PatientRecord, TherapySession } from '../../types/clinical';

const patients: PatientRecord[] = [
  {
    id: 'PAT-001',
    code: 'PAT-001',
    displayName: 'سارة م.',
    birthDate: '1987-04-12',
    sex: 'female',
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
    lastActivity: '2026-12-01',
    demo: true,
  },
];

const assessments: AssessmentRecord[] = [
  { id: 'ASM-1', patientId: 'PAT-001', date: '2026-12-01', status: 'inProgress' },
  { id: 'ASM-2', patientId: 'PAT-001', date: '2026-12-02', status: 'completed' },
];

const therapySessions: TherapySession[] = [
  {
    id: 'TH-1',
    patientId: 'PAT-001',
    date: '2026-11-25',
    durationMinutes: '30',
    goals: 'Breathing support',
    exercise: '',
    repetitions: '',
    notes: '',
    followUpDate: '2026-12-01',
    recordingConsent: false,
    demo: true,
  },
  {
    id: 'TH-2',
    patientId: 'PAT-001',
    date: '2026-12-02',
    durationMinutes: '30',
    goals: 'Future session',
    exercise: '',
    repetitions: '',
    notes: '',
    followUpDate: '2026-12-25',
    recordingConsent: false,
    demo: true,
  },
];

describe('deriveDemoNotifications', () => {
  it('returns disabled empty feed when notifications preference is off', () => {
    const res = deriveDemoNotifications({
      patients,
      assessments,
      therapySessions,
      readKeys: new Set(),
      enabled: false,
      todayIso: '2026-12-03',
    });
    expect(res).toEqual({ enabled: false, unreadCount: 0, items: [] });
  });

  it('derives overdue follow-ups and pending assessments while ignoring completed assessments and far-future follow-ups', () => {
    const res = deriveDemoNotifications({
      patients,
      assessments,
      therapySessions,
      readKeys: new Set(),
      enabled: true,
      todayIso: '2026-12-03',
    });
    expect(res.enabled).toBe(true);
    expect(res.unreadCount).toBe(2);
    expect(res.items.map((item) => item.id)).toEqual([
      'therapy-followup:TH-1:2026-12-01',
      'assessment-pending:ASM-1',
    ]);
    expect(res.items[0].severity).toBe('overdue');
    expect(res.items[1].route).toBe('/assessments/ASM-1');
  });

  it('tracks read keys accurately in unreadCount and ordering', () => {
    const res = deriveDemoNotifications({
      patients,
      assessments,
      therapySessions,
      readKeys: new Set(['therapy-followup:TH-1:2026-12-01']),
      enabled: true,
      todayIso: '2026-12-03',
    });
    expect(res.unreadCount).toBe(1);
    expect(res.items.map((item) => item.id)).toEqual([
      'assessment-pending:ASM-1',
      'therapy-followup:TH-1:2026-12-01',
    ]);
    expect(res.items[1].read).toBe(true);
  });

  it('excludes dismissed notification keys from items and unreadCount', () => {
    const res = deriveDemoNotifications({
      patients,
      assessments,
      therapySessions,
      readKeys: new Set(),
      dismissedKeys: new Set(['therapy-followup:TH-1:2026-12-01']),
      enabled: true,
      todayIso: '2026-12-03',
    });
    expect(res.unreadCount).toBe(1);
    expect(res.items.map((item) => item.id)).toEqual(['assessment-pending:ASM-1']);
  });
});
