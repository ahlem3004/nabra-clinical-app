/**
 * NABRA — profiling persistence (Phase 2.2-D).
 *
 * ProfilingResult = immutable PROPOSAL snapshot: the exact eligible evidence
 * (confirmed-PRESENT current observations with event ids, sources,
 * confirmation references), the activated correspondences considered, the
 * transparent matched/missing lists, and the engine version. Written once at
 * computation; never updated. ProfilingDecision = the orthophoniste's single,
 * FINAL clinical decision (one per result — a second decision attempt is
 * refused with 409). Proposals and decisions are never merged: the report
 * layer (2.2-E) must distinguish proposal from approved decision.
 */
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { SessionPayload } from '../../../common/decorators/current-user.decorator.js';
import { patientAccessWhere } from '../../../common/access.js';
import { AuditService } from '../../../common/audit.service.js';
import { ProfilingDecisionType, Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  PROFILING_ENGINE_VERSION,
  computeProfiling,
  type ProfilingActivatedType,
  type ProfilingEvidenceSign,
} from './profiling-engine.js';

const DECISION_TYPE_CODES: ProfilingDecisionType[] = [
  'VALIDATED',
  'MODIFIED',
  'REFUSED',
];

@Injectable()
export class ProfilingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Runs the pure engine on the given evidence/activations and persists the
   * immutable proposal snapshot. The caller (controller layer) collects the
   * inputs from the registry service (evidence) and the clinic's activated
   * correspondences; no nested registry writes happen in this transaction.
   */
  async computeAndPersist(input: {
    session: SessionPayload;
    patientId: string;
    evidence: ProfilingEvidenceSign[];
    activatedTypes: ProfilingActivatedType[];
  }): Promise<ProfilingResultRow> {
    const computation = computeProfiling(input.evidence, input.activatedTypes);
    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.profilingResult.create({
        data: {
          clinicId: input.session.clinicId,
          patientId: input.patientId,
          engineVersion: PROFILING_ENGINE_VERSION,
          evidenceSnapshot: computation.evidenceUsed as unknown as Prisma.InputJsonValue,
          activatedTypesSnapshot: input.activatedTypes as unknown as Prisma.InputJsonValue,
          proposals: computation.proposals as unknown as Prisma.InputJsonValue,
          blockedReason: computation.blockedReason,
          requiresClinicalReview: true,
          computedByMembershipId: input.session.membershipId,
        },
      });
      await this.audit.record({
        tx,
        session: input.session,
        action: 'PROFILING_PROPOSED',
        resourceType: 'ProfilingResult',
        resourceId: row.id,
        metadata: {
          patientId: input.patientId,
          engineVersion: PROFILING_ENGINE_VERSION,
          blocked: Boolean(computation.blockedReason),
          proposalCount: computation.proposals.length,
        },
      });
      return row;
    });
    return toProfilingResultRow(created, null);
  }

  async listResults(session: SessionPayload, patientId: string): Promise<ProfilingResultRow[]> {
    await this.assertPatientAccess(session, patientId);
    const rows = await this.prisma.profilingResult.findMany({
      where: { clinicId: session.clinicId, patientId },
      orderBy: { computedAt: 'desc' },
      take: 50,
      include: { decision: true },
    });
    return rows.map((r) => toProfilingResultRow(r, toProfilingDecisionRow(r.decision)));
  }

  async getResult(session: SessionPayload, resultId: string): Promise<ProfilingResultRow> {
    const row = await this.prisma.profilingResult.findFirst({
      where: { id: resultId, clinicId: session.clinicId },
      include: { decision: true },
    });
    if (!row) throw new NotFoundException('Profilage introuvable.');
    await this.assertPatientAccess(session, row.patientId);
    return toProfilingResultRow(row, toProfilingDecisionRow(row.decision));
  }

  /**
   * The orthophoniste's single, FINAL clinical decision on one result.
   * One decision per result: a second attempt is refused (409). VALIDATED /
   * MODIFIED require the retained type code; REFUSED may record a comment.
   * The decision never edits the proposal snapshot — it is a separate
   * clinical act, distinguishable from the engine's proposal forever.
   */
  async decide(
    session: SessionPayload,
    resultId: string,
    decision: string,
    decidedTypeCode: string | null,
    comment: string | null,
  ): Promise<ProfilingDecisionRow> {
    if (!DECISION_TYPE_CODES.includes(decision as ProfilingDecisionType)) {
      throw new BadRequestException('Décision inconnue.');
    }
    if ((decision === 'VALIDATED' || decision === 'MODIFIED') && !decidedTypeCode) {
      throw new BadRequestException('Le code du type retenu est requis pour valider ou modifier.');
    }
    if (decision === 'MODIFIED' && decidedTypeCode && !/^[Dd]0[1-7]$/.test(decidedTypeCode)) {
      throw new BadRequestException('Code de type inconnu — les types D01–D07 uniquement.');
    }
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.profilingResult.findFirst({
        where: { id: resultId, clinicId: session.clinicId },
        select: { id: true, patientId: true },
      });
      if (!result) throw new NotFoundException('Profilage introuvable.');
      await this.assertPatientAccess(session, result.patientId);

      // One FINAL decision per result — any further attempt is refused.
      const existing = await tx.profilingDecision.findFirst({
        where: { resultId },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException(
          'Une décision clinique existe déjà pour ce profilage — elle est finale.',
        );
      }

      const created = await tx.profilingDecision.create({
        data: {
          clinicId: session.clinicId,
          resultId,
          decision: decision as ProfilingDecisionType,
          decidedTypeCode: decidedTypeCode ?? null,
          comment: comment ?? null,
          decidedByMembershipId: session.membershipId,
        },
      });
      await this.audit.record({
        tx,
        session,
        action: 'PROFILING_DECIDED',
        resourceType: 'ProfilingDecision',
        resourceId: created.id,
        metadata: { resultId, decision, decidedTypeCode },
      });
      return toProfilingDecisionRow(created)!;
    });
  }

  /** Clinic isolation + patient assignment (assignment-based for clinical
   *  roles; clinicwide for OWNER/ADMIN — administrative read, never clinical
   *  approval rights, which stay ORTHOPHONIST-only at the route level). */
  private async assertPatientAccess(session: SessionPayload, patientId: string): Promise<void> {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
  }
}

