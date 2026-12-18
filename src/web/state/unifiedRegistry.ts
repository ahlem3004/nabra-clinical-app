/**
 * Phase 2.2-B/2.3 — unified clinical-sign registry state helpers (pure).
 *
 * The registry is the evidence source for profiling: only confirmed-PRESENT
 * current observations count, and confirmations cover EXACTLY one
 * observation. These helpers keep the UI honest: statuses are displayed
 * verbatim ('non évalué' is never 'absent'), and only the newest
 * status-bearing observation of a sign is confirmable.
 */
import type { RegistryEventDto, RegistrySignRowDto } from '../services/unifiedApi';

/** Display names of the six subsystem categories (original French wording, AR labels for the UI chrome). */
export const SIGN_CATEGORY_ORDER = ['RESP', 'PHO', 'REZ', 'ART', 'PRO', 'NEU'] as const;

export const SIGN_CATEGORY_LABELS: Record<string, string> = {
  RESP: 'التنفس',
  PHO: 'الصوت والنطق',
  REZ: 'الرنين',
  ART: 'الأصوات والتعويل',
  PRO: 'البروزيم والعبارة',
  NEU: 'الحركية العصبية',
};

export const REGISTRY_STATUS_LABELS: Record<string, string> = {
  PRESENT: 'موجود',
  ABSENT_AFTER_ASSESSMENT: 'غائب بعد الفحص',
  NOT_EVALUATED: 'غير مُقيَّم',
  UNKNOWN: 'غير محدد',
};

/** Statuses the clinician may document (UNKNOWN is never directly chosen). */
export const DOCUMENTABLE_STATUSES = ['PRESENT', 'ABSENT_AFTER_ASSESSMENT', 'NOT_EVALUATED'] as const;

export interface RegistrySignGroup {
  category: string;
  label: string;
  signs: RegistrySignRowDto[];
}

/** Groups registry rows by their original subsystem category, in stable order. */
export function groupRegistrySigns(signs: RegistrySignRowDto[]): RegistrySignGroup[] {
  const byCategory = new Map<string, RegistrySignRowDto[]>();
  for (const sign of signs) {
    const list = byCategory.get(sign.category) ?? [];
    list.push(sign);
    byCategory.set(sign.category, list);
  }
  const known = SIGN_CATEGORY_ORDER.filter((c) => byCategory.has(c));
  const extra = [...byCategory.keys()].filter((c) => !SIGN_CATEGORY_ORDER.includes(c as never));
  return [...known, ...extra].map((category) => ({
    category,
    label: SIGN_CATEGORY_LABELS[category] ?? category,
    signs: (byCategory.get(category) ?? []).slice().sort((a, b) => a.signCode.localeCompare(b.signCode)),
  }));
}

/**
 * The newest STATUS-BEARING observation of a sign — the only event that can
 * be confirmed (confirmation covers EXACTLY the current observation; stale
 * confirm attempts are refused by the backend with 409).
 */
export function currentObservationOf(events: RegistryEventDto[]): RegistryEventDto | null {
  const statusBearing = events.filter(
    (e) => e.eventType === 'STATUS_OBSERVED' || e.eventType === 'STATUS_CORRECTION',
  );
  if (statusBearing.length === 0) return null;
  return statusBearing.reduce((a, b) => (b.eventSeq > a.eventSeq ? b : a));
}

/** True when the sign currently carries an effective confirmation. */
export function isEffectivelyConfirmed(row: RegistrySignRowDto): boolean {
  return Boolean(row.lastConfirmedEventId && row.currentStatus === 'PRESENT');
}
