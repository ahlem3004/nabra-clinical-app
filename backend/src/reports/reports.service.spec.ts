import { describe, expect, it } from 'vitest';
import { buildReportSnapshot, type ReportAssessment } from './reports.service.js';

const assessment: ReportAssessment = {
  assessmentDate: new Date('2026-11-26T00:00:00Z'),
  generalNotes: 'General notes',
  conclusion: null,
  patient: {
    patientCode: 'PAT-001',
    firstName: 'A',
    lastName: 'B',
    dateOfBirth: new Date('2010-01-01'),
    sex: 'M',
    consultReason: 'Speech concerns',
    referralReason: null,
    knownDiagnosis: null,
    knownLesionLocation: null,
  },
  domains: [
    {
      domainCode: 'phonation',
      status: 'COMPLETED',
      notes: null,
      tasks: [
        { taskCode: 'phonation-01', title: 'Phonation task', status: 'COMPLETED', attemptCount: 1 },
      ],
    },
  ],
  signs: [
    { domainCode: 'clinical-signs', signCode: 'sign-1', status: 'OBSERVED', notes: null },
    { domainCode: 'clinical-signs', signCode: 'sign-2', status: 'UNKNOWN', notes: null },
    { domainCode: 'clinical-signs', signCode: 'sign-3', status: 'NOT_EVALUATED', notes: null },
  ],
  observations: [
    { domainCode: 'phonation', observation: 'Observed', observedAt: new Date() },
  ],
  comparison: null,
  severity: null,
};

describe('buildReportSnapshot', () => {
  it('includes the clinical safety note', () => {
    const snapshot = buildReportSnapshot(assessment);
    expect(snapshot.clinicalSafetyNote).toContain('No autonomous diagnosis');
  });

  it('does not fabricate DSP measurements', () => {
    const snapshot = buildReportSnapshot(assessment);
    expect(snapshot.dsp.available).toBe(false);
    expect(snapshot.dsp.caveat).toContain('cannot measure airflow or nasalance');
  });

  it('groups clinical signs by status, preserving UNKNOWN and NOT_EVALUATED', () => {
    const snapshot = buildReportSnapshot(assessment);
    expect(snapshot.clinicalSigns.observed).toHaveLength(1);
    expect(snapshot.clinicalSigns.unknown).toHaveLength(1);
    expect(snapshot.clinicalSigns.notEvaluated).toHaveLength(1);
    expect(snapshot.clinicalSigns.absentAfterAssessment).toHaveLength(0);
  });

  it('carries patient and domain/task data into the snapshot', () => {
    const snapshot = buildReportSnapshot(assessment);
    expect(snapshot.patient.patientCode).toBe('PAT-001');
    expect(snapshot.domains[0].tasks[0].taskCode).toBe('phonation-01');
  });

  it('renders profile comparison as null when absent', () => {
    const snapshot = buildReportSnapshot(assessment);
    expect(snapshot.profileComparison).toBeNull();
  });
});
