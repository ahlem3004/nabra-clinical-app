/**
 * NABRA — Patient clinical-sign registry reducer (Phase 2.2-B).
 *
 * PURE functions deriving the registry current-state from the immutable
 * event log. THE single source of truth for state derivation:
 *   - the registry service derives state with the same rules at write time
 *     (transactional projection maintenance), and
 *   - the rebuild path replays the log through the very same functions,
 *   so transactional state and rebuild state are equal by construction
 *   (proven by tests).
 *
 * Rules implemented here (approved architecture, master brief §8):
 *   - Status-bearing events: STATUS_OBSERVED and STATUS_CORRECTION only.
 *     A STATUS_CORRECTION supersedes the event named by `supersedesEventId`
 *     (traceability linkage; it changes the current status because it is a
 *     newer status-bearing event, never by modifying history).
 *   - currentStatus = observedStatus of the status-bearing event with the
 *     highest eventSeq. CONFIRMED / VALIDATION_CLEARED never carry status.
 *   - A CONFIRMED event covers EXACTLY the event named by `confirmsEventId`
 *     (observation-scoped confirmation): equal status values never inherit
 *     confirmation, and a later observation never inherits an older one's
 *     confirmation.
 *   - A confirmation is EFFECTIVE iff (a) it covers the CURRENT status-bearing
 *     event, (b) no VALIDATION_CLEARED event references it, and
 *     (c) its confirmed status value equals the current status value (the
 *     confirmed event's status — mechanically equal to currentStatus given
 *     (a), kept as an explicit invariant check).
 *   - When several confirmations cover the same current observation (e.g.
 *     two clinicians), the newest one (highest eventSeq) is the effective
 *     one; earlier confirmations remain fully stored and auditable, marked
 *     superseded. (The same-actor idempotency policy — D-17 — is NOT
 *     implemented pending the owner decision.)
 *   - VALIDATION_CLEARED references the exact confirmation it invalidates
 *     (clearsEventId) and the causing status event (reasonEventId).
 *
 * No clinical interpretation happens here: statuses, sources and events are
 * carried verbatim. No threshold, no diagnosis, no equivalence inference.
 */

export interface RegistryEventLike {
  id: string;
  eventSeq: number;
  eventType: 'STATUS_OBSERVED' | 'STATUS_CORRECTION' | 'CONFIRMED' | 'VALIDATION_CLEARED';
  observedStatus: 'PRESENT' | 'ABSENT_AFTER_ASSESSMENT' | 'NOT_EVALUATED' | 'UNKNOWN' | null;
  documentedAt: Date;
  documentedByMembershipId: string;
  supersedesEventId: string | null;
  confirmsEventId: string | null;
  clearsEventId: string | null;
  reasonEventId: string | null;
}

export interface DerivedRegistryState {
  lastEventSeq: number;
  lastStatusEventSeq: number | null;
  currentStatus: RegistryEventLike['observedStatus'];
  statusAsOf: Date | null;
  /** Event id of the effective confirmation, or null when none is effective. */
  lastConfirmedEventId: string | null;
  lastConfirmedByMembershipId: string | null;
  lastConfirmedAt: Date | null;
}

const STATUS_BEARING = new Set(['STATUS_OBSERVED', 'STATUS_CORRECTION']);

export function isStatusBearing(event: RegistryEventLike): boolean {
  return STATUS_BEARING.has(event.eventType);
}

/**
 * Derives the complete registry state from the full event log of one
 * (clinic, patient, sign) scope. Deterministic; events may be supplied in
 * any order (ordered by eventSeq internally). This is the rebuild rule.
 */
export function deriveRegistryState(events: readonly RegistryEventLike[]): DerivedRegistryState {
  const ordered = [...events].sort((a, b) => a.eventSeq - b.eventSeq);
  const state: DerivedRegistryState = {
    lastEventSeq: 0,
    lastStatusEventSeq: null,
    currentStatus: null,
    statusAsOf: null,
    lastConfirmedEventId: null,
    lastConfirmedByMembershipId: null,
    lastConfirmedAt: null,
  };

  for (const event of ordered) {
    state.lastEventSeq = event.eventSeq;
    if (isStatusBearing(event)) {
      state.lastStatusEventSeq = event.eventSeq;
      state.currentStatus = event.observedStatus;
      state.statusAsOf = event.documentedAt;
      // A new status-bearing event supersedes any prior confirmation
      // (observation-scoped coverage: the previously confirmed observation is
      // no longer the current one). The VALIDATION_CLEARED event that
      // documents the invalidation is inserted transactionally at write time;
      // the derived state below reflects its effect when replaying the log.
      state.lastConfirmedEventId = null;
      state.lastConfirmedByMembershipId = null;
      state.lastConfirmedAt = null;
    } else if (event.eventType === 'CONFIRMED') {
      state.lastConfirmedEventId = event.id;
      state.lastConfirmedByMembershipId = event.documentedByMembershipId;
      state.lastConfirmedAt = event.documentedAt;
    } else if (event.eventType === 'VALIDATION_CLEARED') {
      state.lastConfirmedEventId = null;
      state.lastConfirmedByMembershipId = null;
      state.lastConfirmedAt = null;
    }
  }

  return state;
}

