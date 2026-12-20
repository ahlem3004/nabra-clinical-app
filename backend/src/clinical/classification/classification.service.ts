import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../../common/access.js';
import type { SessionPayload } from '../../common/decorators/current-user.decorator.js';
import {
  CLASSIFICATION_ALGORITHM_VERSION,
  evaluateUnifiedProfiling,
  type EngineFinding,
  type ClassificationSuggestion,
} from './classification-engine.js';
import { deriveSignsFromFicheResponses } from './fiche-to-signs.js';
import {
  ReopenClassificationDto,
  RecordDecisionDto,
  SaveFindingsDto,
} from './dto/classification.dto.js';

/**
 * Clinical reference vocabulary is loaded dynamically from PostgreSQL
 * (`SigneClinique` 65 signs, `TypeDysarthrie` D01–D07, `CorrespondanceSigneType`,
 * `RegleProfilage`) — zero hardcoded clinical catalogues in active execution.
 */

/**
 * Human-readable labels for the DSP metrics produced by nabra-dsp-1.0.0.
 * Pure passthrough: measurements are surfaced to the clinician as context —
 * the engine applies no acoustic thresholds (see classification-engine.ts).
 */
const ACOUSTIC_METRIC_LABELS: Record<string, string> = {
  f0_mean: 'F0 mean',
  f0_median: 'F0 median',
  f0_min: 'F0 minimum',
  f0_max: 'F0 maximum',
  f0_range: 'F0 range',
  f0_std: 'F0 standard deviation',
  f0_sdtone: 'F0 SD (sustained tone)',
  hnr_mean: 'HNR mean',
  cpp_mean: 'CPP mean',
  jitter_local: 'Jitter (local)',
  jitter_local_abs: 'Jitter (local, absolute)',
  shimmer_local: 'Shimmer (local)',
  intensity_mean: 'Intensity mean',
  intensity_min: 'Intensity minimum',
  intensity_max: 'Intensity maximum',
  voiced_fraction: 'Voiced fraction',
  voiced_duration: 'Voiced duration',
  total_duration: 'Total duration',
  pause_count: 'Pause count',
  pause_total: 'Total pause time',
  amr_rate: 'AMR rate',
  amr_mean_period: 'AMR mean period',
  amr_period_cv: 'AMR period variability (CV)',
  amr_rep_count: 'AMR repetitions',
};

/** Row shape returned by the raw SQL reads (snake_case → camelCase aliased). */
interface ClassificationRow {
  id: string;
  clinicId: string;
  assessmentId: string;
  findings: unknown;
  engineSuggestion: unknown;
  engineAlgorithmVersion: string | null;
  clinicianDecision: unknown;
  decisionStatus: 'DRAFT' | 'CONFIRMED';
  confirmedByMembershipId: string | null;
  confirmedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class ClassificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---- State ----

  async getState(session: SessionPayload, assessmentId: string) {
    const assessment = await this.assertAssessment(session, assessmentId, false);
    const rows = await this.prisma.$queryRaw<ClassificationRow[]>`
      SELECT "id", "clinicId", "assessmentId", "findings", "engineSuggestion",
             "engineAlgorithmVersion", "clinicianDecision", "decisionStatus",
             "confirmedByMembershipId", "confirmedAt", "createdAt", "updatedAt"
      FROM "DysarthriaClassification"
      WHERE "assessmentId" = ${assessment.id} AND "clinicId" = ${session.clinicId}
      LIMIT 1`;
    const row = rows[0];
    if (!row) {
      return {
        assessmentId: assessment.id,
        exists: false,
        findings: null,
        engineSuggestion: null,
        engineAlgorithmVersion: null,
        clinicianDecision: null,
        decisionStatus: 'DRAFT' as const,
        confirmedByMembershipId: null,
        confirmedAt: null,
        updatedAt: null,
        revisions: [],
      };
    }
    const [state, revisions] = await Promise.all([
      Promise.resolve(this.toState(row)),
      this.loadRevisions(session.clinicId, row.id),
    ]);
    if (row.decisionStatus === 'DRAFT' && row.updatedAt) {
      const [latestSign, latestQ] = await Promise.all([
        this.prisma.clinicalSign.findFirst({
          where: { clinicId: session.clinicId, assessmentId: assessment.id },
          orderBy: { updatedAt: 'desc' },
          select: { updatedAt: true },
        }),
        this.prisma.questionnaireResponse.findFirst({
          where: { clinicId: session.clinicId, assessmentId: assessment.id },
          orderBy: { answeredAt: 'desc' },
          select: { answeredAt: true },
        }),
      ]);
      const latestObsAt = Math.max(
        latestSign?.updatedAt?.getTime() ?? 0,
        latestQ?.answeredAt?.getTime() ?? 0,
      );
      return {
        ...state,
        isStale: latestObsAt > row.updatedAt.getTime() + 50,
        revisions,
      };
    }
    return { ...state, isStale: false, revisions };
  }

