import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistStatus } from './clinicalMappings';
import {
  COMPARISON_DEBOUNCE_MS,
  FINDINGS_DEBOUNCE_MS,
  SEVERITY_DEBOUNCE_MS,
  ClinicalPersistenceController,
  type ClinicalPersistenceApi,
  type ClinicalPersistencePorts,
} from './clinicalPersistence';
import {
  findingsObservationKey,
  findingsSignKey,
  mapBackendObservations,
  mapBackendSigns,
} from './clinicalMappings';

/**
 * Phase 3 store-level persistence tests (node environment, fake timers — NO
 * new test dependencies). These test the extracted ClinicalPersistenceController:
 *
 *  - persistence setters: questionnaire immediate PUT + R16 persisted clear,
 *    severity/comparison classification incl. the local-only 'notes' key;
 *  - debounce behavior: coalescing, window reset, per-state-key isolation,
 *    dispose;
 *  - reload seeding: exact field mapping, null/empty handling, failure path.
 *
 * The provider-specific "read the latest form" mechanism (read-only state
 * updater in ApiClinicalStore.tsx) is simulated by the harness below: the
 * fake ports hand the controller the form the provider WOULD hand it. The
 * React provider itself needs a DOM runner to test end-to-end (risk R13) and
 * reload persistence is not claimed fully verified until an isolated
 * API/database E2E round exercises it for real.
 */

type Harness = {
  controller: ClinicalPersistenceController;
  api: ClinicalPersistenceApi & Record<string, ReturnType<typeof vi.fn>>;
  ports: ClinicalPersistencePorts;
  calls: Array<{ key: string; status: PersistStatus }>;
};

function makeHarness(
  latestForms: Record<string, Record<string, string>> = {},
  latestFindings: {
    signs?: Record<string, import('./clinicalMappings').SignEntry>;
    observations?: Record<string, import('./clinicalMappings').ObservationEntry>;
  } = {},
): Harness {
  const api = {
    putSeverity: vi.fn(),
    putComparison: vi.fn(),
    putQuestionnaireResponse: vi.fn(),
    getSeverity: vi.fn(),
    getComparison: vi.fn(),
    getResponses: vi.fn(),
    // G2 structured findings (existing endpoints)
    getSigns: vi.fn(),
    getObservations: vi.fn(),
    postSign: vi.fn(),
    patchSign: vi.fn(),
    postObservation: vi.fn(),
  } as unknown as Harness['api'];
  api.putSeverity.mockResolvedValue({});
  api.putComparison.mockResolvedValue({});
  api.putQuestionnaireResponse.mockResolvedValue({});
  api.getSigns.mockResolvedValue([]);
  api.getObservations.mockResolvedValue([]);
  api.postSign.mockResolvedValue({ id: 'srv-sign-1' });
  api.patchSign.mockResolvedValue({});
  api.postObservation.mockResolvedValue({ id: 'srv-obs-1', observedAt: '2026-11-27T00:00:00.000Z' });

  const calls: Array<{ key: string; status: PersistStatus }> = [];
  const controllerRef: { current: ClinicalPersistenceController | null } = { current: null };
  const ports: ClinicalPersistencePorts = {
    setPersistState: vi.fn((key: string, status: PersistStatus) => {
      calls.push({ key, status });
    }),
    // Mirrors ApiClinicalStore.tsx: the provider's flush ports run inside a
    // read-only state updater and hand the controller the LATEST form.
    flushSeverityForm: vi.fn((assessmentId: string) => {
      controllerRef.current?.flushSeverity(assessmentId, latestForms[assessmentId] ?? {});
    }),
    flushComparisonForm: vi.fn((assessmentId: string) => {
      controllerRef.current?.flushComparison(assessmentId, latestForms[assessmentId] ?? {});
    }),
    onSeedForm: vi.fn(),
    onSeedAnswers: vi.fn(),
    // G2 findings ports — same read-only-updater pattern as severity/comparison.
    flushFindingsSignsForm: vi.fn((assessmentId: string) => {
      controllerRef.current?.flushFindingsSigns(assessmentId, latestFindings.signs ?? {});
    }),
    flushFindingsObservationsForm: vi.fn((assessmentId: string) => {
      controllerRef.current?.flushFindingsObservations(assessmentId, latestFindings.observations ?? {});
    }),
    onSeedSigns: vi.fn(),
    onSeedObservations: vi.fn(),
    onObservationPersisted: vi.fn(),
  };
  const controller = new ClinicalPersistenceController(api, ports);
  controllerRef.current = controller;
  return { controller, api, ports, calls };
}

