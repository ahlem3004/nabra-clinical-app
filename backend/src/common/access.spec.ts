import { describe, expect, it } from 'vitest';
import {
  assessmentAccessWhere,
  assessmentWriteWhere,
  assignedPatientsWhere,
  isClinicwideRole,
  patientAccessWhere,
} from './access.js';
import type { SessionPayload } from './decorators/current-user.decorator.js';

function session(role: string, overrides: Partial<SessionPayload> = {}): SessionPayload {
  return {
    userId: 'user-1',
    membershipId: 'membership-1',
    clinicId: 'clinic-1',
    role,
    sessionId: 'session-1',
    ...overrides,
  };
}

describe('isClinicwideRole', () => {
  it('treats OWNER and ADMIN as clinic-wide', () => {
    expect(isClinicwideRole('OWNER')).toBe(true);
    expect(isClinicwideRole('ADMIN')).toBe(true);
  });

  it('treats clinical roles as restricted', () => {
    expect(isClinicwideRole('ORTHOPHONIST')).toBe(false);
    expect(isClinicwideRole('ASSISTANT')).toBe(false);
  });
});

describe('assignedPatientsWhere', () => {
  it('scopes OWNER/ADMIN to the whole clinic', () => {
    expect(assignedPatientsWhere(session('OWNER'))).toEqual({ clinicId: 'clinic-1' });
  });

  it('restricts clinical roles to ACTIVE assignments of the membership', () => {
    expect(assignedPatientsWhere(session('ORTHOPHONIST'))).toEqual({
      clinicId: 'clinic-1',
      assignments: {
        some: { assigneeMembershipId: 'membership-1', status: 'ACTIVE' },
      },
    });
  });
});

describe('patientAccessWhere', () => {
  it('keeps clinic isolation for clinic-wide roles', () => {
    const where = patientAccessWhere(session('ADMIN'), 'patient-9');
    expect(where).toEqual({ id: 'patient-9', clinicId: 'clinic-1' });
  });

  it('adds the ACTIVE assignment requirement for clinical roles', () => {
    const where = patientAccessWhere(session('ASSISTANT'), 'patient-9');
    expect(where.id).toBe('patient-9');
    expect(where.clinicId).toBe('clinic-1');
    expect(where.assignments).toEqual({
      some: { assigneeMembershipId: 'membership-1', status: 'ACTIVE' },
    });
  });
});

describe('assessmentAccessWhere', () => {
  it('scopes reads by clinic + assessment id for clinic-wide roles', () => {
    const where = assessmentAccessWhere(session('OWNER'), 'assessment-1');
    expect(where).toEqual({ id: 'assessment-1', clinicId: 'clinic-1' });
  });

  it('chains patient assignment for clinical roles', () => {
    const where = assessmentAccessWhere(session('ORTHOPHONIST'), 'assessment-1');
    expect(where.id).toBe('assessment-1');
    expect(where.clinicId).toBe('clinic-1');
    expect(where.patient).toEqual({
      assignments: {
        some: { assigneeMembershipId: 'membership-1', status: 'ACTIVE' },
      },
    });
  });
});

describe('assessmentWriteWhere', () => {
  it('scopes writes by clinic for clinic-wide roles', () => {
    const where = assessmentWriteWhere(session('ADMIN'), 'assessment-1');
    expect(where).toEqual({ id: 'assessment-1', clinicId: 'clinic-1' });
  });

  it('requires the assessor membership for clinical roles', () => {
    const where = assessmentWriteWhere(session('ORTHOPHONIST'), 'assessment-1');
    expect(where.clinicianMembershipId).toBe('membership-1');
  });
});
