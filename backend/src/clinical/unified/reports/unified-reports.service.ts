/**
 * NABRA — unified clinical reports (Phase 2.2-E).
 *
 * Reports & history over the unified workflow:
 *  - Historical (legacy) finalized reports are PRESERVED: existing
 *    ClinicalReport rows keep snapshotVersion=1 and their legacy snapshot is
 *    returned verbatim, never reinterpreted (legacy classification
 *    vocabulary is never re-labeled as D01–D07).
 *  - New unified reports are created with snapshotVersion=2: an immutable
 *    snapshot of the assessment + unified registry + profiling state at
 *    generation time, with explicit provenance (author, date, engine
 *    version, profiling result reference). Reference-data updates after
 *    generation never silently change a report: everything clinical is
 *    frozen inside the snapshot (the profiling reference points to the
 *    immutable ProfilingResult row).
 *  - The snapshot DISTINGUISHES the engine's proposal (decision support,
 *    never a diagnosis) from the orthophoniste's clinical decision
 *    (clinician-approved) — they are never merged.
 *  - Versioning stays per-assessment (unique [assessmentId, version]);
 *    finalization stays via the shared report finalize contract (clinician
 *    conclusion required, frozen forever).
 */
import { Injectable, NotFoundException } from '@nestjs/common';
import type { SessionPayload } from '../../../common/decorators/current-user.decorator.js';
import { assessmentAccessWhere, patientAccessWhere } from '../../../common/access.js';
import { AuditService } from '../../../common/audit.service.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { RegistryService } from '../registry.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';

const SNAPSHOT_VERSION_LEGACY = 1;
const SNAPSHOT_VERSION_UNIFIED = 2;

export interface UnifiedReportHistoryRow {
  id: string;
  assessmentId: string;
  version: number;
  status: string;
  snapshotVersion: number;
  kind: 'LEGACY' | 'UNIFIED';
  conclusion: string | null;
  generatedAt: Date;
  finalizedAt: Date | null;
  finalizedByMembershipId: string | null;
}

@Injectable()
export class UnifiedReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly registry: RegistryService,
  ) {}

  /**
   * Creates a DRAFT unified report (snapshotVersion=2) — an immutable
   * snapshot of the assessment + unified registry + profiling state at
   * generation time. ORTHOPHONIST-only (clinical act, enforced at route
   * level); clinic isolation + patient assignment via assessmentAccessWhere.
   */
  async createUnifiedDraft(session: SessionPayload, assessmentId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentAccessWhere(session, assessmentId),
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            dateOfBirth: true,
            sex: true,
            consultReason: true,
            referralReason: true,
            knownDiagnosis: true,
            knownLesionLocation: true,
          },
        },
        domains: { include: { tasks: true } },
        signs: true,
        observations: true,
        comparison: true,
        severity: true,
        classification: true,
      },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    const [registryView, evidence, profilingLatest, fiche] = await Promise.all([
      this.registry.getRegistry(session, assessment.patientId),
      this.registry.collectProfilingEvidence(session, assessment.patientId),
      this.prisma.profilingResult.findFirst({
        where: { clinicId: session.clinicId, patientId: assessment.patientId },
        orderBy: { computedAt: 'desc' },
        include: { decision: true },
      }),
      this.prisma.ficheEvaluation.findUnique({
        where: { assessmentId: assessment.id },
        include: { stages: { orderBy: { stageNo: 'asc' } } },
      }),
    ]);

    const snapshot = buildUnifiedSnapshot({
      generatedByMembershipId: session.membershipId,
      patient: assessment.patient,
      assessment: {
        id: assessment.id,
        assessmentDate: assessment.assessmentDate,
        status: assessment.status,
        generalNotes: assessment.generalNotes,
        conclusion: assessment.conclusion,
      },
      registryRows: registryView.signs,
      confirmedEvidence: evidence,
      profiling: profilingLatest
        ? {
            resultId: profilingLatest.id,
            computedAt: profilingLatest.computedAt,
            engineVersion: profilingLatest.engineVersion,
            blockedReason: profilingLatest.blockedReason,
            proposals: profilingLatest.proposals,
            requiresClinicalReview: profilingLatest.requiresClinicalReview,
            decision: profilingLatest.decision
              ? {
                  decision: profilingLatest.decision.decision,
                  decidedTypeCode: profilingLatest.decision.decidedTypeCode,
                  comment: profilingLatest.decision.comment,
                  decidedByMembershipId: profilingLatest.decision.decidedByMembershipId,
                  decidedAt: profilingLatest.decision.decidedAt,
                }
              : null,
          }
        : null,
      fiche: fiche
        ? {
            ficheId: fiche.id,
            status: fiche.status,
            openedAt: fiche.openedAt,
            terminatedAt: fiche.terminatedAt,
            reopenCount: fiche.reopenCount,
            stageCompletion: fiche.stages.map((row) => ({
              stageNo: row.stageNo,
              completed: row.completed,
            })),
          }
        : null,
      legacyAnnex: buildLegacyAnnex(assessment),
    });

    const version = await this.nextVersion(assessment.id);
    const report = await this.prisma.clinicalReport.create({
      data: {
        clinicId: session.clinicId,
        assessmentId: assessment.id,
        version,
        status: 'DRAFT',
        snapshotVersion: SNAPSHOT_VERSION_UNIFIED,
        snapshot: snapshot as Prisma.InputJsonValue,
      },
    });

    await this.audit.recordFor(session, 'REPORT_DRAFT_CREATE', 'ClinicalReport', report.id, {
      version,
      snapshotVersion: SNAPSHOT_VERSION_UNIFIED,
    });
    return report;
  }

  /**
   * Full report history for one patient — legacy AND unified reports,
   * ordered newest first, clinic-isolated, with honest kind labels. The
   * heavy snapshots are not included in the list; fetch one report by id.
   */
  async getHistory(session: SessionPayload, patientId: string): Promise<UnifiedReportHistoryRow[]> {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const reports = await this.prisma.clinicalReport.findMany({
      where: { clinicId: session.clinicId, assessment: { patientId } },
      orderBy: { generatedAt: 'desc' },
      select: {
        id: true,
        assessmentId: true,
        version: true,
        status: true,
        snapshotVersion: true,
        conclusion: true,
        generatedAt: true,
        finalizedAt: true,
        finalizedByMembershipId: true,
      },
    });

    return reports.map((r) => ({
      id: r.id,
      assessmentId: r.assessmentId,
      version: r.version,
      status: r.status,
      snapshotVersion: r.snapshotVersion,
      kind: r.snapshotVersion >= SNAPSHOT_VERSION_UNIFIED ? 'UNIFIED' : 'LEGACY',
      conclusion: r.conclusion,
      generatedAt: r.generatedAt,
      finalizedAt: r.finalizedAt,
      finalizedByMembershipId: r.finalizedByMembershipId,
    }));
  }

  private async nextVersion(assessmentId: string): Promise<number> {
    const aggregate = await this.prisma.clinicalReport.aggregate({
      where: { assessmentId },
      _max: { version: true },
    });
    return (aggregate._max.version ?? 0) + 1;
  }
}

