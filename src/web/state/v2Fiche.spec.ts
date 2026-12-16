import { describe, expect, it } from 'vitest';
import {
  canCompleteFiche,
  completedStageCount,
  isFicheLocked,
  itemLabel,
  optionLabel,
  pendingItemsOf,
  sanitizeResponses,
  stageItems,
  stageRowsByNo,
} from './v2Fiche';
import type { FicheContentResponse, FicheStageDto, FicheStageRowDto } from '../services/ficheApi';

/** Minimal in-memory replica of the backend content shape (stage 2) for the
 *  pure-logic tests — the real content is asserted against the client spec
 *  in the backend dictionary-data spec. */
const STAGE2: FicheStageDto = {
  stageNo: 2,
  key: 'respiration',
  titleFr: 'Évaluation de la respiration',
  titleAr: 'تقييم التنفس',
  sections: [
    {
      id: 'observation_repos',
      titleFr: 'A. Observation au repos',
      items: [
        { id: 'respiration_reguliere', labelFr: 'Respiration régulière', control: { kind: 'single', options: [{ value: 'present', labelFr: 'Présent', labelAr: 'موجود' }, { value: 'absent', labelFr: 'Absent', labelAr: 'غائب' }, { value: 'non_evalue', labelFr: 'Non évalué', labelAr: 'لم يتم التقييم' }] } },
        { id: 'respiration_irreguliere', labelFr: 'Respiration irrégulière', control: { kind: 'single', options: [] } },
      ],
    },
    {
      id: 'coordination',
      items: [
        { id: 'q1_demarrage_nfs', labelFr: 'هل يبدأ الكلام بعد أخذ نفس مناسب؟', labelAr: 'هل يبدأ الكلام بعد أخذ نفس مناسب؟', control: { kind: 'single', options: [] } },
        { id: 'q1_obs', labelFr: 'Observation / commentaire', control: { kind: 'text', multiline: true } },
        { id: 'liste_attente', labelFr: 'Liste originale', control: { kind: 'pending-list', noteFr: 'En attente du document source.' }, pendingSource: true },
      ],
    },
  ],
};

const CONTENT: FicheContentResponse = {
  stages: [STAGE2, { ...STAGE2, stageNo: 3, key: 'phonation' }],
  note: 'test',
};

describe('v2Fiche — pure runner logic', () => {
  it('flattens stage items in original order', () => {
    expect(stageItems(STAGE2).map((i) => i.id)).toEqual([
      'respiration_reguliere',
      'respiration_irreguliere',
      'q1_demarrage_nfs',
      'q1_obs',
      'liste_attente',
    ]);
  });

  it('lists every pending-source item with its stage (never invented content)', () => {
    const pending = pendingItemsOf(CONTENT);
    expect(pending).toHaveLength(2);
    expect(pending[0]).toMatchObject({ stageNo: 2, itemId: 'liste_attente' });
    expect(pending[1]).toMatchObject({ stageNo: 3, itemId: 'liste_attente' });
  });

  it('picks the ORIGINAL wording per locale (no re-translation)', () => {
    expect(itemLabel('Respiration régulière', 'تنفس منتظم', 'ar')).toBe('تنفس منتظم');
    expect(itemLabel('Respiration régulière', 'تنفس منتظم', 'fr')).toBe('Respiration régulière');
    expect(itemLabel('Respiration régulière', undefined, 'ar')).toBe('Respiration régulière');
    expect(optionLabel({ labelFr: 'Présent', labelAr: 'موجود' }, 'ar')).toBe('موجود');
    expect(optionLabel({ labelFr: 'Présent', labelAr: 'موجود' }, 'en')).toBe('Présent');
  });

  it('sanitizes drafts against the original item ids and keeps multi answers as arrays', () => {
    const sanitized = sanitizeResponses(STAGE2, {
      respiration_reguliere: 'present',
      unknown_item: 'dropped',
      q1_obs: 'ملاحظة المختص',
      liste_attente: 'pending stays',
      'respiration_irreguliere-fake-multi': undefined,
    });
    expect(sanitized).toEqual({ respiration_reguliere: 'present', q1_obs: 'ملاحظة المختص', liste_attente: 'pending stays' });
    const multi = sanitizeResponses(
      { ...STAGE2, sections: [{ id: 'm', items: [{ id: 'motif', labelFr: 'Motif', control: { kind: 'multi', options: [] } }] }] },
      { motif: ['trouble_parole', 'lenteur_parole', 42, null] },
    );
    expect(multi).toEqual({ motif: ['trouble_parole', 'lenteur_parole'] });
  });

  it('computes honest completion state (all 12 stages explicitly completed)', () => {
    const rows: FicheStageRowDto[] = [
      { stageNo: 2, stageKey: 'respiration', responses: {}, completed: true, updatedAt: '' },
      { stageNo: 3, stageKey: 'phonation', responses: {}, completed: false, updatedAt: '' },
    ];
    expect(completedStageCount(rows)).toBe(1);
    expect(stageRowsByNo(rows).get(2)?.completed).toBe(true);
    expect(canCompleteFiche(CONTENT, rows)).toBe(false);
    const all: FicheStageRowDto[] = CONTENT.stages.map((s) => ({
      stageNo: s.stageNo,
      stageKey: s.key,
      responses: {},
      completed: true,
      updatedAt: '',
    }));
    expect(canCompleteFiche(CONTENT, all)).toBe(true);
    expect(canCompleteFiche({ stages: [], note: '' }, all)).toBe(false);
  });

  it('locks completed fiches (completion ≠ clinical validation)', () => {
    expect(isFicheLocked('BROUILLON')).toBe(false);
    expect(isFicheLocked('TERMINEE')).toBe(true);
  });
});
