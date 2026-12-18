/**
 * NABRA — Registry reducer unit tests (Phase 2.2-B).
 *
 * Deterministic scenarios from the approved architecture chain (edge-case
 * consistency report T1–T6 semantics), proving the pure derivation rules
 * that BOTH the transactional write path and the rebuild path rely on:
 * duplicate confirmations, supersession clearing, observation-scoped
 * coverage (equal status never inherits confirmation), rebuild equivalence
 * and linkage validation.
 */
import { describe, expect, it } from 'vitest';
import {
  deriveEffectiveConfirmation,
  deriveRegistryState,
  isConfirmationEffective,
  validateEventLinkage,
  type RegistryEventLike,
} from './registry-reducer.js';

const T0 = new Date('2026-01-01T00:00:00Z');
const t = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

/** Per-scenario event factory: each test creates its own counter so the
 *  literal linkage ids used in scenarios (E1, E2, …) always exist. */
function makeEventFactory() {
  let seq = 0;
  return function event(
    partial: Partial<RegistryEventLike> & { eventType: RegistryEventLike['eventType'] },
  ): RegistryEventLike {
    seq += 1;
    return {
      id: partial.id ?? `E${seq}`,
      eventSeq: partial.eventSeq ?? seq,
      observedStatus: null,
      documentedAt: t(seq),
      documentedByMembershipId: 'membership-a',
      supersedesEventId: null,
      confirmsEventId: null,
      clearsEventId: null,
      reasonEventId: null,
      ...partial,
    };
  };
}

describe('registry reducer — status derivation', () => {
  it('derives currentStatus from the newest status-bearing event only', () => {
    const event = makeEventFactory();
    const log = [
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }),
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1' }),
    ];
    const state = deriveRegistryState(log);
    expect(state.currentStatus).toBe('PRESENT');
    expect(state.lastStatusEventSeq).toBe(1);
    expect(state.lastEventSeq).toBe(2);
    expect(state.lastConfirmedEventId).toBe('E2');
  });

  it('never lets CONFIRMED or VALIDATION_CLEARED become the status source', () => {
    const event = makeEventFactory();
    const log = [
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }),
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1' }),
      event({ eventType: 'VALIDATION_CLEARED', clearsEventId: 'E2', reasonEventId: 'E1' }),
    ];
    const state = deriveRegistryState(log);
    expect(state.currentStatus).toBe('PRESENT');
    expect(state.lastConfirmedEventId).toBeNull();
  });

  it('orders by eventSeq regardless of input order', () => {
    const event = makeEventFactory();
    const e1 = event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT', eventSeq: 1, id: 'A1' });
    const e2 = event({ eventType: 'STATUS_OBSERVED', observedStatus: 'ABSENT_AFTER_ASSESSMENT', eventSeq: 2, id: 'A2' });
    expect(deriveRegistryState([e2, e1]).currentStatus).toBe('ABSENT_AFTER_ASSESSMENT');
  });
});