interface RegistryRowLike {
  signCode: string;
  category: string;
  nomFr: string;
  observationType: string;
  currentStatus: string | null;
  statusAsOf: Date | null;
  lastConfirmedEventId: string | null;
  lastConfirmedAt: Date | null;
}

type LegacyAnnexAssessment = {
  domains: {
    domainCode: string;
    status: string;
    notes: string | null;
    tasks: { taskCode: string; title: string; status: string; attemptCount: number }[];
  }[];
  signs: { domainCode: string; signCode: string; status: string; notes: string | null }[];
  observations: { domainCode: string; observation: string; observedAt: Date }[];
  comparison: {
    validationStatus: string;
    selectedProfile: string | null;
    clinicianNotes: string | null;
    confirmed: boolean;
  } | null;
  severity: {
    scaleCode: string | null;
    clinicianNote: string | null;
    intelligibilityNote: string | null;
    functionalImpact: string | null;
  } | null;
  classification: {
    findings: unknown;
    engineSuggestion: unknown;
    engineAlgorithmVersion: string | null;
    clinicianDecision: unknown;
    decisionStatus: string;
    confirmedAt: Date | null;
  } | null;
};

/** Legacy structures preserved VERBATIM, clearly labeled — never reinterpreted. */
function buildLegacyAnnex(assessment: LegacyAnnexAssessment) {
  const hasLegacyData =
    assessment.domains.length > 0 ||
    assessment.signs.length > 0 ||
    assessment.observations.length > 0 ||
    Boolean(assessment.comparison) ||
    Boolean(assessment.severity) ||
    Boolean(assessment.classification);
  if (!hasLegacyData) return null;
  return {
    label: 'ANNEXE SYSTÈME HISTORIQUE',
    note:
      'Données du système historique conservées verbatim (vocabulaire de classification hérité). Ces contenus ne sont JAMAIS réinterprétés en D01–D07 et ne participent à aucun profilage unifié.',
    domains: assessment.domains.map((d) => ({
      domainCode: d.domainCode,
      status: d.status,
      notes: d.notes,
      tasks: d.tasks.map((t) => ({
        taskCode: t.taskCode,
        title: t.title,
        status: t.status,
        attemptCount: t.attemptCount,
      })),
    })),
    clinicalSigns: {
      // Legacy vocabulary preserved verbatim (legacy statuses/domain codes).
      signs: assessment.signs,
    },
    observations: assessment.observations,
    profileComparison: assessment.comparison
      ? {
          validationStatus: assessment.comparison.validationStatus,
          selectedProfile: assessment.comparison.selectedProfile,
          clinicianNotes: assessment.comparison.clinicianNotes,
          confirmed: assessment.comparison.confirmed,
        }
      : null,
    severity: assessment.severity,
    dysarthriaClassification: assessment.classification
      ? {
          findings: assessment.classification.findings,
          engineSuggestion: assessment.classification.engineSuggestion,
          engineAlgorithmVersion: assessment.classification.engineAlgorithmVersion,
          clinicianDecision: assessment.classification.clinicianDecision,
          decisionStatus: assessment.classification.decisionStatus,
          confirmedAt: assessment.classification.confirmedAt,
        }
      : null,
  };
}

