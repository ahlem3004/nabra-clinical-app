/**
 * Phase 3 validation round: framework-agnostic persistence controller for the
 * API clinical store. Extracted from ApiClinicalStore.tsx (behavior-preserving)
 * so persistence setters, reload seeding, and debounce behavior can be tested
 * in a plain node vitest environment — WITHOUT adding jsdom or
 * @testing-library (new dev dependencies require a separate approval; risk R13).
 *
 * The only React-specific part — reading the LATEST form state — stays in the
 * provider via the pre-existing read-only state-updater side-effect pattern.
 * The provider owns it through `ClinicalPersistencePorts.flushSeverityForm` /
 * `flushComparisonForm` and hands the freshest form to `flushSeverity` /
 * `flushComparison` at flush time. Everything else (debounce scheduling,
 * persist-state transitions, payload building, questionnaire writes, reload
 * seeding) lives here and is fully unit-tested with fake timers.
 */

import {
  buildComparisonPayload,
  buildSeverityPayload,
  comparisonKeyParts,
  mapBackendResponses,
  mapBackendObservations,
  mapBackendSigns,
  parseFindingsSignKey,
  responseStateFor,
  severityFieldForKey,
  validateObservationEntry,
  validateSignEntry,
  type BackendObservationRow,
  type BackendSignRow,
  type ObservationEntry,
  type PersistStatus,
  type SignEntry,
} from './clinicalMappings';

export const SEVERITY_DEBOUNCE_MS = 800;
export const COMPARISON_DEBOUNCE_MS = 800;
export const FINDINGS_DEBOUNCE_MS = 800;

/** Subset of GET /assessments/:id/severity the seed path consumes. */
export interface SeverityApiRecord {
  scaleCode?: unknown;
  clinicianNote?: unknown;
  intelligibilityNote?: unknown;
  functionalImpact?: unknown;
}

/** Shape of GET /assessments/:id/comparison (empty form → PENDING_VALIDATION
 *  defaults). */
export interface ComparisonApiRecord {
  selectedProfile: string | null;
  evidence: Record<string, Record<string, string>> | null;
  clinicianNotes: string | null;
  confirmed: boolean;
}

export interface ResponseRowLike {
  questionId: string;
  answerValue: string | null;
  responseState: string;
}

export interface ClinicalPersistenceApi {
  putSeverity(assessmentId: string, payload: Record<string, string>): Promise<unknown>;
  putComparison(assessmentId: string, payload: Record<string, unknown>): Promise<unknown>;
  putQuestionnaireResponse(
    assessmentId: string,
    questionId: string,
    answerValue: string | undefined,
    responseState: string,
  ): Promise<unknown>;
  getSeverity(assessmentId: string): Promise<SeverityApiRecord | null>;
  getComparison(assessmentId: string): Promise<ComparisonApiRecord>;
  getResponses(assessmentId: string): Promise<readonly ResponseRowLike[] | { items?: readonly ResponseRowLike[] }>;
  // ---- G2 structured findings (existing endpoints only) ----
  getSigns(assessmentId: string): Promise<readonly BackendSignRow[]>;
  getObservations(assessmentId: string): Promise<readonly BackendObservationRow[]>;
  postSign(
    assessmentId: string,
    payload: { domainCode: string; signCode: string; status: string; notes?: string },
  ): Promise<{ id: string }>;
  patchSign(
    assessmentId: string,
    signId: string,
    payload: { status: string; notes: string },
  ): Promise<unknown>;
  postObservation(
    assessmentId: string,
    payload: { domainCode: string; observation: string },
  ): Promise<{ id: string; observedAt?: string | null }>;
}

export interface ClinicalPersistencePorts {
  setPersistState(key: string, status: PersistStatus): void;
  /**
   * Provider-owned flush entries: they run inside a READ-ONLY state updater
   * (returning the same map reference) so the flush always sees the latest
   * committed form, then delegate to `flushSeverity` / `flushComparison`
   * with that form.
   */
  flushSeverityForm(assessmentId: string): void;
  flushComparisonForm(assessmentId: string): void;
  /** Reload-seeding sinks (provider merges into its state). */
  onSeedForm(assessmentId: string, form: Record<string, string>): void;
  onSeedAnswers(assessmentId: string, answers: Record<string, string>): void;
  // ---- G2 structured findings ----
  /** Read-only-updater flush entries for the latest findings maps. */
  flushFindingsSignsForm(assessmentId: string): void;
  flushFindingsObservationsForm(assessmentId: string): void;
  /** Reload-seeding sinks for findings (server rows win on reload). */
  onSeedSigns(assessmentId: string, entries: Record<string, SignEntry>): void;
  onSeedObservations(assessmentId: string, entries: Record<string, ObservationEntry>): void;
  /** Called after the backend CONFIRMS an observation row (POST response):
   *  the provider stamps the server id so the entry can never be re-POSTed
   *  (duplicate-submission prevention) and the UI can show server-confirmed
   *  state. */
  onObservationPersisted(
    assessmentId: string,
    key: string,
    serverId: string,
    observedAt: string | null,
  ): void;
}

