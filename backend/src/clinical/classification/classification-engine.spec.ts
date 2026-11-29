import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATION_ALGORITHM_VERSION,
  classifyDysarthria,
  type EngineFinding,
} from './classification-engine.js';

/** Helper: OBSERVED finding from the catalogue vocabulary. */
function obs(code: string, domainCode: EngineFinding['domainCode'], extra: Partial<EngineFinding> = {}): EngineFinding {
  return { code, domainCode, status: 'OBSERVED', ...extra };
}
/** Helper: explicitly assessed-as-absent finding (counts toward coverage, not support). */
function absent(code: string, domainCode: EngineFinding['domainCode']): EngineFinding {
  return { code, domainCode, status: 'ABSENT_AFTER_ASSESSMENT' };
}

const FLACCID_PROFILE: EngineFinding[] = [
  // 3 core across 3 domains + 1 supporting; flaccid total = 10 criteria → need ≥4 assessed
  obs('phon-breathy-voice', 'phonation'),
  obs('res-hypernasality', 'resonance'),
  obs('res-nasal-emission', 'resonance'),
  obs('om-tongue-atrophy', 'oral-motor'),
  obs('art-imprecise-consonants', 'articulation'),
  absent('phon-strained-strangled', 'phonation'),
];
const SPASTIC_PROFILE: EngineFinding[] = [
  // 4 core across 3 domains; spastic total = 10 → need ≥4 assessed
  obs('phon-strained-strangled', 'phonation'),
  obs('pros-slow-rate', 'prosody'),
  obs('res-hypernasality', 'resonance'),
  obs('art-imprecise-consonants', 'articulation'),
  obs('pros-monopitch', 'prosody'),
  absent('om-tongue-atrophy', 'oral-motor'),
];
const ATAXIC_PROFILE: EngineFinding[] = [
  // 4 core across 2 domains; ataxic total = 8 → need ≥4 assessed (ceil(3.2)=4)
  obs('art-distorted-vowels', 'articulation'),
  obs('art-irregular-breakdowns', 'articulation'),
  obs('pros-equal-stress-excess', 'prosody'),
  obs('pros-irregular-rate', 'prosody'),
  obs('phon-loudness-varability-excess', 'phonation'),
  absent('phon-strained-strangled', 'phonation'),
];
const HYPOKINETIC_PROFILE: EngineFinding[] = [
  // 4 core all in prosody + supporting in phonation (domains spanned = 2)
  obs('pros-reduced-stress', 'prosody'),
  obs('pros-monopitch', 'prosody'),
  obs('pros-monoloudness', 'prosody'),
  obs('pros-fast-rate', 'prosody'),
  obs('phon-low-pitch', 'phonation'),
  absent('om-tongue-atrophy', 'oral-motor'),
];
const HYPERKINETIC_PROFILE: EngineFinding[] = [
  // 4 core across 2 domains; total = 8 → ≥4 assessed
  obs('phon-pitch-breaks', 'phonation'),
  obs('pros-excess-loudness-variation', 'prosody'),
  obs('phon-phonation-breaks', 'phonation'),
  obs('phon-loudness-varability-excess', 'phonation'),
  obs('pros-irregular-rate', 'prosody'),
  absent('pros-reduced-stress', 'prosody'),
];
const UUMN_PROFILE: EngineFinding[] = [
  // 3 core across 2 domains; total = 7 → ≥3 assessed
  obs('om-facial-weakness-uni', 'oral-motor'),
  obs('om-tongue-weakness-uni', 'oral-motor'),
  obs('art-imprecise-consonants', 'articulation'),
  obs('art-slow-alternate-motion', 'articulation'),
  absent('om-tongue-atrophy', 'oral-motor'),
];

