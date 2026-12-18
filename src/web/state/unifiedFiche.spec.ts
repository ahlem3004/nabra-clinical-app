/**
 * Phase 2.2-C — unified fiche web state tests (pure helpers).
 */
import { describe, expect, it } from 'vitest';
import {
  canTerminateFiche,
  completedStageCount,
  itemLabel,
  pendingItemsOf,
  sanitizeResponses,
  sectionTitle,
  stageItems,
  stageRowsByNo,
} from './unifiedFiche';
import type { FicheContentResponse } from '../services/unifiedApi';

const content: FicheContentResponse = {
  stageCount: 3,
  stageNos: [1, 2, 3],
  stages: [
    {
      stageNo: 1,
      key: 's1',
      titleFr: 'Informations',
      titleAr: 'المعلومات',
      sections: [
        {
          id: 'sec1',
          titleFr: 'Section A',
          titleAr: 'القسم أ',
          items: [
            { id: 'i1', labelFr: 'Présent criterion', labelAr: 'معيار', control: { kind: 'single', options: [] } },
            { id: 'i2', labelFr: 'Multi', control: { kind: 'multi', options: [] } },
            { id: 'i3', labelFr: 'PDF list', control: { kind: 'pending-list', noteFr: 'صفحة ناقصة' }, pendingSource: true },
          ],
        },
      ],
    },
    { stageNo: 2, key: 's2', titleFr: 'Stage 2', titleAr: 'المرحلة ٢', sections: [{ id: 'x', items: [] }] },
    { stageNo: 3, key: 's3', titleFr: 'Stage 3', titleAr: 'المرحلة ٣', sections: [{ id: 'y', items: [] }] },
  ],
};

describe('unified fiche state helpers', () => {
  it('flattens stage items in original order', () => {
    expect(stageItems(content.stages[0]).map((i) => i.id)).toEqual(['i1', 'i2', 'i3']);
  });

  it('lists pending-source items (never invented, shown as pending)', () => {
    expect(pendingItemsOf(content)).toEqual([{ stageNo: 1, itemId: 'i3', labelFr: 'PDF list' }]);
  });

  it('selects the ORIGINAL wording per locale (Arabic default, French for fr/en)', () => {
    const item = content.stages[0].sections[0].items[0];
    expect(itemLabel(item, 'ar')).toBe('معيار');
    expect(itemLabel(item, 'fr')).toBe('Présent criterion');
    expect(itemLabel(item, 'en')).toBe('Présent criterion');
    // Arabic label missing → honest French fallback (never a re-translation)
    expect(itemLabel(content.stages[0].sections[0].items[1], 'ar')).toBe('Multi');
    expect(sectionTitle(content.stages[0].sections[0], 'ar')).toBe('القسم أ');
    expect(sectionTitle(content.stages[0].sections[0], 'fr')).toBe('Section A');
  });

  it('indexes rows and counts completed stages', () => {
    const rows = [
      { stageNo: 1, completed: true, responses: {}, updatedByMembershipId: 'm', updatedAt: '' },
      { stageNo: 3, completed: false, responses: null, updatedByMembershipId: 'm', updatedAt: '' },
    ];
    expect(stageRowsByNo(rows).get(1)?.completed).toBe(true);
    expect(completedStageCount(rows)).toBe(1);
  });

  it('enforces the honest termination gate (ALL stages completed, no inference)', () => {
    const rows = [
      { stageNo: 1, completed: true, responses: {}, updatedByMembershipId: 'm', updatedAt: '' },
      { stageNo: 2, completed: true, responses: {}, updatedByMembershipId: 'm', updatedAt: '' },
      { stageNo: 3, completed: false, responses: null, updatedByMembershipId: 'm', updatedAt: '' },
    ];
    expect(canTerminateFiche(rows, content.stageNos)).toBe(false);
    const allDone = rows.map((r) => ({ ...r, completed: true }));
    expect(canTerminateFiche(allDone, content.stageNos)).toBe(true);
    expect(canTerminateFiche([], content.stageNos)).toBe(false);
    expect(canTerminateFiche(allDone, [])).toBe(false);
  });

  it('sanitizes drafts against original item ids and keeps multi arrays', () => {
    const sanitized = sanitizeResponses(content.stages[0], {
      i1: 'present',
      i2: ['a', 3, 'b'],
      intruder: 'dropped',
    });
    expect(sanitized).toEqual({ i1: 'present', i2: ['a', 'b'] });
    expect(sanitizeResponses(content.stages[1], { anything: 'x' })).toEqual({});
  });
});
