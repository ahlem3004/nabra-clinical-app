import { describe, expect, it } from 'vitest';
import { DOMAIN_CODES, DOMAIN_DEFS } from './domains.js';

describe('assessment domain definitions', () => {
  it('defines exactly the eight structural domains', () => {
    expect(DOMAIN_DEFS).toHaveLength(8);
    expect(DOMAIN_CODES).toHaveLength(8);
  });

  it('uses the exact domain codes from the spec', () => {
    expect(DOMAIN_CODES).toEqual(
      expect.arrayContaining([
        'oral-motor',
        'respiration',
        'phonation',
        'resonance',
        'articulation',
        'prosody',
        'intelligibility',
        'clinical-signs',
      ]),
    );
  });

  it('assigns a unique, non-empty title to each domain', () => {
    const titles = DOMAIN_DEFS.map((d) => d.title);
    for (const d of DOMAIN_DEFS) {
      expect(d.code).toBeTruthy();
      expect(d.title).toBeTruthy();
    }
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('defines structural metadata only (no protocols or invented content)', () => {
    // DomainDef only carries code + title; no instruction/protocol/threshold
    // fields are introduced, keeping CV-01/CV-02 clinical validation pending.
    for (const d of DOMAIN_DEFS) {
      expect(Object.keys(d).sort()).toEqual(['code', 'title']);
    }
  });
});
