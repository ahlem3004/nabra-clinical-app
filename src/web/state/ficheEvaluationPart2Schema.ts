/**
 * Structured clinical evaluation definitions for the EXISTING NABRA modules
 * corresponding to pages 10–18 of the original "Fiche d’évaluation orthophonique":
 *   - Pages 10–11: articulation    (Consonants, Vowels, Error types, 29 exact stimuli)
 *   - Pages 12–14: articulation    (Nonword repetition structure — source PDF pending)
 *   - Page 15:     prosody         (8 prosody criteria + DDK AMR 4 + SMR 3)
 *   - Page 16:     prosody         (Automatic speech series — 3 exercises × 6 criteria)
 *   - Page 17:     intelligibility (Spontaneous speech — 4 image placeholders, WPM, latency, 7 indicators)
 *   - Page 18:     intelligibility (8 intelligibility questions + observations)
 *
 * Persistence: uses the EXISTING backend QuestionnaireResponse endpoint
 * (PUT /api/assessments/:assessmentId/questionnaire/responses). Every questionId
 * is strictly <= 64 chars, deterministic, and collision-free. Zero database
 * migration required; existing patient and assessment records remain untouched.
 */

import type { FicheOption } from './ficheEvaluationSchema';

// ---------------------------------------------------------------------------
// Shared response option sets
// ---------------------------------------------------------------------------

export const PRESENCE_TRI_OPTIONS: readonly FicheOption[] = [
  { code: 'present', label: 'موجود' },
  { code: 'absent', label: 'غائب' },
  { code: 'not_evaluated', label: 'غير مقيَّم' },
];

export const PRESENCE_BINARY_OPTIONS: readonly FicheOption[] = [
  { code: 'present', label: 'موجود' },
  { code: 'absent', label: 'غائب' },
];

export const YES_NO_NOT_EVAL_OPTIONS: readonly FicheOption[] = [
  { code: 'yes', label: 'نعم' },
  { code: 'no', label: 'لا' },
  { code: 'not_evaluated', label: 'غير مقيَّم' },
];

export const YES_NO_OPTIONS: readonly FicheOption[] = [
  { code: 'yes', label: 'نعم' },
  { code: 'no', label: 'لا' },
];

export const STABILITY_OPTIONS: readonly FicheOption[] = [
  { code: 'stable', label: 'ثابت' },
  { code: 'variable', label: 'متغير' },
];

// ---------------------------------------------------------------------------
// Pages 10–11 — Articulation
// ---------------------------------------------------------------------------

export interface ArticulationItem {
  questionId: string;
  label: string;
}

export const CONSONANT_GROUPS: readonly ArticulationItem[] = [
  { questionId: 'fiche:art:c:0', label: 'س / ث / ص' },
  { questionId: 'fiche:art:c:1', label: 'م / ن' },
  { questionId: 'fiche:art:c:2', label: 'ذ / ز' },
  { questionId: 'fiche:art:c:3', label: 'خ / غ' },
  { questionId: 'fiche:art:c:4', label: 'ق / ك' },
  { questionId: 'fiche:art:c:5', label: 'ش / س' },
  { questionId: 'fiche:art:c:6', label: 'د / ت' },
  { questionId: 'fiche:art:c:7', label: 'ر / ل' },
  { questionId: 'fiche:art:c:8', label: 'ز / ظ' },
  { questionId: 'fiche:art:c:9', label: 'ه / و' },
];

export const VOWEL_ITEMS: readonly ArticulationItem[] = [
  { questionId: 'fiche:art:v:0', label: '/a/' },
  { questionId: 'fiche:art:v:1', label: '/i/' },
  { questionId: 'fiche:art:v:2', label: '/u/' },
];

export const ARTICULATION_TEXT_IDS = {
  consonnesAtteintes: 'fiche:art:c:affected',
  voyellesAtteintes: 'fiche:art:v:affected',
  omissionsAffected: 'fiche:art:err:omissions',
  substitutionsAffected: 'fiche:art:err:substitutions',
  distortionsAffected: 'fiche:art:err:distortions',
} as const;

export const SYLLABLE_ERROR_TYPE_OPTIONS: readonly FicheOption[] = [
  { code: 'omission', label: 'حذف' },
  { code: 'substitution', label: 'إبدال' },
  { code: 'distortion', label: 'تشويه' },
  { code: 'addition', label: 'إضافة' },
];

