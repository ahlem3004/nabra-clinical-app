/**
 * Phase 3 (G1/G3/G4): PURE mapping helpers between the frontend clinical
 * form state and the existing backend endpoints. No clinical scoring,
 * interpretation, or meaning is computed here — these are field-name
 * translations and state-code mappings only, fully unit-tested.
 *
 * Backend contracts used (all pre-existing, no schema/API changes):
 *  - PUT /assessments/:id/severity      { scaleCode?, clinicianNote?, intelligibilityNote?, functionalImpact? }
 *  - PUT /assessments/:id/comparison    { selectedProfile?, evidence?, clinicianNotes?, confirmed? }
 *  - PUT /assessments/:id/questionnaire/responses { questionId, answerValue?, responseState }
 *    with ResponseState = ANSWERED | NOT_EVALUATED | UNKNOWN
 */

/** Local-only severity keys: no backend field maps to them safely, so they
 *  stay in local UI state and the UI reports them as not persisted. */
export const SEVERITY_LOCAL_ONLY_KEYS: ReadonlySet<string> = new Set(['notes']);

const SEVERITY_KEY_TO_FIELD: Record<string, string> = {
  scale: 'scaleCode',
  scaleNote: 'clinicianNote',
  intelligibility: 'intelligibilityNote',
  functionalImpact: 'functionalImpact',
};

/** Returns the backend severity field for a form key, or null when the key
 *  is comparison-related or local-only. */
export function severityFieldForKey(key: string): string | null {
  if (SEVERITY_LOCAL_ONLY_KEYS.has(key)) return null;
  return SEVERITY_KEY_TO_FIELD[key] ?? null;
}

export interface ComparisonKeyParts {
  kind: 'profile' | 'comparisonNote' | 'confirmed' | 'evidence';
  profile?: string;
  evidenceKind?: string;
}

/** Classifies a severity-form key as a comparison-field write. */
export function comparisonKeyParts(key: string): ComparisonKeyParts | null {
  if (key === 'profile') return { kind: 'profile' };
  if (key === 'comparisonNote') return { kind: 'comparisonNote' };
  if (key === 'profileConfirmed') return { kind: 'confirmed' };
  if (key.startsWith('profileEvidence:')) {
    // profileEvidence:<profile>:<supporting|conflicting|missing|source>
    const rest = key.slice('profileEvidence:'.length);
    const idx = rest.indexOf(':');
    if (idx <= 0 || idx === rest.length - 1) return null;
    return {
      kind: 'evidence',
      profile: rest.slice(0, idx),
      evidenceKind: rest.slice(idx + 1),
    };
  }
  return null;
}

/** Builds the severity PUT payload from the persisted subset of a form. */
export function buildSeverityPayload(form: Record<string, string>): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const [key, value] of Object.entries(form)) {
    const field = severityFieldForKey(key);
    if (field && value !== '') payload[field] = value;
  }
  return payload;
}

/** Builds the comparison PUT payload from the persisted subset of a form.
 *  `confirmed` reflects the checkbox state ('true' string in the form). */
export function buildComparisonPayload(form: Record<string, string>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  const evidence: Record<string, Record<string, string>> = {};
  for (const [key, value] of Object.entries(form)) {
    const parts = comparisonKeyParts(key);
    if (!parts) continue;
    if (parts.kind === 'profile' && value !== '') payload.selectedProfile = value;
    if (parts.kind === 'comparisonNote' && value !== '') payload.clinicianNotes = value;
    if (parts.kind === 'confirmed') payload.confirmed = value === 'true';
    if (parts.kind === 'evidence' && value !== '' && parts.profile && parts.evidenceKind) {
      (evidence[parts.profile] ??= {})[parts.evidenceKind] = value;
    }
  }
  if (Object.keys(evidence).length > 0) payload.evidence = evidence;
  return payload;
}

/** Maps a questionnaire answer value to the backend ResponseState code.
 *  The option values 'unknown' / 'not_assessed' are the screen's existing
 *  documented states — nothing here scores or interprets the answer. */
