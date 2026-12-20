/**
 * NABRA unified dysarthria profiling engine (nabra-classification-2.1.0).
 *
 * Pure, deterministic, explainable decision-support over the unified 65-sign
 * (`SigneClinique`) and 7-type (`TypeDysarthrie` D01–D07) database reference:
 *
 *  1. Clinical Validation Lifecycle:
 *     - Supports `VALIDATED`, `PENDING_VALIDATION`, `NEEDS_REVIEW`, `REJECTED`.
 *     - When `VALIDATED` rules/correspondences exist, only `VALIDATED` rules run
 *       (`validationStatus: 'VALIDATED'`, `isProvisional: false`).
 *     - When NO rules/correspondences are `VALIDATED` yet, the engine evaluates
 *       documented `PENDING_VALIDATION` correspondences/rules (never `REJECTED`)
 *       and marks the output explicitly as **provisional**
 *       (`isProvisional: true`, `validationStatus: 'PROVISIONAL_PENDING_VALIDATION'`).
 *       It NEVER mutates DB validation status or claims a confirmed diagnosis.
 *  2. Coherence Rules (no diagnosis from one nonspecific sign):
 *     - Requires >= 2 observed documented signs spanning >= 2 distinct
 *       categories (`RESP`, `PHO`, `REZ`, `ART`, `PRO`, `NEU`) and
 *       `contraObserved <= 1`.
 *     - Insufficient evidence returns `UNDETERMINED` with missing information.
 *  3. NOT_EVALUATED ≠ ABSENT:
 *     - Only `OBSERVED` and `ABSENT_AFTER_ASSESSMENT` count as assessed.
 *     - `NOT_EVALUATED` / `UNKNOWN` are surfaced in `missingInformation`.
 *  4. Subtype Fidelity:
 *     - D05 (`Hyperkinétique`): preserves dystonia-associated vs. chorea-associated
 *       observations (`hyperkineticSubtypeHint`) as distinct sub-facets.
 *     - D06 (`Unilatérale du motoneurone supérieur`): distinct profile in the
 *       ASHA/Duffy D01–D07 architecture (documented even though not a separate
 *       column in the Page 106 matrix screenshot).
 *     - D07 (`Mixte`): derived-only when 2+ distinct non-derived profiles qualify.
 *     - `UNDETERMINED` is a profiling outcome, never an 8th clinical type.
 */

export const CLASSIFICATION_ALGORITHM_VERSION = 'nabra-classification-2.1.0';

export const PROFILING_COHERENCE_CONSTANTS = {
  MIN_SUPPORTING_OBSERVED: 2,
  MIN_CATEGORIES_SPANNED: 2,
  MAX_CONTRA_OBSERVED: 1,
} as const;

export type FindingStatus =
  | 'OBSERVED'
  | 'ABSENT_AFTER_ASSESSMENT'
  | 'NOT_EVALUATED'
  | 'UNKNOWN';

export type ValidationStatusValue =
  | 'PENDING_VALIDATION'
  | 'VALIDATED'
  | 'REJECTED'
  | 'NEEDS_REVIEW';

export interface EngineSignRef {
  signId: string;
  categorie: string;
  nomFr: string;
  nomAr: string | null;
}

export interface EngineTypeRef {
  typeId: string;
  nomFr: string;
  nomAr: string;
  deriveDeCombinaisons: boolean;
}

export interface EngineCorrespondenceRef {
  signId: string;
  typeId: string;
  natureAssociation: string;
  justification: string | null;
  referenceKey: string;
  statutValidation: string;
}

export interface EngineRuleRef {
  typeId: string;
  signesRequis: unknown;
  signesCompatibles: unknown;
  signesContradictoires: unknown;
  statutValidation: string;
  referenceKey: string;
}

export interface EngineFinding {
  code: string;
  domainCode: string;
  status: FindingStatus;
  notes?: string | null;
  source?: 'CLINICAL_SIGN' | 'FICHE_EVALUATION';
}

export interface Trilingual {
  ar: string;
  fr: string;
  en: string;
}

export interface EvidenceItem {
  signCode: string;
  domainCode: string;
  status: FindingStatus;
  rationale: string;
  reference: string;
  observationNote?: string | null;
}

