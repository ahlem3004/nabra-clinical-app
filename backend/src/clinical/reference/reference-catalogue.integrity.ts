/**
 * NABRA — Clinical reference catalogue integrity validation (Phase 2.2-A).
 *
 * PURE STRUCTURAL validation of the reference catalogue — no clinical
 * interpretation, no thresholds, no diagnostic meaning. These rules only
 * enforce the structure guaranteed by the reference source (Cahier des
 * charges V2.0 as preserved in the historical V2 reference commit) and the
 * clinical-safety invariants approved in Phase 2.1:
 *   - exact catalogue counts (65 signs / 7 types / 70 proposed
 *     correspondences) and their distributions;
 *   - stable identifiers (unique codes, no duplicate pairs);
 *   - D07 is derived-only (no direct sign correspondence);
 *   - every correspondence is an unjustified technical proposal
 *     (`justification: null`) pointing at the client's own attribution
 *     source;
 *   - content that the validated source does not provide (Arabic sign
 *     names, clinical definitions, type descriptions) stays explicitly
 *     pending (`null`) — never fabricated.
 */

import {
  REFERENCE_SOURCE,
  SIGN_DEFINITIONS,
  SIGN_TYPE_CORRESPONDENCES,
  TYPE_DEFINITIONS,
  type ReferenceCorrespondenceRow,
  type ReferenceSignDefinitionRow,
  type ReferenceTypeDefinitionRow,
} from './reference-catalogue.data.js';

export const EXPECTED_SIGN_COUNT = 65;
export const EXPECTED_TYPE_COUNT = 7;
export const EXPECTED_CORRESPONDENCE_COUNT = 70;

/** Expected distribution of the 65 signs across the six categories. */
export const EXPECTED_SIGN_CATEGORY_DISTRIBUTION = {
  RESP: 6,
  PHO: 16,
  REZ: 4,
  ART: 4,
  PRO: 9,
  NEU: 26,
} as const;

/** Expected per-type number of proposed correspondences (D07 derived-only). */
export const EXPECTED_CORRESPONDENCE_DISTRIBUTION = {
  D01: 17,
  D02: 7,
  D03: 7,
  D04: 13,
  D05: 19,
  D06: 7,
  D07: 0,
} as const;

export interface ReferenceCatalogueDataInput {
  signs: readonly ReferenceSignDefinitionRow[];
  types: readonly ReferenceTypeDefinitionRow[];
  correspondences: readonly ReferenceCorrespondenceRow[];
}

export interface IntegrityResult {
  ok: boolean;
  errors: string[];
}

function groupBy<T, K extends string>(
  rows: readonly T[],
  key: (row: T) => K,
): Record<K, number> {
  const acc = {} as Record<K, number>;
  for (const row of rows) {
    const k = key(row);
    acc[k] = (acc[k] ?? 0) + 1;
  }
  return acc;
}

/**
 * Validates the catalogue data module itself. Deterministic, dependency-free
 * and side-effect free: used by the unit tests, the seeder (before writing)
 * and any future drift check.
 */
