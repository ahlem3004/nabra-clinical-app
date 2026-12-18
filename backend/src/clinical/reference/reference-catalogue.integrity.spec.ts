/**
 * Phase 2.2-A — reference catalogue DATA integrity tests (pure, no database).
 *
 * Verifies the catalogue data module against the structure guaranteed by the
 * reference source and the approved clinical-safety rules. Database-level
 * behaviour (seeding, idempotency, clinic isolation) is covered by
 * test/reference-catalogue.e2e-spec.ts on a fresh PostgreSQL database.
 */
import { describe, expect, it } from 'vitest';
import {
  EXPECTED_CORRESPONDENCE_COUNT,
  EXPECTED_CORRESPONDENCE_DISTRIBUTION,
  EXPECTED_SIGN_CATEGORY_DISTRIBUTION,
  EXPECTED_SIGN_COUNT,
  EXPECTED_TYPE_COUNT,
  validateReferenceCatalogueData,
} from './reference-catalogue.integrity.js';
import {
  REFERENCE_SOURCE,
  SIGN_DEFINITIONS,
  SIGN_TYPE_CORRESPONDENCES,
  TYPE_DEFINITIONS,
} from './reference-catalogue.data.js';

function countBy<T>(rows: readonly T[], key: (row: T) => string): Record<string, number> {
  const acc: Record<string, number> = {};
  for (const row of rows) {
    const k = key(row);
    acc[k] = (acc[k] ?? 0) + 1;
  }
  return acc;
}

describe('reference catalogue data (Phase 2.2-A)', () => {
  it('contains exactly 65 unique sign definitions, 7 type definitions and 70 correspondences', () => {
    expect(SIGN_DEFINITIONS).toHaveLength(EXPECTED_SIGN_COUNT);
    expect(new Set(SIGN_DEFINITIONS.map((s) => s.code))).toHaveLength(EXPECTED_SIGN_COUNT);
    expect(TYPE_DEFINITIONS).toHaveLength(EXPECTED_TYPE_COUNT);
    expect(new Set(TYPE_DEFINITIONS.map((t) => t.code))).toHaveLength(EXPECTED_TYPE_COUNT);
    expect(SIGN_TYPE_CORRESPONDENCES).toHaveLength(EXPECTED_CORRESPONDENCE_COUNT);
    expect(
      new Set(SIGN_TYPE_CORRESPONDENCES.map((c) => `${c.signCode}->${c.typeCode}`)),
    ).toHaveLength(EXPECTED_CORRESPONDENCE_COUNT);
  });

  it('matches the expected sign category distribution (RESP 6, PHO 16, REZ 4, ART 4, PRO 9, NEU 26)', () => {
    const counts = countBy(SIGN_DEFINITIONS, (s) => s.category);
    expect(counts).toEqual({ ...EXPECTED_SIGN_CATEGORY_DISTRIBUTION });
  });

  it('matches the expected correspondence distribution (D01 17, D02 7, D03 7, D04 13, D05 19, D06 7, D07 0)', () => {
    const counts = countBy(SIGN_TYPE_CORRESPONDENCES, (c) => c.typeCode);
    const { D07: _derivedOnly, ...expectedWithoutD07 } = EXPECTED_CORRESPONDENCE_DISTRIBUTION;
    expect(counts).toEqual({ ...expectedWithoutD07 });
    expect(counts['D07']).toBeUndefined(); // D07 is derived-only
  });

  it('keeps all correspondences as unjustified technical proposals from the client source', () => {
    for (const c of SIGN_TYPE_CORRESPONDENCES) {
      expect(c.nature).toBe('DOCUMENTEE');
      expect(c.justification).toBeNull();
      expect(c.version).toBe(1);
      expect(c.referenceKey).toBe(REFERENCE_SOURCE.key);
    }
  });

  it('keeps pending content explicitly null (no fabricated Arabic names or definitions)', () => {
    for (const s of SIGN_DEFINITIONS) {
      expect(s.nomAr).toBeNull();
      expect(s.definitionFr).toBeNull();
      expect(s.definitionAr).toBeNull();
      expect(s.nomFr.trim().length).toBeGreaterThan(0);
    }
    for (const t of TYPE_DEFINITIONS) {
      expect(t.descriptionFr).toBeNull();
      expect(t.descriptionAr).toBeNull();
      // Arabic TYPE labels ARE provided verbatim by the client table.
      expect(t.nomAr?.trim().length ?? 0).toBeGreaterThan(0);
    }
  });

  it('marks D07 as derived-only and keeps type codes D01..D07', () => {
    expect(TYPE_DEFINITIONS.map((t) => t.code)).toEqual(['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07']);
    const d07 = TYPE_DEFINITIONS.find((t) => t.code === 'D07');
    expect(d07?.derivesFromCombinations).toBe(true);
    expect(TYPE_DEFINITIONS.filter((t) => t.code !== 'D07').every((t) => !t.derivesFromCombinations)).toBe(true);
  });

  it('derives the observation kind from the category exactly like the reference source', () => {
    for (const s of SIGN_DEFINITIONS) {
      expect(s.observationType).toBe(s.category === 'NEU' ? 'PHYSIQUE_NEUROMOTEUR' : 'PERCEPTUEL');
    }
    expect(SIGN_DEFINITIONS.filter((s) => s.observationType === 'PERCEPTUEL')).toHaveLength(39);
    expect(SIGN_DEFINITIONS.filter((s) => s.observationType === 'PHYSIQUE_NEUROMOTEUR')).toHaveLength(26);
  });

  it('passes the full structural integrity validation', () => {
    const result = validateReferenceCatalogueData();
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('detects structural drift deterministically (count, duplicate, unknown-reference, D07-target)', () => {
    const one = { ...SIGN_DEFINITIONS[0] };
    expect(
      validateReferenceCatalogueData({
        signs: SIGN_DEFINITIONS.slice(0, 64),
        types: TYPE_DEFINITIONS,
        correspondences: SIGN_TYPE_CORRESPONDENCES,
      }).ok,
    ).toBe(false);
    expect(
      validateReferenceCatalogueData({
        signs: [...SIGN_DEFINITIONS, one],
        types: TYPE_DEFINITIONS,
        correspondences: SIGN_TYPE_CORRESPONDENCES,
      }).ok,
    ).toBe(false);
    expect(
      validateReferenceCatalogueData({
        signs: SIGN_DEFINITIONS,
        types: TYPE_DEFINITIONS,
        correspondences: [
          ...SIGN_TYPE_CORRESPONDENCES,
          { signCode: 'RESP001', typeCode: 'D07', nature: 'DOCUMENTEE', justification: null, referenceKey: REFERENCE_SOURCE.key, version: 1 },
        ],
      }).ok,
    ).toBe(false);
    expect(
      validateReferenceCatalogueData({
        signs: SIGN_DEFINITIONS,
        types: TYPE_DEFINITIONS,
        correspondences: [
          ...SIGN_TYPE_CORRESPONDENCES,
          { signCode: 'ZZZ999', typeCode: 'D01', nature: 'DOCUMENTEE', justification: null, referenceKey: REFERENCE_SOURCE.key, version: 1 },
        ],
      }).ok,
    ).toBe(false);
  });
});
