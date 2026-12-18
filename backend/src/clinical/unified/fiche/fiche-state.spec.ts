/**
 * Phase 2.2-C — fiche content + draft-state unit tests (pure, no database).
 *
 * Verifies the transcribed clinical content structure and the honest
 * draft/completion rules. Database behaviour (lifecycle, isolation, roles)
 * is covered by test/unified-fiche.e2e-spec.ts on a fresh PostgreSQL DB.
 */
import { describe, expect, it } from 'vitest';
import { FICHES_STAGES, ficheItemIds, ficheStageByNo } from './fiche-content.js';
import {
  MAX_RESPONSES_JSON_BYTES,
  canTerminateFiche,
  pendingSourceItems,
  responsesTooLarge,
  sanitizeResponses,
} from './fiche-state.js';

describe('fiche content (verbatim clinical source)', () => {
  it('has exactly the 12 original stages in order', () => {
    expect(FICHES_STAGES.map((s) => s.stageNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(FICHES_STAGES.map((s) => s.key)).toEqual([
      'informations-patient',
      'respiration',
      'phonation-voix',
      'resonance',
      'motricite-blf',
      'articulation',
      'non-mots',
      'prosodie',
      'ddk',
      'series-automatiques',
      'parole-spontanee',
      'intelligibilite',
    ]);
  });

  it('keeps every stage bilingual with non-empty original titles', () => {
    for (const stage of FICHES_STAGES) {
      expect(stage.titleFr.trim().length).toBeGreaterThan(0);
      expect(stage.titleAr?.trim().length ?? 0).toBeGreaterThan(0);
    }
  });

  it('uses unique item ids WITHIN each stage (answers are stored per stage)', () => {
    // The ORIGINAL form reuses the criterion word "Monotonie" in two clinical
    // contexts (stage 3 phonation and stage 8 prosody) — same id, different
    // stage scope; answers live in per-stage rows so they never collide.
    for (const stage of FICHES_STAGES) {
      const ids = [...ficheItemIds(stage.stageNo)];
      expect(new Set(ids).size).toBe(ids.length);
    }
    const all = FICHES_STAGES.flatMap((s) => [...ficheItemIds(s.stageNo)]);
    expect(all.length).toBe(158);
    expect(new Set(all).size).toBe(157); // exactly one documented cross-stage reuse
    const reused = all.filter((id, i) => all.indexOf(id) !== i);
    expect(reused).toEqual(['monotonie']);
    const monotonieStages = FICHES_STAGES.filter((s) => ficheItemIds(s.stageNo).has('monotonie')).map((s) => s.stageNo);
    expect(monotonieStages).toEqual([3, 8]);
  });

  it('keeps PDF-only content explicitly pending — never invented', () => {
    const pending = pendingSourceItems();
    // The source's pending items: AMR [ra-ra-ra] notation verification,
    // page-10/11 lists, stage-11 images, extra SMR sequences.
    expect(pending.length).toBeGreaterThanOrEqual(8);
    for (const item of pending) {
      const stage = ficheStageByNo(item.stageNo);
      const found = stage?.sections.flatMap((s) => s.items).find((i) => i.id === item.itemId);
      expect(found?.pendingSource).toBe(true);
      const kind = found?.control.kind;
      if (kind === 'pending-list' || kind === 'pending-image') {
        // pending placeholders carry an explicit note instead of invented content
        expect((found?.control as { noteFr?: string }).noteFr?.trim().length ?? 0).toBeGreaterThan(0);
      }
    }
    // The [ra-ra-ra] AMR notation is explicitly marked pending verification.
    const stage9 = ficheStageByNo(9);
    const amrRa = stage9?.sections.flatMap((s) => s.items).find((i) => i.id === 'amr_ra');
    expect(amrRa?.pendingSource).toBe(true);
    expect(amrRa?.labelFr).toContain('ra-ra-ra');
  });

  it('keeps AMR/SMR as plain examination-context items (no scoring, no thresholds)', () => {
    // Stage 9 ('ddk') hosts the AMR/SMR sections in the original form.
    const stage9 = FICHES_STAGES.find((s) => s.stageNo === 9);
    expect(stage9?.key).toBe('ddk');
    const ids = stage9?.sections.flatMap((s) => s.items).map((i) => i.id) ?? [];
    expect(ids.some((id) => id.startsWith('amr_'))).toBe(true);
    expect(ids.some((id) => id.startsWith('smr_'))).toBe(true);
    const controls = stage9?.sections.flatMap((s) => s.items).map((i) => i.control.kind) ?? [];
    for (const kind of controls) {
      // observation criteria and measurements only — no score controls exist
      expect(['single', 'multi', 'text', 'number', 'pending-list', 'pending-image']).toContain(kind);
    }
  });
});

describe('fiche draft state (honest completion rules)', () => {
  it('sanitizes drafts against the original item ids (unknown keys dropped, multi kept)', () => {
    const stage1 = 1;
    const knownId = [...ficheItemIds(stage1)][0];
    const sanitized = sanitizeResponses(stage1, {
      [knownId]: 'present',
      unknown_key: 'dropped',
      nested_object: { a: 1 },
    });
    expect(Object.keys(sanitized)).toEqual([knownId]);

    const multiStage = FICHES_STAGES.find((s) =>
      s.sections.flatMap((sec) => sec.items).some((i) => i.control.kind === 'multi'),
    );
    if (multiStage) {
      const multiId = multiStage.sections.flatMap((sec) => sec.items).find((i) => i.control.kind === 'multi')!.id;
      const out = sanitizeResponses(multiStage.stageNo, { [multiId]: ['a', 2, 'b', null] });
      expect(out[multiId]).toEqual(['a', 'b']);
    }
  });

  it('never fabricates values: absent answers stay absent', () => {
    const sanitized = sanitizeResponses(1, { some_unknown: 'x' });
    expect(sanitized).toEqual({});
  });

  it('enforces the 64 KiB draft limit', () => {
    const big: Record<string, unknown> = { k: 'x'.repeat(MAX_RESPONSES_JSON_BYTES) };
    expect(responsesTooLarge(big)).toBe(true);
    expect(responsesTooLarge({})).toBe(false);
  });

  it('terminates only when EVERY stage is explicitly completed (no inference)', () => {
    const allComplete = FICHES_STAGES.map((s) => ({ stageNo: s.stageNo, completed: true }));
    expect(canTerminateFiche(allComplete)).toBe(true);
    const oneMissing = allComplete.filter((r) => r.stageNo !== 7);
    expect(canTerminateFiche(oneMissing)).toBe(false);
    const oneNotCompleted = allComplete.map((r) =>
      r.stageNo === 3 ? { stageNo: r.stageNo, completed: false } : r,
    );
    expect(canTerminateFiche(oneNotCompleted)).toBe(false);
    expect(canTerminateFiche([])).toBe(false);
  });
});
