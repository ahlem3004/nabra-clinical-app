import { describe, expect, it, vi } from 'vitest';
import { PatientsService } from './patients.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Focused verification of the structured intake fields (sections 2-4 of the
 * original intake document): persistence on create, per-field patch on
 * update, unknown-code sanitization, and legacy free-text preservation.
 */

function mockPrisma() {
  const patient = {
    count: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  };
  const patientAssignment = { create: vi.fn() };
  const prisma = {
    patient,
    patientAssignment,
    $transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({ patient, patientAssignment })),
  } as unknown as PrismaService;
  return { prisma, patient, patientAssignment };
}

const session = {
  userId: 'user-1',
  membershipId: 'membership-1',
  clinicId: 'clinic-1',
  role: 'ORTHOPHONIST',
  sessionId: 'session-1',
};

const audit = { recordFor: vi.fn().mockResolvedValue(undefined) };

const createdRow = {
  id: 'patient-1',
  clinicId: 'clinic-1',
  patientCode: 'P-0001',
  firstName: 'Karim',
  lastName: 'Ben Ali',
  dateOfBirth: null,
  sex: 'MALE',
  consultReasonOptions: null,
  medicalConditions: null,
  symptomOnsetDate: null,
  medicalEvaluation: null,
  medicalExams: null,
  imagingModalities: null,
  imagingReport: null,
  consents: [],
  assignments: [],
};

describe('PatientsService — structured intake sections 2-4', () => {
  it('create: persists sanitized intake selections alongside the legacy free text', async () => {
    const { prisma, patient, patientAssignment } = mockPrisma();
    const service = new PatientsService(prisma, audit as never);
    patient.count.mockResolvedValue(0);
    patient.create.mockResolvedValue(createdRow);
    patientAssignment.create.mockResolvedValue({});
    patient.findFirst.mockResolvedValue({ ...createdRow, consents: [] });

    await service.create(session, {
      firstName: 'Karim',
      lastName: 'Ben Ali',
      consultReason: 'Autre détail libre',
      consultReasonOptions: ['TROUBLE_PAROLE', 'AUTRE', 'HACKED_CODE', 'TROUBLE_PAROLE'],
      medicalConditions: ['AVC', 'PARKINSON', 'NOT_A_CODE'],
      symptomOnsetDate: '2026-03-05',
      medicalEvaluation: 'Dr. Référent',
      medicalExams: 'EEG normal',
      imagingModalities: ['SCANNER', 'IRM', 'X-RAY'],
      imagingReport: 'Rapport documenté',
    } as never);

    const data = patient.create.mock.calls[0][0].data;
    // Unknown codes NEVER reach the database; duplicates collapse.
    expect(data.consultReasonOptions).toEqual(['TROUBLE_PAROLE', 'AUTRE']);
    expect(data.medicalConditions).toEqual(['AVC', 'PARKINSON']);
    expect(data.imagingModalities).toEqual(['SCANNER', 'IRM']);
    // Dates are stored as real dates; free text preserved verbatim.
    expect(data.symptomOnsetDate).toEqual(new Date('2026-03-05'));
    expect(data.consultReason).toBe('Autre détail libre');
    expect(data.imagingReport).toBe('Rapport documenté');
  });

  it('create: empty intake payload writes NULLs (never invented clinical content)', async () => {
    const { prisma, patient, patientAssignment } = mockPrisma();
    const service = new PatientsService(prisma, audit as never);
    patient.count.mockResolvedValue(3);
    patient.create.mockResolvedValue(createdRow);
    patientAssignment.create.mockResolvedValue({});
    patient.findFirst.mockResolvedValue({ ...createdRow, consents: [] });

    await service.create(session, { firstName: 'Sara', lastName: 'M' } as never);

    const data = patient.create.mock.calls[0][0].data;
    expect(data.consultReasonOptions).toEqual([]);
    expect(data.medicalConditions).toEqual([]);
    expect(data.imagingModalities).toEqual([]);
    expect(data.symptomOnsetDate).toBeNull();
    expect(data.medicalEvaluation).toBeNull();
    expect(data.imagingReport).toBeNull();
  });

  it('update: per-field patch — only explicitly present intake fields are written', async () => {
    const { prisma, patient } = mockPrisma();
    const service = new PatientsService(prisma, audit as never);
    patient.findFirst.mockResolvedValue({ id: 'patient-1', clinicId: 'clinic-1', patientCode: 'P-0001' });
    patient.update.mockResolvedValue(createdRow);

    await service.update(session, 'patient-1', { imagingModalities: ['IRM'] } as never);

    const data = patient.update.mock.calls[0][0].data;
    expect(data.imagingModalities).toEqual(['IRM']);
    // Untouched fields stay untouched (undefined = not part of the patch).
    expect(data.consultReasonOptions).toBeUndefined();
    expect(data.medicalConditions).toBeUndefined();
    expect(data.symptomOnsetDate).toBeUndefined();
    expect(data.medicalHistory).toBeUndefined();
  });

  it('update: explicitly clearing an intake field writes NULL (patient corrected the answer)', async () => {
    const { prisma, patient } = mockPrisma();
    const service = new PatientsService(prisma, audit as never);
    patient.findFirst.mockResolvedValue({ id: 'patient-1', clinicId: 'clinic-1', patientCode: 'P-0001' });
    patient.update.mockResolvedValue(createdRow);

    await service.update(session, 'patient-1', {
      consultReasonOptions: [],
      symptomOnsetDate: null,
      imagingReport: '',
    } as never);

    const data = patient.update.mock.calls[0][0].data;
    expect(data.consultReasonOptions).toEqual([]);
    expect(data.symptomOnsetDate).toBeNull();
    expect(data.imagingReport).toBe('');
  });

  it('update: unknown condition codes are dropped even on patch', async () => {
    const { prisma, patient } = mockPrisma();
    const service = new PatientsService(prisma, audit as never);
    patient.findFirst.mockResolvedValue({ id: 'patient-1', clinicId: 'clinic-1', patientCode: 'P-0001' });
    patient.update.mockResolvedValue(createdRow);

    await service.update(session, 'patient-1', { medicalConditions: ['SLA', 'INVENTED'] } as never);

    expect(patient.update.mock.calls[0][0].data.medicalConditions).toEqual(['SLA']);
  });
});