function statusesFor(h: Harness, key: string): PersistStatus[] {
  return h.calls.filter((c) => c.key === key).map((c) => c.status);
}

describe('severity/comparison debounce persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid severity edits into ONE debounced PUT built from the latest form', async () => {
    const forms: Record<string, Record<string, string>> = { a1: {} };
    const h = makeHarness(forms);
    h.controller.persistSeverityValue('a1', 'scale');
    forms.a1 = { scale: 'S1', scaleNote: 'first note' }; // provider state advanced
    h.controller.persistSeverityValue('a1', 'scaleNote'); // second edit inside the window

    expect(h.api.putSeverity).not.toHaveBeenCalled();
    expect(statusesFor(h, 'severity:a1')).toEqual(['saving', 'saving']);

    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS);
    expect(h.api.putSeverity).toHaveBeenCalledTimes(1);
    expect(h.api.putSeverity).toHaveBeenCalledWith('a1', {
      scaleCode: 'S1',
      clinicianNote: 'first note',
    });
    expect(statusesFor(h, 'severity:a1')).toEqual(['saving', 'saving', 'saved']);
  });

  it('resets the debounce window on re-edit (no flush at the original deadline)', async () => {
    const h = makeHarness({ a1: {} });
    h.controller.persistSeverityValue('a1', 'scale');
    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS - 1);
    expect(h.api.putSeverity).not.toHaveBeenCalled();

    h.controller.persistSeverityValue('a1', 'scaleNote'); // re-edit resets the timer
    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS - 1);
    expect(h.api.putSeverity).not.toHaveBeenCalled(); // old window elapsed, new one not
    await vi.advanceTimersByTimeAsync(1);
    expect(h.api.putSeverity).toHaveBeenCalledTimes(1);
  });

  it('maps severity payload only from persisted fields (notes stays local)', async () => {
    const h = makeHarness({
      a1: { scale: 'S2', scaleNote: 'n', intelligibility: 'i', functionalImpact: 'f', notes: 'local-only' },
    });
    h.controller.persistSeverityValue('a1', 'scale');
    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS);
    expect(h.api.putSeverity).toHaveBeenCalledWith('a1', {
      scaleCode: 'S2',
      clinicianNote: 'n',
      intelligibilityNote: 'i',
      functionalImpact: 'f',
    });
  });

  it('treats the local-only notes key as session-only (no PUT, no badge state)', async () => {
    const h = makeHarness({ a1: { notes: 'draft thought' } });
    h.controller.persistSeverityValue('a1', 'notes');
    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS + 500);
    expect(h.api.putSeverity).not.toHaveBeenCalled();
    expect(h.ports.setPersistState).not.toHaveBeenCalled();
    expect(h.ports.flushSeverityForm).not.toHaveBeenCalled();
  });

  it('routes comparison keys to the debounced comparison PUT with exact payload shape', async () => {
    const h = makeHarness({
      a1: {
        profile: 'P1',
        profileConfirmed: 'true',
        'profileEvidence:P1:supporting': 'evidence text',
        notes: 'local',
      },
    });
    h.controller.persistSeverityValue('a1', 'profileConfirmed');
    await vi.advanceTimersByTimeAsync(COMPARISON_DEBOUNCE_MS);
    expect(h.api.putComparison).toHaveBeenCalledTimes(1);
    expect(h.api.putComparison).toHaveBeenCalledWith('a1', {
      selectedProfile: 'P1',
      confirmed: true,
      evidence: { P1: { supporting: 'evidence text' } },
    });
    expect(h.api.putSeverity).not.toHaveBeenCalled();
    expect(statusesFor(h, 'comparison:a1')).toEqual(['saving', 'saved']);
  });

  it('keeps severity and comparison debounce timers independent for the same assessment', async () => {
    const h = makeHarness({ a1: { scale: 'S1', profile: 'P1' } });
    h.controller.persistSeverityValue('a1', 'scale');
    h.controller.persistSeverityValue('a1', 'profile');
    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS);
    expect(h.api.putSeverity).toHaveBeenCalledTimes(1);
    expect(h.api.putComparison).toHaveBeenCalledTimes(1);
  });

  it('surfaces a failed flush as error persistence state', async () => {
    const h = makeHarness({ a1: { scale: 'S1' } });
    h.api.putSeverity.mockRejectedValueOnce(new Error('network down'));
    h.controller.persistSeverityValue('a1', 'scale');
    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS);
    expect(statusesFor(h, 'severity:a1')).toEqual(['saving', 'error']);
  });

  it('dispose cancels pending debounced flushes (no PUT after unmount)', async () => {
    const h = makeHarness({ a1: { scale: 'S1' } });
    h.controller.persistSeverityValue('a1', 'scale');
    h.controller.dispose();
    await vi.advanceTimersByTimeAsync(SEVERITY_DEBOUNCE_MS + 500);
    expect(h.api.putSeverity).not.toHaveBeenCalled();
    expect(h.ports.flushSeverityForm).not.toHaveBeenCalled();
    // The immediate 'saving' flag was set before dispose (matching the
    // original inline behavior); the flush never runs, so no terminal state.
    expect(statusesFor(h, 'severity:a1')).toEqual(['saving']);
  });
});

