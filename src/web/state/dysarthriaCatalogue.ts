/**
 * Unified 65-sign / 7-type clinical reference helpers (D01–D07, 6 categories).
 *
 * In API mode, the authoritative 65 signs (`SigneClinique`) and 7 dysarthria
 * types (`TypeDysarthrie` D01–D07) are loaded directly from PostgreSQL via
 * `GET /api/clinical/reference/catalogue`.
 *
 * This module provides:
 *  - The 6 canonical categories: RESP (6), PHO (16), REZ (4), ART (4), PRO (9), NEU (26).
 *  - The 7 canonical dysarthria types: D01–D07 (`undetermined` is a profiling
 *    outcome, never an 8th clinical type).
 *  - Trilingual display labels (FR / AR / EN) keyed by `signId` (`RESP001`..`NEU026`)
 *    and `typeId` (`D01`..`D07`) without inventing or modifying clinical content.
 *  - Demo-mode fallback catalogue mirroring the exact 65 production signs.
 */

import type { ReferenceCatalogueDto } from '../services/classificationApi';

export interface Trilingual {
  ar: string;
  fr: string;
  en: string;
}

export const ASSESSMENT_DOMAINS = ['RESP', 'PHO', 'REZ', 'ART', 'PRO', 'NEU'] as const;
export type UnifiedDomainCode = (typeof ASSESSMENT_DOMAINS)[number];

export const CATEGORY_LABELS: Record<UnifiedDomainCode, Trilingual> = {
  RESP: { ar: 'التنفس', fr: 'Respiration', en: 'Respiration' },
  PHO: { ar: 'التصويت / الصوت', fr: 'Phonation', en: 'Phonation' },
  REZ: { ar: 'الرنين', fr: 'Résonance', en: 'Resonance' },
  ART: { ar: 'النطق', fr: 'Articulation', en: 'Articulation' },
  PRO: { ar: 'التنغيم والإيقاع', fr: 'Prosodie', en: 'Prosody' },
  NEU: { ar: 'العلامات العصبية الحركية', fr: 'Signes neuromoteurs', en: 'Neuromotor signs' },
};

export const CLASSIFICATION_TYPES = ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07'] as const;
export type UnifiedTypeCode = (typeof CLASSIFICATION_TYPES)[number];

export const TYPE_DISPLAY_NAMES: Record<string, Trilingual> = {
  D01: { ar: 'الديسارثريا الرخوة', fr: 'Dysarthrie flasque', en: 'Flaccid dysarthria' },
  D02: { ar: 'الديسارثريا التشنجية', fr: 'Dysarthrie spastique', en: 'Spastic dysarthria' },
  D03: { ar: 'الديسارثريا الترنحية', fr: 'Dysarthrie ataxique', en: 'Ataxic dysarthria' },
  D04: { ar: 'الديسارثريا ناقصة الحركة', fr: 'Dysarthrie hypokinétique', en: 'Hypokinetic dysarthria' },
  D05: { ar: 'الديسارثريا مفرطة الحركة', fr: 'Dysarthrie hyperkinétique', en: 'Hyperkinetic dysarthria' },
  D06: {
    ar: 'ديسارثريا العصبون الحركي العلوي أحادية الجانب',
    fr: 'Dysarthrie unilatérale du motoneurone supérieur',
    en: 'Unilateral upper motor neuron dysarthria',
  },
  D07: { ar: 'الديسارثريا المختلطة', fr: 'Dysarthrie mixte', en: 'Mixed dysarthria' },
};

/** Profiling outcome labels (`undetermined` is an outcome, NEVER an 8th clinical type). */
export const OUTCOME_LABELS: Record<'undetermined' | 'mixed', Trilingual> = {
  undetermined: { ar: 'غير محدد', fr: 'Indéterminé', en: 'Undetermined' },
  mixed: TYPE_DISPLAY_NAMES.D07,
};

/**
 * Read-only display fallback for historical `DysarthriaClassification` rows
 * created before the D01–D07 unification (never used as active options).
 */
export const LEGACY_TYPE_DISPLAY_NAMES: Record<string, Trilingual> = {
  flaccid: TYPE_DISPLAY_NAMES.D01,
  spastic: TYPE_DISPLAY_NAMES.D02,
  ataxic: TYPE_DISPLAY_NAMES.D03,
  hypokinetic: TYPE_DISPLAY_NAMES.D04,
  hyperkinetic: TYPE_DISPLAY_NAMES.D05,
  uumn: TYPE_DISPLAY_NAMES.D06,
  mixed: TYPE_DISPLAY_NAMES.D07,
  undetermined: OUTCOME_LABELS.undetermined,
};

