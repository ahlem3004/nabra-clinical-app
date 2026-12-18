/**
 * NABRA — 12-stage fiche service (Phase 2.2-C).
 *
 * ONE fiche per assessment, strictly dependent on it:
 *   - the fiche is created lazily inside the assessment lifecycle on first
 *     access (conservative default for D-14) — there is no standalone fiche
 *     creation endpoint and none can exist (unique(assessmentId) blocks a
 *     second fiche);
 *   - drafts save per stage against the ORIGINAL item ids only (sanitized
 *     server-side; unknown ids rejected); answers are stored verbatim —
 *     nothing is inferred, defaulted or fabricated;
 *   - termination is an honest gate: every one of the 12 stages must have
 *     been explicitly marked completed by the clinician;
 *   - reopening is an assessment-level transition on the SAME fiche row
 *     (audited, counted) — never a second lifecycle; blocked once a report
 *     is finalized for the assessment (report immutability precedent);
 *   - clinic isolation + assessment write access on every operation;
 *   - AMR/SMR stage answers are examination context only — this service
 *     never interprets them and never writes profiling evidence;
 *   - fiche answers are NOT auto-propagated into the clinical-sign registry:
 *     the item→sign mapping requires clinical validation (pending); the
 *     FICHE_STAGE origin is reserved for that future validated linkage.
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { AuditService } from '../../../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../../../common/access.js';
import type { SessionPayload } from '../../../common/decorators/current-user.decorator.js';
import { FICHES_STAGES, ficheItemIds } from './fiche-content.js';
import {
  canTerminateFiche,
  responsesTooLarge,
  sanitizeResponses,
} from './fiche-state.js';

const STAGE_NOS = FICHES_STAGES.map((s) => s.stageNo).sort((a, b) => a - b);

@Injectable()
export class FicheService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Read-only metadata of the fiche content (12 stages; pending items flagged). */
  getFicheContent() {
    return {
      stages: FICHES_STAGES.map((s) => ({
        stageNo: s.stageNo,
        key: s.key,
        titleFr: s.titleFr,
        titleAr: s.titleAr,
        sections: s.sections,
      })),
      stageCount: FICHES_STAGES.length,
      stageNos: STAGE_NOS,
    };
  }

  /** The assessment's fiche (created lazily on first access) with its rows. */
  async getFiche(session: SessionPayload, assessmentId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentAccessWhere(session, assessmentId),
      select: { id: true, clinicId: true, patientId: true, status: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    const fiche = await this.getOrCreate(assessment.id, assessment.clinicId, assessment.patientId);
    const rows = await this.prisma.ficheStageRow.findMany({
      where: { ficheId: fiche.id },
      orderBy: { stageNo: 'asc' },
      select: {
        stageNo: true,
        completed: true,
        responses: true,
        updatedByMembershipId: true,
        updatedAt: true,
      },
    });

    return {
      assessmentId: assessment.id,
      ficheId: fiche.id,
      status: fiche.status,
      openedAt: fiche.openedAt,
      terminatedAt: fiche.terminatedAt,
      reopenedAt: fiche.reopenedAt,
      reopenCount: fiche.reopenCount,
      rows,
      stageNos: STAGE_NOS,
    };
  }

  /** Saves one stage's draft (sanitized against the original item ids). */
  async saveStageDraft(
    session: SessionPayload,
    assessmentId: string,
    stageNo: number,
    responses: Record<string, unknown>,
  ) {
    const { fiche } = await this.writableFiche(session, assessmentId, stageNo);
    if (fiche.status === 'TERMINEE') {
      throw new ConflictException('The fiche is terminated — reopen it to edit stages');
    }

    const sanitized = sanitizeResponses(stageNo, responses ?? {});
    if (responsesTooLarge(sanitized)) {
      throw new BadRequestException('Stage draft exceeds the 64 KiB storage limit');
    }

    const row = await this.prisma.ficheStageRow.upsert({
      where: { ficheId_stageNo: { ficheId: fiche.id, stageNo } },
      create: {
        clinicId: session.clinicId,
        ficheId: fiche.id,
        stageNo,
        responses: sanitized as never,
        updatedByMembershipId: session.membershipId,
        // saving a draft does not mark completion
      },
      update: {
        responses: sanitized as never,
        updatedByMembershipId: session.membershipId,
      },
    });

    await this.audit.record({
      session,
      action: 'FICHE_STAGE_DRAFT_SAVED',
      resourceType: 'FicheStageRow',
      resourceId: row.id,
      metadata: { assessmentId, ficheId: fiche.id, stageNo },
    });
    return { stageNo, saved: true };
  }

  /** Marks one stage explicitly completed (honest state — never inferred). */
  async markStageCompleted(
    session: SessionPayload,
    assessmentId: string,
    stageNo: number,
  ) {
    const { fiche } = await this.writableFiche(session, assessmentId, stageNo);
    if (fiche.status === 'TERMINEE') {
      throw new ConflictException('The fiche is terminated — reopen it to edit stages');
    }

    const row = await this.prisma.ficheStageRow.upsert({
      where: { ficheId_stageNo: { ficheId: fiche.id, stageNo } },
      create: {
        clinicId: session.clinicId,
        ficheId: fiche.id,
        stageNo,
        completed: true,
        updatedByMembershipId: session.membershipId,
      },
      update: { completed: true, updatedByMembershipId: session.membershipId },
    });

    await this.audit.record({
      session,
      action: 'FICHE_STAGE_COMPLETED',
      resourceType: 'FicheStageRow',
      resourceId: row.id,
      metadata: { assessmentId, ficheId: fiche.id, stageNo },
    });
    return { stageNo, completed: true };
  }

  /** Terminates the fiche (honest gate: ALL 12 stages explicitly completed). */
  async terminate(session: SessionPayload, assessmentId: string) {
    const fiche = await this.writableFiche(session, assessmentId).then((r) => r.fiche);
    if (fiche.status === 'TERMINEE') {
      throw new ConflictException('The fiche is already terminated');
    }

    const rows = await this.prisma.ficheStageRow.findMany({
      where: { ficheId: fiche.id },
      select: { stageNo: true, completed: true },
    });
    if (!canTerminateFiche(rows)) {
      const missing = STAGE_NOS.filter(
        (n) => !rows.some((r) => r.stageNo === n && r.completed),
      );
      throw new ConflictException(
        `The fiche can be terminated only when every stage is explicitly completed (missing: ${missing.join(', ')})`,
      );
    }

    const updated = await this.prisma.ficheEvaluation.update({
      where: { id: fiche.id },
      data: {
        status: 'TERMINEE',
        terminatedAt: new Date(),
        terminatedByMembershipId: session.membershipId,
        reopenedAt: null,
      },
    });

    await this.audit.record({
      session,
      action: 'FICHE_TERMINATED',
      resourceType: 'FicheEvaluation',
      resourceId: fiche.id,
      metadata: { assessmentId },
    });
    return { ficheId: updated.id, status: updated.status, terminatedAt: updated.terminatedAt };
  }

  /**
   * Reopens a terminated fiche — the SAME row flips back to BROUILLON
   * (audited, counted). Never creates a second fiche; blocked once a report
   * is finalized for the assessment (finalized reports stay untouched).
   */
  async reopen(session: SessionPayload, assessmentId: string) {
    const fiche = await this.writableFiche(session, assessmentId).then((r) => r.fiche);
    if (fiche.status !== 'TERMINEE') {
      throw new ConflictException('Only a terminated fiche can be reopened');
    }

    const finalizedReport = await this.prisma.clinicalReport.findFirst({
      where: { assessmentId, clinicId: session.clinicId, status: 'FINALIZED' },
      select: { id: true },
    });
    if (finalizedReport) {
      throw new ConflictException(
        'The assessment has a finalized report — the fiche cannot be reopened',
      );
    }

    const updated = await this.prisma.ficheEvaluation.update({
      where: { id: fiche.id },
      data: {
        status: 'BROUILLON',
        reopenedAt: new Date(),
        reopenCount: { increment: 1 },
        terminatedAt: null,
        terminatedByMembershipId: null,
      },
    });

    await this.audit.record({
      session,
      action: 'FICHE_REOPENED',
      resourceType: 'FicheEvaluation',
      resourceId: fiche.id,
      metadata: { assessmentId, reopenCount: updated.reopenCount },
    });
    return { ficheId: updated.id, status: updated.status, reopenCount: updated.reopenCount };
  }

  // ------------------------------------------------------------------

  /** Lazy one-per-assessment creation (D-14 conservative default). */
  private async getOrCreate(assessmentId: string, clinicId: string, patientId: string) {
    const existing = await this.prisma.ficheEvaluation.findUnique({
      where: { assessmentId },
    });
    if (existing) return existing;
    return this.prisma.ficheEvaluation
      .create({ data: { clinicId, patientId, assessmentId } })
      .catch(async (error: unknown) => {
        // Concurrent first access: the unique constraint decides the winner.
        const found = await this.prisma.ficheEvaluation.findUnique({ where: { assessmentId } });
        if (!found) throw error;
        return found;
      });
  }

  /** Assessment write access + stage validation + fiche mutability. */
  private async writableFiche(
    session: SessionPayload,
    assessmentId: string,
    stageNo?: number,
  ) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentWriteWhere(session, assessmentId),
      select: { id: true, clinicId: true, patientId: true, status: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    if (stageNo !== undefined) {
      if (!Number.isInteger(stageNo) || !ficheItemIds(stageNo).size) {
        throw new BadRequestException(`Unknown stage: ${stageNo}`);
      }
    }

    const fiche = await this.getOrCreate(assessment.id, assessment.clinicId, assessment.patientId);
    return { fiche, assessment };
  }
}