describe('questionnaire persistence setters', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('persists a regular answer immediately with responseState ANSWERED', async () => {
    const h = makeHarness();
    h.controller.persistQuestionnaireAnswer('a1', 'q3', 'breathy');
    expect(h.api.putQuestionnaireResponse).toHaveBeenCalledTimes(1);
    expect(h.api.putQuestionnaireResponse).toHaveBeenCalledWith('a1', 'q3', 'breathy', 'ANSWERED');
    expect(statusesFor(h, 'questionnaire:a1:q3')).toEqual(['saving']);
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'questionnaire:a1:q3')).toEqual(['saving', 'saved']);
  });

  it('maps the documented option states unknown / not_assessed to their ResponseState codes', async () => {
    const h = makeHarness();
    h.controller.persistQuestionnaireAnswer('a1', 'q4', 'unknown');
    h.controller.persistQuestionnaireAnswer('a1', 'q4', 'not_assessed');
    expect(h.api.putQuestionnaireResponse).toHaveBeenNthCalledWith(1, 'a1', 'q4', 'unknown', 'UNKNOWN');
    expect(h.api.putQuestionnaireResponse).toHaveBeenNthCalledWith(2, 'a1', 'q4', 'not_assessed', 'NOT_EVALUATED');
  });

  it('R16: persists an emptied answer as a NOT_EVALUATED clear through the existing upsert endpoint', async () => {
    const h = makeHarness();
    h.controller.persistQuestionnaireAnswer('a1', 'q_conflicts', '');
    // answerValue omitted entirely → backend upsert stores answerValue = null;
    // reload seeding skips null answers, so the clear survives a reload.
    expect(h.api.putQuestionnaireResponse).toHaveBeenCalledTimes(1);
    expect(h.api.putQuestionnaireResponse).toHaveBeenCalledWith('a1', 'q_conflicts', undefined, 'NOT_EVALUATED');
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'questionnaire:a1:q_conflicts')).toEqual(['saving', 'saved']);
  });

  it('surfaces a failed questionnaire write as error persistence state', async () => {
    const h = makeHarness();
    h.api.putQuestionnaireResponse.mockRejectedValueOnce(new Error('403'));
    h.controller.persistQuestionnaireAnswer('a1', 'q1', 'hoarse');
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'questionnaire:a1:q1')).toEqual(['saving', 'error']);
  });
});