describe('registry reducer — observation-scoped confirmations (T1–T6)', () => {
  it('T1/T2: several confirmations of one observation — newest is effective, earlier ones superseded but stored', () => {
    const event = makeEventFactory();
    const log = [
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }), // E1
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1', documentedByMembershipId: 'ortho-1' }), // E2
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1', documentedByMembershipId: 'ortho-2' }), // E3
    ];
    const effective = deriveEffectiveConfirmation(log);
    expect(effective?.id).toBe('E3');
    expect(isConfirmationEffective(log[1], log)).toBe(false); // superseded by the newer confirmation
    expect(isConfirmationEffective(log[2], log)).toBe(true);
  });

  it('T3/T4: a newer PRESENT observation with new sources does NOT inherit the confirmation and clears it', () => {
    const event = makeEventFactory();
    const log = [
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }), // E1 (S1)
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1' }), // E2
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }), // E3 (S2 — same status value)
      event({ eventType: 'VALIDATION_CLEARED', clearsEventId: 'E2', reasonEventId: 'E3' }), // E4
    ];
    const state = deriveRegistryState(log);
    expect(state.currentStatus).toBe('PRESENT');
    expect(state.lastConfirmedEventId).toBeNull();
    expect(deriveEffectiveConfirmation(log)).toBeNull();
    expect(isConfirmationEffective(log[1], log)).toBe(false); // E2 covers a superseded observation
  });

  it('T6: a correction supersedes the current observation and requires fresh confirmation', () => {
    const event = makeEventFactory();
    const log = [
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }), // E1
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1' }), // E2
      event({ eventType: 'STATUS_CORRECTION', observedStatus: 'PRESENT', supersedesEventId: 'E1' }), // E3
      event({ eventType: 'VALIDATION_CLEARED', clearsEventId: 'E2', reasonEventId: 'E3' }), // E4
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E3' }), // E5 — fresh confirmation of the corrected event
    ];
    const state = deriveRegistryState(log);
    expect(state.currentStatus).toBe('PRESENT');
    expect(state.lastStatusEventSeq).toBe(3);
    expect(state.lastConfirmedEventId).toBe('E5');
    expect(deriveEffectiveConfirmation(log)?.id).toBe('E5');
  });

  it('T5: replay (rebuild) of a full scenario equals the stepwise derived state', () => {
    const event = makeEventFactory();
    const scenario = [
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }), // E1
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1' }), // E2
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'ABSENT_AFTER_ASSESSMENT' }), // E3
      event({ eventType: 'VALIDATION_CLEARED', clearsEventId: 'E2', reasonEventId: 'E3' }), // E4
      event({ eventType: 'STATUS_CORRECTION', observedStatus: 'PRESENT', supersedesEventId: 'E3' }), // E5
      event({ eventType: 'VALIDATION_CLEARED', clearsEventId: 'E2', reasonEventId: 'E5' }), // E6 (structural replay check)
    ];
    const stepwise = deriveRegistryState(scenario);
    const replay = deriveRegistryState([...scenario].reverse());
    expect(replay).toEqual(stepwise);
    expect(stepwise.currentStatus).toBe('PRESENT');
    expect(stepwise.lastConfirmedEventId).toBeNull();
    expect(stepwise.lastStatusEventSeq).toBe(5);
    expect(stepwise.lastEventSeq).toBe(6);
  });

  it('effective confirmation requires the covered observation to be the current one', () => {
    const event = makeEventFactory();
    const log = [
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }), // E1
      event({ eventType: 'CONFIRMED', confirmsEventId: 'E1' }), // E2
      event({ eventType: 'STATUS_OBSERVED', observedStatus: 'ABSENT_AFTER_ASSESSMENT' }), // E3
    ];
    // Even without an explicit clearing event (the service always writes one),
    // a confirmation whose covered observation is superseded is not effective.
    expect(isConfirmationEffective(log[1], log)).toBe(false);
    expect(deriveEffectiveConfirmation(log)).toBeNull();
  });
});

describe('registry reducer — linkage validation', () => {
  it('rejects incoherent linkage per event type', () => {
    const event = makeEventFactory();
    const base = {
      eventSeq: 1,
      documentedAt: T0,
      documentedByMembershipId: 'm',
      observedStatus: null,
      supersedesEventId: null,
      confirmsEventId: null,
      clearsEventId: null,
      reasonEventId: null,
    };
    expect(validateEventLinkage({ ...base, eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' }, [])).toEqual([]);
    expect(
      validateEventLinkage({ ...base, eventType: 'STATUS_OBSERVED', observedStatus: null }, []).length,
    ).toBeGreaterThan(0);
    expect(validateEventLinkage({ ...base, eventType: 'STATUS_CORRECTION' }, []).length).toBeGreaterThan(0);
    expect(validateEventLinkage({ ...base, eventType: 'CONFIRMED' }, []).length).toBeGreaterThan(0);
    expect(
      validateEventLinkage({ ...base, eventType: 'CONFIRMED', confirmsEventId: 'missing' }, []).length,
    ).toBeGreaterThan(0);
    expect(
      validateEventLinkage(
        { ...base, eventType: 'VALIDATION_CLEARED', clearsEventId: 'x', reasonEventId: 'y' },
        [],
      ).length,
    ).toBe(2); // both references unknown in an empty log
    expect(
      validateEventLinkage(
        { ...base, eventType: 'CONFIRMED', confirmsEventId: 'E1', supersedesEventId: 'E1' },
        [event({ eventType: 'STATUS_OBSERVED', observedStatus: 'PRESENT' })], // id E1
      ).length,
    ).toBe(1); // confirms + supersedes at once is invalid
  });
});