export function displayTypeLabel(code: string): Trilingual {
  return TYPE_DISPLAY_NAMES[code] ?? LEGACY_TYPE_DISPLAY_NAMES[code] ?? { ar: code, fr: code, en: code };
}

export interface SignDef {
  code: string;
  domainCode: UnifiedDomainCode;
  labels: Trilingual;
  description: string;
  statutValidation?: string;
}

const RAW_65_SIGNS: Array<readonly [string, UnifiedDomainCode, string, string, string]> = [
  // ---- RESP (6) ----
  ['RESP001', 'RESP', 'Phrases courtes', 'جمل قصيرة', 'Short phrases'],
  ['RESP002', 'RESP', 'Parole sur l’inspiration', 'الكلام أثناء الشهيق', 'Speech on inspiration'],
  ['RESP003', 'RESP', 'Inspiration audible', 'شهيق مسموع', 'Audible inspiration'],
  ['RESP004', 'RESP', 'Stridor inspiratoire', 'صرير شهيقي', 'Inspiratory stridor'],
  ['RESP005', 'RESP', 'Inspiration brusque et forcée', 'شهيق مفاجئ وقسري', 'Sudden forced inspiration'],
  ['RESP006', 'RESP', 'Expiration brusque et forcée', 'زفير مفاجئ وقسري', 'Sudden forced expiration'],
  // ---- PHO (16) ----
  ['PHO001', 'PHO', 'Voix soufflée continue', 'صوت مصحوب بهواء مستمر', 'Continuous breathy voice'],
  ['PHO002', 'PHO', 'Voix soufflée intermittente', 'صوت مصحوب بهواء متقطع', 'Intermittent breathy voice'],
  ['PHO003', 'PHO', 'Voix étranglée / forcée', 'صوت مخنوق / مجهَد', 'Strained / forced voice'],
  ['PHO004', 'PHO', 'Voix rauque ou harsh', 'صوت أجش أو خشن', 'Hoarse or harsh voice'],
  ['PHO005', 'PHO', 'Diplophonie', 'ازدواجية الصوت (Diplophonie)', 'Diplophonia'],
  ['PHO006', 'PHO', 'Monopitch', 'رتابة الطبقة الصوتية (Monopitch)', 'Monopitch'],
  ['PHO007', 'PHO', 'Monoloudness', 'رتابة الشدة الصوتية (Monoloudness)', 'Monoloudness'],
  ['PHO008', 'PHO', 'Loudness decay', 'تضاؤل الشدة الصوتية', 'Loudness decay'],
  ['PHO009', 'PHO', 'Réduction de l’intensité vocale', 'انخفاض الشدة الصوتية', 'Reduced vocal loudness'],
  ['PHO010', 'PHO', 'Variations excessives de l’intensité vocale', 'تقلبات مفرطة في الشدة الصوتية', 'Excessive loudness variations'],
  ['PHO011', 'PHO', 'Ruptures de hauteur vocale', 'انكسارات في طبقة الصوت', 'Pitch breaks'],
  ['PHO012', 'PHO', 'Tremblement vocal', 'ارتجاف صوتي', 'Vocal tremor'],
  ['PHO013', 'PHO', 'Arrêts vocaux', 'توقفات صوتية', 'Voice stoppages'],
  ['PHO014', 'PHO', 'Prolongation vocalique myoclonique', 'إطالة صوتية رمعية', 'Myoclonic vowel prolongation'],
  ['PHO015', 'PHO', 'Segments aphoniques intermittents', 'مقاطع لاصوتية متقطعة', 'Intermittent aphonic segments'],
  ['PHO016', 'PHO', 'Bruits vocaux inappropriés', 'أصوات حنجرية غير ملائمة', 'Inappropriate vocal noises'],
  // ---- REZ (4) ----
  ['REZ001', 'REZ', 'Hypernasalité', 'فرط الأنفية', 'Hypernasality'],
  ['REZ002', 'REZ', 'Hyponasalité / dénasalité', 'نقص الأنفية', 'Hyponasality / denasality'],
  ['REZ003', 'REZ', 'Émission nasale audible', 'تسرب أنفي مسموع', 'Audible nasal emission'],
  ['REZ004', 'REZ', 'Hypernasalité intermittente', 'فرط أنفية متقطع', 'Intermittent hypernasality'],
  // ---- ART (4) ----
  ['ART001', 'ART', 'Imprécision articulatoire', 'عدم دقة النطق', 'Articulatory imprecision'],
  ['ART002', 'ART', 'Décompositions articulatoires irrégulières', 'تفكك نطقي غير منتظم', 'Irregular articulatory breakdowns'],
  ['ART003', 'ART', 'Distorsion des voyelles', 'تشويه الحروف المتحركة', 'Vowel distortion'],
  ['ART004', 'ART', 'Télescopage / slurring des syllabes', 'تداخل / إدغام المقاطع', 'Syllable telescoping / slurring'],
  // ---- PRO (9) ----
  ['PRO001', 'PRO', 'Débit lent', 'تدفق كلامي بطيء', 'Slow speech rate'],
  ['PRO002', 'PRO', 'Débit rapide / accéléré', 'تدفق كلامي سريع / متسارع', 'Rapid / accelerated speech rate'],
  ['PRO003', 'PRO', 'Accentuation excessive ou égale', 'تشديد مفرط أو متساوٍ', 'Excessive or equal stress'],
  ['PRO004', 'PRO', 'Réduction de l’accentuation', 'انخفاض التشديد النبري', 'Reduced stress'],
  ['PRO005', 'PRO', 'Intervalles prolongés', 'فترات توقف مطوّلة', 'Prolonged intervals'],
  ['PRO006', 'PRO', 'Pauses inappropriées', 'وقفات غير ملائمة', 'Inappropriate pauses'],
  ['PRO007', 'PRO', 'Palilalie', 'تكرار قسري للكلمات (Palilalie)', 'Palilalia'],
  ['PRO008', 'PRO', 'Dégradation avec l’augmentation du débit', 'تدهور النطق مع تسارع التدفق', 'Deterioration with increased rate'],
  ['PRO009', 'PRO', 'Dégradation avec l’utilisation et récupération au repos', 'تدهور مع الاستخدام وتحسن بالراحة', 'Fatigue with use and recovery at rest'],
  // ---- NEU (26) ----
  ['NEU001', 'NEU', 'Faiblesse musculaire', 'ضعف عضلي', 'Muscle weakness'],
  ['NEU002', 'NEU', 'Flaccidité musculaire', 'رخاوة عضلية', 'Muscle flaccidity'],
  ['NEU003', 'NEU', 'Atrophie musculaire', 'ضمور عضلي', 'Muscle atrophy'],
  ['NEU004', 'NEU', 'Fasciculations', 'تقلصات حزمية (Fasciculations)', 'Fasciculations'],
  ['NEU005', 'NEU', 'Hypoactivité du réflexe nauséeux', 'نقص منعكس القيء', 'Hypoactive gag reflex'],
  ['NEU006', 'NEU', 'Myokymies faciales', 'تقلصات عضلية وجهية (Myokymies)', 'Facial myokymia'],
  ['NEU007', 'NEU', 'Fatigabilité musculaire', 'قابلية التعب العضلي', 'Muscle fatigability'],
  ['NEU008', 'NEU', 'Synkinésies', 'حركات مصاحبة لاإرادية (Synkinésies)', 'Synkinesis'],
  ['NEU009', 'NEU', 'Hypertonie', 'فرط التوتر العضلي', 'Hypertonia'],
  ['NEU010', 'NEU', 'Hyperactivité du réflexe nauséeux', 'فرط منعكس القيء', 'Hyperactive gag reflex'],
  ['NEU011', 'NEU', 'Réflexes oraux pathologiques', 'منعكسات فموية مرضية', 'Pathological oral reflexes'],
  ['NEU012', 'NEU', 'Dysmétrie', 'خلل القياس الحركي (Dysmétrie)', 'Dysmetria'],
  ['NEU013', 'NEU', 'Tremblement de la tête', 'ارتجاف الرأس', 'Head tremor'],
  ['NEU014', 'NEU', 'Hypomimie faciale', 'نقص تعابير الوجه', 'Facial hypomimia'],
  ['NEU015', 'NEU', 'Tremblement de la mâchoire, des lèvres ou de la langue', 'ارتجاف الفك أو الشفاه أو اللسان', 'Jaw, lip, or tongue tremor'],
  ['NEU016', 'NEU', 'Réduction de l’amplitude des mouvements pendant AMR', 'نقص سعة الحركة أثناء AMR', 'Reduced movement amplitude during AMR'],
  ['NEU017', 'NEU', 'Tremblement de repos', 'ارتجاف الراحة', 'Resting tremor'],
  ['NEU018', 'NEU', 'Rigidité', 'تيبّس / صلابة عضلية', 'Rigidity'],
  ['NEU019', 'NEU', 'Mouvements involontaires', 'حركات لاإرادية', 'Involuntary movements'],
  ['NEU020', 'NEU', 'Déviation soutenue de la tête', 'انحراف مستمر للرأس', 'Sustained head deviation'],
  ['NEU021', 'NEU', 'Tics moteurs multiples', 'عرات حركية متعددة', 'Multiple motor tics'],
  ['NEU022', 'NEU', 'Myoclonies', 'رمع عضلي (Myoclonies)', 'Myoclonus'],
  ['NEU023', 'NEU', 'Tremblement oro-facial ou pharyngé', 'ارتجاف فموي وجهي أو بلعومي', 'Oro-facial or pharyngeal tremor'],
  ['NEU024', 'NEU', 'Grimaces faciales pendant la parole', 'تقلصات / تكشيرات وجهية أثناء الكلام', 'Facial grimacing during speech'],
  ['NEU025', 'NEU', 'Faiblesse unilatérale de la partie inférieure du visage', 'ضعف أحادي الجانب في أسفل الوجه', 'Unilateral lower facial weakness'],
  ['NEU026', 'NEU', 'Faiblesse unilatérale de la langue sans atrophie ni fasciculations', 'ضعف أحادي الجانب للسان دون ضمور أو تقلصات حزمية', 'Unilateral tongue weakness without atrophy or fasciculations'],
];

