/**
 * NABRA dysarthria classification engine (nabra-classification-1.0.0).
 *
 * A TRANSPARENT, DETERMINISTIC, RULES-BASED decision-support engine — no AI,
 * no machine learning, no probabilities, no diagnostic certainty. Every
 * output is traceable to the exact observed findings that produced it.
 *
 * DECISION PROCEDURE (see docs/voice-dsp-classification-plan.md §3a):
 *  1. For each subtype profile count: core criteria OBSERVED (corePresent),
 *     supporting criteria OBSERVED, criteria actually assessed
 *     (OBSERVED or ABSENT_AFTER_ASSESSMENT — NOT_EVALUATED/UNKNOWN are
 *     neither support nor absence: missing ≠ absent), and observed findings
 *     that argue AGAINST the profile (contras).
 *  2. A profile QUALIFIES as the single most-compatible type only when ALL:
 *       - corePresent.length >= CONSTANTS.MIN_CORE_PRESENT
 *       - distinct domains among observed criteria >= CONSTANTS.MIN_DOMAINS_SPANNED
 *       - contra observed count <= CONSTANTS.MAX_CONTRA
 *       - assessed criteria >= ceil(CONSTANTS.MIN_ASSESSED_RATIO * total criteria)
 *  3. Exactly ONE qualifying profile  -> SPECIFIC primary type.
 *     2+ qualifying profiles (distinct etiology groups by construction)
 *       -> MIXED, naming the component types (rule 3 of the plan).
 *     None qualifying                   -> UNDETERMINED with concrete
 *       additional-assessment guidance.
 *  4. Ranked alternatives beneath the primary (compatibility is ORDINAL:
 *     STRONG / MODERATE / WEAK / INSUFFICIENT — never numeric).
 *  5. The engine NEVER overwrites a clinician decision; its output is a
 *     suggestion only. A qualified clinician validates or overrides it.
 */
import { SIGN_CATALOGUE, signByCode, type AssessmentDomainCode } from './sign-catalogue.js';
import {
  REFERENCES,
  SUBTYPE_PROFILES,
  type SubtypeProfile,
} from './subtypes.js';

export const CLASSIFICATION_ALGORITHM_VERSION = 'nabra-classification-1.0.0';

/**
 * Transparent, documented decision constants. Changing any of these changes
 * engine behavior and REQUIRES a version bump + clinical review.
 * Rationale:
 *  - MIN_CORE_PRESENT = 2: one characteristic sign must never classify by
 *    itself; two independent core findings are the minimum for a cluster.
 *  - MIN_DOMAINS_SPANNED = 2: evidence must span at least two of the five
 *    speech subsystems (perceptual clusters are cross-domain).
 *  - MAX_CONTRA = 1: more than one finding arguing against the type makes
 *    the profile internally contradictory.
 *  - MIN_ASSESSED_RATIO = 0.4: at least ~40% of a profile's criteria must
 *    have been actually assessed (OBSERVED or ABSENT) — thin assessments
 *    stay UNDETERMINED.
 */
export const CONSTANTS = {
  MIN_CORE_PRESENT: 2,
  MIN_DOMAINS_SPANNED: 2,
  MAX_CONTRA: 1,
  MIN_ASSESSED_RATIO: 0.4,
  MIN_PROFILE_TOTAL: 4,
} as const;

/** Verbatim ClinicalSign status values (backend SignStatus enum). */
export type FindingStatus = 'OBSERVED' | 'ABSENT_AFTER_ASSESSMENT' | 'NOT_EVALUATED' | 'UNKNOWN';

export type FindingSource = 'CLINICAL_EXAM' | 'AUDITORY_PERCEPTUAL' | 'ACOUSTIC';

export interface EngineFinding {
  code: string;
  domainCode: AssessmentDomainCode;
  status: FindingStatus;
  severity?: string | null;
  source?: FindingSource;
  notes?: string | null;
}

export interface EvidenceItem {
  signCode: string;
  domainCode: AssessmentDomainCode;
  status: FindingStatus;
  rationale: string;
  reference: keyof typeof REFERENCES;
}

export interface MissingItem {
  signCode: string;
  domainCode: AssessmentDomainCode;
  reason: 'not-assessed' | 'next-assessment';
  labels: { ar: string; fr: string; en: string };
}