/**
 * Builds the seeded severity/comparison form from the backend records —
 * identical field mapping to the original inline seed block:
 * scale→scaleCode, scaleNote→clinicianNote, intelligibility→intelligibilityNote,
 * functionalImpact→functionalImpact, profile/comparisonNote/profileConfirmed
 * ('true' literal) and `profileEvidence:<profile>:<kind>` keys.
 */
export function buildSeededForm(
  severity: SeverityApiRecord | null,
  comparison: ComparisonApiRecord,
): Record<string, string> {
  const form: Record<string, string> = {};
  if (severity) {
    if (severity.scaleCode) form.scale = String(severity.scaleCode);
    if (severity.clinicianNote) form.scaleNote = String(severity.clinicianNote);
    if (severity.intelligibilityNote) form.intelligibility = String(severity.intelligibilityNote);
    if (severity.functionalImpact) form.functionalImpact = String(severity.functionalImpact);
  }
  form.profile = comparison.selectedProfile ?? '';
  form.comparisonNote = comparison.clinicianNotes ?? '';
  form.profileConfirmed = comparison.confirmed ? 'true' : 'false';
  for (const [profile, kinds] of Object.entries(comparison.evidence ?? {})) {
    for (const [kind, value] of Object.entries(kinds ?? {})) {
      form[`profileEvidence:${profile}:${kind}`] = String(value ?? '');
    }
  }
  return form;
}