/**
 * Exact stimulus list from pages 10–11. DO NOT correct, translate, normalize,
 * remove, or deduplicate (note: `/ré/` intentionally appears twice at index 4
 * and index 13, each with its own independent questionId).
 */
export const SYLLABLE_STIMULI_RAW: readonly string[] = [
  '/ba/',
  '/bab/',
  '/du/',
  '/br/',
  '/ré/',
  '/wa/',
  '/bor/',
  '/ob/',
  '/koy/',
  '/Eli/',
  '/klo/',
  '/etc/',
  '/lé/',
  '/ré/',
  '/ray/',
  '/par/',
  '/pil/',
  '/moi/',
  '/fou/',
  '/raj/',
  '/hou/',
  '/kroo/',
  '/Erou/',
  '/bol/',
  '/Star/',
  '/grou/',
  '/Han/',
  '/Ské/',
  '/Skay/',
];

export const SYLLABLE_STIMULI: readonly ArticulationItem[] = SYLLABLE_STIMULI_RAW.map(
  (stimulus, idx) => ({
    questionId: `fiche:art:syl:${idx}`,
    label: stimulus,
  }),
);

export interface StimulusEvaluationValue {
  status?: 'present' | 'absent' | 'not_evaluated';
  errorType?: 'omission' | 'substitution' | 'distortion' | 'addition';
  stability?: 'stable' | 'variable';
}

