import { describe, expect, it } from 'vitest';
import {
  UNIFIED_CATEGORIES,
  UNIFIED_TYPE_IDS,
  UnifiedReferenceService,
} from './unified-reference.service.js';

function build65Signs() {
  const specs: Array<[string, number]> = [
    ['RESP', 6],
    ['PHO', 16],
    ['REZ', 4],
    ['ART', 4],
    ['PRO', 9],
    ['NEU', 26],
  ];
  const rows = [];
  for (const [cat, count] of specs) {
    for (let i = 1; i <= count; i += 1) {
      const id = `${cat}${String(i).padStart(3, '0')}`;
      rows.push({
        signId: id,
        categorie: cat,
        nomFr: `${cat} sign ${i}`,
        nomAr: null,
        definitionFr: null,
        definitionAr: null,
        typeObservation: 'PERCEPTUAL',
        referenceId: 'asha-duffy-2020',
        statutValidation: 'PENDING_VALIDATION',
      });
    }
  }
  return rows;
}

describe('UnifiedReferenceService', () => {
  it('returns exactly 65 unique signs (6/16/4/4/9/26) and 7 types (D01–D07) with pending mappings unactivated', async () => {
    const signs = build65Signs();
    const types = UNIFIED_TYPE_IDS.map((typeId) => ({
      typeId,
      nomFr: `Type ${typeId}`,
      nomAr: `النوع ${typeId}`,
      descriptionFr: null,
      descriptionAr: null,
      deriveDeCombinaisons: typeId === 'D07',
    }));
    const correspondences = Array.from({ length: 70 }, (_, idx) => ({
      signId: signs[idx % 65].signId,
      typeId: types[idx % 6].typeId,
      natureAssociation: 'documentee',
      justification: null,
      referenceKey: 'asha-duffy-2020',
      statutValidation: 'PENDING_VALIDATION',
      version: 1,
    }));
    const rules = types.map((t) => ({
      typeId: t.typeId,
      signesRequis: [],
      signesCompatibles: [],
      signesContradictoires: [],
      conditionsCliniques: {},
      referenceKey: 'asha-duffy-2020',
      statutValidation: 'PENDING_VALIDATION',
      versionRegle: 1,
    }));

    const mockPrisma = {
      signeClinique: { findMany: async () => signs },
      typeDysarthrie: { findMany: async () => types },
      correspondanceSigneType: { findMany: async () => correspondences },
      regleProfilage: { findMany: async () => rules },
      sourceScientifique: { findMany: async () => [{ key: 'asha-duffy-2020', citation: 'Duffy 2020', url: null, annee: 2020 }] },
    };

    const service = new UnifiedReferenceService(mockPrisma as never);
    const result = await service.getCatalogue();

    expect(result.categories).toEqual([...UNIFIED_CATEGORIES]);
    expect(result.signs).toHaveLength(65);
    expect(new Set(result.signs.map((s) => s.signId)).size).toBe(65);
    expect(result.categoryCounts).toEqual({
      RESP: 6,
      PHO: 16,
      REZ: 4,
      ART: 4,
      PRO: 9,
      NEU: 26,
    });
    expect(result.types).toHaveLength(7);
    expect(result.types.map((t) => t.typeId)).toEqual(['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07']);
    expect(result.validationSummary.validatedCorrespondences).toBe(0);
    expect(result.validationSummary.pendingCorrespondences).toBe(70);
    expect(result.validationSummary.validatedRules).toBe(0);
    expect(result.validationSummary.pendingRules).toBe(7);
  });
});
