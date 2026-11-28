/**
 * Pure consent-state resolution shared by the patient-profile consent UI,
 * the patient-creation form, and tests. No backend/store imports — fully
 * unit-testable (project test convention: pure functions).
 *
 * Honesty rules encoded here:
 *  - GRANTED with expiresAt in the past is EXPIRED, not active (mirrors the
 *    backend gate `expiresAt > now`).
 *  - Missing consent is NOT the same as withdrawn — both block recording,
 *    but they display differently (never_assessed ≠ absence conflation).
 *  - No signature/document-version fields exist in the model; nothing here
 *    may imply legal proof of consent.
 */
import type { ConsentRecord, ConsentType } from '../../types/clinical';

export type ConsentUiState = 'active' | 'expired' | 'withdrawn' | 'none';

export interface ResolvedConsent {
  state: ConsentUiState;
  /** The currently active (unexpired GRANTED) record, if any. */
  activeRecord: ConsentRecord | null;
  /** The most recent record of this type (by grantedAt), regardless of state. */
  latestRecord: ConsentRecord | null;
}

function isActive(record: ConsentRecord, now: number): boolean {
  if (record.status !== 'GRANTED') return false;
  if (!record.expiresAt) return true;
  return new Date(record.expiresAt).getTime() > now;
}

/**
 * Resolves the UI state for one consent type from the patient's records.
 * `now` defaults to the current time; tests pass a fixed timestamp.
 */
export function resolveConsentStatus(
  records: ConsentRecord[],
  type: ConsentType,
  now: number = Date.now(),
): ResolvedConsent {
  const ofType = records.filter((r) => r.consentType === type);
  if (ofType.length === 0) {
    return { state: 'none', activeRecord: null, latestRecord: null };
  }
  const latestRecord = ofType
    .slice()
    .sort((a, b) => new Date(b.grantedAt).getTime() - new Date(a.grantedAt).getTime())[0];
  const activeRecord = ofType.find((r) => isActive(r, now)) ?? null;
  let state: ConsentUiState;
  if (activeRecord) state = 'active';
  else if (latestRecord.status === 'GRANTED') state = 'expired';
  else state = 'withdrawn';
  return { state, activeRecord, latestRecord };
}

/** Maps a resolved state to the store's boolean flag (audioConsent etc.). */
export function isConsentEffectivelyGranted(records: ConsentRecord[], type: ConsentType, now: number = Date.now()): boolean {
  return resolveConsentStatus(records, type, now).state === 'active';
}

/** Human-facing date formatter (ISO date part only; empty for null). */
export function consentDateLabel(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}