describe('classification engine — ONE specific type (the essential requirement)', () => {
  it('identifies FLACCID as the single most compatible type', () => {
    const r = classifyDysarthria(FLACCID_PROFILE);
    expect(r.primary).toEqual({ kind: 'SPECIFIC', type: 'flaccid' });
    expect(r.headline.en).toBe('Flaccid');
    expect(r.primarySupporting.length).toBeGreaterThanOrEqual(2);
    // evidence must cite rationale + reference
    expect(r.primarySupporting[0].rationale).toContain('flaccid');
    expect(r.summary.en).toContain('Flaccid');
  });

  it('identifies SPASTIC as the single most compatible type', () => {
    const r = classifyDysarthria(SPASTIC_PROFILE);
    expect(r.primary).toEqual({ kind: 'SPECIFIC', type: 'spastic' });
  });

  it('identifies ATAXIC as the single most compatible type', () => {
    const r = classifyDysarthria(ATAXIC_PROFILE);
    expect(r.primary).toEqual({ kind: 'SPECIFIC', type: 'ataxic' });
  });

  it('identifies HYPOKINETIC as the single most compatible type', () => {
    const r = classifyDysarthria(HYPOKINETIC_PROFILE);
    expect(r.primary).toEqual({ kind: 'SPECIFIC', type: 'hypokinetic' });
  });

  it('identifies HYPERKINETIC as the single most compatible type', () => {
    const r = classifyDysarthria(HYPERKINETIC_PROFILE);
    expect(r.primary).toEqual({ kind: 'SPECIFIC', type: 'hyperkinetic' });
  });

  it('identifies UUMN as the single most compatible type', () => {
    const r = classifyDysarthria(UUMN_PROFILE);
    expect(r.primary).toEqual({ kind: 'SPECIFIC', type: 'uumn' });
  });
});

describe('classification engine — mixed and undetermined', () => {
  it('returns MIXED naming components when 2+ types independently qualify (flaccid + spastic signs)', () => {
    const r = classifyDysarthria([
      obs('phon-breathy-voice', 'phonation'),
      obs('res-nasal-emission', 'resonance'),
      obs('om-tongue-atrophy', 'oral-motor'),
      obs('art-imprecise-consonants', 'articulation'),
      // spastic cores (flaccid's strained-voice contra is NOT observed here)
      obs('phon-strained-strangled', 'phonation'),
      obs('pros-slow-rate', 'prosody'),
      obs('pros-monopitch', 'prosody'),
      absent('om-fasciculations', 'oral-motor'),
    ]);
    expect(r.primary.kind).toBe('MIXED');
    if (r.primary.kind === 'MIXED') {
      expect(r.primary.types).toContain('flaccid');
      expect(r.primary.types).toContain('spastic');
    }
    expect(r.summary.en).toContain('mixed');
  });

  it('returns UNDETERMINED when evidence is too thin, and lists concrete next assessments', () => {
    const r = classifyDysarthria([obs('phon-breathy-voice', 'phonation')]);
    expect(r.primary).toEqual({ kind: 'UNDETERMINED' });
    expect(r.missingInformation.length).toBeGreaterThan(0);
    expect(r.missingInformation[0]).toHaveProperty('labels');
    expect(r.summary.ar).toContain('غير كافية');
  });

  it('returns UNDETERMINED with conflicting findings listed when contras disqualify', () => {
    // Spastic profile + its 2 LMN contras observed (atrophy, fasciculations
    // via irregular breakdowns…) — spastic exceeds MAX_CONTRA and no other
    // profile reaches the coverage threshold.
    const r = classifyDysarthria([
      obs('phon-strained-strangled', 'phonation'),
      obs('pros-slow-rate', 'prosody'),
      obs('res-hypernasality', 'resonance'),
      obs('art-imprecise-consonants', 'articulation'),
      obs('pros-monopitch', 'prosody'),
      obs('om-tongue-atrophy', 'oral-motor'), // contra 1 for spastic
      obs('art-irregular-breakdowns', 'articulation'), // contra 2 for spastic
    ]);
    expect(r.primary).toEqual({ kind: 'UNDETERMINED' });
    const spastic = r.candidates.find((c) => c.type === 'spastic')!;
    expect(spastic.qualifies).toBe(false);
    expect(spastic.counts.contraObserved).toBe(2);
    expect(r.conflictingFindings.some((c) => c.signCode === 'om-tongue-atrophy')).toBe(true);
    expect(r.conflictingFindings.some((c) => c.signCode === 'art-irregular-breakdowns')).toBe(true);
  });

  it('returns UNDETERMINED for an empty assessment', () => {
    const r = classifyDysarthria([]);
    expect(r.primary).toEqual({ kind: 'UNDETERMINED' });
    expect(r.candidates.every((c) => !c.qualifies)).toBe(true);
  });

  it('treats ties (two types each qualifying independently) per the mixed rule', () => {
    // Hypokinetic core cluster AND hyperkinetic core cluster each satisfy
    // the qualification rule on their own; the deterministic answer is MIXED
    // naming both components.
    const r = classifyDysarthria([
      // hypokinetic: 4 core (prosody) + supporting (phonation)
      obs('pros-reduced-stress', 'prosody'),
      obs('pros-monopitch', 'prosody'),
      obs('pros-monoloudness', 'prosody'),
      obs('pros-fast-rate', 'prosody'),
      obs('phon-low-pitch', 'phonation'),
      // hyperkinetic: 4 core across phonation+prosody
      obs('phon-pitch-breaks', 'phonation'),
      obs('pros-excess-loudness-variation', 'prosody'),
      obs('phon-phonation-breaks', 'phonation'),
      obs('phon-loudness-varability-excess', 'phonation'),
    ]);
    expect(r.primary.kind).toBe('MIXED');
    if (r.primary.kind === 'MIXED') {
      expect(r.primary.types).toContain('hypokinetic');
      expect(r.primary.types).toContain('hyperkinetic');
    }
  });
});