export function parseStimulusEvaluation(raw: string | undefined): StimulusEvaluationValue {
  if (!raw || raw.trim() === '') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const obj = parsed as Record<string, unknown>;
    const out: StimulusEvaluationValue = {};
    if (obj.status === 'present' || obj.status === 'absent' || obj.status === 'not_evaluated') {
      out.status = obj.status;
    }
    if (
      obj.errorType === 'omission' ||
      obj.errorType === 'substitution' ||
      obj.errorType === 'distortion' ||
      obj.errorType === 'addition'
    ) {
      out.errorType = obj.errorType;
    }
    if (obj.stability === 'stable' || obj.stability === 'variable') {
      out.stability = obj.stability;
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeStimulusEvaluation(value: StimulusEvaluationValue): string {
  const clean: Record<string, string> = {};
  if (value.status) clean.status = value.status;
  if (value.errorType) clean.errorType = value.errorType;
  if (value.stability) clean.stability = value.stability;
  return Object.keys(clean).length === 0 ? '' : JSON.stringify(clean);
}

// ---------------------------------------------------------------------------
// Pages 12–14 — Repetition of nonwords (source PDF required — NO invented items)
// ---------------------------------------------------------------------------

export const NONWORD_ERROR_TYPE_OPTIONS: readonly FicheOption[] = [
  { code: 'distortion', label: 'Distorsion' },
  { code: 'substitution', label: 'Substitution' },
  { code: 'omission', label: 'Omission' },
  { code: 'simplification', label: 'Simplification' },
  { code: 'complexification_addition', label: 'Complexification / Addition' },
  { code: 'other', label: 'Autre' },
];

export const NONWORD_ERROR_POSITION_OPTIONS: readonly FicheOption[] = [
  { code: 'initial', label: 'Initiale' },
  { code: 'medial', label: 'Médiane' },
  { code: 'final', label: 'Finale' },
];

export interface NonwordResponseValue {
  patientResponse?: string;
  correct?: 'yes' | 'no';
  errorType?:
    | 'distortion'
    | 'substitution'
    | 'omission'
    | 'simplification'
    | 'complexification_addition'
    | 'other';
  errorPosition?: 'initial' | 'medial' | 'final';
  stability?: 'stable' | 'variable';
}

export interface NonwordGroupDef {
  id: '2syl' | '3syl' | '4syl';
  syllableCount: 2 | 3 | 4;
  title: string;
  sourcePending: boolean;
  /** Intentionally empty until the original PDF pages 12–14 are supplied. */
  stimuli: readonly ArticulationItem[];
}

export const NONWORD_GROUPS: readonly NonwordGroupDef[] = [
  {
    id: '2syl',
    syllableCount: 2,
    title: 'لا كلمات من مقطعين (2 syllabes)',
    sourcePending: true,
    stimuli: [],
  },
  {
    id: '3syl',
    syllableCount: 3,
    title: 'لا كلمات من 3 مقاطع (3 syllabes)',
    sourcePending: true,
    stimuli: [],
  },
  {
    id: '4syl',
    syllableCount: 4,
    title: 'لا كلمات من 4 مقاطع (4 syllabes)',
    sourcePending: true,
    stimuli: [],
  },
];

export function parseNonwordResponse(raw: string | undefined): NonwordResponseValue {
  if (!raw || raw.trim() === '') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const obj = parsed as Record<string, unknown>;
    const out: NonwordResponseValue = {};
    if (typeof obj.patientResponse === 'string') out.patientResponse = obj.patientResponse;
    if (obj.correct === 'yes' || obj.correct === 'no') out.correct = obj.correct;
    if (
      obj.errorType === 'distortion' ||
      obj.errorType === 'substitution' ||
      obj.errorType === 'omission' ||
      obj.errorType === 'simplification' ||
      obj.errorType === 'complexification_addition' ||
      obj.errorType === 'other'
    ) {
      out.errorType = obj.errorType;
    }
    if (
      obj.errorPosition === 'initial' ||
      obj.errorPosition === 'medial' ||
      obj.errorPosition === 'final'
    ) {
      out.errorPosition = obj.errorPosition;
    }
    if (obj.stability === 'stable' || obj.stability === 'variable') {
      out.stability = obj.stability;
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeNonwordResponse(value: NonwordResponseValue): string {
  const clean: Record<string, string> = {};
  if (value.patientResponse && value.patientResponse.length > 0) {
    clean.patientResponse = value.patientResponse;
  }
  if (value.correct) clean.correct = value.correct;
  // Error type/position only meaningful when answer is incorrect.
  if (value.correct !== 'yes') {
    if (value.errorType) clean.errorType = value.errorType;
    if (value.errorPosition) clean.errorPosition = value.errorPosition;
  }
  if (value.stability) clean.stability = value.stability;
  return Object.keys(clean).length === 0 ? '' : JSON.stringify(clean);
}

// ---------------------------------------------------------------------------
// Page 15 — Prosody and Diadochokinetic tasks (DDK)
// ---------------------------------------------------------------------------

export const PROSODY_CRITERIA: readonly ArticulationItem[] = [
  { questionId: 'fiche:pro:0', label: 'رتابة لحنية (Monotonie)' },
  { questionId: 'fiche:pro:1', label: 'تنوّع الطبقة الصوتية (Variation de la hauteur)' },
  { questionId: 'fiche:pro:2', label: 'تنوّع الشدة (Variation de l’intensité)' },
  { questionId: 'fiche:pro:3', label: 'النبر والتشديد (Accentuation)' },
  { questionId: 'fiche:pro:4', label: 'الإيقاع (Rythme)' },
  { questionId: 'fiche:pro:5', label: 'الوقفات (Pauses)' },
  { questionId: 'fiche:pro:6', label: 'سرعة التدفق الكلامي (Débit)' },
  { questionId: 'fiche:pro:7', label: 'التقطيع المقطعي (Segmentation syllabique)' },
];

export const DDK_AMR_SEQUENCES: readonly ArticulationItem[] = [
  { questionId: 'fiche:ddk:amr:0', label: '[pa pa pa]' },
  { questionId: 'fiche:ddk:amr:1', label: '[ta ta ta]' },
  { questionId: 'fiche:ddk:amr:2', label: '[ka ka ka]' },
  { questionId: 'fiche:ddk:amr:3', label: '[ra ra ra]' },
];

export const DDK_SMR_SEQUENCES: readonly ArticulationItem[] = [
  { questionId: 'fiche:ddk:smr:0', label: '[pa ta ka]' },
  { questionId: 'fiche:ddk:smr:1', label: '[Sti Sti Sti]' },
  { questionId: 'fiche:ddk:smr:2', label: '[Stiu Stra Stau]' },
];

// ---------------------------------------------------------------------------
// Page 16 — Automatic speech series
// ---------------------------------------------------------------------------

export interface AutomaticSpeechExerciseDef {
  id: 'count20' | 'days' | 'months';
  title: string;
}

export const AUTOMATIC_SPEECH_EXERCISES: readonly AutomaticSpeechExerciseDef[] = [
  { id: 'count20', title: 'العدّ إلى 20 دون توقف' },
  { id: 'days', title: 'سرد أيام الأسبوع' },
  { id: 'months', title: 'سرد أشهر السنة' },
];

export interface AutomaticSpeechCriterionDef {
  code: 'spontaneous_start' | 'needs_prompt' | 'stops' | 'rate' | 'articulation_errors' | 'prosody';
  label: string;
  kind: 'binary' | 'text';
  placeholder?: string;
}

export const AUTOMATIC_SPEECH_CRITERIA: readonly AutomaticSpeechCriterionDef[] = [
  { code: 'spontaneous_start', label: 'انطلاق تلقائي', kind: 'binary' },
  { code: 'needs_prompt', label: 'حاجة إلى تحفيز', kind: 'binary' },
  { code: 'stops', label: 'توقف أثناء السرد', kind: 'binary' },
  { code: 'rate', label: 'سرعة التدفق الكلامي', kind: 'text', placeholder: 'مثال: عادي، بطيء، متسارع...' },
  { code: 'articulation_errors', label: 'أخطاء نطقية', kind: 'text', placeholder: 'دوّن الأخطاء الملاحظة إن وجدت...' },
  { code: 'prosody', label: 'التنغيم والإيقاع', kind: 'text', placeholder: 'ملاحظات حول التنغيم والإيقاع...' },
];

export function autoSpeechQuestionId(
  exerciseId: AutomaticSpeechExerciseDef['id'],
  criterionCode: AutomaticSpeechCriterionDef['code'],
): string {
  return `fiche:auto:${exerciseId}:${criterionCode}`;
}

// ---------------------------------------------------------------------------
// Page 17 — Spontaneous speech
// ---------------------------------------------------------------------------

export const SPONTANEOUS_SPEECH_IDS = {
  wordsPerMinute: 'fiche:spont:wpm',
  latencyBetweenWords: 'fiche:spont:latency',
  notes: 'fiche:spont:notes',
} as const;

export interface SpontaneousPictureDef {
  slot: 1 | 2 | 3;
  src: string;
  altKey: string;
  promptKey: string;
  observationQuestionId: string;
}

export const SPONTANEOUS_PICTURES: readonly SpontaneousPictureDef[] = [
  {
    slot: 1,
    src: '/images/spontaneous-speech/spontaneous-speech-1-sleeping-bed.jpg',
    altKey: 'رسم توضيحي لشخص نائم في سرير مع وسادة وغطاء.',
    promptKey: 'صِف هذه الصورة (المشهد 1: شخص نائم في السرير) بأكبر قدر ممكن من التفاصيل.',
    observationQuestionId: 'fiche:spont:pic:1:obs',
  },
  {
    slot: 2,
    src: '/images/spontaneous-speech/spontaneous-speech-2-burning-house.jpg',
    altKey: 'رسم توضيحي لمنزل يحترق ويتصاعد منه الدخان مع شخصين يركضان بعيداً.',
    promptKey: 'صِف هذه الصورة (المشهد 2: منزل يحترق) بأكبر قدر ممكن من التفاصيل.',
    observationQuestionId: 'fiche:spont:pic:2:obs',
  },
  {
    slot: 3,
    src: '/images/spontaneous-speech/spontaneous-speech-3-kitchen-scene.jpg',
    altKey: 'مشهد مطبخ يظهر امرأة تفرد العجين ورجلاً يصفّي المعكرونة عند الحوض وقطة تأكل وأدوات مطبخ.',
    promptKey: 'صِف هذه الصورة (المشهد 3: مشهد المطبخ) بأكبر قدر ممكن من التفاصيل.',
    observationQuestionId: 'fiche:spont:pic:3:obs',
  },
];

export const SPONTANEOUS_INDICATORS: readonly ArticulationItem[] = [
  { questionId: 'fiche:spont:ind:0', label: 'مبادرات كلامية / شروعات (Initiations)' },
  { questionId: 'fiche:spont:ind:1', label: 'محاولات تقريبية (Approximations)' },
  { questionId: 'fiche:spont:ind:2', label: 'تلمّس حركي / تردد نطقي (Tâtonnements)' },
  { questionId: 'fiche:spont:ind:3', label: 'تصحيحات ذاتية (Autocorrections)' },
  { questionId: 'fiche:spont:ind:4', label: 'تشويهات صامتية (Distorsions consonantiques)' },
  { questionId: 'fiche:spont:ind:5', label: 'تعقيد / إضافة أصوات (Complexifications / Ajout de phonèmes)' },
  { questionId: 'fiche:spont:ind:6', label: 'تقطيع مقطعي للكلام (Syllabation)' },
];

/**
 * Validates optional non-negative numeric speech measurements (WPM, latency).
 * Empty string is valid (unanswered). Rejects negative or non-numeric input.
 */
export function validateNonNegativeDecimal(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (trimmed === '') return { valid: true, normalized: '' };
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return { valid: false, error: 'أدخل قيمة رقمية صحيحة غير سالبة.' };
  }
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, error: 'يجب أن تكون القيمة صفراً أو أكبر.' };
  }
  return { valid: true, normalized };
}

// ---------------------------------------------------------------------------
// Page 18 — Intelligibility
// ---------------------------------------------------------------------------

export const INTELLIGIBILITY_QUESTIONS: readonly ArticulationItem[] = [
  { questionId: 'fiche:int:q1', label: 'هل الكلام مفهوم وواضح؟' },
  { questionId: 'fiche:int:q2', label: 'هل يطلب المحاوِر إعادة الكلام؟' },
  { questionId: 'fiche:int:q3', label: 'هل الكلمات المفردة مفهومة؟' },
  { questionId: 'fiche:int:q4', label: 'هل الجمل مفهومة؟' },
  { questionId: 'fiche:int:q5', label: 'هل الحديث المتواصل مفهوم؟' },
  { questionId: 'fiche:int:q6', label: 'هل يتأثر وضوح الكلام بسرعة التدفق؟' },
  { questionId: 'fiche:int:q7', label: 'هل تؤثر بنية الجمل في وضوح الكلام؟' },
  { questionId: 'fiche:int:q8', label: 'هل يؤثر الضجيج أو السياق في وضوح الكلام؟' },
];

export const INTELLIGIBILITY_NOTES_ID = 'fiche:int:notes';

// ---------------------------------------------------------------------------
// Module ID helper (Part 2)
// ---------------------------------------------------------------------------

export type FichePart2ModuleId = 'articulation' | 'prosody' | 'intelligibility';

export function isFichePart2Module(moduleId: string): moduleId is FichePart2ModuleId {
  return (
    moduleId === 'articulation' ||
    moduleId === 'prosody' ||
    moduleId === 'intelligibility'
  );
}

export function fichePart2QuestionIdsForModule(moduleId: FichePart2ModuleId): string[] {
  if (moduleId === 'articulation') {
    return [
      ...CONSONANT_GROUPS.map((c) => c.questionId),
      ARTICULATION_TEXT_IDS.consonnesAtteintes,
      ...VOWEL_ITEMS.map((v) => v.questionId),
      ARTICULATION_TEXT_IDS.voyellesAtteintes,
      ARTICULATION_TEXT_IDS.omissionsAffected,
      ARTICULATION_TEXT_IDS.substitutionsAffected,
      ARTICULATION_TEXT_IDS.distortionsAffected,
      ...SYLLABLE_STIMULI.map((s) => s.questionId),
    ];
  }
  if (moduleId === 'prosody') {
    return [
      ...PROSODY_CRITERIA.map((p) => p.questionId),
      ...DDK_AMR_SEQUENCES.map((s) => s.questionId),
      ...DDK_SMR_SEQUENCES.map((s) => s.questionId),
      ...AUTOMATIC_SPEECH_EXERCISES.flatMap((ex) =>
        AUTOMATIC_SPEECH_CRITERIA.map((c) => autoSpeechQuestionId(ex.id, c.code)),
      ),
    ];
  }
  return [
    ...INTELLIGIBILITY_QUESTIONS.map((q) => q.questionId),
    INTELLIGIBILITY_NOTES_ID,
    SPONTANEOUS_SPEECH_IDS.wordsPerMinute,
    SPONTANEOUS_SPEECH_IDS.latencyBetweenWords,
    SPONTANEOUS_SPEECH_IDS.notes,
    ...SPONTANEOUS_PICTURES.map((p) => p.observationQuestionId),
    ...SPONTANEOUS_INDICATORS.map((i) => i.questionId),
  ];
}

export function hasFichePart2EntriesForModule(
  moduleId: FichePart2ModuleId,
  assessmentId: string,
  questionnaireAnswers: Record<string, string>,
): boolean {
  return fichePart2QuestionIdsForModule(moduleId).some((qid) => {
    const val = questionnaireAnswers[`${assessmentId}:${qid}`];
    return typeof val === 'string' && val.trim().length > 0;
  });
}
