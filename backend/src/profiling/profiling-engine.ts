/**
 * NABRA V2 dysarthria PROFILING engine (nabra-profiling-1.0.0).
 *
 * A TRANSPARENT, DETERMINISTIC, RULE-BASED decision-support engine over the
 * unified 65-sign dictionary (Cahier des charges V2.0). No AI, no machine
 * learning, no probabilities, no numeric scores, no invented clinical
 * thresholds. Every output is traceable to the exact validated observations
 * and the exact documented correspondences that produced it.
 *
 * PIPELINE (spec Phase 7):
 *  1. Data retrieval — the caller passes the patient sign registry (all
 *     statuses preserved), the seeded correspondences/rules (with validation
 *     status) and optional AMR/SMR structured results from the fiche.
 *  2. Filtering — ONLY sign observations with Statut_Clinique = PRESENT that
 *     were validated by the orthophoniste (Valide_Par_Orthophoniste) are
 *     positive evidence. ABSENT is preserved as negative evidence;
 *     A_CONFIRMER is NEVER treated as established; NON_EVALUATED is NEVER
 *     interpreted as absent (it is missing information).
 *  3. Correspondence lookup — only VALIDATED (activated) correspondences are
 *     usable; signs shared by multiple profiles are identified.
 *  4. Independent analysis of all six documented types (D01–D06; D07 has no
 *     independent mapping).
 *  5. Clinical coherence — an isolated or nonspecific sign must never
 *     determine a type by itself. Documented engine constants (below) require
 *     ≥ MIN_SUPPORTING_SIGNS validated-present documented signs spanning
 *     ≥ MIN_SPANNED_CATEGORIES categories. These are coherence constants of
 *     the tool — not clinical diagnostic thresholds — and they mirror the
 *     existing nabra-classification-1.0.0 engine (MIN_CORE_PRESENT = 2,
 *     MIN_DOMAINS_SPANNED = 2). The whole rule structure is
 *     requiresClinicalReview.
 *  6. Proposals — one, several or none. Several compatible profiles are ALL
 *     proposed (never forced to one). A mixed profile (D07) is only flagged
 *     as a possibility when ≥ 2 distinct documented profiles qualify; it is
 *     never proposed on isolated or unrelated signs. Insufficient data yields
 *     the exact indeterminate label required by the specification.
 *  7. Human validation — the engine NEVER decides. Its output is a proposal
 *     the orthophoniste validates, modifies or refuses (stored separately).
 */
import {
  CATEGORIES,
  SIGNES_CLINIQUES,
  signeBySignId,
  typeByTypeId,
  type Categorie,
  type CorrespondanceDef,
  type RegleProfilageDef,
} from './clinical-dictionary.js';

export const PROFILING_ALGORITHM_VERSION = 'nabra-profiling-1.0.0';

/**
 * Documented, transparent coherence constants. Changing any of these changes
 * engine behavior and REQUIRES a version bump + clinical review.
 *  - MIN_SUPPORTING_SIGNS = 2: an isolated sign never determines a type
 *    (spec: "An isolated or nonspecific sign must never determine a
 *    dysarthria type by itself").
 *  - MIN_SPANNED_CATEGORIES = 2: evidence must span at least two of the six
 *    dictionary categories (coherent clusters are cross-category, matching
 *    the existing classification engine's MIN_DOMAINS_SPANNED = 2).
 */
export const PROFILING_CONSTANTS = {
  MIN_SUPPORTING_SIGNS: 2,
  MIN_SPANNED_CATEGORIES: 2,
} as const;

/** Exact result label mandated by the specification (Phase 10 C). */
export const INDETERMINATE_LABEL_FR =
  'Profil indéterminé – Données insuffisantes ou profil non clairement caractérisé.';

export const DISCLAIMER = {
  ar: 'أداة دعم قرار سريري وليست تشخيصاً. الأنماط المقترحة هي الأكثر توافقاً مع العلامات الموثقة والمُتحقق منها وفق قاموس العلامات السريري الموحد والمراسيم الموثقة؛ يبقى تحديد النوع النهائي قرار اختصاصي أمراض النطق واللغة.',
  fr: 'Outil d’aide à la décision clinique — pas un diagnostic. Les profils proposés sont les plus compatibles avec les signes documentés et validés selon le dictionnaire unifié des signes cliniques et les correspondances documentées ; la classification finale reste la décision de l’orthophoniste.',
  en: 'A clinical decision-support tool — not a diagnosis. The proposed profiles are the ones most compatible with the documented and validated signs according to the unified clinical-signs dictionary and documented correspondences; the final classification remains the speech-language pathologist’s decision.',
} as const;

