/**
 * Structured clinical evaluation definitions for the EXISTING NABRA modules
 * corresponding to pages 3–8 of the original "Fiche d’évaluation orthophonique":
 *   - Page 3:      respiration   (Observation au repos + Coordination pneumo-phonique)
 *   - Pages 4–5:   phonation     (Qualité vocale, Intensité, Hauteur, Tâche vocale /a/)
 *   - Page 6:      resonance     (Nasalité + Émission nasale)
 *   - Pages 7–8:   oral-motor    (13 exercises + 6 séquences motrices)
 *
 * Persistence: uses the EXISTING backend QuestionnaireResponse endpoint
 * (PUT /api/assessments/:assessmentId/questionnaire/responses). Every questionId
 * is strictly <= 64 chars, deterministic, and collision-free. No database
 * migration is required, and existing patient/assessment records stay untouched.
 */

export interface FicheOption {
  code: string;
  label: string;
}

export interface FicheSingleQuestion {
  questionId: string;
  label: string;
  options: readonly FicheOption[];
}

export interface OralMotorExercise {
  questionId: string;
  region: string;
  label: string;
}

export interface OralMotorSequence {
  questionId: string;
  index: number;
  label: string;
}

export type FicheModuleId = 'respiration' | 'phonation' | 'resonance' | 'oral-motor';

export const FICHE_QUESTION_IDS = {
  respirationRest: 'fiche:resp:rest',
  respirationCp1: 'fiche:resp:cp1',
  respirationCp2: 'fiche:resp:cp2',
  respirationCp3: 'fiche:resp:cp3',
  respirationCp4: 'fiche:resp:cp4',
  phonationQuality: 'fiche:phon:quality',
  phonationIntensity: 'fiche:phon:intensity',
  phonationPitch: 'fiche:phon:pitch',
  phonationDurationSec: 'fiche:phon:mpt_sec',
  resonanceNasality: 'fiche:reso:nasality',
  resonanceEmission: 'fiche:reso:emission',
} as const;

// ---------------------------------------------------------------------------
// Page 3 — Évaluation de la respiration
// ---------------------------------------------------------------------------

export const RESPIRATION_REST_OPTIONS: readonly FicheOption[] = [
  { code: 'regular', label: 'تنفس منتظم' },
  { code: 'irregular', label: 'تنفس غير منتظم' },
  { code: 'superficial', label: 'تنفس سطحي' },
  { code: 'oral', label: 'تنفس فموي' },
  { code: 'nasal', label: 'تنفس أنفي' },
  { code: 'associated_movements', label: 'حركات مصاحبة' },
];

export const COORDINATION_RESPONSE_OPTIONS: readonly FicheOption[] = [
  { code: 'yes', label: 'نعم' },
  { code: 'no', label: 'لا' },
  { code: 'not_evaluated', label: 'غير مقيَّم' },
];

export const RESPIRATION_COORDINATION_QUESTIONS: readonly FicheSingleQuestion[] = [
  {
    questionId: FICHE_QUESTION_IDS.respirationCp1,
    label: 'هل يبدأ المريض الكلام بعد أخذ شهيق كافٍ ومناسب؟',
    options: COORDINATION_RESPONSE_OPTIONS,
  },
  {
    questionId: FICHE_QUESTION_IDS.respirationCp2,
    label: 'هل ينفد النفس أثناء الكلام؟',
    options: COORDINATION_RESPONSE_OPTIONS,
  },
  {
    questionId: FICHE_QUESTION_IDS.respirationCp3,
    label: 'هل يوجد صوت شهيق مسموع أثناء الكلام؟',
    options: COORDINATION_RESPONSE_OPTIONS,
  },
  {
    questionId: FICHE_QUESTION_IDS.respirationCp4,
    label: 'هل يعاني المريض من صعوبة في الحفاظ على تدفق هواء مناسب؟',
    options: COORDINATION_RESPONSE_OPTIONS,
  },
];

// ---------------------------------------------------------------------------
// Pages 4–5 — Évaluation de la phonation / voix
// ---------------------------------------------------------------------------

export const PHONATION_QUALITY_OPTIONS: readonly FicheOption[] = [
  { code: 'breathy', label: 'صوت مصحوب بهواء (Soufflée)' },
  { code: 'hoarse', label: 'صوت أجش (Rauque)' },
  { code: 'strained', label: 'صوت مشدود / مجهَد (Forcée)' },
  { code: 'weak', label: 'صوت ضعيف (Faible)' },
  { code: 'unstable', label: 'صوت غير مستقر (Instable)' },
  { code: 'tremulous', label: 'صوت مرتجف (Tremblée)' },
  { code: 'voice_breaks', label: 'توقفات صوتية (Arrêts vocaux)' },
  { code: 'hard_onset', label: 'بداية تصويت صعبة (Attaque difficile)' },
];

