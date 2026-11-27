import { describe, expect, it } from 'vitest';
import {
  buildComparisonPayload,
  buildSeverityPayload,
  comparisonKeyParts,
  mapBackendResponses,
  responseStateFor,
  severityFieldForKey,
  findingsObservationKey,
  findingsSignKey,
  mapBackendObservations,
  mapBackendSigns,
  newObservationLocalId,
  parseFindingsSignKey,
  validateObservationEntry,
  validateSignEntry,
} from './clinicalMappings';

/**
 * Phase 3 (G1/G3/G4) pure mapping tests. These pin the EXACT field-name
 * translations between the frontend forms and the existing backend DTOs —
 * no clinical scoring or interpretation is involved anywhere.
 */

describe('severity form mapping (G3 → PUT /assessments/:id/severity)', () => {
  it('maps the four persisted keys to the backend DTO fields', () => {
    expect(severityFieldForKey('scale')).toBe('scaleCode');
    expect(severityFieldForKey('scaleNote')).toBe('clinicianNote');
    expect(severityFieldForKey('intelligibility')).toBe('intelligibilityNote');
    expect(severityFieldForKey('functionalImpact')).toBe('functionalImpact');
  });

  it('treats generic notes as local-only and ignores comparison keys', () => {
    expect(severityFieldForKey('notes')).toBeNull();
    expect(severityFieldForKey('profile')).toBeNull();
    expect(severityFieldForKey('profileEvidence:P:source')).toBeNull();
    expect(severityFieldForKey('unknownKey')).toBeNull();
  });

  it('builds the severity payload from persisted keys only, skipping empty values', () => {
    const payload = buildSeverityPayload({
      scale: 'GBSS',
      scaleNote: 'قراءة المختص',
      intelligibility: '',
      functionalImpact: 'تأثير وظيفي موصوف',
      notes: 'local only',
      profile: 'not severity',
    });
    expect(payload).toEqual({
      scaleCode: 'GBSS',
      clinicianNote: 'قراءة المختص',
      functionalImpact: 'تأثير وظيفي موصوف',
    });
  });
});

describe('comparison form mapping (G4 → PUT /assessments/:id/comparison)', () => {
  it('classifies comparison keys including evidence sub-keys', () => {
    expect(comparisonKeyParts('profile')).toEqual({ kind: 'profile' });
    expect(comparisonKeyParts('comparisonNote')).toEqual({ kind: 'comparisonNote' });
    expect(comparisonKeyParts('profileConfirmed')).toEqual({ kind: 'confirmed' });
    expect(comparisonKeyParts('profileEvidence:Mixte:source')).toEqual({
      kind: 'evidence',
      profile: 'Mixte',
      evidenceKind: 'source',
    });
    expect(comparisonKeyParts('profileEvidence:malformed')).toBeNull();
    expect(comparisonKeyParts('profileEvidence::empty')).toBeNull();
    expect(comparisonKeyParts('scale')).toBeNull();
  });

  it('builds the comparison payload: profile, notes, confirmed flag, nested evidence', () => {
    const payload = buildComparisonPayload({
      profile: 'Flasque',
      comparisonNote: 'قراءة موثقة',
      profileConfirmed: 'true',
      'profileEvidence:Flasque:supporting': 'داعم',
      'profileEvidence:Flasque:conflicting': '',
      'profileEvidence:Mixte:missing': 'ناقص',
      scale: 'not comparison',
    });
    expect(payload).toEqual({
      selectedProfile: 'Flasque',
      clinicianNotes: 'قراءة موثقة',
      confirmed: true,
      evidence: {
        Flasque: { supporting: 'داعم' },
        Mixte: { missing: 'ناقص' },
      },
    });
  });

  it('maps profileConfirmed false literally (no invented confirmation)', () => {
    expect(buildComparisonPayload({ profileConfirmed: 'false' }).confirmed).toBe(false);
    expect(buildComparisonPayload({ profileConfirmed: 'true' }).confirmed).toBe(true);
  });
});

describe('questionnaire response mapping (G1 → PUT …/questionnaire/responses)', () => {
  it('maps documented option values to the backend ResponseState codes', () => {
    expect(responseStateFor('some-answer')).toBe('ANSWERED');
    expect(responseStateFor('unknown')).toBe('UNKNOWN');
    expect(responseStateFor('not_assessed')).toBe('NOT_EVALUATED');
  });

  it('seeds answers from backend rows, skipping empty values (reload behavior)', () => {
    const answers = mapBackendResponses([
      { questionId: 'q1', answerValue: 'value-1', responseState: 'ANSWERED' },
      { questionId: 'q2', answerValue: 'unknown', responseState: 'UNKNOWN' },
      { questionId: 'q3', answerValue: null, responseState: 'NOT_EVALUATED' },
      { questionId: 'q4', answerValue: '', responseState: 'ANSWERED' },
    ]);
    expect(answers).toEqual({ q1: 'value-1', q2: 'unknown' });
  });
});