describe('reload seeding', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('seeds the exact merged severity/comparison form and mapped answers', async () => {
    const h = makeHarness();
    h.api.getSeverity.mockResolvedValue({
      scaleCode: 'S1',
      clinicianNote: 'scale note',
      intelligibilityNote: 'intelligibility note',
      functionalImpact: 'functional note',
    });
    h.api.getComparison.mockResolvedValue({
      selectedProfile: 'P1',
      evidence: { P1: { supporting: 'ev1', conflicting: 'ev2' } },
      clinicianNotes: 'comparison note',
      confirmed: true,
    });
    h.api.getResponses.mockResolvedValue([
      { questionId: 'q3', answerValue: 'hoarse', responseState: 'ANSWERED' },
      { questionId: 'q4', answerValue: null, responseState: 'NOT_EVALUATED' }, // skipped
      { questionId: 'q5', answerValue: '', responseState: 'ANSWERED' }, // skipped
    ]);

    await h.controller.seedAssessment('a1');

    expect(h.ports.onSeedForm).toHaveBeenCalledTimes(1);
    expect(h.ports.onSeedForm).toHaveBeenCalledWith('a1', {
      scale: 'S1',
      scaleNote: 'scale note',
      intelligibility: 'intelligibility note',
      functionalImpact: 'functional note',
      profile: 'P1',
      comparisonNote: 'comparison note',
      profileConfirmed: 'true',
      'profileEvidence:P1:supporting': 'ev1',
      'profileEvidence:P1:conflicting': 'ev2',
    });
    expect(h.ports.onSeedAnswers).toHaveBeenCalledTimes(1);
    expect(h.ports.onSeedAnswers).toHaveBeenCalledWith('a1', { q3: 'hoarse' });
  });

  it('seeds the comparison-default form when severity is null and skips empty answers', async () => {
    const h = makeHarness();
    h.api.getSeverity.mockResolvedValue(null);
    h.api.getComparison.mockResolvedValue({
      selectedProfile: null,
      evidence: null,
      clinicianNotes: null,
      confirmed: false,
    });
    h.api.getResponses.mockResolvedValue([]);

    await h.controller.seedAssessment('a1');

    expect(h.ports.onSeedForm).toHaveBeenCalledWith('a1', {
      profile: '',
      comparisonNote: '',
      profileConfirmed: 'false',
    });
    expect(h.ports.onSeedAnswers).not.toHaveBeenCalled();
  });

  it('accepts the { items: [...] } response envelope', async () => {
    const h = makeHarness();
    h.api.getSeverity.mockResolvedValue(null);
    h.api.getComparison.mockResolvedValue({
      selectedProfile: null,
      evidence: null,
      clinicianNotes: null,
      confirmed: false,
    });
    h.api.getResponses.mockResolvedValue({
      items: [{ questionId: 'q1', answerValue: 'breathy', responseState: 'ANSWERED' }],
    });

    await h.controller.seedAssessment('a1');
    expect(h.ports.onSeedAnswers).toHaveBeenCalledWith('a1', { q1: 'breathy' });
  });

  it('rejects on any seed fetch failure without seeding anything (provider flags seed:<id> error)', async () => {
    const h = makeHarness();
    h.api.getSeverity.mockResolvedValue({ scaleCode: 'S1' });
    h.api.getComparison.mockResolvedValue({
      selectedProfile: null,
      evidence: null,
      clinicianNotes: null,
      confirmed: false,
    });
    h.api.getResponses.mockRejectedValue(new Error('seed fetch failed'));

    await expect(h.controller.seedAssessment('a1')).rejects.toThrow('seed fetch failed');
    expect(h.ports.onSeedForm).not.toHaveBeenCalled();
    expect(h.ports.onSeedAnswers).not.toHaveBeenCalled();
  });
});