/** Patient-sign registry row as the engine consumes it (already clinic-scoped
 *  by the service). Statut_Clinique per the cahier's four mandatory states. */
export type StatutClinique = 'PRESENT' | 'ABSENT' | 'A_CONFIRMER' | 'NON_EVALUATED';

export interface PatientSignObservation {
  signId: string;
  statutClinique: StatutClinique;
  /** Valide_Par_Orthophoniste — only validated PRESENT rows are positive
   *  evidence (the engine never promotes unvalidated observations). */
  valide: boolean;
  /** Observation sources preserved verbatim (spec: multiple sources must be
   *  preserved; the same sign observed in two stages stays ONE sign). */
  sourcesObservation: string[];
  localisation?: string | null;
  lateralite?: string | null;
  temporalite?: string | null;
  contexte?: string | null;
  commentaire?: string | null;
}

/** Structured AMR/SMR parameters (stored independently from the dictionary —
 *  fiche stage 9). Passed through as CONTEXT; the engine applies no acoustic
 *  or numeric thresholds and never gates a proposal on them. */
export interface AmrSmrContext {
  amr: { vitesse?: string | null; regularite?: string | null; precision?: string | null; amplitude?: string | null } | null;
  smr: { vitesse?: string | null; regularite?: string | null; precision?: string | null; coordination?: string | null } | null;
}

export interface SupportingSign {
  signId: string;
  nomFr: string;
  categorie: Categorie;
  sourcesObservation: string[];
  /** Other candidate types that also document this sign (nonspecificity is
   *  made explicit — a shared sign never decides alone). */
  sharedWith: string[];
}

export interface ProfilingProposal {
  typeId: string;
  nomFr: string;
  nomAr: string;
  compatibility: 'STRONG' | 'MODERATE';
  signesSoutenant: SupportingSign[];
  categoriesSpannues: Categorie[];
  /** Documented signs of this type explicitly observed ABSENT (negative
   *  evidence, reported — never silently dropped). */
  signesAbsents: { signId: string; nomFr: string }[];
  /** Documented signs of this type not evaluated or only à confirmer. */
  signesNonEvalues: { signId: string; nomFr: string }[];
  conditionsCliniques: RegleProfilageDef['conditionsCliniques'];
  referenceKey: string;
  ruleVersion: number;
  justification: { ar: string; fr: string; en: string };
}

export interface ProfilingSuggestion {
  algorithmVersion: string;
  /** Exactly one proposal → that type. Several → all (mixed possibility
   *  flagged). None → indeterminate. */
  proposals: ProfilingProposal[];
  mixedPossibility: { types: string[]; note: { ar: string; fr: string; en: string } } | null;
  indeterminate: boolean;
  indeterminateLabel: string | null;
  /** Types with SOME validated evidence that did not reach coherence
   *  (transparent reasons: isolated or nonspecific signs). */
  insuffisants: { typeId: string; nomFr: string; signesSoutenant: SupportingSign[]; raison: string }[];
  /** À confirmer observations — NEVER used as positive evidence. */
  elementsAConfirmer: { signId: string; nomFr: string; sourcesObservation: string[] }[];
  /** Non-evaluated documented signs of candidate types (missing information). */
  donneesManquantes: { signId: string; nomFr: string; typeIds: string[] }[];
  /** Validated-present signs that belong to NO validated correspondence
   *  (context the clinician may want to review). */
  signesHorsCorrespondances: { signId: string; nomFr: string }[];
  amrSmrContext: AmrSmrContext | null;
  summary: { ar: string; fr: string; en: string };
  disclaimer: { ar: string; fr: string; en: string };
  requiresClinicalReview: true;
}

function knownSignIds(): Set<string> {
  return new Set(SIGNES_CLINIQUES.map((s) => s.signId));
}

