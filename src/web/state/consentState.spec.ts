import { describe, expect, it } from 'vitest';
import {
  consentDateLabel,
  isConsentEffectivelyGranted,
  resolveConsentStatus,
} from './consentState';
import type { ConsentRecord } from '../../types/clinical';

const NOW = new Date('2026-11-28T12:00:00Z').getTime();

function record(overrides: Partial<ConsentRecord>): ConsentRecord {
  return {
    id: 'c-1',
    consentType: 'AUDIO_RECORDING',
    status: 'GRANTED',
    grantedAt: '2026-11-01T10:00:00.000Z',
    withdrawnAt: null,
    expiresAt: null,
    demo: false,
    ...overrides,
  };
}

describe('resolveConsentStatus', () => {
  it('reports none when no records exist', () => {
    const r = resolveConsentStatus([], 'AUDIO_RECORDING', NOW);
    expect(r.state).toBe('none');
    expect(r.activeRecord).toBeNull();
    expect(r.latestRecord).toBeNull();
  });

  it('reports active for an unexpired GRANTED consent', () => {
    const r = resolveConsentStatus(
      [record({ expiresAt: '2027-01-01T00:00:00.000Z' })],
      'AUDIO_RECORDING',
      NOW,
    );
    expect(r.state).toBe('active');
    expect(r.activeRecord?.id).toBe('c-1');
  });

  it('reports active when expiresAt is null (no expiry)', () => {
    const r = resolveConsentStatus([record({})], 'AUDIO_RECORDING', NOW);
    expect(r.state).toBe('active');
  });

  it('treats a GRANTED consent expired exactly at now as EXPIRED (backend parity: expiresAt > now)', () => {
    const r = resolveConsentStatus(
      [record({ expiresAt: '2026-11-28T12:00:00.000Z' })],
      'AUDIO_RECORDING',
      NOW,
    );
    expect(r.state).toBe('expired');
    expect(isConsentEffectivelyGranted([record({ expiresAt: '2026-11-28T12:00:00.000Z' })], 'AUDIO_RECORDING', NOW)).toBe(false);
  });

  it('reports expired for GRANTED with past expiry', () => {
    const r = resolveConsentStatus(
      [record({ expiresAt: '2026-11-01T00:00:00.000Z' })],
      'AUDIO_RECORDING',
      NOW,
    );
    expect(r.state).toBe('expired');
  });

  it('reports withdrawn when the latest record is WITHDRAWN', () => {
    const r = resolveConsentStatus(
      [record({ status: 'WITHDRAWN', withdrawnAt: '2026-11-10T00:00:00.000Z' })],
      'AUDIO_RECORDING',
      NOW,
    );
    expect(r.state).toBe('withdrawn');
  });

  it('prefers the newest record when an old withdrawal precedes a new grant', () => {
    const old = record({ id: 'c-old', grantedAt: '2026-10-01T00:00:00.000Z', status: 'WITHDRAWN', withdrawnAt: '2026-10-05T00:00:00.000Z' });
    const recent = record({ id: 'c-new', grantedAt: '2026-11-20T00:00:00.000Z' });
    const r = resolveConsentStatus([old, recent], 'AUDIO_RECORDING', NOW);
    expect(r.state).toBe('active');
    expect(r.latestRecord?.id).toBe('c-new');
  });

  it('filters by consent type (audio does not satisfy data and vice versa)', () => {
    const audio = record({ consentType: 'AUDIO_RECORDING' });
    const r = resolveConsentStatus([audio], 'DATA_PROCESSING', NOW);
    expect(r.state).toBe('none');
    expect(isConsentEffectivelyGranted([audio], 'DATA_PROCESSING', NOW)).toBe(false);
  });

  it('isConsentEffectivelyGranted mirrors the backend audio gate', () => {
    expect(isConsentEffectivelyGranted([record({})], 'AUDIO_RECORDING', NOW)).toBe(true);
    expect(isConsentEffectivelyGranted([record({ status: 'WITHDRAWN' })], 'AUDIO_RECORDING', NOW)).toBe(false);
    expect(isConsentEffectivelyGranted([record({ expiresAt: '2026-01-01T00:00:00.000Z' })], 'AUDIO_RECORDING', NOW)).toBe(false);
  });
});

describe('consentDateLabel', () => {
  it('formats ISO dates to YYYY-MM-DD and renders empty for null', () => {
    expect(consentDateLabel('2026-11-20T14:30:00.000Z')).toBe('2026-11-20');
    expect(consentDateLabel(null)).toBe('');
  });
});
