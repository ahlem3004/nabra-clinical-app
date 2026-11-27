/**
 * Report-draft recovery storage (R-mission, Phase 3 task E).
 *
 * The backend exposes no list-reports-by-assessment endpoint (only
 * GET /api/reports/:reportId by id), so the ONLY handle on an un-finalized
 * draft is the id the backend issued at creation. Without persistence that id
 * dies with the page session and the draft is orphaned (documented G5
 * limitation). This helper persists {reportId, version} per assessment in
 * localStorage so the NEXT session can re-discover the draft, validate it via
 * the existing GET endpoint, and finalize it — never re-create it.
 *
 * Contract:
 *  - stores ONLY opaque ids and version numbers — NO clinical content;
 *  - storage failures are swallowed (recovery is best-effort; the finalize
 *    flow itself never depends on it);
 *  - a Storage implementation is injectable for tests (node vitest has no DOM).
 */

const KEY_PREFIX = 'nabra.reportDraft.';

export interface StoredDraftRef {
  reportId: string;
  version: number;
  /** Best-effort local timestamp of when the ref was stored (display only). */
  storedAt: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Guarded default storage: undefined outside the browser / on failure. */
function defaultStorage(): StorageLike | null {
  try {
    // eslint-disable-next-line no-undef
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredDraft(storage: StorageLike | null, assessmentId: string): StoredDraftRef | null {
  if (!storage || !assessmentId) return null;
  try {
    const raw = storage.getItem(KEY_PREFIX + assessmentId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraftRef>;
    if (typeof parsed.reportId !== 'string' || parsed.reportId.length === 0) return null;
    if (typeof parsed.version !== 'number' || !Number.isFinite(parsed.version)) return null;
    return {
      reportId: parsed.reportId,
      version: parsed.version,
      storedAt: typeof parsed.storedAt === 'string' ? parsed.storedAt : '',
    };
  } catch {
    return null;
  }
}

export function storeDraft(
  storage: StorageLike | null,
  assessmentId: string,
  ref: { reportId: string; version: number },
): void {
  if (!storage || !assessmentId) return;
  if (!ref.reportId || !Number.isFinite(ref.version)) return;
  try {
    const payload: StoredDraftRef = {
      reportId: ref.reportId,
      version: ref.version,
      storedAt: new Date().toISOString(),
    };
    storage.setItem(KEY_PREFIX + assessmentId, JSON.stringify(payload));
  } catch {
    // Best-effort only — recovery is an optimization, never a requirement.
  }
}

export function clearStoredDraft(storage: StorageLike | null, assessmentId: string): void {
  if (!storage || !assessmentId) return;
  try {
    storage.removeItem(KEY_PREFIX + assessmentId);
  } catch {
    // Ignore storage errors.
  }
}

/** Convenience accessor matching the browser default (injectable in tests). */
export function browserDraftStorage(): StorageLike | null {
  return defaultStorage();
}
