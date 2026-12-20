/**
 * NABRA unified dysarthria profiling engine (nabra-classification-2.0.0).
 *
 * Pure, deterministic decision-support over the unified 65-sign (`SigneClinique`)
 * and 7-type (`TypeDysarthrie` D01–D07) database reference model:
 *
 *  1. Pending validation gating: ONLY `CorrespondanceSigneType` and
 *     `RegleProfilage` rows with `statutValidation === 'VALIDATED'` may
 *     influence proposals. While mappings/rules are `PENDING_VALIDATION`,
 *     the engine returns `UNDETERMINED` with `validationBlocked: true` —
 *     never fabricating or activating unvalidated clinical rules.
 *  2. NOT_EVALUATED ≠ ABSENT: Only `OBSERVED` and `ABSENT_AFTER_ASSESSMENT`
 *     count as assessed. `NOT_EVALUATED` and `UNKNOWN` are surfaced in
 *     `missingInformation` and never treated as `ABSENT_AFTER_ASSESSMENT`.
 *  3. Contradictions & missing information: Explicitly preserved per candidate.
 *  4. D07 derived-only: `deriveDeCombinaisons === true` types (D07 Mixte)
 *     never qualify from a standalone rule; they are derived only when 2+
 *     distinct validated non-derived types qualify.
 *  5. `UNDETERMINED` is a profiling outcome, never an 8th clinical type.
 */

export const CLASSIFICATION_ALGORITHM_VERSION = 'nabra-classification-2.0.0';

export type FindingStatus =
  | 'OBSERVED'
  | 'ABSENT_AFTER_ASSESSMENT'
  | 'NOT_EVALUATED'
  | 'UNKNOWN';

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
}

export interface ClassificationSuggestion {
  algorithmVersion: string;
  validationBlocked: boolean;
  pendingValidationCount: number;
  primary:
    | { kind: 'SPECIFIC'; type: string }
    | { kind: 'MIXED'; types: string[] }
    | { kind: 'UNDETERMINED' };
  headline: Trilingual;
  candidates: CandidateResult[];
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

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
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
  const pendingValidationCount =
    correspondences.length -
    validatedCorrespondences.length +
    (rules.length - validatedRules.length);

  const disclaimer: Trilingual = {
    ar: 'هذا الاقتراح لأغراض دعم القرار السريري فقط ولا يُعدّ تشخيصاً طبياً. القرار النهائي للأخصائي.',
    fr: 'Cette proposition est uniquement une aide à la décision clinique et ne constitue pas un diagnostic. La décision finale appartient à l’orthophoniste.',
    en: 'This suggestion is for clinical decision support only and is not a diagnosis. The final decision belongs to the clinician.',
  };

  // Strict clinical gating: if no rules AND no correspondences are VALIDATED,
  // never use pending mappings to propose a dysarthria type.
  if (validatedRules.length === 0 && validatedCorrespondences.length === 0) {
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

    const observedCount = findings.filter((f) => f.status === 'OBSERVED').length;
    const absentCount = findings.filter(
      (f) => f.status === 'ABSENT_AFTER_ASSESSMENT',
    ).length;

    return {
      algorithmVersion: CLASSIFICATION_ALGORITHM_VERSION,
      validationBlocked: true,
      pendingValidationCount,
      primary: { kind: 'UNDETERMINED' },
      headline: {
        ar: 'غير محدد — قواعد التصنيف بانتظار التحقق السريري',
        fr: 'Indéterminé — correspondances en attente de validation clinique',
        en: 'Undetermined — clinical mappings pending validation',
      },
      candidates: [],
      primarySupporting: [],
      primaryContra: [],
      missingInformation: notEvaluatedMissing,
      conflictingFindings: [],
      summary: {
        ar: `تم توثيق ${observedCount} علامة مُلاحَظة و${absentCount} علامة غائبة بعد الفحص (دون احتساب «لم تُقيَّم» كغائبة). تبقى جميع قواعد الربط السريري (${pendingValidationCount}) في حالة انتظار التحقق ولا تؤثر في التصنيف.`,
        fr: `${observedCount} signe(s) observé(s) et ${absentCount} signe(s) absent(s) après évaluation documentés (« non évalué » n’est jamais traité comme absent). ${pendingValidationCount} règle(s)/correspondance(s) restent en attente de validation clinique et n’influencent pas le profilage.`,
        en: `${observedCount} observed and ${absentCount} absent-after-assessment sign(s) recorded (NOT_EVALUATED is never treated as ABSENT). ${pendingValidationCount} clinical mapping(s)/rule(s) remain PENDING_VALIDATION and do not influence classification.`,
      },
      severity: { recorded: severity, source: 'assessment-protocol' },
      acousticObservations,
      disclaimer,
      requiresClinicalReview: true,
    };
  }

