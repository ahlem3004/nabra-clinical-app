/**
 * Pure state logic for the V2 12-stage fiche runner (Cahier des charges
 * V2.0). No rendering, no fetches — fully unit-tested. The backend content
 * module is the single source of the clinical wording; these helpers only
 * structure draft state, sanitize edits against the ORIGINAL item ids and
 * compute honest completion state.
 */
import type { FicheContentResponse, FicheStageDto, FicheStageRowDto } from '../services/ficheApi';

/** Flattens a stage's items in original order (sections preserved). */
export function stageItems(stage: FicheStageDto): FicheStageDto['sections'][number]['items'] {
  return stage.sections.flatMap((s) => s.items);
}

/** Every pending-source item of the fiche (PDF-only content awaiting the
 *  client document — displayed as pending, never invented). */
export function pendingItemsOf(content: FicheContentResponse): { stageNo: number; itemId: string; labelFr: string }[] {
  return content.stages.flatMap((stage) =>
    stageItems(stage)
      .filter((i) => i.pendingSource)
      .map((i) => ({ stageNo: stage.stageNo, itemId: i.id, labelFr: i.labelFr })),
  );
}

/** Item label for the active locale — the ORIGINAL wording, chosen between
 *  the two original languages (never a re-translation). */
export function itemLabel(labelFr: string, labelAr: string | undefined, locale: 'ar' | 'fr' | 'en'): string {
  if (locale === 'ar') return labelAr ?? labelFr;
  return labelFr;
}

/**
 * Sanitizes a stage draft against the stage's ORIGINAL item ids: unknown
 * keys are dropped (the backend rejects them — this keeps drafts honest
 * before the wire), multi answers keep their string arrays, everything else
 * keeps the clinician's value verbatim. No defaults are fabricated.
 */
export function sanitizeResponses(
  stage: FicheStageDto,
  responses: Record<string, unknown>,
): Record<string, unknown> {
  const allowed = new Set(stageItems(stage).map((i) => i.id));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(responses)) {
    if (!allowed.has(key)) continue;
    const item = stageItems(stage).find((i) => i.id === key);
    if (item?.control.kind === 'multi') {
      const arr = Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
      out[key] = arr;
    } else if (typeof value === 'string' || typeof value === 'number') {
      out[key] = value;
    } else if (value === null || value === undefined) {
      // skipped — empty answers are simply absent
    } else {
      out[key] = String(value);
    }
  }
  return out;
}

/** Serialized size guard mirroring the backend limit (65_536 bytes). */
export const MAX_RESPONSES_JSON_BYTES = 65_536;

export function responsesTooLarge(responses: Record<string, unknown>): boolean {
  return JSON.stringify(responses).length > MAX_RESPONSES_JSON_BYTES;
}

/** Completion state of a stage from the saved rows (resume support). */
export function stageRowsByNo(rows: FicheStageRowDto[]): Map<number, FicheStageRowDto> {
  return new Map(rows.map((r) => [r.stageNo, r]));
}

export function completedStageCount(rows: FicheStageRowDto[]): number {
  return rows.filter((r) => r.completed).length;
}

/** Honest completion gate: the fiche can be completed only when every stage
 *  has been explicitly marked completed by the clinician. */
export function canCompleteFiche(content: FicheContentResponse, rows: FicheStageRowDto[]): boolean {
  if (content.stages.length === 0) return false;
  const completed = new Set(rows.filter((r) => r.completed).map((r) => r.stageNo));
  return content.stages.every((s) => completed.has(s.stageNo));
}

/** Fiches are read-only after explicit completion (start a new fiche to
 *  re-assess) — completion is never conflated with clinical validation. */
export function isFicheLocked(statut: string): boolean {
  return statut !== 'BROUILLON';
}

/** Human-readable fiche status. */
export function ficheStatutLabel(statut: string, t: (s: string) => string): string {
  if (statut === 'BROUILLON') return t('مسودة');
  if (statut === 'TERMINEE') return t('منتهية');
  return statut;
}

/** Option label for the active locale (original option wording). */
export function optionLabel(option: { labelFr: string; labelAr?: string }, locale: 'ar' | 'fr' | 'en'): string {
  return itemLabel(option.labelFr, option.labelAr, locale);
}

/** Coerces a numeric input string for a 'number' control: keeps the raw
 *  string (the clinician's input) — the backend stores it verbatim. */
export function numberValue(raw: string): string {
  return raw.trim();
}
