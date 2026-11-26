import type { Prisma } from '../generated/prisma/client.js';
import type { SessionPayload } from './decorators/current-user.decorator.js';

/**
 * Governance roles (OWNER / ADMIN) see all patients within their clinic.
 * Clinical roles (ORTHOPHONIST / ASSISTANT) only see patients explicitly
 * assigned to them via an ACTIVE PatientAssignment. This is enforced in every
 * database query, never only in the UI.
 */
export function isClinicwideRole(role: string): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

/** Patient list scope for the current session. */
export function assignedPatientsWhere(
  session: SessionPayload,
): Prisma.PatientWhereInput {
  if (isClinicwideRole(session.role)) {
    return { clinicId: session.clinicId };
  }
  return {
    clinicId: session.clinicId,
    assignments: {
      some: {
        assigneeMembershipId: session.membershipId,
        status: 'ACTIVE',
      },
    },
  };
}

/** Single-patient access scope (clinic isolation + assignment). */
export function patientAccessWhere(
  session: SessionPayload,
  patientId: string,
): Prisma.PatientWhereInput {
  const base: Prisma.PatientWhereInput = {
    id: patientId,
    clinicId: session.clinicId,
  };
  if (isClinicwideRole(session.role)) return base;
  return {
    ...base,
    assignments: {
      some: {
        assigneeMembershipId: session.membershipId,
        status: 'ACTIVE',
      },
    },
  };
}

/** Assessment read scope: clinic isolation + patient assignment. */
export function assessmentAccessWhere(
  session: SessionPayload,
  assessmentId: string,
): Prisma.AssessmentWhereInput {
  const base: Prisma.AssessmentWhereInput = {
    id: assessmentId,
    clinicId: session.clinicId,
  };
  if (isClinicwideRole(session.role)) return base;
  return {
    ...base,
    patient: {
      assignments: {
        some: {
          assigneeMembershipId: session.membershipId,
          status: 'ACTIVE',
        },
      },
    },
  };
}

/**
 * Assessment write scope: clinic isolation, and for clinical roles the
 * assessment must be conducted by the current membership.
 */
export function assessmentWriteWhere(
  session: SessionPayload,
  assessmentId: string,
): Prisma.AssessmentWhereInput {
  const base: Prisma.AssessmentWhereInput = {
    id: assessmentId,
    clinicId: session.clinicId,
  };
  if (isClinicwideRole(session.role)) return base;
  return { ...base, clinicianMembershipId: session.membershipId };
}