/**
 * Log-derived effectiveness check for one CONFIRMED event (independent
 * cross-check used by the service and tests): effective iff it covers the
 * current status-bearing event, is not referenced by any VALIDATION_CLEARED,
 * and its covered status value equals the current status value.
 */
export function isConfirmationEffective(
  confirmedEvent: RegistryEventLike,
  events: readonly RegistryEventLike[],
): boolean {
  if (confirmedEvent.eventType !== 'CONFIRMED') return false;
  const ordered = [...events].sort((a, b) => a.eventSeq - b.eventSeq);
  const covered = ordered.find((e) => e.id === confirmedEvent.confirmsEventId);
  if (!covered || !isStatusBearing(covered)) return false;
  const state = deriveRegistryState(ordered);
  if (state.lastStatusEventSeq === null || covered.eventSeq !== state.lastStatusEventSeq) {
    return false; // covered observation is superseded — never effective
  }
  if (covered.observedStatus !== state.currentStatus) return false;
  const cleared = ordered.some(
    (e) => e.eventType === 'VALIDATION_CLEARED' && e.clearsEventId === confirmedEvent.id,
  );
  if (cleared) return false;
  // Single-effectiveness: a NEWER confirmation covering the SAME observation
  // supersedes this one (the newest covering confirmation is THE effective
  // one; earlier ones remain stored and auditable as superseded history).
  const supersededByNewer = ordered.some(
    (e) =>
      e.eventType === 'CONFIRMED' &&
      e.confirmsEventId === confirmedEvent.confirmsEventId &&
      e.eventSeq > confirmedEvent.eventSeq,
  );
  return !supersededByNewer;
}

/**
 * Effective confirmation from the log: the newest CONFIRMED that satisfies
 * isConfirmationEffective. Returns null when none is effective.
 */
export function deriveEffectiveConfirmation(
  events: readonly RegistryEventLike[],
): RegistryEventLike | null {
  const ordered = [...events].sort((a, b) => b.eventSeq - a.eventSeq); // newest first
  for (const event of ordered) {
    if (event.eventType === 'CONFIRMED' && isConfirmationEffective(event, ordered)) {
      return event;
    }
  }
  return null;
}

/**
 * Structural validation of one event against the log it belongs to (used at
 * write time before appending): linkage fields must be coherent with the
 * event type. Pure; no clinical interpretation.
 */
export function validateEventLinkage(
  event: Omit<RegistryEventLike, 'id'> & { id?: string },
  log: readonly RegistryEventLike[],
): string[] {
  const errors: string[] = [];
  const known = new Set(log.map((e) => e.id));
  switch (event.eventType) {
    case 'STATUS_OBSERVED':
      if (event.observedStatus === null) errors.push('STATUS_OBSERVED requires observedStatus');
      if (event.supersedesEventId) errors.push('STATUS_OBSERVED must not supersede an event');
      if (event.confirmsEventId || event.clearsEventId || event.reasonEventId) {
        errors.push('STATUS_OBSERVED must not carry confirmation linkage');
      }
      break;
    case 'STATUS_CORRECTION':
      if (event.observedStatus === null) errors.push('STATUS_CORRECTION requires observedStatus');
      if (!event.supersedesEventId) errors.push('STATUS_CORRECTION must name supersedesEventId');
      else if (!known.has(event.supersedesEventId)) errors.push('supersedesEventId not found in log');
      if (event.confirmsEventId || event.clearsEventId || event.reasonEventId) {
        errors.push('STATUS_CORRECTION must not carry confirmation linkage');
      }
      break;
    case 'CONFIRMED':
      if (event.observedStatus !== null) errors.push('CONFIRMED must not carry observedStatus');
      if (!event.confirmsEventId) errors.push('CONFIRMED must name confirmsEventId');
      else if (!known.has(event.confirmsEventId)) errors.push('confirmsEventId not found in log');
      if (event.supersedesEventId || event.clearsEventId || event.reasonEventId) {
        errors.push('CONFIRMED must not carry supersession or clearing linkage');
      }
      break;
    case 'VALIDATION_CLEARED':
      if (event.observedStatus !== null) errors.push('VALIDATION_CLEARED must not carry observedStatus');
      if (!event.clearsEventId) errors.push('VALIDATION_CLEARED must name clearsEventId');
      else if (!known.has(event.clearsEventId)) errors.push('clearsEventId not found in log');
      if (!event.reasonEventId) errors.push('VALIDATION_CLEARED must name reasonEventId');
      else if (!known.has(event.reasonEventId)) errors.push('reasonEventId not found in log');
      if (event.supersedesEventId || event.confirmsEventId) {
        errors.push('VALIDATION_CLEARED must not carry supersession or confirmation linkage');
      }
      break;
  }
  return errors;
}