export function buildUnifiedSnapshot(input: {
  generatedByMembershipId: string;
  patient: {
    id: string;
    patientCode: string | null;
    firstName: string;
    lastName: string;
    dateOfBirth: Date | null;
    sex: string;
    consultReason: string | null;
    referralReason: string | null;
    knownDiagnosis: string | null;
    knownLesionLocation: string | null;
  };
  assessment: {
    id: string;
    assessmentDate: Date;
    status: string;
    generalNotes: string | null;
    conclusion: string | null;
  };
  registryRows: RegistryRowLike[];
  confirmedEvidence: {
    signCode: string;
    observationEventId: string;
    confirmedEventId: string;
    status: 'PRESENT';
    sources: string[];
    documentedAt: string;
    confirmedAt: string;
    confirmedByMembershipId: string;
  }[];
  profiling: {
    resultId: string;
    computedAt: Date;
    engineVersion: string;
    blockedReason: string | null;
    proposals: unknown;
    requiresClinicalReview: boolean;
    decision: {
      decision: string;
      decidedTypeCode: string | null;
      comment: string | null;
      decidedByMembershipId: string;
      decidedAt: Date;
    } | null;
  } | null;
  fiche: {
    ficheId: string;
    status: string;
    openedAt: Date;
    terminatedAt: Date | null;
    reopenCount: number;
    stageCompletion: { stageNo: number; completed: boolean }[];
  } | null;
  legacyAnnex: ReturnType<typeof buildLegacyAnnex>;
}) {
  return {
    snapshotVersion: SNAPSHOT_VERSION_UNIFIED,
    generatedAt: new Date().toISOString(),
    clinicalSafetyNote:
      'Document d’appui uniquement — jamais un diagnostic autonome. Toutes les conclusions sont rédigées par le clinicien ; la proposition de profilage reste distinguée de la décision clinique.',
    provenance: {
      generatedByMembershipId: input.generatedByMembershipId,
      generatedAt: new Date().toISOString(),
      profilingEngineVersion: input.profiling?.engineVersion ?? null,
      profilingResultId: input.profiling?.resultId ?? null,
      immutabilityNote:
        'Instantané immuable : les données cliniques et le profilage référencé sont figés à la génération ; toute mise à jour ultérieure des données de référence ne modifie pas ce rapport.',
    },
    patient: input.patient,
    assessment: {
      id: input.assessment.id,
      date: input.assessment.assessmentDate,
      status: input.assessment.status,
      generalNotes: input.assessment.generalNotes,
      conclusion: input.assessment.conclusion,
    },
    clinicalSigns: {
      source: 'unified-registry',
      note:
        'État actuel du registre (tous statuts, transparence complète) ; seules les observations actuelles confirmées-présentes constituent des preuves (références exactes ci-dessous).',
      rows: input.registryRows.map((r) => ({
        signCode: r.signCode,
        category: r.category,
        nomFr: r.nomFr,
        observationType: r.observationType,
        currentStatus: r.currentStatus,
        statusAsOf: r.statusAsOf,
        lastConfirmedEventId: r.lastConfirmedEventId,
        lastConfirmedAt: r.lastConfirmedAt,
      })),
      confirmedEvidence: input.confirmedEvidence,
    },
    fiche: input.fiche
      ? {
          ficheId: input.fiche.ficheId,
          status: input.fiche.status,
          openedAt: input.fiche.openedAt,
          terminatedAt: input.fiche.terminatedAt,
          reopenCount: input.fiche.reopenCount,
          stageCompletion: input.fiche.stageCompletion,
          note:
            'Résumé de la fiche clinique (12 étapes) au moment de la génération ; le contenu original complet est préservé dans la fiche elle-même (historique non supprimable).',
        }
      : null,
    profiling: input.profiling
      ? {
          proposal: {
            label: 'PROPOSITION — aide à la décision, JAMAIS un diagnostic',
            resultId: input.profiling.resultId,
            computedAt: input.profiling.computedAt,
            engineVersion: input.profiling.engineVersion,
            blockedReason: input.profiling.blockedReason,
            proposals: input.profiling.proposals,
            requiresClinicalReview: input.profiling.requiresClinicalReview,
          },
          decision: input.profiling.decision
            ? {
                label: 'DÉCISION CLINIQUE — conclusion validée par l’orthophoniste (distinguable de la proposition)',
                decision: input.profiling.decision.decision,
                decidedTypeCode: input.profiling.decision.decidedTypeCode,
                comment: input.profiling.decision.comment,
                decidedByMembershipId: input.profiling.decision.decidedByMembershipId,
                decidedAt: input.profiling.decision.decidedAt,
              }
            : null,
        }
      : null,
    legacyAnnex: input.legacyAnnex,
  };
}
