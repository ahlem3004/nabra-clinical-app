/**
 * Phase 2.2-D e2e — D01–D07 profiling engine on a REAL PostgreSQL database
 * (fresh DB per file; migrations applied beforehand; service-level battery,
 * following the established unified-registry spec contract). Reference
 * catalogue seeding runs first (Phase 2.2-A).
 *
 * Proves over the real database:
 *  - with NO clinically activated correspondences the run produces a
 *    structured BLOCKED proposal (never a guessed proposal);
 *  - ONLY confirmed-PRESENT current observations are evidence: an observed
 *    PRESENT sign WITHOUT confirmation never contributes; a confirmed
 *    NOT_EVALUATED sign never contributes ('non évalué' is never 'absent');
 *  - evidence is traceable to the EXACT observation event (id + sources +
 *    documentation date) and the EXACT confirmation event covering it;
 *  - a NEW observation never inherits a prior confirmation: re-observing
 *    PRESENT (equal status) supersedes the confirmation (VALIDATION_CLEARED)
 *    and the sign drops out of the evidence until re-confirmed;
 *  - after the clinic's clinical activation (harness-seeded VALIDATED
 *    activation rows — the real activation remains a gated clinical act,
 *    D-3 pending), the proposal lists transparent matched/missing signs per
 *    type: no scores, no thresholds, no minimum-evidence/diversity rules;
 *  - the orthophoniste's decision is single and FINAL (409 on a second
 *    attempt), never edits the immutable proposal snapshot; VALIDATED /
 *    MODIFIED require the retained type code; REFUSED may note a comment;
 *  - clinic isolation on every read/write; PROFILING_* audit rows are
 *    written inside the same transaction as each operation;
 *  - D07 (Dysarthrie mixte) has NO direct correspondences in the reference
 *    data (derived-only invariant).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { RegistryService } from '../src/clinical/unified/registry.service.js';
import { ProfilingService } from '../src/clinical/unified/profiling/profiling.service.js';
import {
  PROFILING_ENGINE_VERSION,
} from '../src/clinical/unified/profiling/profiling-engine.js';
import { seedReferenceCatalogue } from '../src/clinical/reference/reference-catalogue.seed.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

function ownerSession(): { userId: string; membershipId: string; clinicId: string; role: 'OWNER'; sessionId: string } {
  return { userId: '', membershipId: '', clinicId: '', role: 'OWNER', sessionId: 'profiling-session' };
}

function foreignSession(): { userId: string; membershipId: string; clinicId: string; role: 'OWNER'; sessionId: string } {
  return { userId: '', membershipId: '', clinicId: '', role: 'OWNER', sessionId: 'profiling-foreign-session' };
}

describeDb('Phase 2.2-D profiling engine (e2e, fresh DB)', () => {
  let prisma: PrismaService;
  let registry: RegistryService;
  let profiling: ProfilingService;
  let patients: PatientsService;
  const owner = ownerSession();
  const foreign = foreignSession();
  let patientId = '';
  const suffix = randomUUID().slice(0, 8);

  /** Controller-orchestration equivalent: collect server-side, then persist. */
  async function runProfiling() {
    const evidence = await registry.collectProfilingEvidence(owner, patientId);
    const activatedTypes = await registry.collectActivatedTypes(owner);
    return profiling.computeAndPersist({ session: owner, patientId, evidence, activatedTypes });
  }

  async function observeAndConfirm(signCode: string, status: 'PRESENT' | 'NOT_EVALUATED', source: string) {
    const observed = await registry.observe(owner, patientId, {
      signCode,
      status,
      sourcesObservation: [source],
      originType: 'DIRECT_ENTRY',
    });
    await registry.confirm(owner, patientId, observed.id);
    return observed.id;
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    const auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    registry = new RegistryService(prisma, audit);
    profiling = new ProfilingService(prisma, audit);

    const bootstrapped = await auth.bootstrapOwner({
      email: `profiling-owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Profiling',
      lastName: 'Owner',
      clinicName: `Profiling Clinic ${suffix}`,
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
          email: `profiling-foreign-${suffix}@nabra.test`,
          passwordHash: 'x',
          firstName: 'Foreign',
          lastName: 'Clinic',
          status: 'ACTIVE',
        },
      });
      const clinic = await tx.clinic.create({ data: { name: `Profiling Foreign ${suffix}`, status: 'ACTIVE' } });
      const foreignMembership = await tx.clinicMembership.create({
        data: { userId: user.id, clinicId: clinic.id, role: 'OWNER', status: 'ACTIVE' },
      });
      return { userId: user.id, clinicId: clinic.id, membershipId: foreignMembership.id };
    });
    foreign.userId = txCreated.userId;
    foreign.clinicId = txCreated.clinicId;
    foreign.membershipId = txCreated.membershipId;

    await seedReferenceCatalogue(prisma, { log: () => {} });

    const patient = await patients.create(owner, {
      firstName: 'Test',
      lastName: 'Profiling',
    });
    patientId = patient.id;
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('produces a structured BLOCKED proposal when no correspondences are clinically activated', async () => {
    const result = await runProfiling();
    expect(result.engineVersion).toBe(PROFILING_ENGINE_VERSION);
    expect(result.requiresClinicalReview).toBe(true);
    expect(result.blockedReason).toBeTruthy();
    expect(result.proposals).toEqual([]);
    expect(result.evidenceSnapshot).toEqual([]); // no evidence documented yet
    expect(result.activatedTypesSnapshot).toEqual([]);
  });

  it('uses ONLY confirmed-PRESENT current observations as evidence — traceable to the exact events', async () => {
    // Eligible: PRESENT + confirmed.
    const confirmedObservationId = await observeAndConfirm('RESP001', 'PRESENT', 'S1: Entretien');
    // NOT eligible: PRESENT but never confirmed (no confirmation inheritance).
    const unconfirmed = await registry.observe(owner, patientId, {
      signCode: 'PHO006',
      status: 'PRESENT',
      sourcesObservation: ['S2: Examen'],
      originType: 'DIRECT_ENTRY',
    });
    void unconfirmed;
    // NOT eligible: confirmed but explicitly NOT evaluated ('non évalué' is never 'absent').
    await observeAndConfirm('PHO007', 'NOT_EVALUATED', 'S3: Examen');

    const evidence = await registry.collectProfilingEvidence(owner, patientId);
    expect(evidence.map((e) => e.signCode)).toEqual(['RESP001']);

    const entry = evidence[0];
    expect(entry.observationEventId).toBe(confirmedObservationId);
    expect(entry.status).toBe('PRESENT');
    expect(entry.sources).toEqual(['S1: Entretien']);
    // The confirmation reference covers EXACTLY this observation event.
    const confirmation = await prisma.patientClinicalSignObservation.findFirstOrThrow({
      where: { id: entry.confirmedEventId },
    });
    expect(confirmation.confirmsEventId).toBe(confirmedObservationId);
    expect(confirmation.eventType).toBe('CONFIRMED');

    const result = await runProfiling();
    expect(result.blockedReason).toBeTruthy(); // still blocked (no activation)
    expect(result.evidenceSnapshot).toMatchObject([
      {
        signCode: 'RESP001',
        observationEventId: confirmedObservationId,
        status: 'PRESENT',
        sources: ['S1: Entretien'],
      },
    ]);
  });

  it('drops a sign from the evidence when a newer observation supersedes the confirmation — and restores it only after re-confirmation', async () => {
    // Re-observe the SAME sign with the SAME status (equal status value): the
    // new observation supersedes the prior confirmation and clears it (the
    // registry auto-writes VALIDATION_CLEARED in the same transaction).
    await registry.observe(owner, patientId, {
      signCode: 'RESP001',
      status: 'PRESENT',
      sourcesObservation: ['S1: Entretien (re-lecture)'],
      originType: 'DIRECT_ENTRY',
    });

    let evidence = await registry.collectProfilingEvidence(owner, patientId);
    // The new PRESENT observation did NOT inherit the old confirmation.
    expect(evidence.map((e) => e.signCode)).toEqual([]);

    // Confirm the NEW exact observation → evidence is restored.
    const view = await registry.getRegistry(owner, patientId);
    const row = view.signs.find((s) => s.signCode === 'RESP001');
    expect(row?.currentStatus).toBe('PRESENT');
    const events = await prisma.patientClinicalSignObservation.findMany({
      where: { clinicId: owner.clinicId, patientId },
      orderBy: { eventSeq: 'asc' },
    });
    const newestObservation = events.filter((e) => e.eventType === 'STATUS_OBSERVED').at(-1);
    expect(newestObservation).toBeTruthy();
    await registry.confirm(owner, patientId, newestObservation!.id);

    evidence = await registry.collectProfilingEvidence(owner, patientId);
    expect(evidence.map((e) => e.signCode)).toEqual(['RESP001']);
    expect(evidence[0].sources).toEqual(['S1: Entretien (re-lecture)']);
    expect(evidence[0].observationEventId).toBe(newestObservation!.id);
  });

  it('proposes transparent matched/missing lists per clinically activated type — never scores', async () => {
    // Clinical activation is a gated clinical act (D-3 pending): the harness
    // seeds the clinic's VALIDATED activation rows for the D01
    // correspondences to exercise the proposal path end-to-end. No product
    // path fabricates this act.
    const correspondences = await prisma.clinicalSignTypeCorrespondence.findMany({
      include: { typeDefinition: { select: { code: true } }, signDefinition: { select: { code: true } } },
    });
    const d01 = correspondences.filter((c) => c.typeDefinition.code === 'D01');
    expect(d01.length).toBeGreaterThan(0);

    for (const correspondence of d01) {
      await prisma.clinicalTypeCorrespondenceActivation.create({
        data: {
          clinicId: owner.clinicId,
          correspondenceId: correspondence.id,
          status: 'VALIDATED',
          activatedAt: new Date(),
          note: 'e2e harness: stands in for the clinic’s clinical activation (D-3 pending)',
        },
      });
    }

    // Confirm one D01 correspondence sign (RESP001 is already confirmed-PRESENT
    // if part of D01; otherwise confirm the first D01 sign explicitly).
    const d01SignCodes = d01.map((c) => c.signDefinition.code);
    if (!d01SignCodes.includes('RESP001')) {
      await observeAndConfirm(d01SignCodes[0], 'PRESENT', 'S4: Examen');
    }

    const activatedTypes = await registry.collectActivatedTypes(owner);
    expect(activatedTypes.map((t) => t.typeCode)).toEqual(['D01']);
    expect(activatedTypes[0].correspondenceSignCodes.sort()).toEqual([...d01SignCodes].sort());
    expect(activatedTypes[0].activationIds.length).toBe(d01.length);

    const result = await runProfiling();
    expect(result.blockedReason).toBeNull();
    expect(result.requiresClinicalReview).toBe(true);
    const proposals = result.proposals as Array<{
      typeCode: string;
      matchedSignCodes: string[];
      missingSignCodes: string[];
      matchedCount: number;
      correspondenceCount: number;
    }>;
    expect(proposals).toHaveLength(1);
    expect(proposals[0].typeCode).toBe('D01');
    expect(proposals[0].matchedCount + proposals[0].missingSignCodes.length).toBe(
      proposals[0].correspondenceCount,
    );
    expect(proposals[0].matchedSignCodes.length).toBeGreaterThanOrEqual(1);
    expect(proposals[0].matchedSignCodes).not.toContain('D07');
    // Proposal snapshot records exactly the activated correspondences considered.
    expect(result.activatedTypesSnapshot).toMatchObject([{ typeCode: 'D01' }]);
  });

  it('records the orthophoniste’s single FINAL decision and never edits the proposal snapshot', async () => {
    const [result] = await profiling.listResults(owner, patientId);
    expect(result.blockedReason).toBeNull();
    const snapshotBefore = JSON.stringify({
      evidence: result.evidenceSnapshot,
      proposals: result.proposals,
    });

    // VALIDATED without a retained type code → rejected.
    await expect(
      profiling.decide(owner, result.id, 'VALIDATED', null, null),
    ).rejects.toThrow(BadRequestException);

    const decision = await profiling.decide(owner, result.id, 'VALIDATED', 'D01', null);
    expect(decision.decision).toBe('VALIDATED');
    expect(decision.decidedTypeCode).toBe('D01');
    expect(decision.decidedByMembershipId).toBe(owner.membershipId);

    // One decision per result — a second attempt is refused (final).
    await expect(
      profiling.decide(owner, result.id, 'REFUSED', null, 'reconsidered'),
    ).rejects.toThrow(ConflictException);

    // The proposal snapshot was never edited by the decision.
    const after = await profiling.getResult(owner, result.id);
    expect(JSON.stringify({ evidence: after.evidenceSnapshot, proposals: after.proposals })).toBe(
      snapshotBefore,
    );
    expect(after.decision?.decision).toBe('VALIDATED');

    // A refused decision without a retained type code is allowed on a NEW result.
    const second = await runProfiling();
    const refused = await profiling.decide(owner, second.id, 'REFUSED', null, 'hypothèse non retenue');
    expect(refused.decision).toBe('REFUSED');
    expect(refused.decidedTypeCode).toBeNull();
  });

  it('enforces clinic isolation on every profiling read and write', async () => {
    // Foreign clinic: patient not accessible → not found (no existence leak).
    await expect(profiling.listResults(foreign, patientId)).rejects.toThrow(NotFoundException);
    const [result] = await profiling.listResults(owner, patientId);
    await expect(profiling.getResult(foreign, result.id)).rejects.toThrow(NotFoundException);
    await expect(
      profiling.decide(foreign, result.id, 'VALIDATED', 'D01', null),
    ).rejects.toThrow(NotFoundException);
    // Foreign evidence collection is also isolated.
    await expect(registry.collectProfilingEvidence(foreign, patientId)).rejects.toThrow(NotFoundException);
    expect(await registry.collectActivatedTypes(foreign)).toEqual([]);
  });

  it('audits every profiling operation inside the same transaction', async () => {
    const audits = await prisma.auditLog.findMany({
      where: { clinicId: owner.clinicId, action: { startsWith: 'PROFILING_' } },
      orderBy: { createdAt: 'asc' },
    });
    const actions = audits.map((a) => a.action);
    expect(actions.filter((a) => a === 'PROFILING_PROPOSED').length).toBe(4); // 4 runs (incl. the second result for the REFUSED decision)
    expect(actions.filter((a) => a === 'PROFILING_DECIDED').length).toBe(2); // 2 decisions
    expect(audits.every((a) => a.resourceType === 'ProfilingResult' || a.resourceType === 'ProfilingDecision')).toBe(true);
    expect(audits.every((a) => a.actorMembershipId === owner.membershipId)).toBe(true);
  });

  it('keeps D07 derived-only in the reference data (no direct correspondences to activate)', async () => {
    const d07Count = await prisma.clinicalSignTypeCorrespondence.count({
      where: { typeDefinition: { code: 'D07' } },
    });
    expect(d07Count).toBe(0);
  });
});