  // Evaluate ONLY validated non-derived types (deriveDeCombinaisons === false).
  const validatedRuleByType = new Map(validatedRules.map((r) => [r.typeId, r]));
  const candidates: CandidateResult[] = [];

  for (const t of types) {
    if (t.deriveDeCombinaisons) continue; // D07 Mixte is derived-only, never matched directly
    const rule = validatedRuleByType.get(t.typeId);
    const typeCorrs = validatedCorrespondences.filter((c) => c.typeId === t.typeId);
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
        supporting.push({
          signCode: sid,
          domainCode,
          status,
          rationale:
            typeCorrs.find((c) => c.signId === sid)?.justification ??
            `${sid} observed for ${t.typeId}`,
          reference: rule?.referenceKey ?? 'asha-duffy-2020',
        });
      } else if (status === 'ABSENT_AFTER_ASSESSMENT') {
        assessed += 1;
      } else {
        // NOT_EVALUATED or UNKNOWN — never treated as ABSENT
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
          rationale: `${cid} contradicts ${t.typeId}`,
          reference: rule?.referenceKey ?? 'asha-duffy-2020',
        });
      }
    }

    const totalCriteria = supportingIds.length;
    const allRequiredMet = requiredIds.every(
      (rid) => findingMap.get(rid)?.status === 'OBSERVED',
    );
    const qualifies =
      allRequiredMet &&
      corePresent + supportingPresent >= 2 &&
      domainsObserved.size >= 2 &&
      contra.length <= 1 &&
      totalCriteria > 0 &&
      assessed >= Math.ceil(0.4 * totalCriteria);

    const compatibility: CandidateResult['compatibility'] = qualifies
      ? contra.length === 0 && corePresent + supportingPresent >= 3
        ? 'STRONG'
        : 'MODERATE'
      : corePresent + supportingPresent > 0
        ? 'WEAK'
        : 'INSUFFICIENT';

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
    });
  }

  const qualifying = candidates.filter((c) => c.qualifies);
  let primary: ClassificationSuggestion['primary'] = { kind: 'UNDETERMINED' };
  let headline: Trilingual = {
    ar: 'غير محدد — أدلة غير كافية',
    fr: 'Indéterminé — preuves insuffisantes',
    en: 'Undetermined — insufficient evidence',
  };

  if (qualifying.length === 1) {
    primary = { kind: 'SPECIFIC', type: qualifying[0].type };
    headline = qualifying[0].displayName;
  } else if (qualifying.length >= 2) {
    const mixedDef = types.find((t) => t.deriveDeCombinaisons);
    primary = { kind: 'MIXED', types: qualifying.map((q) => q.type) };
    headline = mixedDef
      ? { ar: mixedDef.nomAr, fr: mixedDef.nomFr, en: mixedDef.nomFr }
      : { ar: 'مختلط', fr: 'Mixte', en: 'Mixed' };
  }

  const primaryCandidate = qualifying[0] ?? candidates[0];

  return {
    algorithmVersion: CLASSIFICATION_ALGORITHM_VERSION,
    validationBlocked: false,
    pendingValidationCount,
    primary,
    headline,
    candidates,
    primarySupporting: primaryCandidate?.supporting ?? [],
    primaryContra: primaryCandidate?.contra ?? [],
    missingInformation: primaryCandidate?.missing ?? [],
    conflictingFindings: primaryCandidate?.contra ?? [],
    summary: headline,
    severity: { recorded: severity, source: 'assessment-protocol' },
    acousticObservations,
    disclaimer,
    requiresClinicalReview: true,
  };
}