describe('classification engine — honesty invariants', () => {
  it('never counts NOT_EVALUATED/UNKNOWN as absence or support (missing ≠ absent)', () => {
    const r = classifyDysarthria([obs('phon-breathy-voice', 'phonation'), { code: 'res-hypernasality', domainCode: 'resonance', status: 'NOT_EVALUATED' }]);
    const flaccid = r.candidates.find((c) => c.type === 'flaccid')!;
    expect(flaccid.counts.assessed).toBe(1); // only breathy-voice is truly assessed
    expect(flaccid.qualifies).toBe(false);
  });

  it('ABSENT_AFTER_ASSESSMENT counts toward coverage but never support', () => {
    const r = classifyDysarthria(SPASTIC_PROFILE);
    const spastic = r.candidates.find((c) => c.type === 'spastic')!;
    // 5 of the 6 findings map to spastic criteria (the ABSENT atrophy is a
    // spastic CONTRA, not a criterion) — all 5 count as assessed coverage.
    expect(spastic.counts.assessed).toBe(5);
    expect(spastic.supporting.every((s) => s.status === 'OBSERVED')).toBe(true);
  });

  it('contains no numeric probabilities — compatibility is ordinal only', () => {
    const r = classifyDysarthria(FLACCID_PROFILE);
    const allowed = new Set(['STRONG', 'MODERATE', 'WEAK', 'INSUFFICIENT']);
    for (const c of r.candidates) expect(allowed.has(c.compatibility)).toBe(true);
    const json = JSON.stringify(r);
    expect(json).not.toContain('"probability"');
    expect(json).not.toContain('"score"');
    expect(json).not.toContain('"confidence"');
  });

  it('always includes the decision-support disclaimer and review flag', () => {
    const r = classifyDysarthria([]);
    expect(r.disclaimer.en).toContain('decision-support');
    expect(r.requiresClinicalReview).toBe(true);
  });

  it('exposes the algorithm version constant', () => {
    expect(CLASSIFICATION_ALGORITHM_VERSION).toMatch(/^nabra-classification-\d+\.\d+\.\d+$/);
    expect(classifyDysarthria([]).algorithmVersion).toBe(CLASSIFICATION_ALGORITHM_VERSION);
  });

  it('passes severity through as protocol data without using it in rules', () => {
    const withSeverity = classifyDysarthria(SPASTIC_PROFILE, { severity: 'moderate' });
    expect(withSeverity.severity).toEqual({ recorded: 'moderate', source: 'assessment-protocol' });
  });

  it('is deterministic — identical inputs produce identical suggestions', () => {
    const a = classifyDysarthria(FLACCID_PROFILE);
    const b = classifyDysarthria([...FLACCID_PROFILE]);
    expect(a).toEqual(b);
  });

  it('passes acoustic observations through as context without applying thresholds', () => {
    const r = classifyDysarthria(SPASTIC_PROFILE, {
      acousticObservations: [{ code: 'amr_period_cv', label: 'AMR period CV', value: 0.21, unit: '%' }],
    });
    expect(r.acousticObservations).toHaveLength(1);
    // acoustic data alone must never qualify a candidate
    expect(r.candidates.every((c) => !c.qualifies || c.counts.corePresent >= 2)).toBe(true);
  });
});
