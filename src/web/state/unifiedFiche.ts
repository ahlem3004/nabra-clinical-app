/**
 * Pure state logic for the unified 12-stage fiche runner (Phase 2.2-C).
 * No rendering, no fetches — fully unit-tested. The backend content module
 * is the single source of the clinical wording; these helpers only structure
 * draft state, compute honest completion and select item labels for the
 * active locale (the ORIGINAL wording — never a re-translation).
 */
import type { FicheContentResponse, FicheItem, FicheStageRowDto } from '../services/unifiedApi';

/** Flattens a stage's items in original order (sections preserved). */
export function stageItems(stage: FicheContentResponse['stages'][number]): FicheItem[] {
  return stage.sections.flatMap((s) => s.items);
}

/** Every pending-source item of the fiche (PDF-only content awaiting the
 *  client document — displayed as pending, never invented). */
export function pendingItemsOf(
  content: FicheContentResponse,
): { stageNo: number; itemId: string; labelFr: string }[] {
  return content.stages.flatMap((stage) =>
    stageItems(stage)
      .filter((i) => i.pendingSource === true)
      .map((i) => ({ stageNo: stage.stageNo, itemId: i.id, labelFr: i.labelFr })),
  );
}

/** Item label for the active locale — the ORIGINAL wording, chosen between
 *  the two original languages (Arabic default; French for fr/en). */
export function itemLabel(item: FicheItem, locale: 'ar' | 'fr' | 'en'): string {
  if (locale === 'ar') return item.labelAr ?? item.labelFr;
  return item.labelFr;
}

/** Section title for the active locale (same original-wording rule). */
export function sectionTitle(
  section: FicheContentResponse['stages'][number]['sections'][number],
  locale: 'ar' | 'fr' | 'en',
): string {
  if (locale === 'ar') return section.titleAr ?? section.titleFr ?? '';
  return section.titleFr ?? '';
}

/** Rows indexed by stage number (resume support). */
export function stageRowsByNo(rows: FicheStageRowDto[]): Map<number, FicheStageRowDto> {
  return new Map(rows.map((r) => [r.stageNo, r]));
}

/** Completed-stage count (progress display). */
export function completedStageCount(rows: FicheStageRowDto[]): number {
  return rows.filter((r) => r.completed).length;
}

/**
 * Honest termination gate (mirrors the backend rule): the fiche can be
 * terminated only when EVERY stage has been explicitly marked completed.
 */
export function canTerminateFiche(
  rows: FicheStageRowDto[],
  stageNos: number[],
): boolean {
  if (stageNos.length === 0) return false;
  const completed = new Set(rows.filter((r) => r.completed).map((r) => r.stageNo));
  return stageNos.every((n) => completed.has(n));
}

/**
 * Sanitizes a stage draft against the stage's ORIGINAL item ids: unknown
 * keys are dropped before upload (defense in depth — the backend rejects
 * them anyway), multi answers keep their string arrays, everything else
 * keeps the clinician's value verbatim. No defaults are fabricated.
 */
export function sanitizeResponses(
  stage: FicheContentResponse['stages'][number],
  responses: Record<string, unknown>,
): Record<string, unknown> {
  const items = new Map(stageItems(stage).map((i) => [i.id, i]));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(responses ?? {})) {
    const item = items.get(key);
    if (!item) continue;
    if (item.control.kind === 'multi') {
      const arr = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
      out[key] = arr;
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    }
  }
  return out;
}