describe('G2 findings mapping helpers', () => {
  it('builds and parses assessment-scoped sign keys (round-trip)', () => {
    const key = findingsSignKey('ASM-1', 'oral-motor', 'weak palate lift ');
    expect(key).toBe('ASM-1|sign|oral-motor|weak palate lift');
    expect(parseFindingsSignKey(key)).toEqual({
      assessmentId: 'ASM-1',
      domainCode: 'oral-motor',
      signCode: 'weak palate lift',
    });
    expect(parseFindingsSignKey('ASM-1|obs|x')).toBeNull();
    expect(parseFindingsSignKey('no-delimiters')).toBeNull();
  });

  it('builds observation keys and the local-id generator is opaque/unique enough', () => {
    const k1 = findingsObservationKey('ASM-1', 'local-abc');
    expect(k1).toBe('ASM-1|obs|local-abc');
    const id = newObservationLocalId();
    expect(id.startsWith('local-')).toBe(true);
    expect(newObservationLocalId()).not.toBe(id);
  });

  it('validates sign entries against the verbatim enum + verified domains + limits', () => {
    expect(validateSignEntry('oral-motor', 'weak lift', 'OBSERVED', '')).toBeNull();
    expect(validateSignEntry('made-up', 'x', 'OBSERVED', '')).toBe('unknown-domain');
    expect(validateSignEntry('oral-motor', '  ', 'OBSERVED', '')).toBe('empty-sign-code');
    expect(validateSignEntry('oral-motor', 'x'.repeat(65), 'OBSERVED', '')).toBe('sign-code-too-long');
    expect(validateSignEntry('oral-motor', 'x', 'OBSERVED_TOO', '')).toBe('invalid-status');
    expect(validateSignEntry('oral-motor', 'x', 'observed', '')).toBe('invalid-status'); // case-sensitive verbatim
    expect(validateSignEntry('oral-motor', 'x', 'OBSERVED', 'n'.repeat(4001))).toBe('notes-too-long');
    for (const status of ['OBSERVED', 'ABSENT_AFTER_ASSESSMENT', 'NOT_EVALUATED', 'UNKNOWN']) {
      expect(validateSignEntry('clinical-signs', 'x', status, 'ok')).toBeNull();
    }
  });

  it('validates observation entries (verified domain, non-empty, length limit)', () => {
    expect(validateObservationEntry('respiration', 'نص الملاحظة')).toBeNull();
    expect(validateObservationEntry('nope', 'نص')).toBe('unknown-domain');
    expect(validateObservationEntry('respiration', '   ')).toBe('empty-observation');
    expect(validateObservationEntry('respiration', 'x'.repeat(8001))).toBe('observation-too-long');
  });

  it('mapBackendSigns skips rows outside verified domains/status sets and registers refs', () => {
    const seeded = mapBackendSigns(
      [
        { id: 'row-1', domainCode: 'prosody', signCode: 'monotone', status: 'OBSERVED', notes: 'note' },
        { id: 'row-2', domainCode: 'made-up', signCode: 'x', status: 'OBSERVED', notes: null },
        { id: 'row-3', domainCode: 'prosody', signCode: 'x', status: 'BOGUS', notes: null },
      ],
      'a1',
    );
    expect(Object.keys(seeded.entries)).toEqual(['a1|sign|prosody|monotone']);
    expect(seeded.refs['a1|sign|prosody|monotone']).toBe('row-1');
  });

  it('mapBackendObservations keys by server id and preserves verbatim content', () => {
    const entries = mapBackendObservations(
      [{ id: 'obs-9', domainCode: 'intelligibility', observation: 'نص', observedAt: '2026-11-26T00:00:00Z' }],
      'a1',
    );
    expect(Object.keys(entries)).toEqual(['a1|obs|srv-obs-9']);
    expect(entries['a1|obs|srv-obs-9']).toMatchObject({
      id: 'obs-9',
      domainCode: 'intelligibility',
      observation: 'نص',
      observedAt: '2026-11-26T00:00:00Z',
    });
  });
});