describe('G2 findings persistence — signs (upsert per (domain, signCode) pair)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a NEW sign POSTs once after the debounce window with the exact DTO payload', async () => {
    const signs: Record<string, import('./clinicalMappings').SignEntry> = {};
    const h = makeHarness({}, { signs });
    const key = findingsSignKey('a1', 'oral-motor', 'weak palate lift');
    h.controller.persistFindingsSign('a1', key);
    signs[key] = { status: 'OBSERVED', notes: 'لم تُلاحظ أثناء المهمة' };

    expect(h.api.postSign).not.toHaveBeenCalled(); // debounced — nothing sent yet
    expect(statusesFor(h, 'signs:a1')).toEqual(['saving']);

    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    expect(h.api.postSign).toHaveBeenCalledTimes(1);
    expect(h.api.postSign).toHaveBeenCalledWith('a1', {
      domainCode: 'oral-motor',
      signCode: 'weak palate lift',
      status: 'OBSERVED',
      notes: 'لم تُلاحظ أثناء المهمة',
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'signs:a1')).toEqual(['saving', 'saved']);
  });

  it('rapid edits to the SAME pair coalesce into ONE POST carrying the final value', async () => {
    const signs: Record<string, import('./clinicalMappings').SignEntry> = {};
    const h = makeHarness({}, { signs });
    const key = findingsSignKey('a1', 'phonation', 'harsh onset');
    h.controller.persistFindingsSign('a1', key);
    signs[key] = { status: 'OBSERVED', notes: '' };
    h.controller.persistFindingsSign('a1', key); // second edit inside the window
    signs[key] = { status: 'ABSENT_AFTER_ASSESSMENT', notes: 'غياب مؤكد بعد الفحص' };

    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    expect(h.api.postSign).toHaveBeenCalledTimes(1);
    expect(h.api.postSign).toHaveBeenCalledWith('a1', {
      domainCode: 'phonation',
      signCode: 'harsh onset',
      status: 'ABSENT_AFTER_ASSESSMENT',
      notes: 'غياب مؤكد بعد الفحص',
    });
  });

  it('an EDIT to an already-known pair PATCHes the same row and NEVER re-POSTs', async () => {
    const signs: Record<string, import('./clinicalMappings').SignEntry> = {};
    const h = makeHarness({}, { signs });
    const key = findingsSignKey('a1', 'resonance', 'hypernasality');
    h.controller.persistFindingsSign('a1', key);
    signs[key] = { status: 'OBSERVED', notes: '' };
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.postSign).toHaveBeenCalledTimes(1);

    // Edit the SAME pair → PATCH on the server row id returned by the POST.
    h.controller.persistFindingsSign('a1', key);
    signs[key] = { status: 'NOT_EVALUATED', notes: '' };
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.postSign).toHaveBeenCalledTimes(1); // still exactly one POST
    expect(h.api.patchSign).toHaveBeenCalledTimes(1);
    expect(h.api.patchSign).toHaveBeenCalledWith('a1', 'srv-sign-1', {
      status: 'NOT_EVALUATED',
      notes: '',
    });
    expect(statusesFor(h, 'signs:a1').at(-1)).toBe('saved');
  });

  it('a POST failure keeps the key dirty and reports honest error; the retry PATCHes after the ref registers', async () => {
    const signs: Record<string, import('./clinicalMappings').SignEntry> = {};
    const h = makeHarness({}, { signs });
    const key = findingsSignKey('a1', 'prosody', 'monotone');
    h.controller.persistFindingsSign('a1', key);
    signs[key] = { status: 'OBSERVED', notes: '' };
    h.api.postSign.mockRejectedValueOnce(new Error('network down'));

    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'signs:a1').at(-1)).toBe('error'); // never faked as saved
    expect(h.api.postSign).toHaveBeenCalledTimes(1);

    // Next change retries: the failed POST never returned an id, so the ref
    // is still unknown → a fresh POST (no phantom PATCH to a missing row).
    h.controller.persistFindingsSign('a1', key);
    signs[key] = { status: 'OBSERVED', notes: 'retry' };
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.postSign).toHaveBeenCalledTimes(2);
    expect(statusesFor(h, 'signs:a1').at(-1)).toBe('saved');
  });

  it('never reports saved while ANY dirty key of the group is unconfirmed', async () => {
    const signs: Record<string, import('./clinicalMappings').SignEntry> = {};
    const h = makeHarness({}, { signs });
    const k1 = findingsSignKey('a1', 'articulation', 'distortion /s/');
    const k2 = findingsSignKey('a1', 'articulation', 'fronting');
    h.controller.persistFindingsSign('a1', k1);
    signs[k1] = { status: 'OBSERVED', notes: '' };
    h.controller.persistFindingsSign('a1', k2);
    signs[k2] = { status: 'UNKNOWN', notes: '' };
    h.api.postSign.mockResolvedValueOnce({ id: 'srv-1' }); // first succeeds
    h.api.postSign.mockRejectedValueOnce(new Error('fail')); // second fails

    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'signs:a1').at(-1)).toBe('error');
  });

  it('an invalid sign key never reaches the network and never claims saved', async () => {
    const signs: Record<string, import('./clinicalMappings').SignEntry> = {};
    const h = makeHarness({}, { signs });
    const key = findingsSignKey('a1', 'not-a-domain', 'x'); // unknown domain
    h.controller.persistFindingsSign('a1', key);
    signs[key] = { status: 'OBSERVED', notes: '' };
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.postSign).not.toHaveBeenCalled();
    expect(statusesFor(h, 'signs:a1').at(-1)).toBe('error');
  });
});

