/**
 * Pure state logic for the V2 profiling interface (Cahier des charges V2.0).
 * No rendering, no fetches — fully unit-tested. Clinical safety rules encoded
 * here mirror the backend: the sign-selection surface never shows the
 * associated dysarthria types; only explicit clinician decisions produce a
 * final profile; proposals and decisions stay separate.
 */
import type {
  CorrespondenceDto,
  DictionaryResponse,
  PatientSigneDto,
  ProfilingProposalDto,
  StatutCliniqueValue,
} from '../services/profilingApi';

/** The four mandatory clinical statuses, in display order. */
export const STATUTS_CLINIQUES: StatutCliniqueValue[] = ['PRESENT', 'ABSENT', 'A_CONFIRMER', 'NON_EVALUATED'];

export function statutCliniqueLabel(statut: StatutCliniqueValue): string {
  switch (statut) {
    case 'PRESENT':
      return 'حاضر';
    case 'ABSENT':
      return 'غائب';
    case 'A_CONFIRMER':
      return 'للتأكيد';
    case 'NON_EVALUATED':
      return 'لم يتم التقييم';
  }
}

/** Only validated PRESENT observations are positive evidence (displayed so
 *  the clinician sees exactly what the engine will use). */
export function isValidatedPositiveEvidence(row: PatientSigneDto): boolean {
  return row.statutClinique === 'PRESENT' && row.valideAt !== null;
}

export function countValidatedPositiveEvidence(rows: PatientSigneDto[]): number {
  return rows.filter(isValidatedPositiveEvidence).length;
}

/** Confirmation (Valide_Par_Orthophoniste) applies to explicit PRESENT/ABSENT
 *  decisions only — À confirmer must first become an explicit status. */
export function signCanBeConfirmed(row: PatientSigneDto): boolean {
  return row.statutClinique === 'PRESENT' || row.statutClinique === 'ABSENT';
}

/** Groups the dictionary signs by category, preserving the category order. */
export function groupSignsByCategory(
  dictionary: Pick<DictionaryResponse, 'signs' | 'categories'>,
): { code: string; fr: string; ar: string; signs: DictionaryResponse['signs'] }[] {
  return dictionary.categories.map((c) => ({
    code: c.code,
    fr: c.fr,
    ar: c.ar,
    signs: dictionary.signs.filter((s) => s.categorie === c.code),
  }));
}

/** Groups correspondences by type for the activation workflow view. */
export function groupCorrespondencesByType(
  correspondences: CorrespondenceDto[],
): { typeId: string; typeNomFr: string; typeNomAr: string; rows: CorrespondenceDto[] }[] {
  const out: { typeId: string; typeNomFr: string; typeNomAr: string; rows: CorrespondenceDto[] }[] = [];
  for (const c of correspondences) {
    const existing = out.find((g) => g.typeId === c.typeId);
    if (existing) existing.rows.push(c);
    else out.push({ typeId: c.typeId, typeNomFr: c.typeNomFr, typeNomAr: c.typeNomAr, rows: [c] });
  }
  return out;
}

/** Parses the free-text observation-sources input into the API payload's
 *  string array (trimmed, deduplicated, bounded — mirrors backend limits). */
export function parseSourcesInput(raw: string): string[] {
  const parts = raw
    .split(/[،,;؛\n]/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p.length <= 200);
  return [...new Set(parts)].slice(0, 32);
}

/** Builds the human-decision payload. VALIDATE/MODIFY require an explicit
 *  final type (D01–D07 from the dictionary); REFUSE never carries one. */
export function buildDecisionPayload(
  action: 'VALIDATE' | 'MODIFY' | 'REFUSE',
  typeFinal: string | null,
  commentaire: string,
): { ok: true; payload: { action: 'VALIDATE' | 'MODIFY' | 'REFUSE'; typeFinal?: string; commentaire?: string } } | { ok: false; error: string } {
  const trimmed = commentaire.trim();
  if (action === 'REFUSE') {
    return { ok: true, payload: { action, commentaire: trimmed || undefined } };
  }
  if (!typeFinal) return { ok: false, error: 'يجب اختيار النوع النهائي قبل الاعتماد أو التعديل.' };
  return { ok: true, payload: { action, typeFinal, commentaire: trimmed || undefined } };
}

/** typeFinal must be one of the dictionary's active types. */
export function typeFinalIsValid(typeFinal: string | null, types: DictionaryResponse['types']): boolean {
  if (!typeFinal) return false;
  return types.some((t) => t.typeId === typeFinal && t.actif);
}

/** Proposals are displayed STRONG-first, then by type id (deterministic). */
export function sortProposalsForDisplay(proposals: ProfilingProposalDto[]): ProfilingProposalDto[] {
  const rank = (p: ProfilingProposalDto) => (p.compatibility === 'STRONG' ? 0 : 1);
  return [...proposals].sort((a, b) => rank(a) - rank(b) || a.typeId.localeCompare(b.typeId));
}

/** Result status badge (proposal lifecycle — distinct from any clinical
 *  validation of the assessment itself). */
export function statutProfilLabel(statutProfil: string): string {
  switch (statutProfil) {
    case 'PROPOSE':
      return 'مقترح';
    case 'INDETERMINE':
      return 'غير محدد';
    case 'VALIDE':
      return 'مُعتمد من المختص';
    case 'MODIFIE':
      return 'معدّل من المختص';
    case 'REFUSE':
      return 'مرفوض';
    default:
      return statutProfil;
  }
}

/** Result is awaiting the orthophoniste's decision. */
export function resultUndecided(statutProfil: string): boolean {
  return statutProfil === 'PROPOSE' || statutProfil === 'INDETERMINE';
}

/** Localization pick for the engine's trilingual texts (verbatim engine
 *  wording — never re-translated in the frontend). */
export function engineText(text: { ar: string; fr: string; en: string }, locale: 'ar' | 'fr' | 'en'): string {
  return text[locale];
}

/** The exact mandated button label (spec Phase 10 B) — kept verbatim in
 *  French in every locale, with the Arabic label beside it. */
export const ANALYZE_BUTTON_LABEL_FR = 'Analyser les signes et proposer un profil';
export const ANALYZE_BUTTON_LABEL_AR = 'تحليل العلامات واقتراح النمط';
