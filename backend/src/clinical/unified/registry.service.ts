/**
 * NABRA — Patient clinical-sign registry service (Phase 2.2-B).
 *
 * Implementation of the approved two-layer registry:
 *   - append-only, immutable event log (PatientClinicalSignObservation);
 *   - transactionally maintained current-state projection
 *     (PatientClinicalSign), rebuildable from the log via the SAME pure
 *     reducer (registry-reducer.ts) used for verification.
 *
 * Clinical-safety properties implemented here:
 *   - Events are NEVER updated or deleted (insert-only; RESTRICT cascades).
 *   - Sources are frozen per event (D-13); the union is computed at read
 *     time, never merged into past events.
 *   - A CONFIRMED event covers EXACTLY the current status-bearing
 *     observation named by confirmsEventId; stale confirmations are
 *     rejected (409) so a clinician can never confirm an observation that
 *     is no longer current without re-reviewing.
 *   - Any new status-bearing event supersedes the prior confirmation
 *     (even at equal status value — master brief §8) and writes an explicit
 *     VALIDATION_CLEARED event referencing the exact confirmation and the
 *     causing event, in the SAME transaction (no silent invalidation).
 *   - D-17 (duplicate-confirmation policy) NOT implemented: multiple
 *     confirmations of the same observation are stored as distinct
 *     immutable events; the newest one covering the current observation is
 *     the effective one. D-18 (lifecycle metadata table) NOT implemented:
 *     effectiveness is derived from the log; the projection cache is
 *     maintained transactionally and verified against the reducer.
 *   - Every write is audited inside the same transaction (AuditService).
 *   - Clinic isolation + patient-assignment access on every operation.
 *   - No clinical interpretation: statuses and sources are stored verbatim;
 *     no thresholds, no diagnosis, no legacy conversion (D-2 import origin
 *     is explicitly rejected while the import assistant decision is open).
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../common/audit.service.js';
import { patientAccessWhere } from '../../common/access.js';
import type {
  ProfilingActivatedType,
  ProfilingEvidenceSign,
} from './profiling/profiling-engine.js';
import type { SessionPayload } from '../../common/decorators/current-user.decorator.js';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  deriveEffectiveConfirmation,
  deriveRegistryState,
  isStatusBearing,
  validateEventLinkage,
  type RegistryEventLike,
} from './registry-reducer.js';

export type ClinicalSignStatusValue =
  | 'PRESENT'
  | 'ABSENT_AFTER_ASSESSMENT'
  | 'NOT_EVALUATED'
  | 'UNKNOWN';

export interface RegistryWriteInput {
  signCode: string;
  status: ClinicalSignStatusValue;
  sourcesObservation?: string[];
  originType: 'DIRECT_ENTRY' | 'ASSESSMENT_TASK' | 'ASSESSMENT_OBSERVATION';
  assessmentId?: string;
  taskId?: string;
  note?: string;
}

export interface RegistryCorrectionInput extends Omit<RegistryWriteInput, 'status'> {
  status: ClinicalSignStatusValue;
  supersedesEventId: string;
}

function toEventLike(row: {
  id: string;
  eventSeq: number;
  eventType: string;
  observedStatus: string | null;
  documentedAt: Date;
  documentedByMembershipId: string;
  supersedesEventId: string | null;
  confirmsEventId: string | null;
  clearsEventId: string | null;
  reasonEventId: string | null;
}): RegistryEventLike {
  return {
    id: row.id,
    eventSeq: row.eventSeq,
    eventType: row.eventType as RegistryEventLike['eventType'],
    observedStatus: row.observedStatus as RegistryEventLike['observedStatus'],
    documentedAt: row.documentedAt,
    documentedByMembershipId: row.documentedByMembershipId,
    supersedesEventId: row.supersedesEventId,
    confirmsEventId: row.confirmsEventId,
    clearsEventId: row.clearsEventId,
    reasonEventId: row.reasonEventId,
  };
}

@Injectable()
export class RegistryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------
  // Reads
  // ------------------------------------------------------------------

  /** Full registry view for one patient (projection + derived confirmation). */
  async getRegistry(session: SessionPayload, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const signs = await this.prisma.patientClinicalSign.findMany({
      where: { clinicId: session.clinicId, patientId },
      orderBy: [{ signDefinition: { category: 'asc' } }, { signDefinition: { code: 'asc' } }],
      include: {
        signDefinition: { select: { code: true, category: true, nomFr: true, observationType: true } },
      },
    });

    return {
      patientId,
      signs: signs.map((s) => ({
        signCode: s.signDefinition.code,
        category: s.signDefinition.category,
        nomFr: s.signDefinition.nomFr,
        observationType: s.signDefinition.observationType,
        currentStatus: s.currentStatus,
        statusAsOf: s.statusAsOf,
        lastEventSeq: s.lastEventSeq,
        lastStatusEventSeq: s.lastStatusEventSeq,
        lastConfirmedEventId: s.lastConfirmedEventId,
        lastConfirmedAt: s.lastConfirmedAt,
        confirmedByMembershipId: s.lastConfirmedByMembershipId,
      })),
    };
  }

  /**
   * Phase 2.2-D — collect the ELIGIBLE profiling evidence for one patient:
   * the patient's CURRENT confirmed-PRESENT signs only (projection rows with
   * currentStatus='PRESENT' AND an effective confirmation), each traced to
   * the EXACT observation event and the EXACT confirmation event covering it
   * (observation-scoped confirmation — registry invariant). Unconfirmed,
   * superseded, or non-PRESENT signs are never evidence; new observations
   * never inherit a prior confirmation (the projection is rebuilt by the
   * reducer on every registry write). Purely read-only.
   */
  async collectProfilingEvidence(
    session: SessionPayload,
    patientId: string,
  ): Promise<ProfilingEvidenceSign[]> {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const rows = await this.prisma.patientClinicalSign.findMany({
      where: {
        clinicId: session.clinicId,
        patientId,
        currentStatus: 'PRESENT',
        lastConfirmedEventId: { not: null },
      },
      include: { signDefinition: { select: { code: true } } },
    });

    const confirmIds = rows
      .map((r) => r.lastConfirmedEventId)
      .filter((id): id is string => Boolean(id));
    const confirmations = confirmIds.length
      ? await this.prisma.patientClinicalSignObservation.findMany({
          where: { clinicId: session.clinicId, patientId, id: { in: confirmIds } },
        })
      : [];
    const confirmationById = new Map(confirmations.map((c) => [c.id, c]));

    // The confirmation covers an EXACT observation: load those observations —
    // the sources and documentation date live on the OBSERVED event (the
    // confirmation row itself carries no sources by design).
    const observationIds = confirmations
      .map((c) => c.confirmsEventId)
      .filter((id): id is string => Boolean(id));
    const observations = observationIds.length
      ? await this.prisma.patientClinicalSignObservation.findMany({
          where: { clinicId: session.clinicId, patientId, id: { in: observationIds } },
        })
      : [];
    const observationById = new Map(observations.map((o) => [o.id, o]));

    const evidence: ProfilingEvidenceSign[] = [];
    for (const row of rows) {
      const confirmed = row.lastConfirmedEventId
        ? confirmationById.get(row.lastConfirmedEventId)
        : undefined;
      // Defensive: only a confirmation that covers an EXACT, loadable
      // observation is eligible evidence (structural re-verification at the
      // engine boundary).
      if (!confirmed || !confirmed.confirmsEventId) continue;
      const observation = observationById.get(confirmed.confirmsEventId);
      if (!observation) continue;
      evidence.push({
        signCode: row.signDefinition.code,
        observationEventId: observation.id,
        confirmedEventId: confirmed.id,
        status: 'PRESENT',
        sources: observation.sourcesObservation ?? [],
        documentedAt: observation.documentedAt.toISOString(),
        confirmedAt: confirmed.documentedAt.toISOString(),
        confirmedByMembershipId:
          row.lastConfirmedByMembershipId ?? confirmed.documentedByMembershipId,
      });
    }
    evidence.sort((a, b) => a.signCode.localeCompare(b.signCode));
    return evidence;
  }

  /**
   * Phase 2.2-D — collect the correspondences the CLINIC has clinically
   * activated (status VALIDATED with an activation date). This is the
   * clinic's clinical-validation act on the reference correspondences; with
   * no activation the profiling engine returns a structured BLOCKED state
   * (nothing is proposed). Purely read-only.
   */
  async collectActivatedTypes(session: SessionPayload): Promise<ProfilingActivatedType[]> {
    const activations = await this.prisma.clinicalTypeCorrespondenceActivation.findMany({
      where: {
        clinicId: session.clinicId,
        status: 'VALIDATED',
        activatedAt: { not: null },
      },
      include: {
        correspondence: {
          include: {
            typeDefinition: { select: { code: true } },
            signDefinition: { select: { code: true } },
          },
        },
      },
    });

    const byType = new Map<string, ProfilingActivatedType>();
    for (const activation of activations) {
      const typeCode = activation.correspondence.typeDefinition.code;
      const signCode = activation.correspondence.signDefinition.code;
      const existing = byType.get(typeCode);
      if (existing) {
        existing.correspondenceSignCodes.push(signCode);
        existing.activationIds.push(activation.id);
      } else {
        byType.set(typeCode, {
          typeCode,
          correspondenceSignCodes: [signCode],
          activationIds: [activation.id],
          activatedAt: (activation.activatedAt ?? activation.createdAt).toISOString(),
        });
      }
    }
    return [...byType.values()].sort((a, b) => a.typeCode.localeCompare(b.typeCode));
  }

  /** Immutable event timeline for one sign of one patient. */
  async getTimeline(session: SessionPayload, patientId: string, signCode: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const signDefinition = await this.prisma.clinicalSignDefinition.findUnique({
      where: { code: signCode },
      select: { id: true, code: true, category: true, nomFr: true },
    });
    if (!signDefinition) throw new NotFoundException(`Unknown sign definition: ${signCode}`);

    const events = await this.prisma.patientClinicalSignObservation.findMany({
      where: {
        clinicId: session.clinicId,
        patientId,
        signDefinitionId: signDefinition.id,
      },
      orderBy: { eventSeq: 'asc' },
    });

    const eventLikes = events.map(toEventLike);
    const effective = deriveEffectiveConfirmation(eventLikes);

    return {
      signCode: signDefinition.code,
      category: signDefinition.category,
      nomFr: signDefinition.nomFr,
      events: events.map((e) => ({
        id: e.id,
        eventSeq: e.eventSeq,
        eventType: e.eventType,
        observedStatus: e.observedStatus,
        sourcesObservation: e.sourcesObservation,
        originType: e.originType,
        originRef: e.originRef,
        documentedByMembershipId: e.documentedByMembershipId,
        documentedAt: e.documentedAt,
        note: e.note,
        supersedesEventId: e.supersedesEventId,
        confirmsEventId: e.confirmsEventId,
        clearsEventId: e.clearsEventId,
        reasonEventId: e.reasonEventId,
      })),
      effectiveConfirmationEventId: effective?.id ?? null,
      derivedState: deriveRegistryState(eventLikes),
    };
  }

  // ------------------------------------------------------------------
  // Writes
  // ------------------------------------------------------------------

  /** STATUS_OBSERVED — documents a new observation of one sign. */
  async observe(session: SessionPayload, patientId: string, input: RegistryWriteInput) {
    return this.writeStatusEvent(session, patientId, {
      eventType: 'STATUS_OBSERVED',
      signCode: input.signCode,
      status: input.status,
      sourcesObservation: input.sourcesObservation ?? [],
      originType: input.originType,
      assessmentId: input.assessmentId,
      taskId: input.taskId,
      note: input.note,
      supersedesEventId: null,
    });
  }

  /** STATUS_CORRECTION — supersedes the CURRENT observation (re-review workflow). */
  async correct(session: SessionPayload, patientId: string, input: RegistryCorrectionInput) {
    return this.writeStatusEvent(session, patientId, {
      eventType: 'STATUS_CORRECTION',
      signCode: input.signCode,
      status: input.status,
      sourcesObservation: input.sourcesObservation ?? [],
      originType: input.originType,
      assessmentId: input.assessmentId,
      taskId: input.taskId,
      note: input.note,
      supersedesEventId: input.supersedesEventId,
    });
  }

  /**
   * CONFIRMED — clinical confirmation of the CURRENT status-bearing
   * observation. Orthophoniste-only (enforced at controller level). A stale
   * confirmation request (observation no longer current) is rejected with
   * 409 so the clinician re-reviews the current observation.
   */
  async confirm(session: SessionPayload, patientId: string, confirmsEventId: string) {
    await this.resolvePatient(session, patientId);

    const result = await this.prisma.$transaction(async (tx) => {
      // The sign scope comes from the target event itself: a confirmation
      // always confirms one exact observation.
      const target = await tx.patientClinicalSignObservation.findFirst({
        where: { id: confirmsEventId, clinicId: session.clinicId, patientId },
      });
      if (!target) throw new NotFoundException('Observation event not found');
      const signDefinitionId = target.signDefinitionId;

      const locked = await this.lockProjection(tx, {
        clinicId: session.clinicId,
        patientId,
        signDefinitionId,
      });

      if (!isStatusBearing(toEventLike(target))) {
        throw new BadRequestException('Only a status-bearing observation can be confirmed');
      }
      if (target.observedStatus === null) {
        throw new BadRequestException('Observation event carries no status');
      }
      if (
        locked.lastStatusEventSeq === null ||
        target.eventSeq !== locked.lastStatusEventSeq
      ) {
        throw new ConflictException(
          'The observation to confirm is no longer the current observation — re-review the current observation and confirm it',
        );
      }

      const seq = locked.lastEventSeq + 1;
      const confirmed = await tx.patientClinicalSignObservation.create({
        data: {
          clinicId: session.clinicId,
          patientId,
          signDefinitionId,
          eventType: 'CONFIRMED',
          observedStatus: null,
          sourcesObservation: [],
          originType: target.originType,
          originRef: target.originRef,
          documentedByMembershipId: session.membershipId,
          note: null,
          eventSeq: seq,
          confirmsEventId: target.id,
        },
      });
      await tx.patientClinicalSign.update({
        where: { id: locked.id },
        data: {
          lastEventSeq: seq,
          lastConfirmedEventId: confirmed.id,
          lastConfirmedByMembershipId: session.membershipId,
          lastConfirmedAt: confirmed.documentedAt,
        },
      });
      await this.audit.record({
        tx,
        session,
        action: 'REGISTRY_SIGN_CONFIRMED',
        resourceType: 'PatientClinicalSignObservation',
        resourceId: confirmed.id,
        metadata: { patientId, signDefinitionId, confirmsEventId: target.id, eventSeq: seq },
      });
      return confirmed;
    });

    return confirmedView(result);
  }

  /**
   * Rebuild: recomputes the projection from the immutable log via the pure
   * reducer and repairs any drift. Idempotent; never touches event rows.
   * Used by verification tooling (and the consistency checker in a later
   * phase); exposed here as a service method, not an HTTP endpoint.
   */
  async rebuildProjection(
    session: SessionPayload,
    patientId: string,
    signCode: string,
  ): Promise<{ repaired: boolean }> {
    await this.resolvePatient(session, patientId);
    const signDefinitionId = await this.resolveSignCode(signCode);

    const events = await this.prisma.patientClinicalSignObservation.findMany({
      where: { clinicId: session.clinicId, patientId, signDefinitionId },
      orderBy: { eventSeq: 'asc' },
    });
    const derived = deriveRegistryState(events.map(toEventLike));

    const existing = await this.prisma.patientClinicalSign.findUnique({
      where: {
        clinicId_patientId_signDefinitionId: {
          clinicId: session.clinicId,
          patientId,
          signDefinitionId,
        },
      },
    });

    const desired = {
      currentStatus: derived.currentStatus,
      statusAsOf: derived.statusAsOf,
      lastEventSeq: derived.lastEventSeq,
      lastStatusEventSeq: derived.lastStatusEventSeq,
      lastConfirmedEventId: derived.lastConfirmedEventId,
      lastConfirmedByMembershipId: derived.lastConfirmedByMembershipId,
      lastConfirmedAt: derived.lastConfirmedAt,
    };

    if (!existing) {
      if (events.length === 0) throw new NotFoundException('No registry data for this sign');
      await this.prisma.patientClinicalSign.create({
        data: { clinicId: session.clinicId, patientId, signDefinitionId, ...desired },
      });
      return { repaired: true };
    }

    const drifted =
      existing.currentStatus !== desired.currentStatus ||
      existing.lastEventSeq !== desired.lastEventSeq ||
      existing.lastStatusEventSeq !== desired.lastStatusEventSeq ||
      existing.lastConfirmedEventId !== desired.lastConfirmedEventId ||
      (existing.statusAsOf?.getTime() ?? null) !== (desired.statusAsOf?.getTime() ?? null) ||
      (existing.lastConfirmedAt?.getTime() ?? null) !== (desired.lastConfirmedAt?.getTime() ?? null);

    if (drifted) {
      await this.prisma.patientClinicalSign.update({ where: { id: existing.id }, data: desired });
      await this.audit.record({
        session,
        action: 'REGISTRY_PROJECTION_REBUILT',
        resourceType: 'PatientClinicalSign',
        resourceId: existing.id,
        metadata: { patientId, signDefinitionId, drift: true },
      });
    }
    return { repaired: drifted };
  }

  // ------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------

  private async resolvePatient(session: SessionPayload, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: patientAccessWhere(session, patientId),
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    return patient;
  }

  private async resolveSignCode(signCode: string): Promise<string> {
    const def = await this.prisma.clinicalSignDefinition.findUnique({
      where: { code: signCode },
      select: { id: true, code: true },
    });
    if (!def) throw new NotFoundException(`Unknown sign definition: ${signCode}`);
    return def.id;
  }

  /** Locks (creating if needed) the projection row for a serialized write. */
  private async lockProjection(
    tx: Prisma.TransactionClient,
    key: { clinicId: string; patientId: string; signDefinitionId: string },
  ) {
    let projection = await tx.patientClinicalSign.findUnique({
      where: {
        clinicId_patientId_signDefinitionId: {
          clinicId: key.clinicId,
          patientId: key.patientId,
          signDefinitionId: key.signDefinitionId,
        },
      },
    });
    if (!projection) {
      projection = await tx.patientClinicalSign
        .create({ data: { ...key, lastEventSeq: 0 } })
        .catch(async (error: unknown) => {
          // Concurrent creation: the unique constraint decides the winner.
          const found = await tx.patientClinicalSign.findUnique({
            where: { clinicId_patientId_signDefinitionId: { ...key } },
          });
          if (!found) throw error;
          return found;
        });
    }
    // Serialize all writers of this (clinic, patient, sign) scope.
    await tx.$queryRaw`SELECT id FROM "PatientClinicalSign" WHERE id = ${projection.id} FOR UPDATE`;
    const locked = await tx.patientClinicalSign.findUnique({ where: { id: projection.id } });
    if (!locked) throw new ConflictException('Projection row vanished under lock');
    return locked;
  }

  private async writeStatusEvent(
    session: SessionPayload,
    patientId: string,
    input: {
      eventType: 'STATUS_OBSERVED' | 'STATUS_CORRECTION';
      signCode: string;
      status: ClinicalSignStatusValue;
      sourcesObservation: string[];
      originType: 'DIRECT_ENTRY' | 'ASSESSMENT_TASK' | 'ASSESSMENT_OBSERVATION';
      assessmentId?: string;
      taskId?: string;
      note?: string;
      supersedesEventId: string | null;
    },
  ) {
    await this.resolvePatient(session, patientId);
    const signDefinitionId = await this.resolveSignCode(input.signCode);

    // Assessment provenance: verify write access and compose the origin ref.
    let originRef: string | null = null;
    if (input.assessmentId) {
      const assessment = await this.prisma.assessment.findFirst({
        where: { id: input.assessmentId, clinicId: session.clinicId },
        select: { id: true },
      });
      if (!assessment) throw new NotFoundException('Assessment not found');
      originRef = input.taskId
        ? `assessment:${input.assessmentId}/task:${input.taskId}`
        : `assessment:${input.assessmentId}`;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockProjection(tx, {
        clinicId: session.clinicId,
        patientId,
        signDefinitionId,
      });

      const priorEvents = await tx.patientClinicalSignObservation.findMany({
        where: { clinicId: session.clinicId, patientId, signDefinitionId },
        orderBy: { eventSeq: 'asc' },
      });

      // A correction must supersede the CURRENT observation (re-review of a
      // superseded observation is new documentation, not a correction).
      if (input.eventType === 'STATUS_CORRECTION') {
        const superseded = priorEvents.find((e) => e.id === input.supersedesEventId);
        if (!superseded) throw new NotFoundException('Observation event to correct not found');
        if (
          locked.lastStatusEventSeq === null ||
          superseded.eventSeq !== locked.lastStatusEventSeq
        ) {
          throw new ConflictException(
            'Only the current observation can be corrected — document a new observation instead',
          );
        }
      }

      const seq = locked.lastEventSeq + 1;
      const linkageErrors = validateEventLinkage(
        {
          id: 'new',
          eventSeq: seq,
          eventType: input.eventType,
          observedStatus: input.status,
          documentedAt: new Date(),
          documentedByMembershipId: session.membershipId,
          supersedesEventId: input.supersedesEventId,
          confirmsEventId: null,
          clearsEventId: null,
          reasonEventId: null,
        },
        priorEvents.map(toEventLike),
      );
      if (linkageErrors.length > 0) {
        throw new BadRequestException(`Invalid event linkage: ${linkageErrors.join('; ')}`);
      }

      const event = await tx.patientClinicalSignObservation.create({
        data: {
          clinicId: session.clinicId,
          patientId,
          signDefinitionId,
          eventType: input.eventType,
          observedStatus: input.status,
          sourcesObservation: input.sourcesObservation,
          originType: input.originType,
          originRef,
          documentedByMembershipId: session.membershipId,
          note: input.note ?? null,
          eventSeq: seq,
          supersedesEventId: input.supersedesEventId,
        },
      });

      let lastSeq = seq;
      let priorEffectiveConfirmationId: string | null = locked.lastConfirmedEventId;
      if (priorEffectiveConfirmationId) {
        // Verify the cached confirmation actually covers the superseded
        // observation (log-derived cross-check before invalidating).
        const effectiveNow = deriveEffectiveConfirmation(priorEvents.map(toEventLike));
        priorEffectiveConfirmationId = effectiveNow?.id ?? null;
      }
      if (priorEffectiveConfirmationId) {
        // Any new status-bearing event supersedes prior confirmation (even at
        // equal status value). Explicit, linked VALIDATION_CLEARED event in
        // the same transaction — no silent invalidation.
        await tx.patientClinicalSignObservation.create({
          data: {
            clinicId: session.clinicId,
            patientId,
            signDefinitionId,
            eventType: 'VALIDATION_CLEARED',
            observedStatus: null,
            sourcesObservation: [],
            originType: input.originType,
            originRef,
            documentedByMembershipId: session.membershipId,
            note: null,
            eventSeq: lastSeq + 1,
            clearsEventId: priorEffectiveConfirmationId,
            reasonEventId: event.id,
          },
        });
        lastSeq += 1;
      }

      await tx.patientClinicalSign.update({
        where: { id: locked.id },
        data: {
          lastEventSeq: lastSeq,
          lastStatusEventSeq: seq,
          currentStatus: input.status,
          statusAsOf: event.documentedAt,
          lastConfirmedEventId: null,
          lastConfirmedByMembershipId: null,
          lastConfirmedAt: null,
        },
      });

      await this.audit.record({
        tx,
        session,
        action: input.eventType === 'STATUS_CORRECTION' ? 'REGISTRY_SIGN_CORRECTED' : 'REGISTRY_SIGN_OBSERVED',
        resourceType: 'PatientClinicalSignObservation',
        resourceId: event.id,
        metadata: {
          patientId,
          signDefinitionId,
          status: input.status,
          originType: input.originType,
          originRef,
          eventSeq: seq,
          clearedConfirmationEventId: priorEffectiveConfirmationId,
        },
      });

      return event;
    });

    return confirmedView(result);
  }
}

function confirmedView(row: {
  id: string;
  eventSeq: number;
  eventType: string;
  observedStatus: string | null;
  documentedAt: Date;
  confirmsEventId: string | null;
  clearsEventId: string | null;
  reasonEventId: string | null;
  supersedesEventId: string | null;
}) {
  return {
    id: row.id,
    eventSeq: row.eventSeq,
    eventType: row.eventType,
    observedStatus: row.observedStatus,
    documentedAt: row.documentedAt,
    confirmsEventId: row.confirmsEventId,
    clearsEventId: row.clearsEventId,
    reasonEventId: row.reasonEventId,
    supersedesEventId: row.supersedesEventId,
  };
}