export interface MissingItem {
  signCode: string;
  domainCode: string;
  reason: 'not-assessed' | 'next-assessment';
  labels: Trilingual;
}

export interface CandidateResult {
  type: string;
  displayName: Trilingual;
  etiologyGroup: string;
  compatibility: 'STRONG' | 'MODERATE' | 'WEAK' | 'INSUFFICIENT';
  qualifies: boolean;
  counts: {
    corePresent: number;
    supportingPresent: number;
    contraObserved: number;
    assessed: number;
    totalCriteria: number;
    domainsSpanned: number;
  };
  supporting: EvidenceItem[];
  contra: EvidenceItem[];
  missing: MissingItem[];
  explanation?: Trilingual;
  hyperkineticSubtypeHint?: 'dystonia' | 'chorea' | 'both' | null;
}

export interface ClassificationSuggestion {
  algorithmVersion: string;
  isProvisional: boolean;
  validationStatus: 'VALIDATED' | 'PROVISIONAL_PENDING_VALIDATION';
  validationBlocked: boolean;
  pendingValidationCount: number;
  primary:
    | { kind: 'SPECIFIC'; type: string }
    | { kind: 'MIXED'; types: string[] }
    | { kind: 'UNDETERMINED' };
  headline: Trilingual;
  candidates: CandidateResult[];
  secondPossibleCandidate: CandidateResult | null;
  alternativeCandidates: CandidateResult[];
  primarySupporting: EvidenceItem[];
  primaryContra: EvidenceItem[];
  missingInformation: MissingItem[];
  conflictingFindings: EvidenceItem[];
  summary: Trilingual;
  severity: { recorded: string | null; source: 'assessment-protocol' };
  acousticObservations: { code: string; label: string; value: number; unit: string }[];
  disclaimer: Trilingual;
  requiresClinicalReview: true;
}

const DYSTONIA_SIGNS = new Set(['PHO003', 'NEU020']);
const CHOREA_SIGNS = new Set(['PHO010', 'PHO013', 'RESP005', 'RESP006', 'NEU019', 'NEU024']);

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}

function detectHyperkineticSubtypeHint(
  observedCodes: readonly string[],
): 'dystonia' | 'chorea' | 'both' | null {
  const hasDystonia = observedCodes.some((c) => DYSTONIA_SIGNS.has(c));
  const hasChorea = observedCodes.some((c) => CHOREA_SIGNS.has(c));
  if (hasDystonia && hasChorea) return 'both';
  if (hasDystonia) return 'dystonia';
  if (hasChorea) return 'chorea';
  return null;
}

