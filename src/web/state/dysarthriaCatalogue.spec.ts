/**
 * Unified 65-sign / 7-type catalogue integrity tests.
 * Verifies exact counts (RESP: 6, PHO: 16, REZ: 4, ART: 4, PRO: 9, NEU: 26),
 * exact 7 clinical types (D01–D07, no 8th type), and parity with backend
 * UNIFIED_CATEGORIES / UNIFIED_TYPE_IDS.
 */
import { describe, expect, it } from 'vitest';
import {
  UNIFIED_CATEGORIES,
  UNIFIED_TYPE_IDS,
} from '../../../backend/src/clinical/classification/unified-reference.service.js';
import {
  ASSESSMENT_DOMAINS,
  CLASSIFICATION_TYPES,
  OUTCOME_LABELS,
  SIGN_CATALOGUE,
  TYPE_DISPLAY_NAMES,
  buildSignsFromBackend,
  signByCode,
} from './dysarthriaCatalogue';

describe('unified 65-sign / 7-type dysarthria catalogue', () => {
  it('contains exactly 65 unique signs distributed 6 / 16 / 4 / 4 / 9 / 26 across the 6 categories', () => {
    expect([...ASSESSMENT_DOMAINS]).toEqual([...UNIFIED_CATEGORIES]);
    expect(SIGN_CATALOGUE).toHaveLength(65);
    expect(new Set(SIGN_CATALOGUE.map((s) => s.code)).size).toBe(65);

    const counts: Record<string, number> = {};
    for (const sign of SIGN_CATALOGUE) {
      counts[sign.domainCode] = (counts[sign.domainCode] ?? 0) + 1;
    }
    expect(counts).toEqual({
      RESP: 6,
      PHO: 16,
      REZ: 4,
      ART: 4,
      PRO: 9,
      NEU: 26,
    });
  });

  it('defines exactly 7 clinical types (D01–D07) with undetermined strictly as an outcome', () => {
    expect([...CLASSIFICATION_TYPES]).toEqual([...UNIFIED_TYPE_IDS]);
    expect(CLASSIFICATION_TYPES).toHaveLength(7);
    expect((CLASSIFICATION_TYPES as readonly string[]).includes('undetermined')).toBe(false);
    expect(Object.keys(TYPE_DISPLAY_NAMES).sort()).toEqual(['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07']);
    expect(OUTCOME_LABELS.undetermined.fr).toBe('Indéterminé');
  });

  it('builds signs from backend reference payload while preserving DB codes and categories', () => {
    const built = buildSignsFromBackend({
      categories: [...UNIFIED_CATEGORIES],
      categoryCounts: { RESP: 1, PHO: 0, REZ: 0, ART: 0, PRO: 0, NEU: 0 },
      signs: [
        {
          signId: 'RESP001',
          categorie: 'RESP',
          nomFr: 'Phrases courtes',
          nomAr: null,
          definitionFr: null,
          definitionAr: null,
          typeObservation: 'PERCEPTUAL',
          referenceId: 'asha-duffy-2020',
          statutValidation: 'PENDING_VALIDATION',
        },
      ],
      types: [],
      validationSummary: {
        totalCorrespondences: 70,
        validatedCorrespondences: 0,
        pendingCorrespondences: 70,
        totalRules: 7,
        validatedRules: 0,
        pendingRules: 7,
      },
    });
    expect(built).toHaveLength(1);
    expect(built[0].code).toBe('RESP001');
    expect(built[0].domainCode).toBe('RESP');
    expect(built[0].labels.fr).toBe('Phrases courtes');
    expect(built[0].labels.ar).toBe('جمل قصيرة');
    expect(built[0].statutValidation).toBe('PENDING_VALIDATION');
  });

  it('signByCode resolves unified codes and rejects unknown ones', () => {
    expect(signByCode('RESP001')?.domainCode).toBe('RESP');
    expect(signByCode('NEU026')?.domainCode).toBe('NEU');
    expect(signByCode('not-in-catalogue')).toBeUndefined();
  });
});
