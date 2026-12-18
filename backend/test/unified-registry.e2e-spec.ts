/**
 * Phase 2.2-B e2e — patient clinical-sign registry on a REAL PostgreSQL
 * database (fresh DB per file; migrations applied beforehand; service-level
 * battery, following the established dysarthria-classification spec
 * contract). Reference catalogue seeding runs first (Phase 2.2-A).
 *
 * Proves over the real database:
 *  - observe → confirm → re-observe (equal status!) → VALIDATION_CLEARED
 *    auto-written; NO confirmation inheritance from equal status values;
 *  - confirmations cover EXACTLY one observation; stale confirmations are
 *    rejected (409); duplicate confirmations are stored as distinct events
 *    (D-17 pending), newest effective;
 *  - corrections supersede the CURRENT observation only (409 otherwise) and
 *    carry explicit supersedesEventId linkage;
 *  - rebuild through the pure reducer equals the transactional projection
 *    (T5 equivalence) and repairs injected drift;
 *  - clinic isolation (foreign clinic → 404) and audit entries inside the
 *    same transaction;
 *  - sources are frozen per event (never merged into past events).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { RegistryService } from '../src/clinical/unified/registry.service.js';
import { seedReferenceCatalogue } from '../src/clinical/reference/reference-catalogue.seed.js';
import { deriveRegistryState, type RegistryEventLike } from '../src/clinical/unified/registry-reducer.js';
import { ConflictException, NotFoundException } from '@nestjs/common';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

function ownerSession(): { userId: string; membershipId: string; clinicId: string; role: 'OWNER'; sessionId: string } {
  return { userId: '', membershipId: '', clinicId: '', role: 'OWNER', sessionId: 'registry-session' };
}

function foreignSession(): { userId: string; membershipId: string; clinicId: string; role: 'OWNER'; sessionId: string } {
  return { userId: '', membershipId: '', clinicId: '', role: 'OWNER', sessionId: 'foreign-session' };
}

describeDb('Phase 2.2-B unified registry (e2e, fresh DB)', () => {
  let prisma: PrismaService;
  let registry: RegistryService;
  let patients: PatientsService;
  const owner = ownerSession();
  const foreign = foreignSession();
  let patientId = '';
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const audit = new AuditService(prisma);
    const auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    registry = new RegistryService(prisma, audit);

    const bootstrapped = await auth.bootstrapOwner({
      email: `registry-owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Registry',
      lastName: 'Owner',
      clinicName: `Registry Clinic ${suffix}`,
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
          email: `foreign-${suffix}@nabra.test`,
          passwordHash: 'x',
          firstName: 'Foreign',
          lastName: 'Clinic',
          status: 'ACTIVE',
        },
      });
      const clinic = await tx.clinic.create({ data: { name: `Foreign ${suffix}`, status: 'ACTIVE' } });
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
      lastName: 'Patient',
    });
    patientId = patient.id;
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('observes a sign (PRESENT) and maintains the projection', async () => {
    const event = await registry.observe(owner, patientId, {
      signCode: 'RESP001',
      status: 'PRESENT',
      sourcesObservation: ['S1: Entretien'],
      originType: 'DIRECT_ENTRY',
    });
    expect(event.eventSeq).toBe(1);
    expect(event.observedStatus).toBe('PRESENT');

    const view = await registry.getRegistry(owner, patientId);
    const row = view.signs.find((s) => s.signCode === 'RESP001');
    expect(row?.currentStatus).toBe('PRESENT');
    expect(row?.lastEventSeq).toBe(1);
    expect(row?.lastConfirmedEventId).toBeNull();
  });

  it('confirms the current observation and stores the exact coverage', async () => {
    const timeline = await registry.getTimeline(owner, patientId, 'RESP001');
    const observation = timeline.events[0];
    const confirmed = await registry.confirm(owner, patientId, observation.id);
    expect(confirmed.eventType).toBe('CONFIRMED');
    expect(confirmed.confirmsEventId).toBe(observation.id);

    const after = await registry.getTimeline(owner, patientId, 'RESP001');
    expect(after.effectiveConfirmationEventId).toBe(confirmed.id);
    const view = await registry.getRegistry(owner, patientId);
    const row = view.signs.find((s) => s.signCode === 'RESP001');
    expect(row?.lastConfirmedEventId).toBe(confirmed.id);
    expect(row?.currentStatus).toBe('PRESENT');
  });

  it('rejects a confirmation of a non-current observation (409)', async () => {
    const timeline = await registry.getTimeline(owner, patientId, 'RESP001');
    const supersededObservation = timeline.events[0]; // E1 — superseded by nothing yet but NOT current? it IS current until re-observed
    // Confirm again the same current observation — allowed (D-17 pending): newest becomes effective.
    const second = await registry.confirm(owner, patientId, supersededObservation.id);
    expect(second.eventSeq).toBe(3);

    // Now re-observe (same status!) and try to confirm the OLD event again → 409.
    await registry.observe(owner, patientId, {
      signCode: 'RESP001',
      status: 'PRESENT',
      sourcesObservation: ['S2: Nouvelle observation'],
      originType: 'DIRECT_ENTRY',
    });
    await expect(registry.confirm(owner, patientId, supersededObservation.id)).rejects.toThrowError(
      ConflictException,
    );
  });

  it('a newer observation with the SAME status clears the prior confirmation (no inheritance)', async () => {
    // State before this test: E1 obs, E2 conf, E3 conf, E4 obs(S2), and one auto-clearing (E5) written with E4.
    const timeline = await registry.getTimeline(owner, patientId, 'RESP001');
    const clearing = timeline.events.find((e) => e.eventType === 'VALIDATION_CLEARED');
    expect(clearing).toBeDefined();
    expect(clearing?.reasonEventId).toBe(timeline.events.find((e) => e.eventSeq === 4)?.id);

    const view = await registry.getRegistry(owner, patientId);
    const row = view.signs.find((s) => s.signCode === 'RESP001');
    expect(row?.currentStatus).toBe('PRESENT'); // equal status — but…
    expect(row?.lastConfirmedEventId).toBeNull(); // …confirmation cleared: no inheritance

    // Sources are frozen per event: E1 keeps only S1, E4 keeps only S2.
    const e1 = timeline.events.find((e) => e.eventSeq === 1);
    const e4 = timeline.events.find((e) => e.eventSeq === 4);
    expect(e1?.sourcesObservation).toEqual(['S1: Entretien']);
    expect(e4?.sourcesObservation).toEqual(['S2: Nouvelle observation']);
  });

  it('corrects the current observation with explicit supersession linkage', async () => {
    const timeline = await registry.getTimeline(owner, patientId, 'RESP001');
    const current = timeline.events.find((e) => e.eventSeq === 4)!;
    const corrected = await registry.correct(owner, patientId, {
      signCode: 'RESP001',
      status: 'PRESENT',
      sourcesObservation: ['S1: Entretien', 'S2: Nouvelle observation'],
      originType: 'DIRECT_ENTRY',
      supersedesEventId: current.id,
    });
    expect(corrected.eventType).toBe('STATUS_CORRECTION');
    expect(corrected.supersedesEventId).toBe(current.id);

    // Correcting a superseded observation → 409 (new documentation instead).
    await expect(
      registry.correct(owner, patientId, {
        signCode: 'RESP001',
        status: 'PRESENT',
        originType: 'DIRECT_ENTRY',
        supersedesEventId: current.id,
      }),
    ).rejects.toThrowError(ConflictException);
    // Unknown superseded id → 404.
    await expect(
      registry.correct(owner, patientId, {
        signCode: 'RESP001',
        status: 'PRESENT',
        originType: 'DIRECT_ENTRY',
        supersedesEventId: '00000000-0000-0000-0000-000000000000',
      }),
    ).rejects.toThrowError(NotFoundException);
  });

  it('rebuild equals the transactional projection and repairs injected drift', async () => {
    const projectionBefore = await prisma.patientClinicalSign.findFirstOrThrow({
      where: { clinicId: owner.clinicId, patientId, signDefinition: { code: 'RESP001' } },
    });
    const events = await prisma.patientClinicalSignObservation.findMany({
      where: { clinicId: owner.clinicId, patientId, signDefinition: { code: 'RESP001' } },
      orderBy: { eventSeq: 'asc' },
    });
    const derived = deriveRegistryState(
      events.map((e) => e as unknown as RegistryEventLike),
    );
    // T5 equivalence: the maintained projection equals the reducer's replay.
    expect(projectionBefore.currentStatus).toBe(derived.currentStatus);
    expect(projectionBefore.lastEventSeq).toBe(derived.lastEventSeq);
    expect(projectionBefore.lastStatusEventSeq).toBe(derived.lastStatusEventSeq);
    expect(projectionBefore.lastConfirmedEventId).toBe(derived.lastConfirmedEventId);

    // No drift → rebuild is a no-op.
    const healthy = await registry.rebuildProjection(owner, patientId, 'RESP001');
    expect(healthy.repaired).toBe(false);

    // Inject drift → rebuild repairs it from the log.
    await prisma.patientClinicalSign.update({
      where: { id: projectionBefore.id },
      data: { currentStatus: 'UNKNOWN', lastConfirmedEventId: null, lastEventSeq: 1 },
    });
    const repaired = await registry.rebuildProjection(owner, patientId, 'RESP001');
    expect(repaired.repaired).toBe(true);
    const after = await prisma.patientClinicalSign.findUniqueOrThrow({
      where: { id: projectionBefore.id },
    });
    expect(after.currentStatus).toBe(derived.currentStatus);
    expect(after.lastEventSeq).toBe(derived.lastEventSeq);
    expect(after.lastConfirmedEventId).toBe(derived.lastConfirmedEventId);
  });

  it('enforces clinic isolation and unknown-sign handling', async () => {
    await expect(
      registry.getRegistry(foreign, patientId),
    ).rejects.toThrowError(NotFoundException);
    await expect(
      registry.observe(foreign, patientId, {
        signCode: 'RESP001',
        status: 'PRESENT',
        originType: 'DIRECT_ENTRY',
      }),
    ).rejects.toThrowError(NotFoundException);
    await expect(
      registry.observe(owner, patientId, {
        signCode: 'ZZZ999',
        status: 'PRESENT',
        originType: 'DIRECT_ENTRY',
      }),
    ).rejects.toThrowError(NotFoundException);
  });

  it('writes audit entries transactionally for registry acts', async () => {
    const audits = await prisma.auditLog.findMany({
      where: { clinicId: owner.clinicId, resourceType: 'PatientClinicalSignObservation' },
    });
    const actions = audits.map((a) => a.action);
    expect(actions).toContain('REGISTRY_SIGN_OBSERVED');
    expect(actions).toContain('REGISTRY_SIGN_CONFIRMED');
    expect(actions).toContain('REGISTRY_SIGN_CORRECTED');
  });

  it('supports a second sign independently (per-sign sequences and confirmations)', async () => {
    await registry.observe(owner, patientId, {
      signCode: 'PHO001',
      status: 'ABSENT_AFTER_ASSESSMENT',
      originType: 'DIRECT_ENTRY',
    });
    const timeline = await registry.getTimeline(owner, patientId, 'PHO001');
    expect(timeline.events).toHaveLength(1);
    expect(timeline.events[0].eventSeq).toBe(1);
    expect(timeline.effectiveConfirmationEventId).toBeNull();
  });
});