export const PHONATION_INTENSITY_OPTIONS: readonly FicheOption[] = [
  { code: 'reduced', label: 'شدة منخفضة' },
  { code: 'excessive', label: 'شدة مفرطة' },
  { code: 'excessive_variations', label: 'تقلبات مفرطة في الشدة' },
  { code: 'mono_intensity', label: 'رتابة في الشدة' },
  { code: 'hard_increase', label: 'صعوبة في رفع الشدة' },
  { code: 'hard_decrease', label: 'صعوبة في خفض الشدة' },
];

export const PHONATION_PITCH_OPTIONS: readonly FicheOption[] = [
  { code: 'low', label: 'طبقة منخفضة' },
  { code: 'high', label: 'طبقة مرتفعة' },
  { code: 'monotony', label: 'رتابة لحنية' },
  { code: 'reduced_variations', label: 'تقلبات محدودة في الطبقة' },
  { code: 'excessive_variations', label: 'تقلبات مفرطة في الطبقة' },
  { code: 'pitch_breaks', label: 'انكسارات في الطبقة' },
];

// ---------------------------------------------------------------------------
// Page 6 — Évaluation de la résonance
// ---------------------------------------------------------------------------

export const RESONANCE_NASALITY_OPTIONS: readonly FicheOption[] = [
  { code: 'hypernasality', label: 'فرط الأنفية' },
  { code: 'hyponasality', label: 'نقص الأنفية' },
  { code: 'normal', label: 'رنين طبيعي' },
  { code: 'palatal_nasal', label: 'رنين حنكي وأنفي' },
  { code: 'not_evaluated', label: 'غير مقيَّم' },
];

export const RESONANCE_EMISSION_OPTIONS: readonly FicheOption[] = [
  { code: 'present', label: 'موجود' },
  { code: 'absent', label: 'غائب' },
  { code: 'not_evaluated', label: 'غير مقيَّم' },
];

// ---------------------------------------------------------------------------
// Pages 7–8 — Motricité bucco-linguo-faciale
// ---------------------------------------------------------------------------

export const ORAL_MOTOR_CRITERIA: readonly FicheOption[] = [
  { code: 'correct', label: 'إنجاز صحيح' },
  { code: 'incorrect', label: 'حركة غير صحيحة' },
  { code: 'initiation_difficulty', label: 'صعوبة في البدء' },
  { code: 'slowness', label: 'بطء' },
  { code: 'hesitation', label: 'تردد' },
];

export const ORAL_MOTOR_EXERCISES: readonly OralMotorExercise[] = [
  { questionId: 'fiche:om:ex:mouth_open', region: 'الفم', label: 'فتح الفم' },
  { questionId: 'fiche:om:ex:jaw_lateral', region: 'الفك', label: 'تحريك الفك يميناً ويساراً' },
  { questionId: 'fiche:om:ex:lips_teeth', region: 'الشفاه', label: 'إظهار الأسنان' },
  { questionId: 'fiche:om:ex:lips_protrude', region: 'الشفاه', label: 'بروز الشفاه للأمام' },
  { questionId: 'fiche:om:ex:tongue_protrude', region: 'اللسان', label: 'إخراج اللسان' },
  { questionId: 'fiche:om:ex:tongue_nose', region: 'اللسان', label: 'توجيه اللسان نحو الأنف' },
  { questionId: 'fiche:om:ex:tongue_sound', region: 'اللسان', label: 'حركة اللسان المنتجة لصوت' },
  { questionId: 'fiche:om:ex:cheeks_inflate', region: 'الخدان', label: 'نفخ الخدين' },
  { questionId: 'fiche:om:ex:cheeks_expel', region: 'الخدان', label: 'إخراج الهواء' },
  { questionId: 'fiche:om:ex:cheeks_blow', region: 'الخدان', label: 'النفخ' },
  { questionId: 'fiche:om:ex:face_close_eyes', region: 'أعلى الوجه', label: 'إغماض العينين' },
  { questionId: 'fiche:om:ex:face_frown', region: 'أعلى الوجه', label: 'تقطيب الحاجبين' },
  { questionId: 'fiche:om:ex:face_wink', region: 'أعلى الوجه', label: 'غمزة بالعين' },
];

