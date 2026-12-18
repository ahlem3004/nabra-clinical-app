/**
 * Phase 2.3 — unified registry web state tests (pure helpers).
 */
import { describe, expect, it } from 'vitest';
import {
  currentObservationOf,
  groupRegistrySigns,
  isEffectivelyConfirmed,
  REGISTRY_STATUS_LABELS,
  type RegistrySignGroup,
} from './unifiedRegistry';
import type { RegistryEventDto, RegistrySignRowDto } from '../services/unifiedApi';

function row(over: Partial<RegistrySignRowDto> = {}): RegistrySignRowDto {
  return {
    signCode: 'PHO006',
    category: 'PHO',
    nomFr: 'Voix soufflée',
    observationType: 'PERCEPTUEL',
    currentStatus: null,
    statusAsOf: null,
    lastEventSeq: 0,
    lastStatusEventSeq: null,
    lastConfirmedEventId: null,
    lastConfirmedAt: null,
    confirmedByMembershipId: null,
    ...over,
  };
}

function event(over: Partial<RegistryEventDto> = {}): RegistryEventDto {
  return {
    id: 'event-1',
    eventSeq: 1,
    eventType: 'STATUS_OBSERVED',
    observedStatus: 'PRESENT',
    documentedAt: '2026-12-20T10:00:00.000Z',
    confirmsEventId: null,
    clearsEventId: null,
    reasonEventId: null,
    supersedesEventId: null,
    ...over,
  };
}

describe('registry grouping', () => {
  it('groups signs by original subsystem category in stable order', () => {
    const groups: RegistrySignGroup[] = groupRegistrySigns([
      row({ signCode: 'NEU002', category: 'NEU' }),
      row({ signCode: 'RESP001', category: 'RESP' }),
      row({ signCode: 'PHO006', category: 'PHO' }),
    ]);
    expect(groups.map((g) => g.category)).toEqual(['RESP', 'PHO', 'NEU']);
    expect(groups[1].signs.map((s) => s.signCode)).toEqual(['PHO006']);
    expect(groups[1].label).toBe('الصوت والنطق');
  });

  it('keeps unknown categories at the end instead of dropping them', () => {
    const groups = groupRegistrySigns([row({ signCode: 'X1', category: 'ZZZ' })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('ZZZ');
  });

  it('labels statuses verbatim — NOT_EVALUATED is never presented as ABSENT', () => {
    expect(REGISTRY_STATUS_LABELS.NOT_EVALUATED).toBe('غير مُقيَّم');
    expect(REGISTRY_STATUS_LABELS.ABSENT_AFTER_ASSESSMENT).toBe('غائب بعد الفحص');
    expect(REGISTRY_STATUS_LABELS.NOT_EVALUATED).not.toBe(REGISTRY_STATUS_LABELS.ABSENT_AFTER_ASSESSMENT);
  });
});

describe('current observation (confirmation target)', () => {
  it('selects the newest status-bearing observation', () => {
    const newest = event({ id: 'event-3', eventSeq: 3 });
    const current = currentObservationOf([
      event({ id: 'event-1', eventSeq: 1 }),
      event({ id: 'event-2', eventSeq: 2, eventType: 'CONFIRMED', observedStatus: null }),
      newest,
    ]);
    expect(current?.id).toBe('event-3');
  });

  it('ignores confirmation/validation-cleared events (never a confirmation target)', () => {
    expect(
      currentObservationOf([
        event({ id: 'c', eventSeq: 5, eventType: 'CONFIRMED', observedStatus: null }),
        event({ id: 'v', eventSeq: 6, eventType: 'VALIDATION_CLEARED', observedStatus: null }),
      ]),
    ).toBeNull();
  });

  it('returns null when no observation exists (nothing to confirm)', () => {
    expect(currentObservationOf([])).toBeNull();
  });
});

describe('effective confirmation', () => {
  it('requires BOTH a confirmation reference and PRESENT status', () => {
    expect(isEffectivelyConfirmed(row({ currentStatus: 'PRESENT', lastConfirmedEventId: 'c1' }))).toBe(true);
    // Confirmed earlier but now re-observed (VALIDATION_CLEARED) → not evidence.
    expect(isEffectivelyConfirmed(row({ currentStatus: 'PRESENT', lastConfirmedEventId: null }))).toBe(false);
    // Confirmed but explicitly NOT evaluated — never evidence ('non évalué' ≠ 'absent' ≠ 'present').
    expect(isEffectivelyConfirmed(row({ currentStatus: 'NOT_EVALUATED', lastConfirmedEventId: 'c1' }))).toBe(false);
  });
});