export const SIGN_CATALOGUE: SignDef[] = RAW_65_SIGNS.map(([code, domainCode, fr, ar, en]) => ({
  code,
  domainCode,
  labels: { fr, ar, en },
  description: fr,
}));

const SIGN_BY_CODE = new Map(SIGN_CATALOGUE.map((s) => [s.code, s]));

export function signByCode(code: string): SignDef | undefined {
  return SIGN_BY_CODE.get(code);
}

/**
 * Merges the authoritative backend `GET /api/clinical/reference/catalogue`
 * payload with trilingual display labels while preserving DB codes, categories,
 * and validation status verbatim.
 */
export function buildSignsFromBackend(catalogue: ReferenceCatalogueDto): SignDef[] {
  return catalogue.signs.map((s) => {
    const local = SIGN_BY_CODE.get(s.signId);
    const domain = (ASSESSMENT_DOMAINS as readonly string[]).includes(s.categorie)
      ? (s.categorie as UnifiedDomainCode)
      : 'NEU';
    return {
      code: s.signId,
      domainCode: domain,
      labels: {
        fr: s.nomFr,
        ar: s.nomAr?.trim() ? s.nomAr : (local?.labels.ar ?? s.nomFr),
        en: local?.labels.en ?? s.nomFr,
      },
      description: s.definitionFr ?? s.nomFr,
      statutValidation: s.statutValidation,
    };
  });
}

export const REFERENCE_LABELS: Record<string, Trilingual> = {
  'asha-duffy-2020': {
    ar: 'ASHA — دوفي (2020)',
    fr: 'ASHA adaptée de Duffy (2020)',
    en: 'ASHA adapted from Duffy (2020)',
  },
  duffyMsd: {
    ar: 'دوفي — اضطرابات النطق الحركي',
    fr: 'Duffy — Motor Speech Disorders',
    en: 'Duffy — Motor Speech Disorders',
  },
  ashaAdults: {
    ar: 'بوابة ممارسة ASHA — عسر النطق عند البالغين',
    fr: 'ASHA Practice Portal — Dysarthria in Adults',
    en: 'ASHA Practice Portal — Dysarthria in Adults',
  },
  ashaPerceptual: {
    ar: 'ASHA — التقييم الإدراكي السمعي',
    fr: 'ASHA — Évaluation perceptuelle auditive',
    en: 'ASHA — Auditory-perceptual assessment',
  },
};
