/**
 * V2 clinical profiling E2E (real PostgreSQL, fresh isolated DB) — proves the
 * dictionary seeding, the correspondence activation workflow, the patient
 * sign registry (dedup + multi-source preservation + orthophoniste
 * validation), the profiling engine pipeline (persisted proposal → human
 * decision, stored separately with history), clinic isolation and the
 * original 12-stage fiche persistence (draft save → resume → completion →
 * AMR/SMR context feeding the analysis). Service-level harness, same pattern
 * as clinical-workflows / findings-persistence e2e.
 *
 * Run:
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:54331/<fresh_db> \
 *     npx vitest run --config ./vitest.config.e2e.ts test/profiling.e2e-spec.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { ProfilingService } from '../src/profiling/profiling.service.js';
import { FicheService } from '../src/profiling/fiche.service.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('V2 clinical profiling (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let auth: AuthService;
  let patients: PatientsService;
  let profiling: ProfilingService;
  let fiche: FicheService;

  const ownerSession: SessionPayload = {
    userId: '',
    membershipId: '',
    clinicId: '',
    role: 'OWNER',
    sessionId: 'test-session',
  };
  const otherClinicSession: SessionPayload = {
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
    const audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    profiling = new ProfilingService(prisma, audit);
    fiche = new FicheService(prisma, audit);

    const bootstrapped = await auth.bootstrapOwner({
      email: `owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Owner',
      lastName: 'V2',
      clinicName: `Nabra V2 ${suffix}`,
    });
    const membership = await prisma.clinicMembership.findFirst({
      where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
    });
    ownerSession.userId = bootstrapped.userId;
    ownerSession.clinicId = bootstrapped.clinicId;
    ownerSession.membershipId = membership!.id;

    // A second, independent clinic (isolation checks). bootstrapOwner is
    // one-time per deployment (BootstrapState), so the foreign clinic is
    // created directly — the OWNER membership of the same user there.
    const otherClinic = await prisma.clinic.create({
      data: { name: `Nabra Other ${suffix}`, status: 'ACTIVE' },
    });
    const otherMembership = await prisma.clinicMembership.create({
      data: { clinicId: otherClinic.id, userId: bootstrapped.userId, role: 'OWNER', status: 'ACTIVE' },
    });
    otherClinicSession.userId = bootstrapped.userId;
    otherClinicSession.clinicId = otherClinic.id;
    otherClinicSession.membershipId = otherMembership.id;
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('seeds the unified dictionary exactly: 65 signs, 6 categories, 7 types, all pending validation', async () => {
    const dict = await profiling.getDictionary(ownerSession);
    expect(dict.signs).toHaveLength(65);
    expect(dict.types).toHaveLength(7);
    expect(dict.categories).toHaveLength(6);
    expect(dict.pendingValidation).toBe(65);
    expect(dict.pendingArLabels).toBe(65); // Arabic labels await the client source document
    const corr = await profiling.getCorrespondences(ownerSession);
    expect(corr.correspondences).toHaveLength(70);
    expect(corr.correspondences.filter((c) => c.typeId === 'D07')).toHaveLength(0);
    expect(corr.correspondences.every((c) => c.statutValidation === 'PENDING_VALIDATION')).toBe(true);
  });

  it('runs the full D01 workflow: activation → signs → confirmation → analysis → proposal → human decision', async () => {
    const patient = await patients.create(ownerSession, { firstName: 'Amine', lastName: 'V2', sex: 'MALE' });

    // 1. The responsible clinician ACTIVATES the documented D01 correspondences.
    const corr = await profiling.getCorrespondences(ownerSession);
    const d01Ids = corr.correspondences.filter((c) => c.typeId === 'D01').map((c) => c.id);
    expect(d01Ids).toHaveLength(17);
    for (const id of d01Ids) {
      await profiling.decideCorrespondence(ownerSession, id, { decision: 'VALIDATED' });
    }
    const afterActivation = await profiling.getCorrespondences(ownerSession);
    expect(afterActivation.correspondences.filter((c) => c.typeId === 'D01' && c.statutValidation === 'VALIDATED')).toHaveLength(17);

    // 2. Signs are recorded with their observation sources (dedup: ONE row per sign).
    for (const signId of ['REZ001', 'PHO001', 'RESP001', 'NEU001', 'NEU004']) {
      await profiling.upsertPatientSigne(ownerSession, patient.id, {
        signId,
        statutClinique: 'PRESENT',
        sourcesObservation: [`fiche:etape:${signId}`],
      });
    }
    // Same sign re-observed from a second stage → ONE row, BOTH sources.
    await profiling.upsertPatientSigne(ownerSession, patient.id, {
      signId: 'REZ001',
      statutClinique: 'PRESENT',
      sourcesObservation: ['fiche:etape-6:consonnes'],
    });
    const registry = await profiling.listPatientSignes(ownerSession, patient.id);
    expect(registry.filter((r) => r.signId === 'REZ001')).toHaveLength(1);
    const rezSources = registry.find((r) => r.signId === 'REZ001')!.sourcesObservation as string[];
    expect(rezSources).toHaveLength(2);

    // 3. Unvalidated PRESENT is NOT positive evidence → analysis is indeterminate.
    const before = await profiling.analyze(ownerSession, patient.id);
    expect(before.statutProfil).toBe('INDETERMINE');
    expect(before.suggestion.indeterminate).toBe(true);

    // 4. Orthophoniste confirmation (Valide_Par_Orthophoniste) → positive evidence.
    for (const signId of ['REZ001', 'PHO001', 'RESP001', 'NEU001', 'NEU004']) {
      await profiling.confirmPatientSigne(ownerSession, patient.id, signId);
    }
    const analysis = await profiling.analyze(ownerSession, patient.id);
    expect(analysis.statutProfil).toBe('PROPOSE');
    expect(analysis.suggestion.proposals).toHaveLength(1);
    expect(analysis.suggestion.proposals[0].typeId).toBe('D01');
    expect(analysis.suggestion.proposals[0].justification.fr).toContain('D01');

    // 5. The result is retrievable with its full explanation and history.
    const result = await profiling.getResult(ownerSession, analysis.resultId);
    expect(result.statutProfil).toBe('PROPOSE');
    expect(result.typePropose).toBe('D01');
    const justification = result.justification as { proposals: { typeId: string }[] };
    expect(justification.proposals[0].typeId).toBe('D01');
    expect(result.history.some((h) => h.action === 'ANALYSE')).toBe(true);
    expect(result.signHistory.filter((h) => h.action === 'CONFIRMATION')).toHaveLength(5);

    // 6. Human decision — stored SEPARATELY from the proposal, historized.
    const decided = await profiling.decideResult(ownerSession, analysis.resultId, {
      action: 'VALIDATE',
      typeFinal: 'D01',
      commentaire: 'Profil confirmé après revue clinique.',
    });
    expect(decided.statutProfil).toBe('VALIDE');
    expect(decided.typeFinal).toBe('D01');
    expect(decided.decidedAt).not.toBeNull();
    const afterDecision = await profiling.getResult(ownerSession, analysis.resultId);
    expect(afterDecision.history.some((h) => h.action === 'VALIDATION_PROFIL')).toBe(true);
    // The frozen proposal is untouched:
    expect((afterDecision.justification as { algorithmVersion: string }).algorithmVersion).toBe('nabra-profiling-1.0.0');
    // A second decision is refused — the clinician's word is final.
    await expect(
      profiling.decideResult(ownerSession, analysis.resultId, { action: 'REFUSE' }),
    ).rejects.toThrow();
  });

  it('T08/T11 in the database: insufficient data → indeterminate; à confirmer never becomes evidence', async () => {
    const patient = await patients.create(ownerSession, { firstName: 'Nadia', lastName: 'T08', sex: 'FEMALE' });
    const corr = await profiling.getCorrespondences(ownerSession);
    for (const c of corr.correspondences.filter((x) => x.typeId === 'D02')) {
      await profiling.decideCorrespondence(ownerSession, c.id, { decision: 'VALIDATED' });
    }
    const analysis = await profiling.analyze(ownerSession, patient.id);
    expect(analysis.statutProfil).toBe('INDETERMINE');
    expect(analysis.suggestion.indeterminateLabel).toBe(
      'Profil indéterminé – Données insuffisantes ou profil non clairement caractérisé.',
    );
    expect(analysis.suggestion.proposals).toHaveLength(0);

    // À confirmer: recorded, surfaced, never treated as PRESENT.
    await profiling.upsertPatientSigne(ownerSession, patient.id, {
      signId: 'PRO001',
      statutClinique: 'A_CONFIRMER',
      sourcesObservation: ['fiche:etape-8:debit'],
    });
    const after = await profiling.analyze(ownerSession, patient.id);
    expect(after.suggestion.proposals).toHaveLength(0);
    expect(after.suggestion.elementsAConfirmer.map((e) => e.signId)).toContain('PRO001');
    await expect(
      profiling.confirmPatientSigne(ownerSession, patient.id, 'PRO001'),
    ).rejects.toThrow(); // A_CONFIRMER is not confirmable without a status decision
  });

  it('enforces clinic isolation on the registry, the analysis and the results', async () => {
    const patient = await patients.create(ownerSession, { firstName: 'Isolation', lastName: 'Check', sex: 'MALE' });
    await expect(profiling.listPatientSignes(otherClinicSession, patient.id)).rejects.toThrow('Patient not found');
    await expect(profiling.analyze(otherClinicSession, patient.id)).rejects.toThrow('Patient not found');
    await expect(profiling.listResults(otherClinicSession, patient.id)).rejects.toThrow('Patient not found');
    await expect(fiche.create(otherClinicSession, { patientId: patient.id })).rejects.toThrow('Patient not found');
  });

  it('round-trips the original 12-stage fiche: save → resume → validate keys → complete → lock', async () => {
    const patient = await patients.create(ownerSession, { firstName: 'Fiche', lastName: 'RoundTrip', sex: 'FEMALE' });
    const created = await fiche.create(ownerSession, { patientId: patient.id });

    await fiche.saveStage(ownerSession, created.id, 1, {
      responses: { nom: 'Benali', prenom: 'Sara', age: 54 },
    });
    await fiche.saveStage(ownerSession, created.id, 2, {
      responses: {
        respiration_reguliere: 'present',
        respiration_irreguliere: 'non_evalue',
        q1_demarrage_nfs: 'oui',
        q1_demarrage_nfs_obs: 'démarre après une inspiration ample',
      },
      completed: true,
    });
    await fiche.saveStage(ownerSession, created.id, 9, {
      responses: { amr_pa: 'present', amr_vitesse: 'lente', amr_regularite: 'reguliere', amr_precision: 'imprecise', amr_amplitude: 'normale' },
    });

    // Resume: GET returns the saved stages verbatim.
    const resumed = await fiche.get(ownerSession, created.id);
    expect(resumed.stages).toHaveLength(3);
    expect(resumed.stages.find((s) => s.stageNo === 2)!.responses).toMatchObject({
      respiration_reguliere: 'present',
      q1_demarrage_nfs: 'oui',
    });
    expect(resumed.statut).toBe('BROUILLON');

    // Unknown item keys are rejected (structural validation to original ids).
    await expect(
      fiche.saveStage(ownerSession, created.id, 6, { responses: { unknown_item: 'x' } }),
    ).rejects.toThrow('Unknown item');

    // Content contract: the fiche exposes the 12 original stages in order.
    const content = fiche.getContent();
    expect(content.stages.map((s) => s.stageNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const pendingItems = content.stages.flatMap((s) => s.sections.flatMap((sec) => sec.items.filter((i) => i.pendingSource)));
    // PDF-only lists stay honestly pending — never invented:
    expect(pendingItems.length).toBeGreaterThanOrEqual(8);

    // Completion is explicit and locks the fiche (saving as clinical validation is never conflated).
    const completed = await fiche.complete(ownerSession, created.id);
    expect(completed.statut).toBe('TERMINEE');
    expect(completed.completedAt).not.toBeNull();
    await expect(
      fiche.saveStage(ownerSession, created.id, 3, { responses: { voix_faible: 'present' } }),
    ).rejects.toThrow('terminée');

    // The fiche's AMR/SMR parameters feed the profiling analysis as CONTEXT.
    await profiling.upsertPatientSigne(ownerSession, patient.id, { signId: 'PRO001', statutClinique: 'PRESENT' });
    await profiling.confirmPatientSigne(ownerSession, patient.id, 'PRO001');
    await profiling.upsertPatientSigne(ownerSession, patient.id, { signId: 'PHO003', statutClinique: 'PRESENT' });
    await profiling.confirmPatientSigne(ownerSession, patient.id, 'PHO003');
    const corr = await profiling.getCorrespondences(ownerSession);
    for (const c of corr.correspondences.filter((x) => x.typeId === 'D02')) {
      await profiling.decideCorrespondence(ownerSession, c.id, { decision: 'VALIDATED' });
    }
    const analysis = await profiling.analyze(ownerSession, patient.id, created.id);
    expect(analysis.suggestion.amrSmrContext?.amr?.vitesse).toBe('lente');
    expect(analysis.suggestion.amrSmrContext?.amr?.regularite).toBe('reguliere');
    // D02 qualifies (PRO001 + PHO003, two categories) — AMR context never gates it.
    expect(analysis.suggestion.proposals.map((p) => p.typeId)).toContain('D02');
  });
});
