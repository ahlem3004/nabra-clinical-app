import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { CONSULTATION_REASON_CODES, filterKnownCodes, IMAGING_MODALITY_CODES, MEDICAL_CONDITION_CODES } from './patient-intake-options.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import {
  assignedPatientsWhere,
  patientAccessWhere,
} from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import {
  CreateAssignmentDto,
  CreateContactDto,
  CreateConsentDto,
  CreatePatientDto,
  UpdatePatientDto,
} from './dto/patient.dto.js';

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(session: SessionPayload, query?: string, status?: string) {
    const where: Prisma.PatientWhereInput = assignedPatientsWhere(session);
    if (query) {
      where.OR = [
        { patientCode: { contains: query, mode: 'insensitive' } },
        { firstName: { contains: query, mode: 'insensitive' } },
        { lastName: { contains: query, mode: 'insensitive' } },
      ];
    }
    if (status === 'ACTIVE' || status === 'ARCHIVED') {
      where.status = status;
    }
    const patients = await this.prisma.patient.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { assignments: true } } },
    });
    return { items: patients, total: patients.length };
  }

  async create(session: SessionPayload, dto: CreatePatientDto) {
    const patientCode =
      dto.patientCode?.trim() || (await this.nextPatientCode(session.clinicId));

    const patient = await this.prisma.$transaction(async (tx) => {
      const created = await tx.patient.create({
        data: {
          clinicId: session.clinicId,
          createdByMembershipId: session.membershipId,
          patientCode,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
          sex: dto.sex ?? 'UNSPECIFIED',
          phone: dto.phone ?? null,
          email: dto.email ?? null,
          address: dto.address ?? null,
          consultReason: dto.consultReason ?? null,
          referralReason: dto.referralReason ?? null,
          medicalHistory: dto.medicalHistory ?? null,
          priorConditions: dto.priorConditions ?? null,
          medications: dto.medications ?? null,
          neurologicalHistory: dto.neurologicalHistory ?? null,
          knownDiagnosis: dto.knownDiagnosis ?? null,
          knownLesionLocation: dto.knownLesionLocation ?? null,
          knownCause: dto.knownCause ?? null,
          specialistNotes: dto.specialistNotes ?? null,
          // Structured intake sections 2-4: sanitized against the known code
          // vocabulary; unknown codes never reach the database.
          consultReasonOptions: filterKnownCodes(CONSULTATION_REASON_CODES, dto.consultReasonOptions),
          medicalConditions: filterKnownCodes(MEDICAL_CONDITION_CODES, dto.medicalConditions),
          symptomOnsetDate: dto.symptomOnsetDate ? new Date(dto.symptomOnsetDate) : null,
          medicalEvaluation: dto.medicalEvaluation ?? null,
          medicalExams: dto.medicalExams ?? null,
          imagingModalities: filterKnownCodes(IMAGING_MODALITY_CODES, dto.imagingModalities),
          imagingReport: dto.imagingReport ?? null,
        },
      });

      await tx.patientAssignment.create({
        data: {
          clinicId: session.clinicId,
          patientId: created.id,
          assigneeMembershipId: session.membershipId,
          assignedByMembershipId: session.membershipId,
          status: 'ACTIVE',
        },
      });

      // Consent is NEVER granted silently: a DATA_PROCESSING consent must be
      // recorded through the explicit, audited grant endpoint (POST
      // /patients/:id/consents) after the clinician confirms the patient or
      // their authorized representative actually gave it. New patients start
      // with NO consent records.
      return created;
    });

    await this.audit.recordFor(
      session,
      'PATIENT_CREATE',
      'Patient',
      patient.id,
      { patientCode },
    );

    return this.get(session, patient.id);
  }

  async get(session: SessionPayload, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      include: {
        contacts: true,
        consents: true,
        assignments: {
          include: {
            assigneeMembership: {
              include: {
                user: {
                  select: { id: true, email: true, firstName: true, lastName: true },
                },
              },
            },
          },
        },
      },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    return patient;
  }

  async update(session: SessionPayload, patientId: string, dto: UpdatePatientDto) {
    const existing = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true, clinicId: true, patientCode: true },
    });
    if (!existing) throw new NotFoundException('Patient not found');

    const data: Prisma.PatientUpdateInput = {};
    const scalar: Record<string, unknown> = {};
    if (dto.patientCode !== undefined) data.patientCode = dto.patientCode;
    if (dto.firstName !== undefined) data.firstName = dto.firstName;
    if (dto.lastName !== undefined) data.lastName = dto.lastName;
    if (dto.dateOfBirth !== undefined)
      data.dateOfBirth = dto.dateOfBirth ? new Date(dto.dateOfBirth) : null;
    if (dto.sex !== undefined) data.sex = dto.sex;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.consultReason !== undefined) data.consultReason = dto.consultReason;
    if (dto.referralReason !== undefined)
      data.referralReason = dto.referralReason;
    if (dto.medicalHistory !== undefined)
      data.medicalHistory = dto.medicalHistory;
    if (dto.priorConditions !== undefined)
      data.priorConditions = dto.priorConditions;
    if (dto.medications !== undefined) data.medications = dto.medications;
    if (dto.neurologicalHistory !== undefined)
      data.neurologicalHistory = dto.neurologicalHistory;
    if (dto.knownDiagnosis !== undefined)
      data.knownDiagnosis = dto.knownDiagnosis;
    if (dto.knownLesionLocation !== undefined)
      data.knownLesionLocation = dto.knownLesionLocation;
    if (dto.knownCause !== undefined) data.knownCause = dto.knownCause;
    if (dto.specialistNotes !== undefined)
      data.specialistNotes = dto.specialistNotes;
    // Structured intake sections 2-4 (same sanitization as create; each field
    // patched only when explicitly present, matching the existing pattern).
    if (dto.consultReasonOptions !== undefined)
      data.consultReasonOptions = filterKnownCodes(CONSULTATION_REASON_CODES, dto.consultReasonOptions);
    if (dto.medicalConditions !== undefined)
      data.medicalConditions = filterKnownCodes(MEDICAL_CONDITION_CODES, dto.medicalConditions);
    if (dto.symptomOnsetDate !== undefined)
      data.symptomOnsetDate = dto.symptomOnsetDate ? new Date(dto.symptomOnsetDate) : null;
    if (dto.medicalEvaluation !== undefined)
      data.medicalEvaluation = dto.medicalEvaluation;
    if (dto.medicalExams !== undefined) data.medicalExams = dto.medicalExams;
    if (dto.imagingModalities !== undefined)
      data.imagingModalities = filterKnownCodes(IMAGING_MODALITY_CODES, dto.imagingModalities);
    if (dto.imagingReport !== undefined)
      data.imagingReport = dto.imagingReport;
    if (dto.status !== undefined) {
      scalar.status = dto.status;
      data.status = dto.status;
    }

    const patient = await this.prisma.patient.update({
      where: { id: existing.id },
      data,
    });
    await this.audit.recordFor(session, 'PATIENT_UPDATE', 'Patient', patient.id, {
      fields: Object.keys(data),
      ...scalar,
    });
    return patient;
  }

  async addContact(session: SessionPayload, patientId: string, dto: CreateContactDto) {
    await this.assertPatient(session, patientId);
    const contact = await this.prisma.patientContact.create({
      data: {
        clinicId: session.clinicId,
        patientId,
        contactName: dto.contactName,
        relationship: dto.relationship ?? null,
        phone: dto.phone ?? null,
        email: dto.email ?? null,
        address: dto.address ?? null,
      },
    });
    await this.audit.recordFor(
      session,
      'PATIENT_CONTACT_CREATE',
      'PatientContact',
      contact.id,
    );
    return contact;
  }

  async assign(session: SessionPayload, patientId: string, dto: CreateAssignmentDto) {
    await this.assertPatient(session, patientId);

    const assignee = await this.prisma.clinicMembership.findUnique({
      where: { id_clinicId: { id: dto.assigneeMembershipId, clinicId: session.clinicId } },
    });
    if (!assignee || assignee.status !== 'ACTIVE') {
      throw new BadRequestException('Assignee is not an active clinic member');
    }

    const assignment = await this.prisma.patientAssignment.create({
      data: {
        clinicId: session.clinicId,
        patientId,
        assigneeMembershipId: assignee.id,
        assignedByMembershipId: session.membershipId,
        status: 'ACTIVE',
      },
    });
    await this.audit.recordFor(
      session,
      'PATIENT_ASSIGN',
      'PatientAssignment',
      assignment.id,
      { assigneeMembershipId: assignee.id },
    );
    return assignment;
  }

  async endAssignment(
    session: SessionPayload,
    patientId: string,
    assignmentId: string,
  ) {
    await this.assertPatient(session, patientId);
    const assignment = await this.prisma.patientAssignment.findFirst({
      where: {
        id: assignmentId,
        clinicId: session.clinicId,
        patientId,
      },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');

    const updated = await this.prisma.patientAssignment.update({
      where: { id: assignment.id },
      data: { status: 'ENDED', endedAt: new Date() },
    });
    await this.audit.recordFor(
      session,
      'PATIENT_ASSIGNMENT_END',
      'PatientAssignment',
      updated.id,
    );
    return updated;
  }

  async listConsents(session: SessionPayload, patientId: string) {
    await this.assertPatient(session, patientId);
    return this.prisma.consent.findMany({
      where: { clinicId: session.clinicId, patientId },
      orderBy: { grantedAt: 'desc' },
    });
  }

  async grantConsent(
    session: SessionPayload,
    patientId: string,
    dto: CreateConsentDto,
  ) {
    await this.assertPatient(session, patientId);
    // Duplicate guard: an unexpired GRANTED consent of the same type must not
    // be duplicated (withdraw the existing one first). Expired or withdrawn
    // records do NOT block a new grant — that is the renewal path.
    const activeSameType = await this.prisma.consent.findFirst({
      where: {
        clinicId: session.clinicId,
        patientId,
        consentType: dto.consentType,
        status: 'GRANTED',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { id: true },
    });
    if (activeSameType) {
      throw new ConflictException(
        `An active ${dto.consentType} consent already exists for this patient — withdraw it before granting again`,
      );
    }
    const consent = await this.prisma.consent.create({
      data: {
        clinicId: session.clinicId,
        patientId,
        recordedByMembershipId: session.membershipId,
        consentType: dto.consentType,
        status: 'GRANTED',
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });
    await this.audit.recordFor(
      session,
      'CONSENT_GRANT',
      'Consent',
      consent.id,
      { consentType: dto.consentType },
    );
    return consent;
  }

  async withdrawConsent(
    session: SessionPayload,
    patientId: string,
    consentId: string,
    reason?: string,
  ) {
    await this.assertPatient(session, patientId);
    const consent = await this.prisma.consent.findFirst({
      where: { id: consentId, clinicId: session.clinicId, patientId },
    });
    if (!consent) throw new NotFoundException('Consent not found');

    const updated = await this.prisma.consent.update({
      where: { id: consent.id },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
    });
    await this.audit.recordFor(
      session,
      'CONSENT_WITHDRAW',
      'Consent',
      updated.id,
      { consentType: updated.consentType, reason },
    );
    return updated;
  }

  async history(session: SessionPayload, patientId: string) {
    await this.assertPatient(session, patientId);
    const assessments = await this.prisma.assessment.findMany({
      where: { clinicId: session.clinicId, patientId },
      orderBy: { assessmentDate: 'desc' },
      include: {
        _count: {
          select: { domains: true, reports: true },
        },
        reports: { select: { id: true, version: true, status: true, finalizedAt: true } },
      },
    });
    const reports = await this.prisma.clinicalReport.findMany({
      where: { clinicId: session.clinicId, assessment: { patientId } },
      orderBy: { generatedAt: 'desc' },
    });
    return { assessments, reports };
  }

  async hasActiveAudioConsent(
    clinicId: string,
    patientId: string,
  ): Promise<boolean> {
    const consent = await this.prisma.consent.findFirst({
      where: {
        clinicId,
        patientId,
        consentType: 'AUDIO_RECORDING',
        status: 'GRANTED',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { id: true },
    });
    return Boolean(consent);
  }

  private async assertPatient(session: SessionPayload, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
  }

  private async nextPatientCode(clinicId: string): Promise<string> {
    const count = await this.prisma.patient.count({ where: { clinicId } });
    return `PAT-${String(count + 1).padStart(3, '0')}`;
  }
}
