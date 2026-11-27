/**
 * G2 findings persistence E2E (R-mission batch 2): proves the EXISTING
 * findings endpoints support the designed signs/observations round trip on a
 * REAL isolated synthetic PostgreSQL — create → reload (GET) returns the
 * saved rows, PATCH updates the SAME row (no duplicate pair), foreign-clinic
 * access is rejected. Service-level (same harness pattern as
 * clinical-workflows.e2e-spec.ts); no production changes; fresh DB per run.
 *
 * Run:
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:54331/<fresh_db> \
 *     npx vitest run --config ./vitest.config.e2e.ts test/findings-persistence.e2e-spec.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { AssessmentsService } from '../src/assessments/assessments.service.js';
import { FindingsService } from '../src/findings/findings.service.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('G2 findings persistence (existing endpoints, real PostgreSQL)', () => {
  let prisma: PrismaService;
  let auth: AuthService;
  let patients: PatientsService;
  let assessments: AssessmentsService;
  let findings: FindingsService;
  let audit: AuditService;

  const ownerSession: SessionPayload = {
    userId: '',
    membershipId: '',
    clinicId: '',
    role: 'OWNER',
    sessionId: 'test-session',
  };
  const otherSession: SessionPayload = {
    userId: '',
    membershipId: '',
    clinicId: '',
    role: 'OWNER',
    sessionId: 'other-session',
  };

  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    assessments = new AssessmentsService(prisma, audit);
    findings = new FindingsService(prisma, audit);

    const bootstrapped = await auth.bootstrapOwner({
      email: `owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Owner',
      lastName: 'G2',
      clinicName: `Nabra G2 ${suffix}`,
    });
    const membership = await prisma.clinicMembership.findFirst({
      where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
    });
    ownerSession.userId = bootstrapped.userId;
    ownerSession.clinicId = bootstrapped.clinicId;
    ownerSession.membershipId = membership!.id;
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('round-trips a coded sign: POST → reload (GET) returns it; PATCH updates the SAME row', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'G2',
      lastName: 'Patient',
      sex: 'MALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });

    // POST a NEW sign pair (domain code verified against DOMAIN_DEFS).
    const created = await findings.createSign(ownerSession, assessment.id, {
      domainCode: 'oral-motor',
      signCode: 'weak palate lift',
      status: 'OBSERVED',
      notes: 'لم تُلاحظ أثناء المهمة',
    });

    // Reload path = the GET the frontend seeds from.
    const rows = await findings.listSigns(ownerSession, assessment.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: created.id,
      domainCode: 'oral-motor',
      signCode: 'weak palate lift',
      status: 'OBSERVED',
      notes: 'لم تُلاحظ أثناء المهمة',
    });

    // Edit the SAME pair → PATCH the same row (no duplicate pair).
    await findings.updateSign(ownerSession, assessment.id, created.id, {
      status: 'ABSENT_AFTER_ASSESSMENT',
      notes: '',
    });
    const reloaded = await findings.listSigns(ownerSession, assessment.id);
    expect(reloaded).toHaveLength(1); // still exactly one row for the pair
    // Verified backend behavior: PATCH notes:'' stores the empty string (not null).
    expect(reloaded[0]).toMatchObject({ status: 'ABSENT_AFTER_ASSESSMENT', notes: '' });
  });

  it('round-trips an append-only observation: POST → GET returns it verbatim', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'G2',
      lastName: 'Patient',
      sex: 'MALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });

    await findings.createObservation(ownerSession, assessment.id, {
      domainCode: 'clinical-signs',
      observation: 'ملاحظة سريرية موثقة من المختص',
    });

    const rows = await findings.listObservations(ownerSession, assessment.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      domainCode: 'clinical-signs',
      observation: 'ملاحظة سريرية موثقة من المختص',
    });
    expect(rows[0].observedAt).toBeTruthy();
  });

  it('rejects findings access from another clinic (clinic isolation unchanged)', async () => {
    // A second clinic with its own owner (same pattern as clinical-workflows).
    const suffix2 = randomUUID().slice(0, 8);
    const bootstrapped = await auth.bootstrapOwner({
      email: `other-owner-${suffix2}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Other',
      lastName: 'Clinic',
      clinicName: `Nabra Other ${suffix2}`,
    }).catch(() => null);
    let foreignSession: SessionPayload;
    if (bootstrapped) {
      const membership = await prisma.clinicMembership.findFirst({
        where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
      });
      foreignSession = {
        userId: bootstrapped.userId,
        clinicId: bootstrapped.clinicId,
        membershipId: membership!.id,
        role: 'OWNER',
        sessionId: 'foreign-session',
      };
    } else {
      const txCreated = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: `foreign-${suffix2}@nabra.test`,
            passwordHash: 'x',
            firstName: 'Foreign',
            lastName: 'Clinic',
            status: 'ACTIVE',
          },
        });
        const clinic = await tx.clinic.create({
          data: { name: `Foreign ${suffix2}`, status: 'ACTIVE' },
        });
        const membership = await tx.clinicMembership.create({
          data: { userId: user.id, clinicId: clinic.id, role: 'OWNER', status: 'ACTIVE' },
        });
        return { userId: user.id, clinicId: clinic.id, membershipId: membership.id };
      });
      foreignSession = {
        userId: txCreated.userId,
        clinicId: txCreated.clinicId,
        membershipId: txCreated.membershipId,
        role: 'OWNER',
        sessionId: 'foreign-session',
      };
    }
    void otherSession;

    const patient = await patients.create(ownerSession, {
      firstName: 'G2',
      lastName: 'Patient',
      sex: 'MALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });
    await findings.createSign(ownerSession, assessment.id, {
      domainCode: 'phonation',
      signCode: 'breathy voice',
      status: 'OBSERVED',
    });

    // Foreign clinic cannot list or write this assessment's findings.
    await expect(findings.listSigns(foreignSession, assessment.id)).rejects.toThrow();
    await expect(
      findings.createSign(foreignSession, assessment.id, {
        domainCode: 'phonation',
        signCode: 'intrusion',
        status: 'OBSERVED',
      }),
    ).rejects.toThrow();
    const stillOne = await findings.listSigns(ownerSession, assessment.id);
    expect(stillOne).toHaveLength(1);
  });
});
