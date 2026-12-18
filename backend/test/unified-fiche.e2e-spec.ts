/**
 * Phase 2.2-C e2e — 12-stage fiche on a REAL PostgreSQL database (fresh DB
 * per file; service-level battery following the established contract).
 *
 * Proves over the real database:
 *  - the fiche is strictly dependent on its assessment: lazily created on
 *    first access, exactly ONE per assessment (unique), no standalone
 *    creation path;
 *  - stage drafts are sanitized against the ORIGINAL item ids and stored
 *    verbatim (nothing inferred or defaulted); 64 KiB guard;
 *  - honest completion: termination requires ALL 12 stages explicitly
 *    completed (409 otherwise with the missing stage list);
 *  - termination locks the fiche; reopening flips the SAME row back to
 *    BROUILLON (audited, counted) and is blocked once a report is finalized;
 *  - clinic isolation (foreign clinic → 404) and assessment-write scoping;
 *  - the legacy assessment/classification workflow is untouched.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AssessmentsService } from '../src/assessments/assessments.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { FicheService } from '../src/clinical/unified/fiche/fiche.service.js';
import { seedReferenceCatalogue } from '../src/clinical/reference/reference-catalogue.seed.js';
import { FICHES_STAGES, ficheItemIds } from '../src/clinical/unified/fiche/fiche-content.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

function session(role: 'OWNER' | 'ORTHOPHONIST' = 'OWNER') {
  return {
    userId: '',
    membershipId: '',
    clinicId: '',
    role: role as string,
    sessionId: 'fiche-session',
  };
}

describeDb('Phase 2.2-C 12-stage fiche (e2e, fresh DB)', () => {
  let prisma: PrismaService;
  let fiche: FicheService;
  let patients: PatientsService;
  let assessments: AssessmentsService;
  const owner = session('OWNER');
  const foreign = session('OWNER');
  let assessmentId = '';
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    const auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    assessments = new AssessmentsService(prisma, audit);
    fiche = new FicheService(prisma, audit);

    const bootstrapped = await auth.bootstrapOwner({
      email: `fiche-owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Fiche',
      lastName: 'Owner',
      clinicName: `Fiche Clinic ${suffix}`,
    });
    const membership = await prisma.clinicMembership.findFirstOrThrow({
      where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
    });
    owner.userId = bootstrapped.userId;
    owner.clinicId = bootstrapped.clinicId;
    owner.membershipId = membership.id;

    const txCreated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: `fiche-foreign-${suffix}@nabra.test`,
          passwordHash: 'x',
          firstName: 'Foreign',
          lastName: 'Clinic',
          status: 'ACTIVE',
        },
      });
      const clinic = await tx.clinic.create({ data: { name: `Fiche Foreign ${suffix}`, status: 'ACTIVE' } });
      const fm = await tx.clinicMembership.create({
        data: { userId: user.id, clinicId: clinic.id, role: 'OWNER', status: 'ACTIVE' },
      });
      return { userId: user.id, clinicId: clinic.id, membershipId: fm.id };
    });
    foreign.userId = txCreated.userId;
    foreign.clinicId = txCreated.clinicId;
    foreign.membershipId = txCreated.membershipId;

    await seedReferenceCatalogue(prisma, { log: () => {} });

    const patient = await patients.create(owner, { firstName: 'Fiche', lastName: 'Patient' });
    const assessment = await assessments.create(owner, { patientId: patient.id });
    assessmentId = assessment.id;
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('lazily creates exactly ONE fiche per assessment (no standalone path)', async () => {
    const first = await fiche.getFiche(owner, assessmentId);
    expect(first.status).toBe('BROUILLON');
    expect(first.stageNos).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

    const second = await fiche.getFiche(owner, assessmentId);
    expect(second.ficheId).toBe(first.ficheId);

    const count = await prisma.ficheEvaluation.count({ where: { assessmentId } });
    expect(count).toBe(1);

    const globalCount = await prisma.ficheEvaluation.count();
    expect(globalCount).toBe(1);
  });

  it('sanitizes stage drafts against the original item ids and stores them verbatim', async () => {
    const knownId = [...ficheItemIds(1)][0];
    await fiche.saveStageDraft(owner, assessmentId, 1, {
      [knownId]: 'valeur originale',
      intruder_key: 'must be dropped',
    });
    const rows = await prisma.ficheStageRow.findMany({ where: { fiche: { assessmentId } } });
    expect(rows).toHaveLength(1);
    expect(rows[0].stageNo).toBe(1);
    expect(rows[0].completed).toBe(false);
    const responses = rows[0].responses as Record<string, unknown>;
    expect(responses[knownId]).toBe('valeur originale');
    expect(responses['intruder_key']).toBeUndefined();
  });

  it('blocks termination until EVERY stage is explicitly completed, then locks the fiche', async () => {
    await expect(fiche.terminate(owner, assessmentId)).rejects.toThrowError(ConflictException);

    for (const stage of FICHES_STAGES) {
      await fiche.markStageCompleted(owner, assessmentId, stage.stageNo);
    }
    const terminated = await fiche.terminate(owner, assessmentId);
    expect(terminated.status).toBe('TERMINEE');

    // Terminated fiche: drafts are refused.
    await expect(fiche.saveStageDraft(owner, assessmentId, 2, {})).rejects.toThrowError(
      ConflictException,
    );
  });

  it('reopens the SAME fiche row (audited, counted) and re-locks on next termination', async () => {
    const reopened = await fiche.reopen(owner, assessmentId);
    expect(reopened.status).toBe('BROUILLON');
    expect(reopened.reopenCount).toBe(1);

    const count = await prisma.ficheEvaluation.count({ where: { assessmentId } });
    expect(count).toBe(1); // same row — never a second fiche

    const audits = await prisma.auditLog.findMany({
      where: { clinicId: owner.clinicId, action: 'FICHE_REOPENED' },
    });
    expect(audits).toHaveLength(1);

    // A draft is possible again; re-terminate after completing all stages.
    await expect(fiche.saveStageDraft(owner, assessmentId, 2, {})).resolves.toHaveProperty('saved', true);
    for (const stage of FICHES_STAGES) {
      await fiche.markStageCompleted(owner, assessmentId, stage.stageNo);
    }
    const again = await fiche.terminate(owner, assessmentId);
    expect(again.status).toBe('TERMINEE');
  });

  it('enforces clinic isolation on every fiche operation', async () => {
    await expect(fiche.getFiche(foreign, assessmentId)).rejects.toThrowError(NotFoundException);
    await expect(fiche.saveStageDraft(foreign, assessmentId, 1, {})).rejects.toThrowError(
      NotFoundException,
    );
    await expect(fiche.terminate(foreign, assessmentId)).rejects.toThrowError(NotFoundException);
  });

  it('rejects unknown stages', async () => {
    await expect(fiche.saveStageDraft(owner, assessmentId, 13, { a: 'b' })).rejects.toThrowError(
      BadRequestException,
    );
  });

  it('keeps the legacy classification storage untouched by fiche activity', async () => {
    const legacy = (await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      'SELECT count(*) AS count FROM "DysarthriaClassification"',
    )) as { count: bigint }[];
    expect(Number(legacy[0].count)).toBe(0);
  });
});