export class ClinicalPersistenceController {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly api: ClinicalPersistenceApi,
    private readonly ports: ClinicalPersistencePorts,
  ) {}

  /**
   * Classifies a severity-form write and schedules the right persistence:
   * comparison keys → debounced PUT /comparison, mapped severity keys →
   * debounced PUT /severity, local-only keys ('notes') → nothing (the UI
   * reports them as session-only). Matches the original inline logic 1:1.
   */
  persistSeverityValue(assessmentId: string, key: string): void {
    if (comparisonKeyParts(key)) {
      this.scheduleComparisonPersist(assessmentId);
      return;
    }
    if (!severityFieldForKey(key)) return; // local-only key — no badge, no PUT
    this.scheduleSeverityPersist(assessmentId);
  }

  scheduleSeverityPersist(assessmentId: string): void {
    const stateKey = `severity:${assessmentId}`;
    this.ports.setPersistState(stateKey, 'saving');
    this.schedule(stateKey, SEVERITY_DEBOUNCE_MS, () => {
      this.timers.delete(stateKey);
      this.ports.flushSeverityForm(assessmentId);
    });
  }

  scheduleComparisonPersist(assessmentId: string): void {
    const stateKey = `comparison:${assessmentId}`;
    this.ports.setPersistState(stateKey, 'saving');
    this.schedule(stateKey, COMPARISON_DEBOUNCE_MS, () => {
      this.timers.delete(stateKey);
      this.ports.flushComparisonForm(assessmentId);
    });
  }

  /** Called by the provider's flush port with the LATEST form. */
  flushSeverity(assessmentId: string, latestForm: Record<string, string>): void {
    const stateKey = `severity:${assessmentId}`;
    void this.api
      .putSeverity(assessmentId, buildSeverityPayload(latestForm))
      .then(() => this.ports.setPersistState(stateKey, 'saved'))
      .catch(() => this.ports.setPersistState(stateKey, 'error'));
  }

  /** Called by the provider's flush port with the LATEST form. */
  flushComparison(assessmentId: string, latestForm: Record<string, string>): void {
    const stateKey = `comparison:${assessmentId}`;
    void this.api
      .putComparison(assessmentId, buildComparisonPayload(latestForm))
      .then(() => this.ports.setPersistState(stateKey, 'saved'))
      .catch(() => this.ports.setPersistState(stateKey, 'error'));
  }

  /**
   * Questionnaire answer persistence (immediate, no debounce — matches the
   * original inline logic):
   *  - non-empty value → PUT with `responseStateFor(value)` and the raw value;
   *  - empty value (R16 resolution) → PUT with responseState NOT_EVALUATED and
   *    answerValue OMITTED. The backend upsert stores `answerValue = null`,
   *    and reload seeding (mapBackendResponses) skips null answers, so a
   *    cleared answer stays cleared after reload. Previously the clear was
   *    local-only, which let the old backend answer resurrect on reload.
   */
  persistQuestionnaireAnswer(assessmentId: string, questionId: string, value: string): void {
    const stateKey = `questionnaire:${assessmentId}:${questionId}`;
    this.ports.setPersistState(stateKey, 'saving');
    const answerValue = value === '' ? undefined : value;
    const responseState = value === '' ? 'NOT_EVALUATED' : responseStateFor(value);
    void this.api
      .putQuestionnaireResponse(assessmentId, questionId, answerValue, responseState)
      .then(() => this.ports.setPersistState(stateKey, 'saved'))
      .catch(() => this.ports.setPersistState(stateKey, 'error'));
  }

  /**
   * Reload seeding for one assessment: fetches severity, comparison, and
   * questionnaire responses in parallel, then hands the merged form and the
   * mapped answers to the provider. Throws on ANY fetch failure — the
   * provider turns that into `seed:<id>` = 'error' persistence state (never
   * faked as saved).
   */
  async seedAssessment(assessmentId: string): Promise<void> {
    const [severity, comparison, responses, signs, observations] = await Promise.all([
      this.api.getSeverity(assessmentId),
      this.api.getComparison(assessmentId),
      this.api.getResponses(assessmentId),
      this.api.getSigns(assessmentId),
      this.api.getObservations(assessmentId),
    ]);
    this.ports.onSeedForm(assessmentId, buildSeededForm(severity, comparison));
    const rows = Array.isArray(responses)
      ? responses
      : ((responses as { items?: readonly ResponseRowLike[] }).items ?? []);
    const seeded = mapBackendResponses(rows);
    if (Object.keys(seeded).length > 0) {
      this.ports.onSeedAnswers(assessmentId, seeded);
    }
    // G2 findings seeding: server rows win on reload (same rule as the
    // severity/comparison forms). Refs register in THIS controller so the
    // next change to a seeded sign PATCHes its real row instead of POSTing
    // a duplicate pair.
    const seededSigns = mapBackendSigns(signs, assessmentId);
    if (Object.keys(seededSigns.entries).length > 0) {
      this.ports.onSeedSigns(assessmentId, seededSigns.entries);
    }
    for (const [key, ref] of Object.entries(seededSigns.refs)) {
      this.signRefs.set(key, ref);
    }
    const seededObservations = mapBackendObservations(observations, assessmentId);
    if (Object.keys(seededObservations).length > 0) {
      this.ports.onSeedObservations(assessmentId, seededObservations);
    }
  }

  /** Cancels every pending debounced flush (provider unmount cleanup). */
  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private schedule(stateKey: string, ms: number, flush: () => void): void {
    const existing = this.timers.get(stateKey);
    if (existing) clearTimeout(existing);
    this.timers.set(stateKey, setTimeout(flush, ms));
  }

  // -------------------------------------------------------------------------
  // G2 — structured clinical findings persistence (signs + observations).
  //
  // Backend contract (existing endpoints, verified): one ClinicalSign row per
  // (domainCode, signCode) pair — changes upsert via PATCH on the known row,
  // POST only creates a NEW pair. Observations are an append-only log: every
  // entry POSTs exactly once, guarded by the server-confirmed id stamp.
  //
  // Honest states: 'saving' from the first change, 'saved' ONLY after every
  // dirty key of the group is backend-confirmed, 'error' if any write failed
  // (the failed key stays dirty and is retried by the next change/flush).
  // -------------------------------------------------------------------------

  /** Server row ids per FULL sign store key (the upsert ref cache). */
  private readonly signRefs = new Map<string, string>();
  /** Dirty (unconfirmed) keys per assessment group. */
  private readonly dirtySigns = new Map<string, Set<string>>();
  private readonly dirtyObservations = new Map<string, Set<string>>();
  /** Single in-flight guard per group — flushes never overlap. */
  private readonly signsFlushBusy = new Set<string>();
  private readonly observationsFlushBusy = new Set<string>();

  /** A sign was changed in the UI — mark dirty + schedule the debounced flush. */
  persistFindingsSign(assessmentId: string, key: string): void {
    const stateKey = `signs:${assessmentId}`;
    this.signsDirtySet(assessmentId).add(key);
    this.ports.setPersistState(stateKey, 'saving');
    this.schedule(stateKey, FINDINGS_DEBOUNCE_MS, () => {
      this.timers.delete(stateKey);
      this.ports.flushFindingsSignsForm(assessmentId);
    });
  }

  /** A new findings observation was added — mark dirty + schedule the flush. */
  persistFindingsObservation(assessmentId: string, key: string): void {
    const stateKey = `observations:${assessmentId}`;
    this.observationsDirtySet(assessmentId).add(key);
    this.ports.setPersistState(stateKey, 'saving');
    this.schedule(stateKey, FINDINGS_DEBOUNCE_MS, () => {
      this.timers.delete(stateKey);
      this.ports.flushFindingsObservationsForm(assessmentId);
    });
  }

  /** Called by the provider's flush port with the LATEST signs map. */
  flushFindingsSigns(assessmentId: string, latest: Record<string, SignEntry>): void {
    const stateKey = `signs:${assessmentId}`;
    const dirty = this.signsDirtySet(assessmentId);
    if (dirty.size === 0) {
      this.ports.setPersistState(stateKey, 'saved');
      return;
    }
    if (this.signsFlushBusy.has(assessmentId)) {
      // A flush is already running for this group: the trailing re-flush is
      // scheduled by its own completion path — never overlap (duplicate
      // submission prevention).
      return;
    }
    this.signsFlushBusy.add(assessmentId);
    const keys = [...dirty].sort();
    void (async () => {
      let failed = false;
      for (const key of keys) {
        const entry = latest[key];
        if (!entry) {
          dirty.delete(key); // stale dirty marker (form no longer has it)
          continue;
        }
        const parsed = parseFindingsSignKey(key);
        const problem = parsed
          ? validateSignEntry(parsed.domainCode, parsed.signCode, entry.status, entry.notes)
          : 'invalid-key';
        if (problem || !parsed) {
          failed = true; // never claim saved for an invalid write
          continue;
        }
        const knownRef = this.signRefs.get(key);
        try {
          if (knownRef) {
            await this.api.patchSign(assessmentId, knownRef, {
              status: entry.status,
              notes: entry.notes,
            });
          } else {
            const created = await this.api.postSign(assessmentId, {
              domainCode: parsed.domainCode,
              signCode: parsed.signCode,
              status: entry.status,
              ...(entry.notes !== '' ? { notes: entry.notes } : {}),
            });
            // Register the ref BEFORE the next flush could see this key —
            // the pair now exists server-side; changes must PATCH it.
            this.signRefs.set(key, created.id);
          }
          dirty.delete(key);
        } catch {
          failed = true; // key stays dirty — retried by the next flush
        }
      }
      this.signsFlushBusy.delete(assessmentId);
      if (dirty.size > 0 || failed) {
        // Honest state: only 'saved' when NOTHING is left unconfirmed.
        this.ports.setPersistState(stateKey, failed ? 'error' : 'saving');
        if (dirty.size > 0) {
          this.schedule(stateKey, 0, () => this.ports.flushFindingsSignsForm(assessmentId));
        }
      } else {
        this.ports.setPersistState(stateKey, 'saved');
      }
    })();
  }

  /** Called by the provider's flush port with the LATEST observations map. */
  flushFindingsObservations(assessmentId: string, latest: Record<string, ObservationEntry>): void {
    const stateKey = `observations:${assessmentId}`;
    const dirty = this.observationsDirtySet(assessmentId);
    if (dirty.size === 0) {
      this.ports.setPersistState(stateKey, 'saved');
      return;
    }
    if (this.observationsFlushBusy.has(assessmentId)) {
      return; // trailing flush scheduled by the running one
    }
    this.observationsFlushBusy.add(assessmentId);
    const keys = [...dirty].sort();
    void (async () => {
      let failed = false;
      for (const key of keys) {
        const entry = latest[key];
        if (!entry) {
          dirty.delete(key);
          continue;
        }
        if (entry.id) {
          // Already backend-confirmed (POST resolved earlier) — never POST
          // the same entry again (duplicate-submission prevention).
          dirty.delete(key);
          continue;
        }
        const problem = validateObservationEntry(entry.domainCode, entry.observation);
        if (problem) {
          failed = true;
          continue;
        }
        try {
          const created = await this.api.postObservation(assessmentId, {
            domainCode: entry.domainCode,
            observation: entry.observation,
          });
          dirty.delete(key);
          this.ports.onObservationPersisted(
            assessmentId,
            key,
            created.id,
            created.observedAt ?? null,
          );
        } catch {
          failed = true; // entry stays dirty, id stays null — retried honestly
        }
      }
      this.observationsFlushBusy.delete(assessmentId);
      if (dirty.size > 0 || failed) {
        this.ports.setPersistState(stateKey, failed ? 'error' : 'saving');
        if (dirty.size > 0) {
          this.schedule(stateKey, 0, () =>
            this.ports.flushFindingsObservationsForm(assessmentId),
          );
        }
      } else {
        this.ports.setPersistState(stateKey, 'saved');
      }
    })();
  }

  private signsDirtySet(assessmentId: string): Set<string> {
    let set = this.dirtySigns.get(assessmentId);
    if (!set) {
      set = new Set<string>();
      this.dirtySigns.set(assessmentId, set);
    }
    return set;
  }

  private observationsDirtySet(assessmentId: string): Set<string> {
    let set = this.dirtyObservations.get(assessmentId);
    if (!set) {
      set = new Set<string>();
      this.dirtyObservations.set(assessmentId, set);
    }
    return set;
  }
}