describe('G2 findings persistence — observations (append-only, POST exactly once)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a new observation POSTs once with the DTO payload and stamps the server id', async () => {
    const observations: Record<string, import('./clinicalMappings').ObservationEntry> = {};
    const h = makeHarness({}, { observations });
    const key = findingsObservationKey('a1', 'local-1');
    h.controller.persistFindingsObservation('a1', key);
    observations[key] = { id: null, domainCode: 'clinical-signs', observation: 'ملاحظة موثقة', observedAt: null };

    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    expect(h.api.postObservation).toHaveBeenCalledTimes(1);
    expect(h.api.postObservation).toHaveBeenCalledWith('a1', {
      domainCode: 'clinical-signs',
      observation: 'ملاحظة موثقة',
    });
    expect(h.ports.onObservationPersisted).toHaveBeenCalledWith(
      'a1',
      key,
      'srv-obs-1',
      '2026-11-27T00:00:00.000Z',
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'observations:a1')).toEqual(['saving', 'saved']);
  });

  it('an entry whose server id was already stamped is NEVER re-POSTed (duplicate-submit prevention)', async () => {
    const observations: Record<string, import('./clinicalMappings').ObservationEntry> = {
      [findingsObservationKey('a1', 'local-1')]: {
        id: 'srv-obs-1', // already confirmed (e.g. stale dirty marker after success)
        domainCode: 'clinical-signs',
        observation: 'ملاحظة',
        observedAt: null,
      },
    };
    const h = makeHarness({}, { observations });
    h.controller.persistFindingsObservation('a1', findingsObservationKey('a1', 'local-1'));
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.postObservation).not.toHaveBeenCalled();
    expect(statusesFor(h, 'observations:a1').at(-1)).toBe('saved');
  });

  it('an invalid observation never reaches the network and never claims saved', async () => {
    const observations: Record<string, import('./clinicalMappings').ObservationEntry> = {};
    const h = makeHarness({}, { observations });
    const key = findingsObservationKey('a1', 'local-2');
    h.controller.persistFindingsObservation('a1', key);
    observations[key] = { id: null, domainCode: 'clinical-signs', observation: '   ', observedAt: null };
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.postObservation).not.toHaveBeenCalled();
    expect(statusesFor(h, 'observations:a1').at(-1)).toBe('error');
  });

  it('a POST failure stays honest (error, entry not confirmed, retried by next flush)', async () => {
    const observations: Record<string, import('./clinicalMappings').ObservationEntry> = {};
    const h = makeHarness({}, { observations });
    const key = findingsObservationKey('a1', 'local-3');
    h.controller.persistFindingsObservation('a1', key);
    observations[key] = { id: null, domainCode: 'respiration', observation: 'ملاحظة', observedAt: null };
    h.api.postObservation.mockRejectedValueOnce(new Error('down'));

    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(statusesFor(h, 'observations:a1').at(-1)).toBe('error');
    expect(h.ports.onObservationPersisted).not.toHaveBeenCalled();

    h.controller.persistFindingsObservation('a1', key); // retry on next change
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.postObservation).toHaveBeenCalledTimes(2);
    expect(h.ports.onObservationPersisted).toHaveBeenCalledTimes(1);
    expect(statusesFor(h, 'observations:a1').at(-1)).toBe('saved');
  });
});

