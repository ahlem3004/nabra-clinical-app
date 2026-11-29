/**
 * Phase 2 — Dysarthria classification lifecycle E2E on a REAL isolated
 * synthetic PostgreSQL (fresh DB per run, never a shared/production DB).
 *
 * Proves the whole decision-support loop:
 *   batch findings save (catalogue-scoped, non-catalogue rows preserved)
 *   → analyze (engine suggestion persisted as DRAFT + audited, DSP acoustic
 *     context collected from completed jobs, severity passthrough)
 *   → clinician decision (ENGINE_CONFIRMED / ALTERNATE paths, validation,
 *     confirmed-by recorded, audited)
 *   → lock (post-confirmation saves/analyses/decisions rejected; engine never
 *     overwrites the clinician decision)
 *   → clinic isolation (another clinic gets NotFound, never the data).
 *
 * Deterministic engine only — no AI/ML; suggestions carry the algorithm
 * version and the exact findings snapshot that produced them.
 *
 * Run:
 *   DATABASE_URL=postgresql://postgres@127.0.0.1:54331/<fresh_db> \
 *     npx vitest run --config ./vitest.config.e2e.ts test/dysarthria-classification.e2e-spec.ts
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuditService } from '../src/common/audit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PatientsService } from '../src/patients/patients.service.js';
import { AssessmentsService } from '../src/assessments/assessments.service.js';
import { FindingsService } from '../src/findings/findings.service.js';
import { ClinicalService } from '../src/clinical/clinical.service.js';
import {
  ClassificationService,
} from '../src/clinical/classification/classification.service.js';
import { ClassificationController } from '../src/clinical/classification/classification.controller.js';
import { SessionGuard } from '../src/common/guards/session.guard.js';
import { ClinicRoleGuard } from '../src/common/guards/clinic-role.guard.js';
import type { SessionPayload } from '../src/common/decorators/current-user.decorator.js';

const DATABASE_URL = process.env.DATABASE_URL;
const describeDb = DATABASE_URL ? describe : describe.skip;

describeDb('Phase 2 dysarthria classification lifecycle (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let audit: AuditService;
  let auth: AuthService;
  let patients: PatientsService;
  let assessments: AssessmentsService;
  let findings: FindingsService;
  let clinical: ClinicalService;
  let classification: ClassificationService;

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
    audit = new AuditService(prisma);
    auth = new AuthService(prisma);
    patients = new PatientsService(prisma, audit);
    assessments = new AssessmentsService(prisma, audit);
    findings = new FindingsService(prisma, audit);
    clinical = new ClinicalService(prisma, audit);
    classification = new ClassificationService(prisma, audit);

    const bootstrapped = await auth.bootstrapOwner({
      email: `owner-${suffix}@nabra.test`,
      password: 'correct-horse-battery-staple',
      firstName: 'Owner',
      lastName: 'Phase2',
      clinicName: `Nabra Phase2 ${suffix}`,
    });
    const membership = await prisma.clinicMembership.findFirst({
      where: { clinicId: bootstrapped.clinicId, role: 'OWNER' },
    });
    ownerSession.userId = bootstrapped.userId;
    ownerSession.clinicId = bootstrapped.clinicId;
    ownerSession.membershipId = membership!.id;

    // Second, fully isolated clinic for the isolation checks — direct tx
    // creation (one bootstrapOwner per fresh DB; battery convention).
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
      const clinic = await tx.clinic.create({
        data: { name: `Foreign ${suffix}`, status: 'ACTIVE' },
      });
      const foreignMembership = await tx.clinicMembership.create({
        data: { userId: user.id, clinicId: clinic.id, role: 'OWNER', status: 'ACTIVE' },
      });
      return { userId: user.id, clinicId: clinic.id, membershipId: foreignMembership.id };
    });
    otherClinicSession.userId = txCreated.userId;
    otherClinicSession.clinicId = txCreated.clinicId;
    otherClinicSession.membershipId = txCreated.membershipId;
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const patientIdOf = async (assessmentId: string): Promise<string> => {
    const row = await prisma.assessment.findFirstOrThrow({
      where: { id: assessmentId, clinicId: ownerSession.clinicId },
      select: { patientId: true },
    });
    return row.patientId;
  };

  it('guard wiring: controller is protected by SessionGuard + ClinicRoleGuard', () => {
    // Service-level spec (like the rest of the battery); this asserts the
    // HTTP guard decorators exist and match the other clinical controllers
    // (Nest stores @UseGuards metadata under GUARDS_METADATA = '__guards__').
    const guards = Reflect.getMetadata('__guards__', ClassificationController) ?? [];
    expect(guards).toContain(SessionGuard);
    expect(guards).toContain(ClinicRoleGuard);
  });

  it('starts empty: state before any analysis has no suggestion and stays DRAFT', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'Phase2',
      lastName: 'Empty',
      sex: 'FEMALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });
    const state = await classification.getState(ownerSession, assessment.id);
    expect(state.exists).toBe(false);
    expect(state.engineSuggestion).toBeNull();
    expect(state.clinicianDecision).toBeNull();
    expect(state.decisionStatus).toBe('DRAFT');
  });

  it('rejects unknown sign codes instead of silently storing them', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'Phase2',
      lastName: 'Reject',
      sex: 'MALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });
    await expect(
      classification.saveFindings(ownerSession, assessment.id, {
        signs: [
          { domainCode: 'phonation', signCode: 'made-up-sign', status: 'OBSERVED' },
        ],
      }),
    ).rejects.toThrow(/Unknown sign/);
  });

  it('full lifecycle: findings → analyze (DRAFT + audited) → ENGINE_CONFIRMED (locked + audited)', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'Phase2',
      lastName: 'Lifecycle',
      sex: 'MALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });

    // A sign recorded OUTSIDE the classification catalogue must survive.
    await findings.createSign(ownerSession, assessment.id, {
      domainCode: 'oral-motor',
      signCode: 'weak palate lift',
      status: 'OBSERVED',
    });

    // First batch save: full ataxic cluster (4 core across 2 domains) + the
    // spastic contra explicitly assessed as absent.
    await classification.saveFindings(ownerSession, assessment.id, {
      signs: [
        { domainCode: 'articulation', signCode: 'art-distorted-vowels', status: 'OBSERVED', notes: ' vowels distorted on AMR' },
        { domainCode: 'articulation', signCode: 'art-irregular-breakdowns', status: 'OBSERVED' },
        { domainCode: 'prosody', signCode: 'pros-equal-stress-excess', status: 'OBSERVED' },
        { domainCode: 'prosody', signCode: 'pros-irregular-rate', status: 'OBSERVED' },
        { domainCode: 'phonation', signCode: 'phon-loudness-varability-excess', status: 'OBSERVED' },
        { domainCode: 'phonation', signCode: 'phon-strained-strangled', status: 'ABSENT_AFTER_ASSESSMENT' },
      ],
    });

    // Second batch save drops pros-irregular-rate → that catalogue row is
    // removed, the non-catalogue row survives, the edited sign is updated.
    await classification.saveFindings(ownerSession, assessment.id, {
      signs: [
        { domainCode: 'articulation', signCode: 'art-distorted-vowels', status: 'OBSERVED', notes: 'vowels distorted on AMR + reading' },
        { domainCode: 'articulation', signCode: 'art-irregular-breakdowns', status: 'OBSERVED' },
        { domainCode: 'prosody', signCode: 'pros-equal-stress-excess', status: 'OBSERVED' },
        { domainCode: 'phonation', signCode: 'phon-loudness-varability-excess', status: 'OBSERVED' },
        { domainCode: 'phonation', signCode: 'phon-strained-strangled', status: 'ABSENT_AFTER_ASSESSMENT' },
      ],
    });
    const signsAfter = await findings.listSigns(ownerSession, assessment.id);
    const byCode = new Map(signsAfter.map((s) => [s.signCode, s]));
    expect(byCode.size).toBe(6);
    expect(byCode.has('weak palate lift')).toBe(true); // non-catalogue preserved
    expect(byCode.has('pros-irregular-rate')).toBe(false); // cleared row removed
    expect(byCode.get('art-distorted-vowels')!.notes).toBe('vowels distorted on AMR + reading');

    // Severity recorded via the existing protocol endpoint → passthrough.
    await clinical.saveSeverity(ownerSession, assessment.id, {
      scaleCode: 'moderate',
    });

    // Synthetic completed DSP job chain (consent → recording → job → result
    // → measurements), so analyze() must surface acoustic context.
    const pid = await patientIdOf(assessment.id);
    const consent = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "Consent" ("id", "clinicId", "patientId", "recordedByMembershipId",
                             "consentType", "status", "grantedAt")
      VALUES (gen_random_uuid(), ${ownerSession.clinicId}, ${pid},
              ${ownerSession.membershipId}, 'AUDIO_RECORDING'::"ConsentType",
              'GRANTED'::"ConsentStatus", now())
      RETURNING "id"`;
    const recording = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "AudioRecording" ("id", "clinicId", "assessmentId", "consentId",
                                    "storageKey", "mimeType", "fileSizeBytes",
                                    "status", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${ownerSession.clinicId}, ${assessment.id},
              ${consent[0].id}, ${`test/${suffix}/rec.m4a`}, 'audio/mp4', 1024,
              'READY'::"AudioStatus", now(), now())
      RETURNING "id"`;
    const job = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "DspJob" ("id", "clinicId", "audioRecordingId", "status",
                            "requestedAt", "startedAt", "completedAt", "createdAt")
      VALUES (gen_random_uuid(), ${ownerSession.clinicId}, ${recording[0].id},
              'COMPLETED'::"DspJobStatus", now(), now(), now(), now())
      RETURNING "id"`;
    const result = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "DspResult" ("id", "dspJobId", "qualityStatus", "resultMetadata", "createdAt")
      VALUES (gen_random_uuid(), ${job[0].id}, 'QUALITY_OK'::"DspQualityStatus",
              '{}'::jsonb, now())
      RETURNING "id"`;
    await prisma.$executeRaw`
      INSERT INTO "DspMeasurement" ("id", "dspResultId", "metricCode", "value", "unit", "createdAt")
      VALUES
        (gen_random_uuid(), ${result[0].id}, 'f0_std', 25.4, 'Hz', now()),
        (gen_random_uuid(), ${result[0].id}, 'jitter_local', 2.9, '%', now()),
        (gen_random_uuid(), ${result[0].id}, 'amr_period_cv', 18.2, '%', now())`;

    // ---- ANALYZE ----
    const afterAnalyze = await classification.analyze(ownerSession, assessment.id);
    expect(afterAnalyze.exists).toBe(true);
    expect(afterAnalyze.decisionStatus).toBe('DRAFT');
    expect(afterAnalyze.engineAlgorithmVersion).toMatch(/^nabra-classification-/);

    const suggestion = afterAnalyze.engineSuggestion as {
      primary: { kind: string; type?: string };
      headline: { en: string };
      severity: { recorded: string | null };
      acousticObservations: { code: string }[];
      requiresClinicalReview: boolean;
      candidates: { type: string; qualifies: boolean }[];
    };
    expect(suggestion.primary).toEqual({ kind: 'SPECIFIC', type: 'ataxic' });
    expect(suggestion.headline.en).toBe('Ataxic');
    expect(suggestion.severity.recorded).toBe('moderate'); // passthrough
    expect(suggestion.acousticObservations.map((a) => a.code).sort()).toEqual([
      'amr_period_cv',
      'f0_std',
      'jitter_local',
    ]);
    expect(suggestion.requiresClinicalReview).toBe(true);

    // findings snapshot = exactly what the engine saw (catalogue signs only).
    const snap = afterAnalyze.findings as {
      severity: string | null;
      acousticObservations: unknown[];
      signs: { signCode: string }[];
    };
    expect(snap.severity).toBe('moderate');
    expect(snap.acousticObservations).toHaveLength(3);
    expect(snap.signs.map((s) => s.signCode)).toContain('art-distorted-vowels');
    // Snapshot holds ALL recorded signs (6 = 5 catalogue + 1 non-catalogue);
    // the ENGINE ignores non-catalogue codes, which the ataxic result proves.
    expect(snap.signs).toHaveLength(6);

    // Audited (resourceId is the classification row id).
    const analyzeAuditRow = await prisma.auditLog.findFirst({
      where: { clinicId: ownerSession.clinicId, action: 'CLASSIFICATION_ANALYZE' },
      orderBy: { createdAt: 'desc' },
    });
    expect(analyzeAuditRow).not.toBeNull();
    expect(analyzeAuditRow!.metadata).toMatchObject({
      algorithmVersion: expect.stringMatching(/^nabra-classification-/),
      outcome: 'SPECIFIC',
    });

    // Confirming BEFORE an analysis exists is rejected.
    const otherAssessment = await assessments.create(ownerSession, {
      patientId: pid,
    });
    await expect(
      classification.recordDecision(ownerSession, otherAssessment.id, {
        kind: 'ENGINE_CONFIRMED',
      }),
    ).rejects.toThrow(/No engine suggestion/);

    // ---- DECISION: confirm the engine ----
    const confirmed = await classification.recordDecision(ownerSession, assessment.id, {
      kind: 'ENGINE_CONFIRMED',
    });
    expect(confirmed.decisionStatus).toBe('CONFIRMED');
    expect(confirmed.confirmedByMembershipId).toBe(ownerSession.membershipId);
    expect(confirmed.confirmedAt).not.toBeNull();
    const decision = confirmed.clinicianDecision as {
      kind: string;
      engineOutcome: unknown;
    };
    expect(decision.kind).toBe('ENGINE_CONFIRMED');
    expect(decision.engineOutcome).toEqual({ kind: 'SPECIFIC', type: 'ataxic' });

    // Lock: findings + analyze + decision are all rejected once confirmed…
    await expect(
      classification.saveFindings(ownerSession, assessment.id, { signs: [] }),
    ).rejects.toThrow(/confirmed and locked/);
    await expect(classification.analyze(ownerSession, assessment.id)).rejects.toThrow(
      /confirmed and locked/,
    );
    await expect(
      classification.recordDecision(ownerSession, assessment.id, {
        kind: 'UNDETERMINED',
        justification: 'changed my mind',
      }),
    ).rejects.toThrow(/already confirmed/);

    // …and the stored suggestion + decision are untouched by the attempts.
    const frozen = await classification.getState(ownerSession, assessment.id);
    expect((frozen.engineSuggestion as { primary: unknown }).primary).toEqual({
      kind: 'SPECIFIC',
      type: 'ataxic',
    });
    expect((frozen.clinicianDecision as { kind: unknown }).kind).toBe('ENGINE_CONFIRMED');

    // Decision audited with the acting membership.
    const decisionAudit = await prisma.auditLog.findFirst({
      where: {
        clinicId: ownerSession.clinicId,
        action: 'CLASSIFICATION_DECISION_RECORD',
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(decisionAudit).not.toBeNull();
    expect(decisionAudit!.actorMembershipId).toBe(ownerSession.membershipId);
  });

  it('UNDETERMINED flow: thin findings → engine asks for more assessment; alternate decisions validated', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'Phase2',
      lastName: 'Undetermined',
      sex: 'FEMALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });

    await classification.saveFindings(ownerSession, assessment.id, {
      signs: [
        { domainCode: 'phonation', signCode: 'phon-breathy-voice', status: 'OBSERVED' },
        { domainCode: 'phonation', signCode: 'phon-harsh-voice', status: 'NOT_EVALUATED' },
      ],
    });

    const state = await classification.analyze(ownerSession, assessment.id);
    const suggestion = state.engineSuggestion as {
      primary: { kind: string };
      missingInformation: { labels: { en: string } }[];
      candidates: { type: string; qualifies: boolean }[];
    };
    expect(suggestion.primary).toEqual({ kind: 'UNDETERMINED' });
    expect(suggestion.missingInformation.length).toBeGreaterThan(0);
    expect(suggestion.candidates.every((c) => !c.qualifies)).toBe(true);

    // ALTERNATE requires known types + written justification.
    await expect(
      classification.recordDecision(ownerSession, assessment.id, {
        kind: 'ALTERNATE',
        subtypes: ['not-a-type'],
        justification: 'because',
      }),
    ).rejects.toThrow(/Unknown dysarthria type/);
    await expect(
      classification.recordDecision(ownerSession, assessment.id, {
        kind: 'ALTERNATE',
        subtypes: ['flaccid'],
      }),
    ).rejects.toThrow(/justification is required/);
    await expect(
      classification.recordDecision(ownerSession, assessment.id, {
        kind: 'REJECTED',
      }),
    ).rejects.toThrow(/justification is required/);

    // A valid ALTERNATE override records the clinician's type (final word).
    const decided = await classification.recordDecision(ownerSession, assessment.id, {
      kind: 'ALTERNATE',
      subtypes: ['flaccid'],
      justification: 'Flaccid cluster confirmed after laryngoscopy; breathy voice persistent.',
    });
    expect(decided.decisionStatus).toBe('CONFIRMED');
    const decision = decided.clinicianDecision as {
      kind: string;
      subtypes?: string[];
      justification?: string;
    };
    expect(decision.kind).toBe('SPECIFIC');
    expect(decision.subtypes).toEqual(['flaccid']);
    expect(decision.justification).toContain('laryngoscopy');

    // The engine suggestion stays UNDETERMINED — decisions never rewrite it.
    expect((state.engineSuggestion as { primary: { kind: string } }).primary).toEqual({
      kind: 'UNDETERMINED',
    });
  });

  it('clinic isolation: another clinic gets NotFound on every classification route', async () => {
    const patient = await patients.create(ownerSession, {
      firstName: 'Phase2',
      lastName: 'Isolated',
      sex: 'MALE',
    });
    const assessment = await assessments.create(ownerSession, { patientId: patient.id });
    await classification.analyze(ownerSession, assessment.id);

    await expect(
      classification.getState(otherClinicSession, assessment.id),
    ).rejects.toThrow(/Assessment not found/);
    await expect(
      classification.analyze(otherClinicSession, assessment.id),
    ).rejects.toThrow(/Assessment not found/);
    await expect(
      classification.saveFindings(otherClinicSession, assessment.id, { signs: [] }),
    ).rejects.toThrow(/Assessment not found/);
    await expect(
      classification.recordDecision(otherClinicSession, assessment.id, {
        kind: 'UNDETERMINED',
        justification: 'nope',
      }),
    ).rejects.toThrow(/Assessment not found/);

    // And the OTHER clinic's own assessment gets its own separate state.
    const otherPatient = await patients.create(otherClinicSession, {
      firstName: 'Other',
      lastName: 'Clinic',
      sex: 'MALE',
    });
    const otherAssessment = await assessments.create(otherClinicSession, {
      patientId: otherPatient.id,
    });
    const otherState = await classification.getState(otherClinicSession, otherAssessment.id);
    expect(otherState.exists).toBe(false);
    const ownState = await classification.getState(ownerSession, assessment.id);
    expect(ownState.exists).toBe(true);
  });
});