export const ORAL_MOTOR_SEQUENCES: readonly OralMotorSequence[] = [
  { questionId: 'fiche:om:seq:1', index: 1, label: 'إخراج اللسان + إغماض العينين' },
  { questionId: 'fiche:om:seq:2', index: 2, label: 'فتح الفم + توجيه اللسان نحو الأنف' },
  { questionId: 'fiche:om:seq:3', index: 3, label: 'نفخ الخدين + غمزة بالعين' },
  { questionId: 'fiche:om:seq:4', index: 4, label: 'فتح الفم + ملامسة اللسان للذقن' },
  { questionId: 'fiche:om:seq:5', index: 5, label: 'نفخ الخدين + إظهار الأسنان + حركة اللسان' },
  { questionId: 'fiche:om:seq:6', index: 6, label: 'إخراج اللسان + إغماض العينين + تقطيب الحاجبين' },
];

// ---------------------------------------------------------------------------
// Pure serialization & validation helpers
// ---------------------------------------------------------------------------

/**
 * Parses a multi-choice answerValue stored in QuestionnaireResponse into a
 * deduplicated array of selected codes. Tolerates empty/legacy values safely.
 */
export function parseMultiSelection(raw: string | undefined, allowed?: readonly FicheOption[]): string[] {
  if (!raw || raw.trim() === '') return [];
  const allowedSet = allowed ? new Set(allowed.map((o) => o.code)) : null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      if (allowedSet && !allowedSet.has(item)) continue;
      if (seen.has(item)) continue;
      seen.add(item);
      out.push(item);
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Toggles a code inside a multi-choice JSON array string while preserving
 * canonical ordering from `options`. Returns "" when the last selection is
 * removed so the backend stores a clean clear (NOT_EVALUATED + null).
 */
export function toggleMultiSelection(
  raw: string | undefined,
  code: string,
  options: readonly FicheOption[],
): string {
  const allowedOrder = options.map((o) => o.code);
  if (!allowedOrder.includes(code)) return raw ?? '';
  const current = new Set(parseMultiSelection(raw, options));
  if (current.has(code)) {
    current.delete(code);
  } else {
    current.add(code);
  }
  const ordered = allowedOrder.filter((c) => current.has(c));
  return ordered.length === 0 ? '' : JSON.stringify(ordered);
}

/**
 * Validates the sustained /a/ phonation duration in seconds.
 * Accepts empty string (optional / cleared) or any finite positive decimal
 * using "." or "," as the decimal separator (e.g. "12", "8.5", "10,25").
 */
export function validatePhonationDuration(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { valid: true, normalized: '' };
  }
  const normalized = trimmed.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return { valid: false, error: 'أدخل رقماً عشرياً موجباً صحيحاً (مثال: 12.5).' };
  }
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) {
    return { valid: false, error: 'يجب أن تكون مدة التصويت أكبر من صفر.' };
  }
  return { valid: true, normalized };
}

export function isFicheModule(moduleId: string): moduleId is FicheModuleId {
  return (
    moduleId === 'respiration' ||
    moduleId === 'phonation' ||
    moduleId === 'resonance' ||
    moduleId === 'oral-motor'
  );
}

export function ficheQuestionIdsForModule(moduleId: FicheModuleId): string[] {
  if (moduleId === 'respiration') {
    return [
      FICHE_QUESTION_IDS.respirationRest,
      FICHE_QUESTION_IDS.respirationCp1,
      FICHE_QUESTION_IDS.respirationCp2,
      FICHE_QUESTION_IDS.respirationCp3,
      FICHE_QUESTION_IDS.respirationCp4,
    ];
  }
  if (moduleId === 'phonation') {
    return [
      FICHE_QUESTION_IDS.phonationQuality,
      FICHE_QUESTION_IDS.phonationIntensity,
      FICHE_QUESTION_IDS.phonationPitch,
      FICHE_QUESTION_IDS.phonationDurationSec,
    ];
  }
  if (moduleId === 'resonance') {
    return [FICHE_QUESTION_IDS.resonanceNasality, FICHE_QUESTION_IDS.resonanceEmission];
  }
  return [
    ...ORAL_MOTOR_EXERCISES.map((ex) => ex.questionId),
    ...ORAL_MOTOR_SEQUENCES.map((seq) => seq.questionId),
  ];
}

export function hasFicheEntriesForModule(
  moduleId: FicheModuleId,
  assessmentId: string,
  questionnaireAnswers: Record<string, string>,
): boolean {
  return ficheQuestionIdsForModule(moduleId).some((qid) => {
    const val = questionnaireAnswers[`${assessmentId}:${qid}`];
    return typeof val === 'string' && val.trim().length > 0;
  });
}