export function responseStateFor(answerValue: string): 'ANSWERED' | 'NOT_EVALUATED' | 'UNKNOWN' {
  if (answerValue === 'unknown') return 'UNKNOWN';
  if (answerValue === 'not_assessed' || answerValue === 'not_evaluated') return 'NOT_EVALUATED';
  return 'ANSWERED';
}

export interface BackendQuestionnaireResponseRow {
  questionId: string;
  answerValue: string | null;
  responseState: string;
}

/** Seeds the frontend answers record from backend response rows (reload). */
export function mapBackendResponses(
  rows: readonly BackendQuestionnaireResponseRow[],
): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const row of rows) {
    if (row.answerValue === null || row.answerValue === '') continue;
    answers[row.questionId] = row.answerValue;
  }
  return answers;
}

export type PersistStatus = 'saving' | 'saved' | 'local' | 'error';

// ---------------------------------------------------------------------------
// G2 — structured clinical findings (signs + observations), design:
// docs/g2-findings-persistence-design.md. PURE mapping only; persistence
// scheduling lives in clinicalPersistence.ts.
//
// Verified backend contract (existing endpoints, no changes):
//   GET/POST/PATCH /api/assessments/:id/signs         (CreateSignDto / UpdateSignDto)
//   GET/POST/PATCH /api/assessments/:id/observations  (CreateObservationDto / UpdateObservationDto)
// SignStatus enum (verbatim): OBSERVED | ABSENT_AFTER_ASSESSMENT | NOT_EVALUATED | UNKNOWN.
// Domain codes: the 8 codes seeded by backend DOMAIN_DEFS (src/assessments/domains.ts)
// — identical to the frontend module ids; nothing invented here.
// ---------------------------------------------------------------------------

/** Verbatim Prisma SignStatus values — never reinterpreted or re-cased. */
export const SIGN_STATUS_VALUES = [
  'OBSERVED',
  'ABSENT_AFTER_ASSESSMENT',
  'NOT_EVALUATED',
  'UNKNOWN',
] as const;

export type SignStatusValue = (typeof SIGN_STATUS_VALUES)[number];

/** The 8 backend domain codes (DOMAIN_DEFS) — used to guard G2 writes. */
export const G2_DOMAIN_CODES = [
  'oral-motor',
  'respiration',
  'phonation',
  'resonance',
  'articulation',
  'prosody',
  'intelligibility',
  'clinical-signs',
] as const;

export function isKnownDomainCode(code: string): code is (typeof G2_DOMAIN_CODES)[number] {
  return (G2_DOMAIN_CODES as readonly string[]).includes(code);
}

/** Backend DTO limits (verified from findings.dto.ts). */
export const G2_LIMITS = {
  signCode: 64,
  signNotes: 4000,
  observation: 8000,
} as const;

export interface SignEntry {
  status: SignStatusValue;
  notes: string;
}

export interface ObservationEntry {
  /** Server row id once known (POST response or reload seeding); null while
   *  the row has not been confirmed by the backend. */
  id: string | null;
  domainCode: string;
  observation: string;
  /** Backend observedAt when server-provided — never invented client-side. */
  observedAt: string | null;
}

/**
 * Store key for one coded sign: unique per (assessment, domainCode, signCode)
 * pair — matches the backend's upsert semantics (one row per pair; changes
 * PATCH the existing row). signCode is trimmed but otherwise verbatim.
 */
export function findingsSignKey(assessmentId: string, domainCode: string, signCode: string): string {
  return `${assessmentId}|sign|${domainCode}|${signCode.trim()}`;
}

/** Inverse of findingsSignKey — null for keys of other subsystems. */
export function parseFindingsSignKey(key: string): {
  assessmentId: string;
  domainCode: string;
  signCode: string;
} | null {
  const parts = key.split('|');
  if (parts.length !== 4 || parts[1] !== 'sign') return null;
  return { assessmentId: parts[0], domainCode: parts[2], signCode: parts[3] };
}