/** Step 2 — filtering. Returns the validated-present evidence map. */
function positiveEvidence(signs: PatientSignObservation[]): Map<string, PatientSignObservation> {
  const known = knownSignIds();
  const map = new Map<string, PatientSignObservation>();
  for (const s of signs) {
    if (!known.has(s.signId)) continue; // unknown ids cannot match rules
    if (s.statutClinique === 'PRESENT' && s.valide) map.set(s.signId, s);
  }
  return map;
}

function sharedSignMap(active: CorrespondanceDef[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const c of active) {
    const list = m.get(c.signId) ?? [];
    if (!list.includes(c.typeId)) list.push(c.typeId);
    m.set(c.signId, list);
  }
  return m;
}

function toSupporting(
  signIds: string[],
  evidence: Map<string, PatientSignObservation>,
  shared: Map<string, string[]>,
  candidateTypes: string[],
): SupportingSign[] {
  return signIds.map((signId) => {
    const def = signeBySignId(signId)!;
    const obs = evidence.get(signId);
    return {
      signId,
      nomFr: def.nomFr,
      categorie: def.categorie,
      sourcesObservation: obs?.sourcesObservation ?? [],
      sharedWith: (shared.get(signId) ?? []).filter((t) => candidateTypes.includes(t) && t !== undefined),
    };
  });
}

function justificationFor(
  proposal: Omit<ProfilingProposal, 'justification'>,
  total: number,
  amrNote: string | null,
): { ar: string; fr: string; en: string } {
  const signList = proposal.signesSoutenant.map((s) => s.nomFr).join('، ');
  const signListFr = proposal.signesSoutenant.map((s) => s.nomFr).join(', ');
  const sharedNote = proposal.signesSoutenant.some((s) => s.sharedWith.length > 0)
    ? ' certains signes sont partagés avec d’autres profils documentés et n’ont jamais suffi seuls.'
    : '';
  const amrFr = amrNote ? ` Condition AMR/SMR documentée : ${amrNote}` : '';
  return {
    ar: `توافق مع ${proposal.nomAr} (${proposal.typeId}): لوحِدت ${proposal.signesSoutenant.length} علامة موثقة مُتحقق منها (${signList}) موزعة على ${proposal.categoriesSpannues.length} فئات من أصل ${total} من مراسيم النمط.${amrNote ? ' الشرط السريري الموثق (AMR/SMR): ' + proposal.conditionsCliniques.amrSmr : ''} الدعم فقط — القرار النهائي للمختص.`,
    fr: `Compatibilité avec le profil ${proposal.nomFr} (${proposal.typeId}) : ${proposal.signesSoutenant.length} signes documentés validés observés (${signListFr}) sur ${proposal.categoriesSpannues.length} catégories, parmi les ${total} correspondances documentées et activées du profil.${sharedNote}${amrFr} Aide à la décision — la classification finale appartient à l’orthophoniste.`,
    en: `Compatibility with the ${proposal.nomFr} profile (${proposal.typeId}): ${proposal.signesSoutenant.length} validated documented signs observed (${signListFr}) spanning ${proposal.categoriesSpannues.length} categories, out of the profile’s ${total} documented and activated correspondences.${amrNote ? ' Documented AMR/SMR condition: ' + proposal.conditionsCliniques.amrSmr : ''} Decision support only — the final classification belongs to the clinician.`,
  };
}

/**
 * Runs the V2 profiling pipeline. PURE — same inputs always produce the same
 * suggestion.
 */