describe('G2 findings reload seeding', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('seeds signs + observations from the backend and registers the upsert refs', async () => {
    // The harness flush port hands the map captured at construction, so pass
    // a held reference: the seed merge below mutates the SAME object the
    // flush port hands to the controller (mirroring the provider sink).
    const signsMap: Record<string, import('./clinicalMappings').SignEntry> = {};
    const h = makeHarness({}, { signs: signsMap });
    h.api.getSeverity.mockResolvedValue(null);
    h.api.getComparison.mockResolvedValue({
      selectedProfile: null,
      evidence: null,
      clinicianNotes: null,
      confirmed: false,
    });
    h.api.getResponses.mockResolvedValue([]);
    h.api.getSigns.mockResolvedValue([
      { id: 'row-1', domainCode: 'oral-motor', signCode: 'weak palate lift', status: 'OBSERVED', notes: 'ملاحظة' },
      { id: 'row-2', domainCode: 'made-up-domain', signCode: 'x', status: 'OBSERVED', notes: null }, // skipped
      { id: 'row-3', domainCode: 'resonance', signCode: 'hyponasality', status: 'NOT_A_STATUS', notes: null }, // skipped
    ]);
    h.api.getObservations.mockResolvedValue([
      { id: 'obs-1', domainCode: 'clinical-signs', observation: 'ملاحظة محفوظة', observedAt: '2026-11-26T10:00:00.000Z' },
    ]);

    await h.controller.seedAssessment('a1');

    const seededSigns = h.ports.onSeedSigns.mock.calls[0][1];
    const expectedKey = findingsSignKey('a1', 'oral-motor', 'weak palate lift');
    expect(seededSigns[expectedKey]).toEqual({ status: 'OBSERVED', notes: 'ملاحظة' });
    expect(Object.keys(seededSigns)).toHaveLength(1); // invalid rows never mapped

    const seededObservations = h.ports.onSeedObservations.mock.calls[0][1];
    expect(Object.keys(seededObservations)).toHaveLength(1);
    expect(Object.values(seededObservations)[0]).toMatchObject({
      id: 'obs-1',
      domainCode: 'clinical-signs',
      observedAt: '2026-11-26T10:00:00.000Z',
    });

    // The ref registered at seed time makes the NEXT change PATCH, not POST:
    // edit the seeded pair. The provider merges seeded entries into the map
    // its flush port hands over — mirror that merge, then mutate the map.
    Object.assign(signsMap, seededSigns); // provider sink merge (same reference)
    h.controller.persistFindingsSign('a1', expectedKey);
    signsMap[expectedKey] = { status: 'ABSENT_AFTER_ASSESSMENT', notes: '' };
    await vi.advanceTimersByTimeAsync(FINDINGS_DEBOUNCE_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.patchSign).toHaveBeenCalledWith('a1', 'row-1', {
      status: 'ABSENT_AFTER_ASSESSMENT',
      notes: '',
    });
    expect(h.api.postSign).not.toHaveBeenCalled(); // seeded row → PATCH path only
  });

  it('a findings fetch failure rejects the whole seed (honest seed error path)', async () => {
    const h = makeHarness();
    h.api.getSigns.mockRejectedValue(new Error('signs fetch failed'));
    await expect(h.controller.seedAssessment('a1')).rejects.toThrow('signs fetch failed');
    expect(h.ports.onSeedSigns).not.toHaveBeenCalled();
  });

  it('mapping helpers skip rows outside the verified domain/status sets', () => {
    const seeded = mapBackendSigns(
      [
        { id: '1', domainCode: 'oral-motor', signCode: 'ok', status: 'OBSERVED', notes: null },
        { id: '2', domainCode: 'unknown-domain', signCode: 'x', status: 'OBSERVED', notes: null },
        { id: '3', domainCode: 'phonation', signCode: 'x', status: 'WEIRD', notes: null },
      ],
      'a1',
    );
    expect(Object.keys(seeded.entries)).toHaveLength(1);
    expect(Object.keys(seeded.refs)).toHaveLength(1);
    const obs = mapBackendObservations(
      [{ id: '9', domainCode: 'respiration', observation: 'نص', observedAt: null }],
      'a1',
    );
    expect(Object.keys(obs)).toHaveLength(1);
  });
});