export interface ProfilingResultRow {
  id: string;
  patientId: string;
  engineVersion: string;
  evidenceSnapshot: unknown;
  activatedTypesSnapshot: unknown;
  proposals: unknown;
  blockedReason: string | null;
  requiresClinicalReview: boolean;
  computedByMembershipId: string;
  computedAt: Date;
  decision: ProfilingDecisionRow | null;
}

export interface ProfilingDecisionRow {
  id: string;
  resultId: string;
  decision: ProfilingDecisionType;
  decidedTypeCode: string | null;
  comment: string | null;
  decidedByMembershipId: string;
  decidedAt: Date;
}

function toProfilingResultRow(
  r: {
    id: string;
    patientId: string;
    engineVersion: string;
    evidenceSnapshot: unknown;
    activatedTypesSnapshot: unknown;
    proposals: unknown;
    blockedReason: string | null;
    requiresClinicalReview: boolean;
    computedByMembershipId: string;
    computedAt: Date;
  },
  decision: ProfilingDecisionRow | null,
): ProfilingResultRow {
  return {
    id: r.id,
    patientId: r.patientId,
    engineVersion: r.engineVersion,
    evidenceSnapshot: r.evidenceSnapshot,
    activatedTypesSnapshot: r.activatedTypesSnapshot,
    proposals: r.proposals,
    blockedReason: r.blockedReason,
    requiresClinicalReview: r.requiresClinicalReview,
    computedByMembershipId: r.computedByMembershipId,
    computedAt: r.computedAt,
    decision,
  };
}

function toProfilingDecisionRow(d: {
  id: string;
  resultId: string;
  decision: ProfilingDecisionType;
  decidedTypeCode: string | null;
  comment: string | null;
  decidedByMembershipId: string;
  decidedAt: Date;
} | null): ProfilingDecisionRow | null {
  if (!d) return null;
  return {
    id: d.id,
    resultId: d.resultId,
    decision: d.decision,
    decidedTypeCode: d.decidedTypeCode,
    comment: d.comment,
    decidedByMembershipId: d.decidedByMembershipId,
    decidedAt: d.decidedAt,
  };
}
