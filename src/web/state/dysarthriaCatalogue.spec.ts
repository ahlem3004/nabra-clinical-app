/**
 * Phase 2 catalogue parity: the web mirror (dysarthriaCatalogue.ts) must stay
 * in EXACT sync with the backend sign catalogue and classification types —
 * the catalogue is the single vocabulary for both the assessment UI and the
 * engine rules. Any backend change without updating the mirror fails here.
 */
import { describe, expect, it } from 'vitest';
import { SIGN_CATALOGUE, CLASSIFICATION_TYPES, TYPE_DISPLAY_NAMES } from '../../../backend/src/clinical/classification/sign-catalogue.js';
import {
  CLASSIFICATION_TYPES as WEB_TYPES,
  TYPE_DISPLAY_NAMES as WEB_NAMES,
  SIGN_CATALOGUE as WEB_CATALOGUE,
  ASSESSMENT_DOMAINS,
  signByCode,
} from './dysarthriaCatalogue';

// The backend exports types from two modules; import for parity check.
import { CLASSIFICATION_TYPES as BACKEND_TYPES, TYPE_DISPLAY_NAMES as BACKEND_NAMES } from '../../../backend/src/clinical/classification/subtypes.js';

describe('dysarthria catalogue web/backend parity', () => {
  it('mirrors every backend sign with identical code, domain and labels', () => {
    expect(WEB_CATALOGUE).toHaveLength(SIGN_CATALOGUE.length);
    for (let i = 0; i < SIGN_CATALOGUE.length; i += 1) {
      const backend = SIGN_CATALOGUE[i];
      const web = WEB_CATALOGUE[i];
      expect(web.code).toBe(backend.code);
      expect(web.domainCode).toBe(backend.domainCode);
      expect(web.labels).toEqual(backend.labels);
      expect(web.description).toBe(backend.description);
    }
  });

  it('mirrors the classification type list and display names verbatim', () => {
    expect(WEB_TYPES).toEqual(BACKEND_TYPES);
    expect(WEB_NAMES).toEqual(BACKEND_NAMES);
    expect(WEB_TYPES).toHaveLength(8);
  });

  it('keeps the domain vocabulary complete: every sign maps to a known domain', () => {
    for (const sign of WEB_CATALOGUE) {
      expect((ASSESSMENT_DOMAINS as readonly string[])).toContain(sign.domainCode);
    }
  });

  it('signByCode resolves catalogue codes and rejects unknown ones', () => {
    expect(signByCode(WEB_CATALOGUE[0].code)?.code).toBe(WEB_CATALOGUE[0].code);
    expect(signByCode('not-in-catalogue')).toBeUndefined();
  });

  it('codes are unique (stable identifiers)', () => {
    const codes = WEB_CATALOGUE.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
