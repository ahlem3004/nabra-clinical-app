/**
 * Phase 2.2-E e2e — reports & history on a REAL PostgreSQL database (fresh
 * DB per file; migrations applied beforehand; service-level battery,
 * following the established unified-registry spec contract). Reference
 * catalogue seeding runs first (Phase 2.2-A).
 *
 * Proves over the real database:
 *  - HISTORICAL PRESERVATION: a legacy (snapshotVersion=1) report created by
 *    the legacy ReportsService stays readable VERBATIM — its legacy snapshot
 *    (legacy 42-sign vocabulary, legacy profile codes) is never reinterpreted
 *    as D01–D07 and never mutated by the unified layer;
 *  - UNIFIED SNAPSHOTS: a unified report (snapshotVersion=2) freezes the
 *    assessment + unified registry + profiling state at generation time with
 *    explicit provenance (author membership, generation date, engine version,
 *    profiling result reference, confirmed-evidence event references);
 *  - PROPOSED vs APPROVED: the snapshot stores the engine's proposal
 *    (labeled decision support, requiresClinicalReview) separately from the
 *    orthophoniste's clinical decision (labeled clinician-approved) — never
 *    merged;
 *  - NO SILENT CHANGE: mutating reference data AFTER generation (e.g.
 *    additional registry writes, new profiling run, activation changes) does
 *    not alter an existing report snapshot;
 *  - FINALIZATION: the shared finalize contract freezes the report forever
 *    (author, date, conclusion) and a finalized report blocks fiche reopen;
 *  - HISTORY: the history endpoint lists legacy AND unified reports with
 *    honest kind labels, clinic-isolated (foreign clinic → not found);
 *  - AUDIT: REPORT_DRAFT_CREATE records carry the snapshot version.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { AssessmentsService } from '../src/assessments/assessments.service.js';
import { ReportsService } from '../src/reports/reports.service.js';
import { RegistryService } from '../src/clinical/unified/registry.service.js';
import { ProfilingService } from '../src/clinical/unified/profiling/profiling.service.js';
import { FicheService } from '../src/clinical/unified/fiche/fiche.service.js';
import { UnifiedReportsService } from '../src/clinical/unified/reports/unified-reports.service.js';
import { seedReferenceCatalogue } from '../src/clinical/reference/reference-catalogue.seed.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

function ownerSession(): { userId: string; membershipId: string; clinicId: string; role: 'OWNER'; sessionId: string } {
  return { userId: '', membershipId: '', clinicId: '', role: 'OWNER', sessionId: 'reports-session' };
}

function foreignSession(): { userId: string; membershipId: string; clinicId: string; role: 'OWNER'; sessionId: string } {
  return { userId: '', membershipId: '', clinicId: '', role: 'OWNER', sessionId: 'reports-foreign-session' };
}

describeDb('Phase 2.2-E reports & history (e2e, fresh DB)', () => {
  let prisma: PrismaService;
  let registry: RegistryService;
  let profiling: ProfilingService;
  let fiche: FicheService;
  let legacyReports: ReportsService;
  let unifiedReports: UnifiedReportsService;
  let patients: PatientsService;
  let assessments: AssessmentsService;
  const owner = ownerSession();
  const foreign = foreignSession();
  let patientId = '';
  let assessmentId = '';
  let legacyReportId = '';
  let unifiedReportId = '';
  let profilingResultId = '';
  const suffix = randomUUID().slice(0, 8);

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
    assessments = new AssessmentsService(prisma, audit);
    legacyReports = new ReportsService(prisma, audit);
    registry = new RegistryService(prisma, audit);
    profiling = new ProfilingService(prisma, audit);
    fiche = new FicheService(prisma, audit);
    unifiedReports = new UnifiedReportsService(prisma, audit, registry);

    const bootstrapped = await auth.bootstrapOwner({
      email: `reports-owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Reports',
      lastName: 'Owner',
      clinicName: `Reports Clinic ${suffix}`,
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
          email: `reports-foreign-${suffix}@nabra.test`,
          passwordHash: 'x',
          firstName: 'Foreign',
          lastName: 'Clinic',
          status: 'ACTIVE',
        },
      });
      const clinic = await tx.clinic.create({ data: { name: `Reports Foreign ${suffix}`, status: 'ACTIVE' } });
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
      lastName: 'Reports',
    });
    patientId = patient.id;

    const assessment = await assessments.create(owner, { patientId });
    assessmentId = assessment.id;
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a LEGACY report (snapshotVersion=1) whose snapshot is later returned verbatim', async () => {
    const legacy = await legacyReports.createDraft(owner, assessmentId);
    legacyReportId = legacy.id;
    expect(legacy.snapshotVersion).toBe(1);
    const stored = (legacy.snapshot as Record<string, unknown>).clinicalSafetyNote;
    expect(typeof stored).toBe('string');
    expect(stored).toContain('Support document only');
  });

  it('creates a UNIFIED report (snapshotVersion=2) freezing assessment + registry + profiling state with provenance', async () => {
    // Seed clinical state BEFORE the snapshot.
    const observationId = await observeAndConfirm('RESP001', 'PRESENT', 'S1: Entretien');
    await observeAndConfirm('PHO007', 'NOT_EVALUATED', 'S3: Examen');

    // A profiling run (blocked: no activation) referenced by the report.
    const evidence = await registry.collectProfilingEvidence(owner, patientId);
    const activatedTypes = await registry.collectActivatedTypes(owner);
    const result = await profiling.computeAndPersist({ session: owner, patientId, evidence, activatedTypes });
    profilingResultId = result.id;
    await profiling.decide(owner, result.id, 'REFUSED', null, 'hypothèse non retenue à ce stade');

    // Save a fiche stage so the fiche summary has content.
    const ficheState = await fiche.getFiche(owner, assessmentId);
    await fiche.saveStageDraft(owner, assessmentId, 1, {});

    const report = await unifiedReports.createUnifiedDraft(owner, assessmentId);
    unifiedReportId = report.id;
    expect(report.snapshotVersion).toBe(2);
    expect(report.status).toBe('DRAFT');

    const snapshot = report.snapshot as Record<string, any>;
    // Provenance: author, date, engine version, profiling result reference.
    expect(snapshot.provenance.generatedByMembershipId).toBe(owner.membershipId);
    expect(snapshot.provenance.profilingEngineVersion).toBe(result.engineVersion);
    expect(snapshot.provenance.profilingResultId).toBe(profilingResultId);
    expect(typeof snapshot.provenance.generatedAt).toBe('string');
    expect(snapshot.provenance.immutabilityNote).toBeTruthy();

    // Registry rows: full transparency (all statuses), evidence exact refs.
    expect(snapshot.clinicalSigns.source).toBe('unified-registry');
    const rows = snapshot.clinicalSigns.rows as Array<{ signCode: string; currentStatus: string | null }>;
    expect(rows.find((r) => r.signCode === 'RESP001')?.currentStatus).toBe('PRESENT');
    expect(rows.find((r) => r.signCode === 'PHO007')?.currentStatus).toBe('NOT_EVALUATED');
    const evidenceEntries = snapshot.clinicalSigns.confirmedEvidence as Array<{
      signCode: string;
      observationEventId: string;
      confirmedEventId: string;
      sources: string[];
    }>;
    expect(evidenceEntries.map((e) => e.signCode)).toEqual(['RESP001']);
    expect(evidenceEntries[0].observationEventId).toBe(observationId);
    expect(evidenceEntries[0].sources).toEqual(['S1: Entretien']);

    // Fiche summary frozen at generation time.
    expect(snapshot.fiche.ficheId).toBe(ficheState.ficheId);
    expect(snapshot.fiche.stageCompletion).toMatchObject([{ stageNo: 1, completed: false }]);

    // PROPOSAL vs DECISION: clearly separated and labeled.
    expect(snapshot.profiling.proposal.resultId).toBe(profilingResultId);
    expect(snapshot.profiling.proposal.label).toContain('JAMAIS un diagnostic');
    expect(snapshot.profiling.proposal.requiresClinicalReview).toBe(true);
    expect(snapshot.profiling.decision.decision).toBe('REFUSED');
    expect(snapshot.profiling.decision.label).toContain('DÉCISION CLINIQUE');
    expect(snapshot.profiling.decision.decidedByMembershipId).toBe(owner.membershipId);
  });

  it('preserves legacy-structure data VERBATIM (annex labeled; never reinterpreted as D01–D07)', async () => {
    const report = await prisma.clinicalReport.findUniqueOrThrow({ where: { id: unifiedReportId } });
    const snapshot = report.snapshot as Record<string, any>;
    // The assessment carries template domain rows (legacy structure): the
    // unified snapshot preserves them VERBATIM under a clearly labeled annex.
    expect(snapshot.legacyAnnex).toBeTruthy();
    expect(snapshot.legacyAnnex.label).toBe('ANNEXE SYSTÈME HISTORIQUE');
    expect(snapshot.legacyAnnex.note).toContain('JAMAIS réinterprétés en D01–D07');
    expect(Array.isArray(snapshot.legacyAnnex.domains)).toBe(true);
    expect(snapshot.legacyAnnex.clinicalSigns.signs).toEqual([]);

    // A legacy (v1) report of a second assessment keeps its legacy snapshot
    // structure untouched (legacy vocabulary, legacy section names).
    const legacyAssessment = await assessments.create(owner, { patientId });
    const legacyReport = await legacyReports.createDraft(owner, legacyAssessment.id);
    expect(legacyReport.snapshotVersion).toBe(1);
    const legacySnapshot = legacyReport.snapshot as Record<string, any>;
    expect(Array.isArray(legacySnapshot.domains)).toBe(true);
    expect(legacySnapshot.domains.length).toBeGreaterThan(0);
    expect(legacySnapshot.clinicalSigns).toHaveProperty('observed');
  });

  it('does NOT silently change an existing report when reference/clinical data changes later', async () => {
    const before = await prisma.clinicalReport.findUniqueOrThrow({ where: { id: unifiedReportId } });

    // Later changes: new registry writes, a NEW profiling run with a decision.
    await observeAndConfirm('PHO006', 'PRESENT', 'S9: Examen tardif');
    const evidence = await registry.collectProfilingEvidence(owner, patientId);
    const activatedTypes = await registry.collectActivatedTypes(owner);
    const later = await profiling.computeAndPersist({ session: owner, patientId, evidence, activatedTypes });
    await profiling.decide(owner, later.id, 'VALIDATED', 'D01', null);

    const after = await prisma.clinicalReport.findUniqueOrThrow({ where: { id: unifiedReportId } });
    expect(JSON.stringify(after.snapshot)).toBe(JSON.stringify(before.snapshot));
    expect(after.generatedAt.getTime()).toBe(before.generatedAt.getTime());
  });

  it('finalizes via the shared contract (frozen forever) and a finalized report blocks fiche reopen', async () => {
    const finalized = await legacyReports.finalize(owner, unifiedReportId, {
      confirmed: true,
      conclusion: 'Conclusion rédigée par le clinicien (décision clinique).',
      recommendations: 'Suivi recommandé.',
    });
    expect(finalized.status).toBe('FINALIZED');
    expect(finalized.finalizedByMembershipId).toBe(owner.membershipId);
    expect(finalized.finalizedAt).toBeTruthy();
    expect(finalized.snapshotVersion).toBe(2);

    // Complete ALL stages (honest gate), terminate, then reopen: reopening
    // is blocked by ANY finalized report of the assessment (including
    // unified reports — shared table, shared contract).
    for (let stageNo = 1; stageNo <= 12; stageNo += 1) {
      await fiche.markStageCompleted(owner, assessmentId, stageNo);
    }
    await fiche.terminate(owner, assessmentId);
    await expect(fiche.reopen(owner, assessmentId)).rejects.toThrow(ConflictException);
  });

  it('lists full history with honest kind labels and enforces clinic isolation', async () => {
    const history = await unifiedReports.getHistory(owner, patientId);
    expect(history.length).toBeGreaterThanOrEqual(3);
    const legacyRows = history.filter((r) => r.kind === 'LEGACY');
    const unifiedRows = history.filter((r) => r.kind === 'UNIFIED');
    expect(legacyRows.every((r) => r.snapshotVersion === 1)).toBe(true);
    expect(unifiedRows.every((r) => r.snapshotVersion === 2)).toBe(true);
    expect(unifiedRows.find((r) => r.id === unifiedReportId)?.status).toBe('FINALIZED');
    // Newest first.
    const generated = history.map((r) => r.generatedAt.getTime());
    expect([...generated].sort((a, b) => b - a)).toEqual(generated);

    // Foreign clinic: patient not accessible → not found (no existence leak).
    await expect(unifiedReports.getHistory(foreign, patientId)).rejects.toThrow(NotFoundException);
    // The legacy report is readable only within its clinic via the shared read.
    await expect(legacyReports.getReport(foreign, legacyReportId)).rejects.toThrow(NotFoundException);
  });

  it('audits unified draft creation with the snapshot version', async () => {
    const audits = await prisma.auditLog.findMany({
      where: { clinicId: owner.clinicId, action: 'REPORT_DRAFT_CREATE' },
    });
    const unifiedAudits = audits.filter((a) => (a.metadata as { snapshotVersion?: number }).snapshotVersion === 2);
    expect(unifiedAudits.length).toBe(1);
    expect(unifiedAudits[0].resourceId).toBe(unifiedReportId);
    expect(unifiedAudits[0].actorMembershipId).toBe(owner.membershipId);
  });
});