export function profileDysarthria(input: {
  signs: PatientSignObservation[];
  correspondences: CorrespondanceDef[];
  rules: RegleProfilageDef[];
  amrSmr?: AmrSmrContext | null;
}): ProfilingSuggestion {
  const evidence = positiveEvidence(input.signs);
  // Step 3 — only VALIDATED (activated) correspondences are usable.
  const active = input.correspondences.filter(
    (c) => c.statutValidation === 'VALIDATED' && evidence.has(c.signId),
  );
  const activeByType = new Map<string, string[]>();
  for (const c of active) {
    const list = activeByType.get(c.typeId) ?? [];
    if (!list.includes(c.signId)) list.push(c.signId);
    activeByType.set(c.typeId, list);
  }
  const shared = sharedSignMap(input.correspondences.filter((c) => c.statutValidation === 'VALIDATED'));
  const candidateTypes = [...activeByType.keys()].sort();
  // A type's DOCUMENTED sign set = all its VALIDATED correspondences (not
  // just the observed ones) — absence and missing-information reporting
  // covers the whole documented profile, never only its observed subset.
  const validatedByType = new Map<string, string[]>();
  for (const c of input.correspondences) {
    if (c.statutValidation !== 'VALIDATED') continue;
    const list = validatedByType.get(c.typeId) ?? [];
    if (!list.includes(c.signId)) list.push(c.signId);
    validatedByType.set(c.typeId, list);
  }

  // Steps 4–5 — independent analysis of every documented type.
  const proposals: ProfilingProposal[] = [];
  const insuffisants: ProfilingSuggestion['insuffisants'] = [];
  for (const typeId of candidateTypes.sort()) {
    const type = typeByTypeId(typeId);
    const rule = input.rules.find((r) => r.typeId === typeId);
    if (!type || type.deriveDeCombinaisons) continue; // D07: derived only
    const signIds = activeByType.get(typeId)!;
    const categories = new Set<Categorie>(signIds.map((id) => signeBySignId(id)!.categorie));
    const supporting = toSupporting(
      signIds,
      evidence,
      shared,
      candidateTypes,
    ).sort((a, b) => a.signId.localeCompare(b.signId));
    const qualifies =
      signIds.length >= PROFILING_CONSTANTS.MIN_SUPPORTING_SIGNS &&
      categories.size >= PROFILING_CONSTANTS.MIN_SPANNED_CATEGORIES;
    const documented = validatedByType.get(typeId) ?? [];
    const absent = documented
      .filter((id) => input.signs.some((s) => s.signId === id && s.statutClinique === 'ABSENT'))
      .map((id) => ({ signId: id, nomFr: signeBySignId(id)!.nomFr }));
    const nonEvalues = documented
      .filter((id) => {
        const s = input.signs.find((x) => x.signId === id);
        return (
          !s ||
          s.statutClinique === 'NON_EVALUATED' ||
          s.statutClinique === 'A_CONFIRMER' ||
          (s.statutClinique === 'PRESENT' && !s.valide)
        );
      })
      .map((id) => ({ signId: id, nomFr: signeBySignId(id)!.nomFr }));
    if (qualifies) {
      const compatibility: ProfilingProposal['compatibility'] =
        signIds.length >= 3 && categories.size >= 3 && absent.length === 0 ? 'STRONG' : 'MODERATE';
      const base: Omit<ProfilingProposal, 'justification'> = {
        typeId,
        nomFr: type.nomFr,
        nomAr: type.nomAr,
        compatibility,
        signesSoutenant: supporting,
        categoriesSpannues: CATEGORIES.filter((c) => categories.has(c)),
        signesAbsents: absent,
        signesNonEvalues: nonEvalues,
        conditionsCliniques:
          rule?.conditionsCliniques ?? { amrSmr: null, note: '' },
        referenceKey: rule?.referenceKey ?? 'asha-duffy-2020',
        ruleVersion: rule?.versionRegle ?? 1,
      };
      proposals.push({
        ...base,
        justification: justificationFor(base, documented.length, base.conditionsCliniques.amrSmr),
      });
    } else {
      const raison =
        signIds.length < PROFILING_CONSTANTS.MIN_SUPPORTING_SIGNS
          ? 'signes isolés ou non spécifiques — un signe isolé ne détermine jamais un type à lui seul'
          : 'preuve limitée à une seule catégorie du dictionnaire';
      insuffisants.push({
        typeId,
        nomFr: type.nomFr,
        signesSoutenant: supporting,
        raison,
      });
    }
  }

  // Step 6 — proposals. All qualifying profiles are proposed (never forced).
  const mixedPossibility =
    proposals.length >= 2
      ? {
          types: proposals.map((p) => p.typeId),
          note: {
            ar: 'تُستوفي أكثر من نمط موثق معايير التوافق في الوقت نفسه — نمط مختلط (D07) ممكن بوصفه تركيباً من أنماط موثقة متميزة؛ يبقى تقييم التركيبة قرار المختص.',
            fr: 'Plusieurs profils documentés satisfont simultanément les critères de compatibilité — un profil mixte (D07) est possible comme combinaison de profils distincts documentés ; l’évaluation de cette combinaison reste la décision de l’orthophoniste.',
            en: 'Several documented profiles satisfy the compatibility criteria simultaneously — a mixed profile (D07) is possible as a combination of distinct documented profiles; assessing that combination remains the clinician’s decision.',
          },
        }
      : null;

  // Missing information: documented (validated-correspondence) signs of the
  // candidate types that are not established observations.
  const donneesManquantes: ProfilingSuggestion['donneesManquantes'] = [];
  for (const c of input.correspondences.filter((x) => x.statutValidation === 'VALIDATED')) {
    const s = input.signs.find((x2) => x2.signId === c.signId);
    const missing =
      !s ||
      s.statutClinique === 'NON_EVALUATED' ||
      s.statutClinique === 'A_CONFIRMER' ||
      (s.statutClinique === 'PRESENT' && !s.valide);
    if (!missing) continue;
    const entry = donneesManquantes.find((d) => d.signId === c.signId);
    if (entry) {
      if (!entry.typeIds.includes(c.typeId)) entry.typeIds.push(c.typeId);
    } else {
      donneesManquantes.push({
        signId: c.signId,
        nomFr: signeBySignId(c.signId)!.nomFr,
        typeIds: [c.typeId],
      });
    }
  }

  const elementsAConfirmer = input.signs
    .filter((s) => s.statutClinique === 'A_CONFIRMER' && knownSignIds().has(s.signId))
    .map((s) => ({
      signId: s.signId,
      nomFr: signeBySignId(s.signId)!.nomFr,
      sourcesObservation: s.sourcesObservation,
    }));

  const signesHorsCorrespondances = [...evidence.values()]
    .filter((s) => !shared.has(s.signId))
    .map((s) => ({ signId: s.signId, nomFr: signeBySignId(s.signId)!.nomFr }));

  const indeterminate = proposals.length === 0;
  const summary: ProfilingSuggestion['summary'] = indeterminate
    ? {
        ar: INDETERMINATE_LABEL_FR.replace(
          'Profil indéterminé',
          'النمط غير محدد',
        ).replace('Données insuffisantes ou profil non clairement caractérisé.', 'المعطيات غير كافية أو النمط غير واضح المعالم. راجع العناصر المؤكَّدة والمعلومات الناقصة قبل إعادة التحليل.'),
        fr: INDETERMINATE_LABEL_FR,
        en: 'Undetermined profile – Insufficient data or profile not clearly characterized.',
      }
    : proposals.length === 1
      ? {
          ar: `نمط مقترح واحد: ${proposals[0].nomAr} (${proposals[0].typeId}) — دعم القرار فقط.`,
          fr: `Un profil compatible proposé : ${proposals[0].nomFr} (${proposals[0].typeId}) — aide à la décision seulement.`,
          en: `One compatible profile proposed: ${proposals[0].nomFr} (${proposals[0].typeId}) — decision support only.`,
        }
      : {
          ar: `أكثر من نمط متوافق: ${proposals.map((p) => p.typeId).join('، ')} — عرض جميعها، ويحتمل أن يكون النمط مختلطاً (D07). دعم القرار فقط.`,
          fr: `Plusieurs profils compatibles : ${proposals.map((p) => p.typeId).join(', ')} — tous sont proposés ; un profil mixte (D07) est possible. Aide à la décision seulement.`,
          en: `Several compatible profiles: ${proposals.map((p) => p.typeId).join(', ')} — all are proposed; a mixed profile (D07) is possible. Decision support only.`,
        };

  return {
    algorithmVersion: PROFILING_ALGORITHM_VERSION,
    proposals,
    mixedPossibility,
    indeterminate,
    indeterminateLabel: indeterminate ? INDETERMINATE_LABEL_FR : null,
    insuffisants: insuffisants.sort((a, b) => a.typeId.localeCompare(b.typeId)),
    elementsAConfirmer,
    donneesManquantes: donneesManquantes.sort((a, b) => a.signId.localeCompare(b.signId)),
    signesHorsCorrespondances,
    amrSmrContext: input.amrSmr ?? null,
    summary,
    disclaimer: DISCLAIMER,
    requiresClinicalReview: true,
  };
}