  // ---- Findings (batch sign sync from the stepper) ----

  /**
   * Batch-sync the assessment's ClinicalSign rows for CATALOGUE signs only.
   * Signs recorded outside the catalogue (general findings panel) are never
   * created, modified or deleted here. If a decision is already CONFIRMED the
   * assessment findings are locked — start a new assessment to change them.
   */
  async saveFindings(
    session: SessionPayload,
    assessmentId: string,
    dto: SaveFindingsDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    await this.assertNotConfirmed(assessment.id);

    // Validate against the unified 65-sign catalogue in PostgreSQL: unknown codes
    // and category mismatches are rejected rather than silently stored.
    const dbSigns = await this.prisma.signeClinique.findMany({
      where: { actif: true },
      select: { signId: true, categorie: true },
    });
    const signById = new Map(dbSigns.map((s) => [s.signId, s]));
    const unifiedSignIds = dbSigns.map((s) => s.signId);

    for (const entry of dto.signs) {
      const sign = signById.get(entry.signCode);
      if (!sign || sign.categorie !== entry.domainCode) {
        throw new BadRequestException(
          `Unknown sign "${entry.signCode}" for category "${entry.domainCode}"`,
        );
      }
    }

    const signCount = dto.signs.length;
    await this.prisma.$transaction(async (tx) => {
      // Upsert every submitted catalogue sign. ClinicalSign has no unique
      // constraint (by design — adding one could fail on legacy duplicate
      // rows), so identity is resolved with a SELECT-then-INSERT/UPDATE.
      for (const entry of dto.signs) {
        const existing = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "ClinicalSign"
          WHERE "assessmentId" = ${assessment.id} AND "clinicId" = ${session.clinicId}
            AND "signCode" = ${entry.signCode}
          LIMIT 1`;
        if (existing[0]) {
          await tx.$executeRaw`
            UPDATE "ClinicalSign"
            SET "status" = ${entry.status}::"SignStatus",
                "notes" = ${entry.notes ?? null},
                "updatedAt" = now()
            WHERE "id" = ${existing[0].id}`;
        } else {
          await tx.$executeRaw`
            INSERT INTO "ClinicalSign"
              ("id", "clinicId", "assessmentId", "domainCode", "signCode", "status", "notes", "updatedAt")
            VALUES
              (gen_random_uuid(), ${session.clinicId}, ${assessment.id},
               ${entry.domainCode}, ${entry.signCode}, ${entry.status}::"SignStatus",
               ${entry.notes ?? null}, now())`;
        }
      }
      // Remove unified catalogue sign rows the clinician cleared from the payload.
      // Scoped strictly to unified SigneClinique codes; historical legacy
      // ClinicalSign rows are NEVER modified or deleted.
      const submittedCodes = dto.signs.map((s) => s.signCode);
      await tx.$executeRaw`
        DELETE FROM "ClinicalSign"
        WHERE "assessmentId" = ${assessment.id} AND "clinicId" = ${session.clinicId}
          AND "signCode" = ANY(${unifiedSignIds}::text[])
          AND NOT ("signCode" = ANY(${submittedCodes}::text[]))`;
    });

    await this.audit.recordFor(
      session,
      'CLASSIFICATION_FINDINGS_SAVE',
      'ClinicalSign',
      assessment.id,
      { signCount },
    );
    return this.getState(session, assessmentId);
  }

  // ---- Analyze ----

  /**
   * Runs the deterministic engine over (a) the assessment's ClinicalSign rows,
   * (b) the recorded severity, and (c) DSP measurements as acoustic context.
   * Persists the exact engine input + suggestion (with algorithm version) and
   * audits the analysis. NEVER touches clinicianDecision / decisionStatus.
   */
  async analyze(session: SessionPayload, assessmentId: string) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    await this.assertNotConfirmed(assessment.id);

    const [signs, questionnaireRows, severityRow, acousticObservations] = await Promise.all([
      this.prisma.clinicalSign.findMany({
        where: { clinicId: session.clinicId, assessmentId: assessment.id },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.questionnaireResponse.findMany({
        where: { clinicId: session.clinicId, assessmentId: assessment.id },
        select: { questionId: true, answerValue: true, responseState: true },
      }),
      this.prisma.severityAssessment.findFirst({
        where: { clinicId: session.clinicId, assessmentId: assessment.id },
        select: { scaleCode: true },
      }),
      this.collectAcousticObservations(session.clinicId, assessment.id),
    ]);

    const [dbSigns, dbTypes, dbCorrespondences, dbRules] = await Promise.all([
      this.prisma.signeClinique.findMany({
        where: { actif: true },
        select: { signId: true, categorie: true, nomFr: true, nomAr: true },
      }),
      this.prisma.typeDysarthrie.findMany({
        where: { actif: true },
        select: { typeId: true, nomFr: true, nomAr: true, deriveDeCombinaisons: true },
      }),
      this.prisma.correspondanceSigneType.findMany({
        select: {
          signId: true,
          typeId: true,
          natureAssociation: true,
          justification: true,
          referenceKey: true,
          statutValidation: true,
        },
      }),
      this.prisma.regleProfilage.findMany({
        select: {
          typeId: true,
          signesRequis: true,
          signesCompatibles: true,
          signesContradictoires: true,
          statutValidation: true,
          referenceKey: true,
        },
      }),
    ]);

    const signCategoryMap = new Map(dbSigns.map((s) => [s.signId, s.categorie]));
    const derivedFicheFindings = deriveSignsFromFicheResponses(
      questionnaireRows,
      signCategoryMap,
    );

    const explicitByCode = new Map<string, EngineFinding>();
    for (const s of signs) {
      explicitByCode.set(s.signCode, {
        code: s.signCode,
        domainCode: s.domainCode,
        status: s.status as EngineFinding['status'],
        notes: s.notes ?? undefined,
        source: 'CLINICAL_SIGN',
      });
    }

    // Explicit ClinicalSign entries take precedence; fill unassessed signs from Fiche responses.
    for (const df of derivedFicheFindings) {
      const existing = explicitByCode.get(df.code);
      if (!existing || existing.status === 'NOT_EVALUATED' || existing.status === 'UNKNOWN') {
        explicitByCode.set(df.code, df);
      }
    }

    const engineFindings: EngineFinding[] = Array.from(explicitByCode.values());

    const suggestion = evaluateUnifiedProfiling({
      signs: dbSigns,
      types: dbTypes,
      correspondences: dbCorrespondences,
      rules: dbRules,
      findings: engineFindings,
      severity: severityRow?.scaleCode ?? null,
      acousticObservations,
    });

    const findingsJson = JSON.stringify({
      signs: engineFindings.map((s) => ({
        domainCode: s.domainCode,
        signCode: s.code,
        status: s.status,
        notes: s.notes ?? null,
        source: s.source ?? 'CLINICAL_SIGN',
      })),
      severity: severityRow?.scaleCode ?? null,
      acousticObservations,
    });

    const rows = await this.prisma.$queryRaw<ClassificationRow[]>`
      INSERT INTO "DysarthriaClassification"
        ("id", "clinicId", "assessmentId", "findings", "engineSuggestion",
         "engineAlgorithmVersion", "decisionStatus", "updatedAt")
      VALUES
        (gen_random_uuid(), ${session.clinicId}, ${assessment.id},
         ${findingsJson}::jsonb, ${JSON.stringify(suggestion)}::jsonb,
         ${CLASSIFICATION_ALGORITHM_VERSION}, 'DRAFT'::"DecisionStatus", clock_timestamp())
      ON CONFLICT ("assessmentId") DO UPDATE SET
        "findings" = ${findingsJson}::jsonb,
        "engineSuggestion" = ${JSON.stringify(suggestion)}::jsonb,
        "engineAlgorithmVersion" = ${CLASSIFICATION_ALGORITHM_VERSION},
        "updatedAt" = clock_timestamp()
      RETURNING "id", "clinicId", "assessmentId", "findings", "engineSuggestion",
                "engineAlgorithmVersion", "clinicianDecision", "decisionStatus",
                "confirmedByMembershipId", "confirmedAt", "createdAt", "updatedAt"`;

    await this.audit.recordFor(
      session,
      'CLASSIFICATION_ANALYZE',
      'DysarthriaClassification',
      rows[0].id,
      {
        algorithmVersion: CLASSIFICATION_ALGORITHM_VERSION,
        outcome: suggestion.primary.kind,
        signCount: signs.length,
      },
    );
    const revisions = await this.loadRevisions(session.clinicId, rows[0].id);
    return { ...this.toState(rows[0]), isStale: false, revisions };
  }

  // ---- Clinician decision ----

  /**
   * Records the orthophoniste's final decision. This is the only path that
   * sets decisionStatus = CONFIRMED; once confirmed, findings and analysis
   * are locked. The engine can never overwrite a clinician decision.
   */
  async recordDecision(
    session: SessionPayload,
    assessmentId: string,
    dto: RecordDecisionDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);

    const current = await this.getState(session, assessmentId);
    if (current.decisionStatus === 'CONFIRMED') {
      throw new BadRequestException(
        'A decision is already confirmed for this assessment',
      );
    }

    let decision: Record<string, unknown>;
    // Defense in depth: a written justification is mandatory whenever the
    // clinician deviates from the engine suggestion (the DTO enforces this
    // too; enforce here so the invariant holds even without the pipe).
    if (dto.kind !== 'ENGINE_CONFIRMED' && !dto.justification?.trim()) {
      throw new BadRequestException(
        'A written justification is required when not confirming the engine suggestion',
      );
    }
    switch (dto.kind) {
      case 'ENGINE_CONFIRMED': {
        if (!current.engineSuggestion) {
          throw new BadRequestException(
            'No engine suggestion exists to confirm — run the analysis first',
          );
        }
        decision = {
          kind: 'ENGINE_CONFIRMED',
          engineOutcome: (current.engineSuggestion as ClassificationSuggestion).primary,
          justification: dto.justification ?? null,
        };
        break;
      }
      case 'ALTERNATE': {
        const subtypes = dto.subtypes ?? [];
        const activeTypes = await this.prisma.typeDysarthrie.findMany({
          where: { actif: true },
          select: { typeId: true },
        });
        const validTypeIds = new Set(activeTypes.map((t) => t.typeId));
        const unknown = subtypes.filter((t) => !validTypeIds.has(t));
        if (unknown.length > 0) {
          throw new BadRequestException(`Unknown dysarthria type(s): ${unknown.join(', ')}`);
        }
        decision = {
          kind: subtypes.length >= 2 ? 'MIXED' : 'SPECIFIC',
          subtypes,
          justification: dto.justification ?? null,
        };
        break;
      }
      case 'UNDETERMINED': {
        decision = { kind: 'UNDETERMINED', justification: dto.justification ?? null };
        break;
      }
      case 'REJECTED': {
        decision = { kind: 'REJECTED', justification: dto.justification ?? null };
        break;
      }
    }

    const rows = await this.prisma.$queryRaw<ClassificationRow[]>`
      INSERT INTO "DysarthriaClassification"
        ("id", "clinicId", "assessmentId", "findings", "clinicianDecision",
         "decisionStatus", "confirmedByMembershipId", "confirmedAt", "updatedAt")
      VALUES
        (gen_random_uuid(), ${session.clinicId}, ${assessment.id}, '{}'::jsonb,
         ${JSON.stringify(decision)}::jsonb, 'CONFIRMED'::"DecisionStatus",
         ${session.membershipId}, now(), now())
      ON CONFLICT ("assessmentId") DO UPDATE SET
        "clinicianDecision" = ${JSON.stringify(decision)}::jsonb,
        "decisionStatus" = 'CONFIRMED'::"DecisionStatus",
        "confirmedByMembershipId" = ${session.membershipId},
        "confirmedAt" = now(),
        "updatedAt" = now()
      RETURNING "id", "clinicId", "assessmentId", "findings", "engineSuggestion",
                "engineAlgorithmVersion", "clinicianDecision", "decisionStatus",
                "confirmedByMembershipId", "confirmedAt", "createdAt", "updatedAt"`;

    await this.audit.recordFor(
      session,
      'CLASSIFICATION_DECISION_RECORD',
      'DysarthriaClassification',
      rows[0].id,
      { decisionKind: decision.kind },
    );
    const revisions = await this.loadRevisions(session.clinicId, rows[0].id);
    return { ...this.toState(rows[0]), isStale: false, revisions };
  }

  // ---- Reopen for correction ----

  /**
   * Reopens a CONFIRMED classification for clinical correction without
   * creating a new assessment. Archives the previous confirmed decision,
   * engine suggestion, and findings as an immutable AuditLog revision.
   */
  async reopen(
    session: SessionPayload,
    assessmentId: string,
    dto: ReopenClassificationDto,
  ) {
    const assessment = await this.assertAssessment(session, assessmentId, true);
    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException(
        'A correction reason is required to reopen a confirmed classification',
      );
    }

    const rows = await this.prisma.$queryRaw<ClassificationRow[]>`
      SELECT "id", "clinicId", "assessmentId", "findings", "engineSuggestion",
             "engineAlgorithmVersion", "clinicianDecision", "decisionStatus",
             "confirmedByMembershipId", "confirmedAt", "createdAt", "updatedAt"
      FROM "DysarthriaClassification"
      WHERE "assessmentId" = ${assessment.id} AND "clinicId" = ${session.clinicId}
      LIMIT 1`;
    const row = rows[0];
    if (!row || row.decisionStatus !== 'CONFIRMED') {
      throw new BadRequestException(
        'Only a confirmed classification can be reopened for correction',
      );
    }

    const existingRevisions = await this.loadRevisions(session.clinicId, row.id);
    const revisionNumber = existingRevisions.length + 1;
    const reopenedAt = new Date().toISOString();

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          clinicId: session.clinicId,
          actorUserId: session.userId,
          actorMembershipId: session.membershipId,
          action: 'CLASSIFICATION_REOPEN_REVISION',
          resourceType: 'DysarthriaClassification',
          resourceId: row.id,
          metadata: {
            assessmentId: assessment.id,
            revisionNumber,
            reason,
            reopenedAt,
            reopenedByMembershipId: session.membershipId,
            previousDecisionStatus: row.decisionStatus,
            previousClinicianDecision: row.clinicianDecision,
            previousEngineSuggestion: row.engineSuggestion,
            previousEngineAlgorithmVersion: row.engineAlgorithmVersion,
            previousConfirmedByMembershipId: row.confirmedByMembershipId,
            previousConfirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
            previousFindings: row.findings,
          } as any,
        },
      });

      const nextRows = await tx.$queryRaw<ClassificationRow[]>`
        UPDATE "DysarthriaClassification"
        SET "decisionStatus" = 'DRAFT'::"DecisionStatus",
            "clinicianDecision" = NULL,
            "confirmedByMembershipId" = NULL,
            "confirmedAt" = NULL,
            "updatedAt" = clock_timestamp()
        WHERE "id" = ${row.id} AND "clinicId" = ${session.clinicId}
        RETURNING "id", "clinicId", "assessmentId", "findings", "engineSuggestion",
                  "engineAlgorithmVersion", "clinicianDecision", "decisionStatus",
                  "confirmedByMembershipId", "confirmedAt", "createdAt", "updatedAt"`;
      return nextRows[0];
    });

    const revisions = await this.loadRevisions(session.clinicId, row.id);
    return { ...this.toState(updated), isStale: false, revisions };
  }

  private async loadRevisions(clinicId: string, classificationId: string) {
    if (!this.prisma.auditLog?.findMany) return [];
    const logs = await this.prisma.auditLog.findMany({
      where: {
        clinicId,
        resourceType: 'DysarthriaClassification',
        resourceId: classificationId,
        action: 'CLASSIFICATION_REOPEN_REVISION',
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        actorMembershipId: true,
        metadata: true,
        createdAt: true,
      },
    });
    return logs.map((log) => {
      const m = (log.metadata ?? {}) as Record<string, unknown>;
      return {
        id: log.id,
        revisionNumber: typeof m.revisionNumber === 'number' ? m.revisionNumber : 1,
        reason: typeof m.reason === 'string' ? m.reason : '',
        reopenedAt: typeof m.reopenedAt === 'string' ? m.reopenedAt : log.createdAt.toISOString(),
        reopenedByMembershipId:
          typeof m.reopenedByMembershipId === 'string'
            ? m.reopenedByMembershipId
            : log.actorMembershipId,
        previousClinicianDecision: m.previousClinicianDecision ?? null,
        previousEngineSuggestion: m.previousEngineSuggestion ?? null,
        previousEngineAlgorithmVersion:
          typeof m.previousEngineAlgorithmVersion === 'string'
            ? m.previousEngineAlgorithmVersion
            : null,
        previousConfirmedByMembershipId:
          typeof m.previousConfirmedByMembershipId === 'string'
            ? m.previousConfirmedByMembershipId
            : null,
        previousConfirmedAt:
          typeof m.previousConfirmedAt === 'string' ? m.previousConfirmedAt : null,
      };
    });
  }

  // ---- Internals ----

  private async assertNotConfirmed(assessmentId: string) {
    const rows = await this.prisma.$queryRaw<{ decisionStatus: string }[]>`
      SELECT "decisionStatus"::text AS "decisionStatus"
      FROM "DysarthriaClassification"
      WHERE "assessmentId" = ${assessmentId}
      LIMIT 1`;
    if (rows[0]?.decisionStatus === 'CONFIRMED') {
      throw new BadRequestException(
        'Classification is confirmed and locked for this assessment',
      );
    }
  }

  /**
   * Latest COMPLETED DSP measurements for the assessment's live recordings,
   * one value per metric (most recent completed job wins), as acoustic context.
   */
  private async collectAcousticObservations(clinicId: string, assessmentId: string) {
    const rows = await this.prisma.$queryRaw<
      { metricCode: string; value: number; unit: string }[]
    >`
      SELECT DISTINCT ON (m."metricCode")
             m."metricCode" AS "metricCode", m."value" AS "value", m."unit" AS "unit"
      FROM "DspMeasurement" m
      JOIN "DspResult" r ON r."id" = m."dspResultId"
      JOIN "DspJob" j ON j."id" = r."dspJobId"
      JOIN "AudioRecording" a ON a."id" = j."audioRecordingId"
      WHERE a."clinicId" = ${clinicId}
        AND a."assessmentId" = ${assessmentId}
        AND a."deletedAt" IS NULL
        AND j."status" = 'COMPLETED'
      ORDER BY m."metricCode", j."completedAt" DESC NULLS LAST, m."createdAt" DESC`;
    return rows.map((r) => ({
      code: r.metricCode,
      label: ACOUSTIC_METRIC_LABELS[r.metricCode] ?? r.metricCode,
      value: r.value,
      unit: r.unit,
    }));
  }

  private toState(row: ClassificationRow) {
    return {
      assessmentId: row.assessmentId,
      exists: true,
      findings: row.findings ?? null,
      engineSuggestion: row.engineSuggestion ?? null,
      engineAlgorithmVersion: row.engineAlgorithmVersion,
      clinicianDecision: row.clinicianDecision ?? null,
      decisionStatus: row.decisionStatus,
      confirmedByMembershipId: row.confirmedByMembershipId,
      confirmedAt: row.confirmedAt,
      updatedAt: row.updatedAt,
    };
  }

  private async assertAssessment(
    session: SessionPayload,
    assessmentId: string,
    write: boolean,
  ) {
    const where = write
      ? assessmentWriteWhere(session, assessmentId)
      : assessmentAccessWhere(session, assessmentId);
    const assessment = await this.prisma.assessment.findFirst({
      where,
      select: { id: true, clinicId: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    return assessment;
  }
}