/** Store key for one findings observation (append-only entries). */
export function findingsObservationKey(assessmentId: string, localId: string): string {
  return `${assessmentId}|obs|${localId}`;
}

export function parseFindingsObservationKey(key: string): { assessmentId: string; localId: string } | null {
  const parts = key.split('|');
  if (parts.length !== 3 || parts[1] !== 'obs') return null;
  return { assessmentId: parts[0], localId: parts[2] };
}

/** Validation for a G2 sign write — returns an honest reason or null (ok). */
export function validateSignEntry(domainCode: string, signCode: string, status: string, notes: string): string | null {
  if (!isKnownDomainCode(domainCode)) return 'unknown-domain';
  const code = signCode.trim();
  if (!code) return 'empty-sign-code';
  if (code.length > G2_LIMITS.signCode) return 'sign-code-too-long';
  if (!(SIGN_STATUS_VALUES as readonly string[]).includes(status)) return 'invalid-status';
  if (notes.length > G2_LIMITS.signNotes) return 'notes-too-long';
  return null;
}

/** Validation for a G2 observation write — returns an honest reason or null (ok). */
export function validateObservationEntry(domainCode: string, observation: string): string | null {
  if (!isKnownDomainCode(domainCode)) return 'unknown-domain';
  if (!observation.trim()) return 'empty-observation';
  if (observation.length > G2_LIMITS.observation) return 'observation-too-long';
  return null;
}

/** Minimal GET /signs row shape consumed by seeding. */
export interface BackendSignRow {
  id: string;
  domainCode: string;
  signCode: string;
  status: string;
  notes: string | null;
}

/** Minimal GET /observations row shape consumed by seeding. */
export interface BackendObservationRow {
  id: string;
  domainCode: string;
  observation: string;
  observedAt: string | null;
}

export interface SeededSigns {
  /** Entries keyed by findingsSignKey(assessmentId, domainCode, signCode). */
  entries: Record<string, SignEntry>;
  /** Server row ids per FULL store key (the upsert ref cache). */
  refs: Record<string, string>;
}

/**
 * Maps GET /signs rows into store entries + refs under FULL
 * assessment-scoped keys. Rows whose status is not a verbatim SignStatus
 * value are SKIPPED (never reinterpreted); domain codes outside the verified
 * set are skipped (nothing invented).
 */
export function mapBackendSigns(rows: readonly BackendSignRow[], assessmentId: string): SeededSigns {
  const entries: Record<string, SignEntry> = {};
  const refs: Record<string, string> = {};
  for (const row of rows) {
    if (!isKnownDomainCode(row.domainCode)) continue;
    if (!(SIGN_STATUS_VALUES as readonly string[]).includes(row.status)) continue;
    const key = findingsSignKey(assessmentId, row.domainCode, row.signCode);
    entries[key] = { status: row.status as SignStatusValue, notes: row.notes ?? '' };
    refs[key] = row.id;
  }
  return { entries, refs };
}

/**
 * Maps GET /observations rows into store entries keyed by
 * `findingsObservationKey(assessmentId, 'srv-' + id)` — server rows are
 * appended verbatim (append-only log; nothing reinterpreted).
 */
export function mapBackendObservations(
  rows: readonly BackendObservationRow[],
  assessmentId: string,
): Record<string, ObservationEntry> {
  const entries: Record<string, ObservationEntry> = {};
  for (const row of rows) {
    const key = findingsObservationKey(assessmentId, `srv-${row.id}`);
    entries[key] = {
      id: row.id,
      domainCode: isKnownDomainCode(row.domainCode) ? row.domainCode : 'clinical-signs',
      observation: row.observation,
      observedAt: row.observedAt ?? null,
    };
  }
  return entries;
}

/** Local (pre-POST) observation key id — opaque, no clinical data. */
export function newObservationLocalId(): string {
  return `local-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}
