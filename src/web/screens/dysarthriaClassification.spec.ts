/**
 * Unit tests for the dysarthria classification screen's pure helpers —
 * findings prefill from stored sign rows, batch payload building, assessed
 * counting, and display-label key mappings. No rendering (renderToString
 * keeps AuthProvider in loading state — test pure functions per convention).
 */
import { describe, expect, it } from 'vitest';
import {
  assessedCount,
  extractLegacySigns,
  findingsFromRows,
  findingsPayload,
  initialFindings,
  COMPATIBILITY_LABEL_KEYS,
  DECISION_KIND_LABEL_KEYS,
  STATUS_LABEL_KEYS,
  type FindingsMap,
} from './DysarthriaClassificationScreen';
import { SIGN_CATALOGUE, displayTypeLabel } from '../state/dysarthriaCatalogue';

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
      { domainCode: 'PHO', signCode: 'PHO001', status: 'OBSERVED', notes: 'خشن أثناء قراءة النص' },
      { domainCode: 'PHO', signCode: 'PHO003', status: 'ABSENT_AFTER_ASSESSMENT', notes: '' },
      { domainCode: 'NEU', signCode: 'weak palate lift', status: 'OBSERVED', notes: 'non-catalogue row' },
      { domainCode: 'PRO', signCode: 'PRO001', status: 'NOT_EVALUATED', notes: 'x' },
      { domainCode: 'PRO', signCode: 'made-up', status: 'OBSERVED', notes: 'ignored' },
    ]);
    expect(map['PHO001']).toEqual({ status: 'OBSERVED', notes: 'خشن أثناء قراءة النص' });
    expect(map['PHO003']?.status).toBe('ABSENT_AFTER_ASSESSMENT');
    expect(map['PRO001']?.status).toBe('NOT_EVALUATED'); // stored NOT_EVALUATED stays
    expect(map['PRO001']?.notes).toBe('x');
    expect(Object.keys(map)).toHaveLength(SIGN_CATALOGUE.length); // no rogue keys
  });

  it('maps an invalid stored status to the default (defensive)', () => {
    const map = findingsFromRows([
      { domainCode: 'PHO', signCode: 'PHO001', status: 'WEIRD', notes: null },
    ]);
    expect(map['PHO001']?.status).toBe('NOT_EVALUATED');
  });
});

describe('findingsPayload', () => {
  it('emits one entry per catalogue sign with trimmed notes (empty notes omitted)', () => {
    const findings: FindingsMap = initialFindings();
    findings['ART003'] = { status: 'OBSERVED', notes: '  distorted on AMR  ' };
    findings['PRO001'] = { status: 'ABSENT_AFTER_ASSESSMENT', notes: '   ' };
    const payload = findingsPayload(findings);
    expect(payload).toHaveLength(SIGN_CATALOGUE.length);
    const distorted = payload.find((p) => p.signCode === 'ART003');
    expect(distorted).toEqual({
      domainCode: 'ART',
      signCode: 'ART003',
      status: 'OBSERVED',
      notes: 'distorted on AMR',
    });
    // whitespace-only notes are omitted entirely (backend stores '' verbatim)
    const slow = payload.find((p) => p.signCode === 'PRO001');
    expect(slow).toEqual({
      domainCode: 'PRO',
      signCode: 'PRO001',
      status: 'ABSENT_AFTER_ASSESSMENT',
    });
  });
});

describe('assessedCount', () => {
  it('counts OBSERVED + ABSENT_AFTER_ASSESSMENT only (missing ≠ absent)', () => {
    const findings = initialFindings();
    expect(assessedCount(findings)).toBe(0);
    findings['PHO001'].status = 'OBSERVED';
    findings['PHO003'].status = 'ABSENT_AFTER_ASSESSMENT';
    findings['PRO001'].status = 'NOT_EVALUATED';
    findings['PRO002'].status = 'UNKNOWN';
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

describe('historical data preservation helpers', () => {
  it('extracts legacy ClinicalSign rows not in the 65-sign catalogue for read-only display', () => {
    const legacy = extractLegacySigns([
      { domainCode: 'PHO', signCode: 'PHO001', status: 'OBSERVED', notes: null },
      { domainCode: 'respiration', signCode: 'resp-short-phrase-length', status: 'OBSERVED', notes: 'legacy' },
      { domainCode: 'articulation', signCode: 'art-slow-alternate-motion', status: 'NOT_EVALUATED', notes: null },
    ]);
    expect(legacy).toHaveLength(2);
    expect(legacy.map((r) => r.signCode)).toEqual([
      'resp-short-phrase-length',
      'art-slow-alternate-motion',
    ]);
  });

  it('resolves both unified D01-D07 and legacy subtype codes cleanly', () => {
    expect(displayTypeLabel('D03').fr).toBe('Dysarthrie ataxique');
    expect(displayTypeLabel('ataxic').fr).toBe('Dysarthrie ataxique');
    expect(displayTypeLabel('flaccid').ar).toBe('الديسارثريا الرخوة');
  });
});
