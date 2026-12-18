/**
 * NABRA — Fiche draft state helpers (Phase 2.2-C). Pure, side-effect free:
 * sanitize edits against the ORIGINAL item ids, compute honest completion
 * state and extract AMR/SMR context (never clinical evidence — context only).
 */

import { FICHES_STAGES, ficheItemIds, type FicheItem } from './fiche-content.js';

export const MAX_RESPONSES_JSON_BYTES = 65_536;

/** Flattens a stage's items in original order (sections preserved). */
export function stageItems(stageNo: number): FicheItem[] {
  const stage = FICHES_STAGES.find((s) => s.stageNo === stageNo);
  return stage ? stage.sections.flatMap((s) => s.items) : [];
}

/**
 * Sanitizes a stage draft against the stage's ORIGINAL item ids: unknown
 * keys are dropped (the backend rejects drafts carrying unknown ids — this
 * keeps stored answers honest), multi answers keep their string arrays,
 * everything else keeps the clinician's value verbatim. No defaults are
 * fabricated.
 */
export function sanitizeResponses(stageNo: number, responses: Record<string, unknown>): Record<string, unknown> {
  const allowed = ficheItemIds(stageNo);
  const items = new Map(stageItems(stageNo).map((i) => [i.id, i]));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(responses ?? {})) {
    if (!allowed.has(key)) continue;
    const item = items.get(key);
    if (item?.control.kind === 'multi') {
      const arr = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
      out[key] = arr;
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    } else if (value === null || value === undefined) {
      // skipped — empty answers are simply absent (never fabricated)
    } else {
      out[key] = String(value);
    }
  }
  return out;
}

export function responsesTooLarge(responses: Record<string, unknown>): boolean {
  return Buffer.byteLength(JSON.stringify(responses ?? {}), 'utf8') > MAX_RESPONSES_JSON_BYTES;
}

/**
 * Honest completion gate: the fiche can be terminated only when EVERY stage
 * has been explicitly marked completed by the clinician. No inference, no
 * auto-completion, pending-source items do not block (they are displayed as
 * pending and remain part of the honest record).
 */
export function canTerminateFiche(rows: { stageNo: number; completed: boolean }[]): boolean {
  if (FICHES_STAGES.length === 0) return false;
  const completed = new Set(rows.filter((r) => r.completed).map((r) => r.stageNo));
  return FICHES_STAGES.every((s) => completed.has(s.stageNo));
}

/** Every pending-source item of the fiche (PDF-only content awaiting the client document). */
export function pendingSourceItems(): { stageNo: number; itemId: string; labelFr: string }[] {
  return FICHES_STAGES.flatMap((stage) =>
    stage.sections.flatMap((s) => s.items).map((i) => ({ stage: stage.stageNo, item: i })),
  )
    .filter(({ item }) => item.pendingSource === true)
    .map(({ stage, item }) => ({ stageNo: stage, itemId: item.id, labelFr: item.labelFr }));
}
