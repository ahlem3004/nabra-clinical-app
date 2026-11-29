/**
 * Unit tests for the dysarthria classification screen's pure helpers —
 * findings prefill from stored sign rows, batch payload building, assessed
 * counting, and display-label key mappings. No rendering (renderToString
 * keeps AuthProvider in loading state — test pure functions per convention).
 */
import { describe, expect, it } from 'vitest';
import {
  assessedCount,
  findingsFromRows,
  findingsPayload,
  initialFindings,
  COMPATIBILITY_LABEL_KEYS,
  DECISION_KIND_LABEL_KEYS,
  STATUS_LABEL_KEYS,
  type FindingsMap,
} from './DysarthriaClassificationScreen';
import { SIGN_CATALOGUE } from '../state/dysarthriaCatalogue';

describe('initialFindings', () => {
  it('covers every catalogue sign as NOT_EVALUATED with an empty note', () => {
    const map = initialFindings();
    expect(Object.keys(map)).toHaveLength(SIGN_CATALOGUE.length);
    for (const sign of SIGN_CATALOGUE) {
      expect(map[sign.code]).toEqual({ status: 'NOT_EVALUATED', notes: '' });
    }
  });
});

describe('findingsFromRows', () => {
  it('prefills stored catalogue rows and ignores non-catalogue codes', () => {
    const map = findingsFromRows([
      { domainCode: 'phonation', signCode: 'phon-breathy-voice', status: 'OBSERVED', notes: 'خشن أثناء قراءة النص' },
      { domainCode: 'phonation', signCode: 'phon-strained-strangled', status: 'ABSENT_AFTER_ASSESSMENT', notes: '' },
      { domainCode: 'oral-motor', signCode: 'weak palate lift', status: 'OBSERVED', notes: 'non-catalogue row' },
      { domainCode: 'prosody', signCode: 'pros-slow-rate', status: 'NOT_EVALUATED', notes: 'x' },
      { domainCode: 'prosody', signCode: 'made-up', status: 'OBSERVED', notes: 'ignored' },
    ]);
    expect(map['phon-breathy-voice']).toEqual({ status: 'OBSERVED', notes: 'خشن أثناء قراءة النص' });
    expect(map['phon-strained-strangled']?.status).toBe('ABSENT_AFTER_ASSESSMENT');
    expect(map['pros-slow-rate']?.status).toBe('NOT_EVALUATED'); // stored NOT_EVALUATED stays
    expect(map['pros-slow-rate']?.notes).toBe('x');
    expect(Object.keys(map)).toHaveLength(SIGN_CATALOGUE.length); // no rogue keys
  });

  it('maps an invalid stored status to the default (defensive)', () => {
    const map = findingsFromRows([
      { domainCode: 'phonation', signCode: 'phon-breathy-voice', status: 'WEIRD', notes: null },
    ]);
    expect(map['phon-breathy-voice']?.status).toBe('NOT_EVALUATED');
  });
});

describe('findingsPayload', () => {
  it('emits one entry per catalogue sign with trimmed notes (empty notes omitted)', () => {
    const findings: FindingsMap = initialFindings();
    findings['art-distorted-vowels'] = { status: 'OBSERVED', notes: '  distorted on AMR  ' };
    findings['pros-slow-rate'] = { status: 'ABSENT_AFTER_ASSESSMENT', notes: '   ' };
    const payload = findingsPayload(findings);
    expect(payload).toHaveLength(SIGN_CATALOGUE.length);
    const distorted = payload.find((p) => p.signCode === 'art-distorted-vowels');
    expect(distorted).toEqual({
      domainCode: 'articulation',
      signCode: 'art-distorted-vowels',
      status: 'OBSERVED',
      notes: 'distorted on AMR',
    });
    // whitespace-only notes are omitted entirely (backend stores '' verbatim)
    const slow = payload.find((p) => p.signCode === 'pros-slow-rate');
    expect(slow).toEqual({
      domainCode: 'prosody',
      signCode: 'pros-slow-rate',
      status: 'ABSENT_AFTER_ASSESSMENT',
    });
  });
});

describe('assessedCount', () => {
  it('counts OBSERVED + ABSENT_AFTER_ASSESSMENT only (missing ≠ absent)', () => {
    const findings = initialFindings();
    expect(assessedCount(findings)).toBe(0);
    findings['phon-breathy-voice'].status = 'OBSERVED';
    findings['phon-strained-strangled'].status = 'ABSENT_AFTER_ASSESSMENT';
    findings['pros-slow-rate'].status = 'NOT_EVALUATED';
    findings['pros-fast-rate'].status = 'UNKNOWN';
    expect(assessedCount(findings)).toBe(2);
  });
});

describe('label key maps (i18n coverage depends on these exact keys)', () => {
  it('cover every status, compatibility level and decision kind', () => {
    expect(Object.keys(STATUS_LABEL_KEYS).sort()).toEqual(
      ['ABSENT_AFTER_ASSESSMENT', 'NOT_EVALUATED', 'OBSERVED', 'UNKNOWN'].sort(),
    );
    expect(Object.keys(COMPATIBILITY_LABEL_KEYS).sort()).toEqual(
      ['INSUFFICIENT', 'MODERATE', 'STRONG', 'WEAK'].sort(),
    );
    expect(Object.keys(DECISION_KIND_LABEL_KEYS).sort()).toEqual(
      ['ENGINE_CONFIRMED', 'MIXED', 'REJECTED', 'SPECIFIC', 'UNDETERMINED'].sort(),
    );
  });
});