export function evaluateUnifiedProfiling(params: {
  signs: EngineSignRef[];
  types: EngineTypeRef[];
  correspondences: EngineCorrespondenceRef[];
  rules: EngineRuleRef[];
  findings: EngineFinding[];
  severity?: string | null;
  acousticObservations?: { code: string; label: string; value: number; unit: string }[];
}): ClassificationSuggestion {
  const {
    signs,
    types,
    correspondences,
    rules,
    findings,
    severity = null,
    acousticObservations = [],
  } = params;

  const signMap = new Map(signs.map((s) => [s.signId, s]));
  const findingMap = new Map<string, EngineFinding>();
  for (const f of findings) {
    findingMap.set(f.code, f);
  }

  const validatedCorrespondences = correspondences.filter(
    (c) => c.statutValidation === 'VALIDATED',
  );
  const validatedRules = rules.filter((r) => r.statutValidation === 'VALIDATED');
  const hasValidated = validatedRules.length > 0 || validatedCorrespondences.length > 0;

  const pendingValidationCount =
    correspondences.filter((c) => c.statutValidation === 'PENDING_VALIDATION').length +
    rules.filter((r) => r.statutValidation === 'PENDING_VALIDATION').length;

  // Use VALIDATED rules/correspondences if available; otherwise fall back to
  // documented PENDING_VALIDATION rules/correspondences for a strictly labelled
  // PROVISIONAL analysis (never REJECTED or NEEDS_REVIEW).
  const activeCorrespondences = hasValidated
    ? validatedCorrespondences
    : correspondences.filter((c) => c.statutValidation === 'PENDING_VALIDATION');
  const activeRules = hasValidated
    ? validatedRules
    : rules.filter((r) => r.statutValidation === 'PENDING_VALIDATION');

  const isProvisional = !hasValidated;
  const validationStatus: ClassificationSuggestion['validationStatus'] = hasValidated
    ? 'VALIDATED'
    : 'PROVISIONAL_PENDING_VALIDATION';

  const disclaimer: Trilingual = isProvisional
    ? {
        ar: 'تحليل أولي استرشادي (بانتظار الاعتماد السريري الرسمي لقواعد الربط) — ليس تشخيصاً طبياً. القرار النهائي للأخصائي.',
        fr: 'Analyse provisoire d’aide à la décision (règles en attente de validation clinique formelle) — ne constitue pas un diagnostic. La décision finale appartient à l’orthophoniste.',
        en: 'Provisional decision-support analysis (mappings pending formal clinical validation) — not a diagnosis. The final decision belongs to the clinician.',
      }
    : {
        ar: 'هذا الاقتراح لأغراض دعم القرار السريري فقط ولا يُعدّ تشخيصاً طبياً. القرار النهائي للأخصائي.',
        fr: 'Cette proposition est uniquement une aide à la décision clinique et ne constitue pas un diagnostic. La décision finale appartient à l’orthophoniste.',
        en: 'This suggestion is for clinical decision support only and is not a diagnosis. The final decision belongs to the clinician.',
      };

  // If neither validated nor pending documented rules exist, return UNDETERMINED.
  if (activeRules.length === 0 && activeCorrespondences.length === 0) {
    const notEvaluatedMissing: MissingItem[] = signs
      .filter((s) => {
        const f = findingMap.get(s.signId);
        return !f || f.status === 'NOT_EVALUATED' || f.status === 'UNKNOWN';
      })
      .slice(0, 12)
      .map((s) => ({
        signCode: s.signId,
        domainCode: s.categorie,
        reason: 'not-assessed' as const,
        labels: {
          ar: s.nomAr?.trim() ? s.nomAr : s.nomFr,
          fr: s.nomFr,
          en: s.nomFr,
        },
      }));

    return {
      algorithmVersion: CLASSIFICATION_ALGORITHM_VERSION,
      isProvisional: true,
      validationStatus: 'PROVISIONAL_PENDING_VALIDATION',
      validationBlocked: true,
      pendingValidationCount,
      primary: { kind: 'UNDETERMINED' },
      headline: {
        ar: 'غير محدد — لا تتوفر قواعد تصنيف فعّالة',
        fr: 'Indéterminé — aucune règle de profilage active',
        en: 'Undetermined — no active profiling rules',
      },
      candidates: [],
      secondPossibleCandidate: null,
      alternativeCandidates: [],
      primarySupporting: [],
      primaryContra: [],
      missingInformation: notEvaluatedMissing,
      conflictingFindings: [],
      summary: {
        ar: 'لا توجد قواعد أو روابط سريرية نشطة حالياً لتوليد اقتراح.',
        fr: 'Aucune règle ou correspondance clinique active n’est disponible pour générer une proposition.',
        en: 'No active clinical rules or correspondences are available to generate a suggestion.',
      },
      severity: { recorded: severity, source: 'assessment-protocol' },
      acousticObservations,
      disclaimer,
      requiresClinicalReview: true,
    };
  }

  const activeRuleByType = new Map(activeRules.map((r) => [r.typeId, r]));
  const candidates: CandidateResult[] = [];

  for (const t of types) {
    if (t.deriveDeCombinaisons) continue; // D07 Mixte is derived-only
    const rule = activeRuleByType.get(t.typeId);
    const typeCorrs = activeCorrespondences.filter((c) => c.typeId === t.typeId);
    if (!rule && typeCorrs.length === 0) continue;

    const requiredIds = asStringArray(rule?.signesRequis);
    const compatibleIds = asStringArray(rule?.signesCompatibles);
    const contraIds = asStringArray(rule?.signesContradictoires);

    const supportingIds = Array.from(
      new Set([...requiredIds, ...compatibleIds, ...typeCorrs.map((c) => c.signId)]),
    );

    const supporting: EvidenceItem[] = [];
    const missing: MissingItem[] = [];
    const contra: EvidenceItem[] = [];
    const domainsObserved = new Set<string>();
    let corePresent = 0;
    let supportingPresent = 0;
    let assessed = 0;

    for (const sid of supportingIds) {
      const signDef = signMap.get(sid);
      const domainCode = signDef?.categorie ?? 'UNKNOWN';
      const finding = findingMap.get(sid);
      const status: FindingStatus = finding?.status ?? 'NOT_EVALUATED';
      if (status === 'OBSERVED') {
        assessed += 1;
        domainsObserved.add(domainCode);
        if (requiredIds.includes(sid)) corePresent += 1;
        else supportingPresent += 1;
        const corr = typeCorrs.find((c) => c.signId === sid);
        supporting.push({
          signCode: sid,
          domainCode,
          status,
          rationale:
            corr?.justification ??
            `${signDef?.nomFr ?? sid} (${sid}) — signe documenté compatible avec ${t.nomFr} (${t.typeId}).`,
          reference: corr?.referenceKey ?? rule?.referenceKey ?? 'asha-duffy-2020',
          observationNote: finding?.notes ?? null,
        });
      } else if (status === 'ABSENT_AFTER_ASSESSMENT') {
        assessed += 1;
      } else {
        missing.push({
          signCode: sid,
          domainCode,
          reason: 'not-assessed',
          labels: {
            ar: signDef?.nomAr?.trim() ? signDef.nomAr : (signDef?.nomFr ?? sid),
            fr: signDef?.nomFr ?? sid,
            en: signDef?.nomFr ?? sid,
          },
        });
      }
    }

    for (const cid of contraIds) {
      const signDef = signMap.get(cid);
      const finding = findingMap.get(cid);
      if (finding?.status === 'OBSERVED') {
        contra.push({
          signCode: cid,
          domainCode: signDef?.categorie ?? 'UNKNOWN',
          status: 'OBSERVED',
          rationale: `${signDef?.nomFr ?? cid} (${cid}) contredit ${t.typeId}`,
          reference: rule?.referenceKey ?? 'asha-duffy-2020',
          observationNote: finding.notes ?? null,
        });
      }
    }

    const totalCriteria = supportingIds.length;
    const totalObserved = corePresent + supportingPresent;
    const allRequiredMet = requiredIds.every(
      (rid) => findingMap.get(rid)?.status === 'OBSERVED',
    );
    const qualifies =
      allRequiredMet &&
      totalObserved >= PROFILING_COHERENCE_CONSTANTS.MIN_SUPPORTING_OBSERVED &&
      domainsObserved.size >= PROFILING_COHERENCE_CONSTANTS.MIN_CATEGORIES_SPANNED &&
      contra.length <= PROFILING_COHERENCE_CONSTANTS.MAX_CONTRA_OBSERVED &&
      totalCriteria > 0;

    const compatibility: CandidateResult['compatibility'] = qualifies
      ? contra.length === 0 && totalObserved >= 3 && domainsObserved.size >= 2
        ? 'STRONG'
        : 'MODERATE'
      : totalObserved > 0
        ? 'WEAK'
        : 'INSUFFICIENT';

    const hyperkineticSubtypeHint =
      t.typeId === 'D05'
        ? detectHyperkineticSubtypeHint(supporting.map((s) => s.signCode))
        : null;

    const explanation: Trilingual = qualifies
      ? {
          ar: `يدعمه ${totalObserved} علامات سريرية مُلاحَظة موزّعة على ${domainsObserved.size} مجالات.`,
          fr: `Soutenu par ${totalObserved} signe(s) observé(s) répartis sur ${domainsObserved.size} catégorie(s).`,
          en: `Supported by ${totalObserved} observed sign(s) across ${domainsObserved.size} categories.`,
        }
      : {
          ar:
            totalObserved === 0
              ? 'لا توجد علامات مُلاحَظة تدعم هذا النمط.'
              : `أدلة غير كافية بعد (${totalObserved} علامة مُلاحَظة في ${domainsObserved.size} مجال؛ يتطلب ≥2 علامات في ≥2 مجالات).`,
          fr:
            totalObserved === 0
              ? 'Aucun signe observé ne soutient ce profil.'
              : `Preuves encore insuffisantes (${totalObserved} signe(s) dans ${domainsObserved.size} catégorie(s) ; requiert ≥2 signes dans ≥2 catégories).`,
          en:
            totalObserved === 0
              ? 'No observed signs support this profile.'
              : `Insufficient evidence (${totalObserved} sign(s) across ${domainsObserved.size} category/ies; requires ≥2 signs across ≥2 categories).`,
        };

    candidates.push({
      type: t.typeId,
      displayName: { ar: t.nomAr, fr: t.nomFr, en: t.nomFr },
      etiologyGroup: t.typeId,
      compatibility,
      qualifies,
      counts: {
        corePresent,
        supportingPresent,
        contraObserved: contra.length,
        assessed,
        totalCriteria,
        domainsSpanned: domainsObserved.size,
      },
      supporting,
      contra,
      missing,
      explanation,
      hyperkineticSubtypeHint,
    });
  }

  // Sort candidates deterministically by: qualifies desc, supporting count desc, domains desc, typeId asc
  candidates.sort((a, b) => {
    if (a.qualifies !== b.qualifies) return a.qualifies ? -1 : 1;
    const aCount = a.counts.corePresent + a.counts.supportingPresent;
    const bCount = b.counts.corePresent + b.counts.supportingPresent;
    if (bCount !== aCount) return bCount - aCount;
    if (b.counts.domainsSpanned !== a.counts.domainsSpanned) {
      return b.counts.domainsSpanned - a.counts.domainsSpanned;
    }
    return a.type.localeCompare(b.type);
  });

  const qualifying = candidates.filter((c) => c.qualifies);
  const topQualifying = qualifying[0];
  const topSignSet = new Set(topQualifying?.supporting.map((s) => s.signCode) ?? []);
  const genuineMixed =
    topQualifying && qualifying.length >= 2
      ? [
          topQualifying,
          ...qualifying.slice(1).filter((q) => {
            const hasDistinctSign = q.supporting.some((s) => !topSignSet.has(s.signCode));
            const isStrongOrTied =
              q.supporting.length >= 3 || q.supporting.length === topQualifying.supporting.length;
            return hasDistinctSign && isStrongOrTied;
          }),
        ]
      : [];

  let primary: ClassificationSuggestion['primary'] = { kind: 'UNDETERMINED' };
  let headline: Trilingual = {
    ar: 'غير محدد — أدلة غير كافية',
    fr: 'Indéterminé — preuves insuffisantes',
    en: 'Undetermined — insufficient evidence',
  };
  let summary: Trilingual;

  if (genuineMixed.length >= 2) {
    const mixedDef = types.find((t) => t.deriveDeCombinaisons);
    primary = { kind: 'MIXED', types: genuineMixed.map((q) => q.type) };
    headline = mixedDef
      ? { ar: mixedDef.nomAr, fr: mixedDef.nomFr, en: mixedDef.nomFr }
      : { ar: 'مختلط', fr: 'Mixte', en: 'Mixed' };
    const compNamesFr = genuineMixed.map((q) => `${q.displayName.fr} (${q.type})`).join(' + ');
    const compNamesAr = genuineMixed.map((q) => `${q.displayName.ar} (${q.type})`).join(' + ');
    summary = {
      ar: `تداخل سريري مبرّر: استوفى أكثر من نمط مستقل المعايير الموثقة (${compNamesAr})، ما يوجّه إلى ${headline.ar} (D07).`,
      fr: `Chevauchement clinique justifié : plusieurs profils indépendants satisfont les critères documentés (${compNamesFr}), orientant vers ${headline.fr} (D07).`,
      en: `Justified mixed profile: multiple independent profiles meet documented criteria (${genuineMixed.map((q) => q.type).join(' + ')}), indicating ${headline.en} (D07).`,
    };
  } else if (qualifying.length >= 1) {
    primary = { kind: 'SPECIFIC', type: qualifying[0].type };
    headline = qualifying[0].displayName;
    summary = {
      ar: `يشير التحليل ${isProvisional ? 'الأولي ' : ''}إلى توافق مع ${qualifying[0].displayName.ar} (${qualifying[0].type}) بناءً على ${qualifying[0].supporting.length} علامات سريرية عبر ${qualifying[0].counts.domainsSpanned} مجالات.${qualifying[0].type === 'D06' ? ' ملاحظة تصنيفية: يمثل D06 نمطاً مستقلاً في منظومة ASHA/Duffy رغم عدم إدراجه كعمود منفصل في جدول الملحق ص 106.' : ''}`,
      fr: `L’analyse ${isProvisional ? 'provisoire ' : ''}oriente vers ${qualifying[0].displayName.fr} (${qualifying[0].type}) sur la base de ${qualifying[0].supporting.length} signe(s) observé(s) sur ${qualifying[0].counts.domainsSpanned} catégorie(s).${qualifying[0].type === 'D06' ? ' Note taxinomique : D06 constitue un profil distinct dans l’architecture ASHA/Duffy bien qu’absent comme colonne dédiée du tableau p. 106.' : ''}`,
      en: `${isProvisional ? 'Provisional analysis' : 'Analysis'} suggests ${qualifying[0].displayName.en} (${qualifying[0].type}) based on ${qualifying[0].supporting.length} observed sign(s) across ${qualifying[0].counts.domainsSpanned} categories.`,
    };
  } else {
    const observedTotal = findings.filter((f) => f.status === 'OBSERVED').length;
    summary = {
      ar: `الأدلة الموثقة حالياً (${observedTotal} علامة مُلاحَظة) غير كافية لاستيفاء معايير أي نمط (يتطلب ≥2 علامات متوافقة في ≥2 مجالات). العلامات غير المقيَّمة لا تُحتسب غائبة.`,
      fr: `Les preuves actuelles (${observedTotal} signe(s) observé(s)) sont insuffisantes pour caractériser un profil (requiert ≥2 signes compatibles dans ≥2 catégories). Les signes non évalués ne sont jamais comptés comme absents.`,
      en: `Current evidence (${observedTotal} observed sign(s)) is insufficient to characterize a profile (requires ≥2 compatible signs across ≥2 categories). Unassessed signs are never treated as absent.`,
    };
  }

  const primaryCandidate = qualifying[0] ?? candidates[0];
  const primarySet = new Set(
    primary.kind === 'SPECIFIC'
      ? [primary.type]
      : primary.kind === 'MIXED'
        ? primary.types
        : [],
  );
  const alternativeCandidates = candidates.filter(
    (c) => !primarySet.has(c.type) && (c.counts.corePresent + c.counts.supportingPresent > 0),
  );
  const secondPossibleCandidate =
    primary.kind === 'UNDETERMINED' ? null : (alternativeCandidates[0] ?? null);

  // Deduplicate missingInformation across qualifying/top candidates
  const missingSeen = new Set<string>();
  const missingInformation: MissingItem[] = [];
  if (primaryCandidate) {
    for (const m of primaryCandidate.missing) {
      if (!missingSeen.has(m.signCode)) {
        missingSeen.add(m.signCode);
        missingInformation.push(m);
      }
    }
  } else {
    for (const s of signs.slice(0, 12)) {
      const f = findingMap.get(s.signId);
      if (!f || f.status === 'NOT_EVALUATED' || f.status === 'UNKNOWN') {
        missingInformation.push({
          signCode: s.signId,
          domainCode: s.categorie,
          reason: 'not-assessed',
          labels: {
            ar: s.nomAr?.trim() ? s.nomAr : s.nomFr,
            fr: s.nomFr,
            en: s.nomFr,
          },
        });
      }
    }
  }

  // Merge supporting signs across all qualifying types for MIXED
  const primarySupporting =
    primary.kind === 'MIXED'
      ? Array.from(
          new Map(
            genuineMixed.flatMap((q) => q.supporting).map((e) => [`${e.signCode}:${e.rationale}`, e]),
          ).values(),
        )
      : (primaryCandidate?.supporting ?? []);

  return {
    algorithmVersion: CLASSIFICATION_ALGORITHM_VERSION,
    isProvisional,
    validationStatus,
    validationBlocked: false,
    pendingValidationCount,
    primary,
    headline,
    candidates,
    secondPossibleCandidate,
    alternativeCandidates,
    primarySupporting,
    primaryContra: primaryCandidate?.contra ?? [],
    missingInformation,
    conflictingFindings: primaryCandidate?.contra ?? [],
    summary,
    severity: { recorded: severity, source: 'assessment-protocol' },
    acousticObservations,
    disclaimer,
    requiresClinicalReview: true,
  };
}
