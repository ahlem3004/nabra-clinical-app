/**
 * UI feedback/routing decisions shared by the screen-level async-action fixes
 * (R-mission batch 2 frontend audit). Pure functions — unit-tested in node
 * vitest (no DOM runner required; R13 constraint: no new dependencies).
 */

/** Which sink the running app talks to ('demo' = in-memory store). */
export type StoreMode = 'demo' | 'api';

/**
 * Honest feedback line for the therapy-session save action.
 * Demo mode: the session lives in in-memory demo data only (verbatim legacy
 * copy). API mode: the row was persisted server-side — success is claimed
 * only after the store resolved; failures are explicit, never silent.
 */
export function therapySessionSaveFeedback(
  mode: StoreMode,
  outcome: 'saved' | 'failed',
): string {
  if (outcome === 'failed') {
    return 'فشل حفظ الجلسة — تحقق من الاتصال وأعد المحاولة.';
  }
  return mode === 'demo'
    ? 'أضيفت جلسة علاج تجريبية إلى ذاكرة هذه الجلسة فقط.'
    : 'أُضيفت الجلسة على الخادم ✓';
}

/** Honest feedback line for a FAILED patient form save (success navigates
 *  away; only failures produce a message). */
export function patientSaveFailedFeedback(): string {
  return 'فشل الحفظ — تحقق من الاتصال وأعد المحاولة.';
}

/**
 * Dashboard "new assessment" quick action target.
 * Demo mode: the demo store can create an assessment for the demo patient
 * (PAT-001) directly — legacy behavior. API mode: assessments require a REAL
 * backend patient (demo ids like PAT-001 would be rejected by the API), so
 * the action routes to the patients list where the clinician picks a patient
 * and starts the assessment from the profile — the request is never sent
 * with a patient id that cannot exist.
 */
export function newAssessmentTarget(mode: StoreMode): 'create' | 'patients' {
  return mode === 'api' ? 'patients' : 'create';
}