export interface CandidateResult {
  type: string;
  displayName: { ar: string; fr: string; en: string };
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

export interface SeverityInfo {
  recorded: string | null;
  source: 'assessment-protocol';
}

export interface ClassificationSuggestion {
  algorithmVersion: string;
  primary:
    | { kind: 'SPECIFIC'; type: string }
    | { kind: 'MIXED'; types: string[] }
    | { kind: 'UNDETERMINED' };
  /** The headline classification for display (empty/undetermined label when UNDETERMINED). */
  headline: { ar: string; fr: string; en: string };
  candidates: CandidateResult[];
  primarySupporting: EvidenceItem[];
  primaryContra: EvidenceItem[];
  missingInformation: MissingItem[];
  conflictingFindings: EvidenceItem[];
  summary: { ar: string; fr: string; en: string };
  severity: SeverityInfo;
  /** Acoustic observations are PASSED THROUGH as context data; the engine
   *  never applies invented thresholds to DSP numbers. */
  acousticObservations: { code: string; label: string; value: number; unit: string }[];
  disclaimer: { ar: string; fr: string; en: string };
  requiresClinicalReview: true;
}

export const DISCLAIMER = {
  ar: 'أداة دعم قرار سريري وليست تشخيصاً. النوع المقترح هو الأكثر توافقاً مع العلامات الموثقة وفق قواعد سريرية شفافة؛ يبقى تحديد النوع النهائي قرار اختصاصي أمراض النطق واللغة.',
  fr: 'Outil d’aide à la décision clinique — pas un diagnostic. Le type proposé est le plus compatible avec les signes documentés selon des règles cliniques transparentes ; la classification finale reste la décision de l’orthophoniste.',
  en: 'A clinical decision-support tool — not a diagnosis. The proposed type is the one most compatible with the documented findings under transparent clinical rules; the final classification remains the speech-language pathologist’s decision.',
} as const;

function assessedOf(profile: SubtypeProfile, findings: Map<string, EngineFinding>): number {
  return profile.criteria.filter((c) => {
    const f = findings.get(c.signCode);
    return f && (f.status === 'OBSERVED' || f.status === 'ABSENT_AFTER_ASSESSMENT');
  }).length;
}

function evidenceFor(profile: SubtypeProfile, findings: Map<string, EngineFinding>, role: 'core' | 'supporting'): EvidenceItem[] {
  const items: EvidenceItem[] = [];
  for (const c of profile.criteria) {
    if (c.role !== role) continue;
    const f = findings.get(c.signCode);
    if (f && f.status === 'OBSERVED') {
      items.push({ signCode: c.signCode, domainCode: c.domainCode, status: f.status, rationale: c.rationale, reference: c.reference });
    }
  }
  return items;
}

function contraFor(profile: SubtypeProfile, findings: Map<string, EngineFinding>): EvidenceItem[] {
  const items: EvidenceItem[] = [];
  for (const c of profile.contra) {
    const f = findings.get(c.signCode);
    if (f && f.status === 'OBSERVED') {
      items.push({ signCode: c.signCode, domainCode: c.domainCode, status: f.status, rationale: c.rationale, reference: c.reference });
    }
  }
  return items;
}

function missingFor(profile: SubtypeProfile, findings: Map<string, EngineFinding>): MissingItem[] {
  const items: MissingItem[] = [];
  for (const c of profile.criteria) {
    const f = findings.get(c.signCode);
    if (!f || f.status === 'NOT_EVALUATED' || f.status === 'UNKNOWN') {
      const def = signByCode(c.signCode);
      items.push({
        signCode: c.signCode,
        domainCode: c.domainCode,
        reason: 'next-assessment',
        labels: def?.labels ?? { ar: c.signCode, fr: c.signCode, en: c.signCode },
      });
    }
  }
  return items;
}

function buildCandidate(
  profile: SubtypeProfile,
  findings: Map<string, EngineFinding>,
): CandidateResult {
  const corePresent = evidenceFor(profile, findings, 'core');
  const supportingPresent = evidenceFor(profile, findings, 'supporting');
  const contra = contraFor(profile, findings);
  const assessed = assessedOf(profile, findings);
  const total = profile.criteria.length;
  const domains = new Set<AssessmentDomainCode>([...corePresent, ...supportingPresent].map((e) => e.domainCode));
  const minAssessed = Math.ceil(CONSTANTS.MIN_ASSESSED_RATIO * total);
  const qualifies =
    corePresent.length >= CONSTANTS.MIN_CORE_PRESENT &&
    domains.size >= CONSTANTS.MIN_DOMAINS_SPANNED &&
    contra.length <= CONSTANTS.MAX_CONTRA &&
    assessed >= minAssessed &&
    total >= CONSTANTS.MIN_PROFILE_TOTAL;
  const compatibility: CandidateResult['compatibility'] = qualifies
    ? contra.length === 0 && corePresent.length >= 3
      ? 'STRONG'
      : 'MODERATE'
    : corePresent.length >= 1 && contra.length <= CONSTANTS.MAX_CONTRA
      ? 'WEAK'
      : 'INSUFFICIENT';
  return {
    type: profile.code,
    displayName: profile.displayName,
    etiologyGroup: profile.etiologyGroup,
    compatibility,
    qualifies,
    counts: {
      corePresent: corePresent.length,
      supportingPresent: supportingPresent.length,
      contraObserved: contra.length,
      assessed,
      totalCriteria: total,
      domainsSpanned: domains.size,
    },
    supporting: corePresent,
    contra,
    missing: missingFor(profile, findings),
  };
}

function candidateSort(a: CandidateResult, b: CandidateResult): number {
  // Deterministic ordering: qualifying first, then core-present count, then
  // supporting count, then fewer contras, then more assessed, then code.
  if (a.qualifies !== b.qualifies) return a.qualifies ? -1 : 1;
  if (b.counts.corePresent !== a.counts.corePresent) return b.counts.corePresent - a.counts.corePresent;
  if (b.counts.supportingPresent !== a.counts.supportingPresent) return b.counts.supportingPresent - a.counts.supportingPresent;
  if (a.counts.contraObserved !== b.counts.contraObserved) return a.counts.contraObserved - b.counts.contraObserved;
  if (b.counts.assessed !== a.counts.assessed) return b.counts.assessed - a.counts.assessed;
  return a.type.localeCompare(b.type);
}

/**
 * Runs the classification over the collected findings. Pure — same inputs
 * always produce the same suggestion.
 */
export function classifyDysarthria(
  findings: EngineFinding[],
  options: {
    severity?: string | null;
    acousticObservations?: { code: string; label: string; value: number; unit: string }[];
  } = {},
): ClassificationSuggestion {
  // Unknown codes are ignored (they cannot match catalogue rules); the
  // catalogue is the single vocabulary for both UI and rules.
  const known = new Set(SIGN_CATALOGUE.map((s) => s.code));
  const map = new Map<string, EngineFinding>();
  for (const f of findings) {
    if (known.has(f.code) && !map.has(f.code)) map.set(f.code, f);
  }

  const candidates = SUBTYPE_PROFILES.map((p) => buildCandidate(p, map)).sort(candidateSort);
  const qualifying = candidates.filter((c) => c.qualifies);
  const severity: SeverityInfo = { recorded: options.severity ?? null, source: 'assessment-protocol' };
  const acousticObservations = options.acousticObservations ?? [];

  let primary: ClassificationSuggestion['primary'];
  let headline: ClassificationSuggestion['headline'];
  let summary: ClassificationSuggestion['summary'];

  if (qualifying.length === 1) {
    const w = qualifying[0];
    primary = { kind: 'SPECIFIC', type: w.type };
    headline = w.displayName;
    summary = {
      ar: `تُشير العلامات الملاحَظة إلى توافق قوي مع نمط ${w.displayName.ar}: لوحِد ${w.counts.corePresent} من العلامات المميزة الأساسية موزعة على ${w.counts.domainsSpanned} من مجالات التقييم، مع ${w.counts.contraObserved} ملاحظة معارضة، وتم تقييم ${w.counts.assessed} من أصل ${w.counts.totalCriteria} معياراً لهذا النمط. الترتيب: دعم القرار فقط، والتحديد النهائي قرار المختص.`,
      fr: `Les signes observés correspondent au profil ${w.displayName.fr} : ${w.counts.corePresent} signes caractéristiques observés sur ${w.counts.domainsSpanned} domaines d’évaluation, ${w.counts.contraObserved} observation(s) contraire(s), ${w.counts.assessed} critères évalués sur ${w.counts.totalCriteria}. Ceci est une aide à la décision — la classification finale appartient à l’orthophoniste.`,
      en: `Observed findings match the ${w.displayName.en} profile: ${w.counts.corePresent} characteristic signs observed across ${w.counts.domainsSpanned} assessment domains, ${w.counts.contraObserved} contradicting observation(s), ${w.counts.assessed} of ${w.counts.totalCriteria} criteria assessed. This is decision support only — the final classification is the clinician’s.`,
    };
  } else if (qualifying.length >= 2) {
    // Mixed: 2+ distinct etiology groups each independently qualify.
    const types = qualifying.map((c) => c.type);
    primary = { kind: 'MIXED', types };
    headline = { ar: 'مختلط', fr: 'Mixte', en: 'Mixed' };
    const components = qualifying.map((c) => c.displayName).map((d) => `${d.en} (${d.ar})`).join(' + ');
    summary = {
      ar: `تستوفي أكثر من نمط واحد (أ ${qualifying.length} أنماط) معايير التصنيف المستقلة في الوقت نفسه: ${components}. وفق قواعد التحليل، يشير ذلك إلى نمط مختلط يجمع هذه الأنماط. الترتيب: دعم قرار فقط، والتحديد النهائي قرار المختص.`,
      fr: `Plusieurs profils (${qualifying.length}) satisfont simultanément les critères indépendants de classification : ${components}. Selon les règles d’analyse, cela indique un profil mixte combinant ces types. Aide à la décision — la classification finale appartient à l’orthophoniste.`,
      en: `More than one profile (${qualifying.length}) independently satisfies the classification criteria simultaneously: ${components}. Per the analysis rules this indicates a mixed pattern combining these types. Decision support only — the final classification is the clinician’s.`,
    };
  } else {
    primary = { kind: 'UNDETERMINED' };
    headline = { ar: 'غير محدد', fr: 'Indéterminé', en: 'Undetermined' };
    const leader = candidates[0];
    const leaderInfo = leader
      ? ` (أقرب نمط: ${leader.displayName.ar} — ${leader.counts.corePresent} علامة أساسية من أصل ${CONSTANTS.MIN_CORE_PRESENT} مطلوبة على الأقل، تقييم ${leader.counts.assessed}/${leader.counts.totalCriteria})`
      : '';
    summary = {
      ar: `المعطيات الموثقة غير كافية أو متعارضة لتحديد نمط واحد بناءً على القواعد المعتمدة${leaderInfo}. راجع قائمة "المعلومات الناقصة" لاستكمال التقييم قبل إعادة التحليل. يبقى القرار النهائي للمختص.`,
      fr: `Les informations documentées sont insuffisantes ou contradictoires pour identifier un seul type selon les règles établies${leaderInfo}. Consultez la liste « informations manquantes » pour compléter l’évaluation avant une nouvelle analyse. La décision finale appartient à l’orthophoniste.`,
      en: `The documented findings are insufficient or contradictory to identify a single type under the established rules${leaderInfo}. See the "missing information" list to complete the assessment before re-running the analysis. The final decision remains the clinician’s.`,
    };
  }

  // Primary evidence: for SPECIFIC/MIXED the evidence of the qualifying
  // candidate(s); for UNDETERMINED the closest candidate's supporting list.
  const primarySupporting =
    qualifying.length > 0
      ? qualifying.flatMap((c) => c.supporting)
      : candidates[0]?.supporting ?? [];
  const primaryContra =
    qualifying.length > 0 ? qualifying.flatMap((c) => c.contra) : candidates[0]?.contra ?? [];
  const missingInformation =
    qualifying.length > 0
      ? qualifying.flatMap((c) => c.missing)
      : candidates
          .filter((c) => c.compatibility === 'WEAK' || c.compatibility === 'MODERATE')
          .slice(0, 2)
          .flatMap((c) => c.missing);
  const conflictingFindings = candidates.flatMap((c) => c.contra);

  return {
    algorithmVersion: CLASSIFICATION_ALGORITHM_VERSION,
    primary,
    headline,
    candidates,
    primarySupporting,
    primaryContra,
    missingInformation,
    conflictingFindings,
    summary,
    severity,
    acousticObservations,
    disclaimer: DISCLAIMER,
    requiresClinicalReview: true,
  };
}