export function validateReferenceCatalogueData(
  input: ReferenceCatalogueDataInput = {
    signs: SIGN_DEFINITIONS,
    types: TYPE_DEFINITIONS,
    correspondences: SIGN_TYPE_CORRESPONDENCES,
  },
): IntegrityResult {
  const errors: string[] = [];
  const { signs, types, correspondences } = input;

  // --- exact counts -----------------------------------------------------
  if (signs.length !== EXPECTED_SIGN_COUNT) {
    errors.push(
      `sign definitions: expected ${EXPECTED_SIGN_COUNT}, found ${signs.length}`,
    );
  }
  if (types.length !== EXPECTED_TYPE_COUNT) {
    errors.push(
      `type definitions: expected ${EXPECTED_TYPE_COUNT}, found ${types.length}`,
    );
  }
  if (correspondences.length !== EXPECTED_CORRESPONDENCE_COUNT) {
    errors.push(
      `correspondences: expected ${EXPECTED_CORRESPONDENCE_COUNT}, found ${correspondences.length}`,
    );
  }

  // --- unique stable identifiers ---------------------------------------
  const signCodes = new Set<string>();
  for (const s of signs) {
    if (signCodes.has(s.code)) {
      errors.push(`duplicate sign definition code: ${s.code}`);
    }
    signCodes.add(s.code);
  }
  const typeCodes = new Set<string>();
  for (const t of types) {
    if (typeCodes.has(t.code)) {
      errors.push(`duplicate type definition code: ${t.code}`);
    }
    typeCodes.add(t.code);
  }
  const seenPairs = new Set<string>();
  for (const c of correspondences) {
    const pair = `${c.signCode}->${c.typeCode}`;
    if (seenPairs.has(pair)) {
      errors.push(`duplicate correspondence pair: ${pair}`);
    }
    seenPairs.add(pair);
  }

  // --- category distribution + identifier/category coherence ------------
  const categoryCounts = groupBy(signs, (s) => s.category);
  for (const [category, expected] of Object.entries(
    EXPECTED_SIGN_CATEGORY_DISTRIBUTION,
  )) {
    const found = categoryCounts[category as keyof typeof categoryCounts] ?? 0;
    if (found !== expected) {
      errors.push(
        `category ${category}: expected ${expected} signs, found ${found}`,
      );
    }
  }
  for (const s of signs) {
    if (!s.code.startsWith(s.category)) {
      errors.push(
        `sign ${s.code}: identifier prefix does not match category ${s.category}`,
      );
    }
    const expectedObservation =
      s.category === 'NEU' ? 'PHYSIQUE_NEUROMOTEUR' : 'PERCEPTUEL';
    if (s.observationType !== expectedObservation) {
      errors.push(
        `sign ${s.code}: observationType ${s.observationType} inconsistent with category ${s.category}`,
      );
    }
    if (!s.nomFr || s.nomFr.trim().length === 0) {
      errors.push(`sign ${s.code}: nomFr must be non-empty`);
    }
    if (s.nomAr !== null) {
      errors.push(
        `sign ${s.code}: nomAr must stay null (pending client source document)`,
      );
    }
    if (s.definitionFr !== null || s.definitionAr !== null) {
      errors.push(
        `sign ${s.code}: definitionFr/definitionAr must stay null (pending client source document)`,
      );
    }
  }

  // --- type definitions --------------------------------------------------
  for (const t of types) {
    if (!t.nomFr || t.nomFr.trim().length === 0) {
      errors.push(`type ${t.code}: nomFr must be non-empty`);
    }
    if (!t.nomAr || t.nomAr.trim().length === 0) {
      errors.push(
        `type ${t.code}: nomAr must be non-empty (client table provides the Arabic type labels verbatim)`,
      );
    }
    if (t.descriptionFr !== null || t.descriptionAr !== null) {
      errors.push(
        `type ${t.code}: descriptionFr/descriptionAr must stay null (pending client source document)`,
      );
    }
    if (t.code === 'D07' && !t.derivesFromCombinations) {
      errors.push('type D07 must be derived-only (derivesFromCombinations)');
    }
    if (t.code !== 'D07' && t.derivesFromCombinations) {
      errors.push(`type ${t.code}: only D07 is derived-only`);
    }
  }

  // --- correspondences ---------------------------------------------------
  const correspondenceCounts = groupBy(correspondences, (c) => c.typeCode);
  for (const [typeCode, expected] of Object.entries(
    EXPECTED_CORRESPONDENCE_DISTRIBUTION,
  )) {
    const found = correspondenceCounts[typeCode] ?? 0;
    if (found !== expected) {
      errors.push(
        `type ${typeCode}: expected ${expected} correspondences, found ${found}`,
      );
    }
  }
  for (const c of correspondences) {
    if (!signCodes.has(c.signCode)) {
      errors.push(`correspondence references unknown sign ${c.signCode}`);
    }
    if (!typeCodes.has(c.typeCode)) {
      errors.push(`correspondence references unknown type ${c.typeCode}`);
    }
    if (c.typeCode === 'D07') {
      errors.push(
        'correspondence targets D07: D07 is derived-only and must have no direct correspondence',
      );
    }
    if (c.nature !== 'DOCUMENTEE') {
      errors.push(
        `correspondence ${c.signCode}->${c.typeCode}: nature must be DOCUMENTEE`,
      );
    }
    if (c.justification !== null) {
      errors.push(
        `correspondence ${c.signCode}->${c.typeCode}: justification must stay null (never fabricated)`,
      );
    }
    if (c.version !== 1) {
      errors.push(
        `correspondence ${c.signCode}->${c.typeCode}: version must be 1`,
      );
    }
    if (c.referenceKey !== REFERENCE_SOURCE.key) {
      errors.push(
        `correspondence ${c.signCode}->${c.typeCode}: referenceKey must be ${REFERENCE_SOURCE.key}`,
      );
    }
  }

  // --- provenance source -------------------------------------------------
  if (!REFERENCE_SOURCE.key || !REFERENCE_SOURCE.citation) {
    errors.push('reference source must have a key and a citation');
  }

  return { ok: errors.length === 0, errors };
}
