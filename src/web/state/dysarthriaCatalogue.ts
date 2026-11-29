/**
 * Web mirror of the backend dysarthria sign catalogue (Phase 2).
 *
 * The catalogue body below is copied VERBATIM from
 * backend/src/clinical/classification/sign-catalogue.ts and
 * backend/src/clinical/classification/subtypes.ts (CLASSIFICATION_TYPES +
 * TYPE_DISPLAY_NAMES). Drift is impossible without failing
 * dysarthriaCatalogue.spec.ts, which deep-compares this mirror against the
 * backend modules. The catalogue is the single vocabulary for both the
 * assessment UI and the classification rules (requiresClinicalReview).
 */

export interface Trilingual {
  ar: string;
  fr: string;
  en: string;
}

export interface SignDef {
  code: string;
  domainCode: string;
  labels: Trilingual;
  description: string;
}

export const ASSESSMENT_DOMAINS = [
  'respiration',
  'phonation',
  'articulation',
  'resonance',
  'prosody',
  'oral-motor',
] as const;

export const SPEECH_SUBSYSTEMS = ['respiration', 'phonation', 'articulation', 'resonance', 'prosody'] as const;

export const SIGN_CATALOGUE: SignDef[] = [
  // ---- Respiration ----
  { code: 'resp-short-phrase-length', domainCode: 'respiration', labels: { ar: 'مجموعات نفس قصيرة / عبارات منقطعة', fr: 'Groupes respiratoires courts / phrases interrompues', en: 'Short breath groups / phrases cut short' }, description: 'Speech phrases are shorter than expected from breath support.' },
  { code: 'resp-loudness-decay', domainCode: 'respiration', labels: { ar: 'تضاءل الشدة عبر العبارة', fr: 'Décroissance de l’intensité en cours de phrase', en: 'Loudness decays across phrases' }, description: 'Loudness fades toward the end of utterances.' },
  { code: 'resp-shallow-support', domainCode: 'respiration', labels: { ar: 'دعم تنفسي ضحل / منخفض', fr: 'Support respiratoire superficiel / réduit', en: 'Shallow / reduced breath support' }, description: 'Reduced inspiratory depth or breath support observed.' },
  { code: 'resp-normal-support', domainCode: 'respiration', labels: { ar: 'دعم تنفسي طبيعي', fr: 'Support respiratoire normal', en: 'Normal breath support' }, description: 'Breath support adequate for typical phrase length.' },
  // ---- Phonation ----
  { code: 'phon-breathy-voice', domainCode: 'phonation', labels: { ar: 'صوت لاهث (نفسي) متواصل', fr: 'Voix soufflée continue', en: 'Continuous breathy voice' }, description: 'Persistent audible air escape during phonation.' },
  { code: 'phon-harsh-voice', domainCode: 'phonation', labels: { ar: 'صوت أجش', fr: 'Voix éraillée', en: 'Harsh voice' }, description: 'Rough, raspy phonation without clear air escape.' },
  { code: 'phon-hoarse-rough-voice', domainCode: 'phonation', labels: { ar: 'صوت مبحوح / خشن', fr: 'Voix rauque / rugueuse', en: 'Hoarse / rough voice' }, description: 'Roughness or hoarseness of phonation.' },
  { code: 'phon-strained-strangled', domainCode: 'phonation', labels: { ar: 'صوت مجهد / مختنق', fr: 'Voix forcée / étranglée', en: 'Strained-strangled voice' }, description: 'Compressed, effortful phonation quality.' },
  { code: 'phon-voice-tremor', domainCode: 'phonation', labels: { ar: 'رجفان صوتي', fr: 'Tremblement vocal', en: 'Voice tremor' }, description: 'Rhythmic oscillation of pitch or loudness in phonation.' },
  { code: 'phon-pitch-breaks', domainCode: 'phonation', labels: { ar: 'انقطاعات طبقة الصوت', fr: 'Cassures de hauteur tonale', en: 'Pitch breaks' }, description: 'Sudden uncontrolled shifts of pitch.' },
  { code: 'phon-phonation-breaks', domainCode: 'phonation', labels: { ar: 'توقفات صوتية / انقطاع الفونيمات', fr: 'Arrêts / interruptions phonatoires', en: 'Phonation stoppages / breaks' }, description: 'Voice stops or interruptions within utterances.' },
  { code: 'phon-low-pitch', domainCode: 'phonation', labels: { ar: 'طبقة صوت منخفضة / مدى طبقي منخفض', fr: 'Hauteur tonale basse / gamme réduite', en: 'Low pitch / reduced pitch range' }, description: 'Pitch noticeably low or with reduced variability.' },
  { code: 'phon-loudness-varability-excess', domainCode: 'phonation', labels: { ar: 'تقلب مفرط وغير متوقع في الشدة', fr: 'Variabilité d’intensité excessive et imprévisible', en: 'Excess, unpredictable loudness variability' }, description: 'Uncontrolled swings of loudness across speech.' },
  { code: 'phon-normal-voice', domainCode: 'phonation', labels: { ar: 'جودة صوت طبيعية', fr: 'Qualité vocale normale', en: 'Normal voice quality' }, description: 'No perceptual voice abnormality noted.' },
  // ---- Articulation ----
  { code: 'art-imprecise-consonants', domainCode: 'articulation', labels: { ar: 'دقة نطق أقل للحروف الساكنة', fr: 'Consonnes imprécises', en: 'Imprecise consonant production' }, description: 'Consonants produced with reduced precision.' },
  { code: 'art-distorted-vowels', domainCode: 'articulation', labels: { ar: 'تشويه الحروف المتحركة', fr: 'Distorsion des voyelles', en: 'Vowel distortions' }, description: 'Vowels perceptibly distorted (neutralized or off-target).' },
  { code: 'art-irregular-breakdowns', domainCode: 'articulation', labels: { ar: 'انحرافات نطقية غير منتظمة / غير متوقعة', fr: 'Déviations articulatoires irrégulières / imprévisibles', en: 'Irregular, unpredictable articulatory breakdowns' }, description: 'Articulatory errors vary unpredictably across repetitions.' },
  { code: 'art-prolonged-phonemes', domainCode: 'articulation', labels: { ar: 'إطالة الأصوات / المقاطع', fr: 'Prolongation des phonèmes / syllabes', en: 'Prolonged phonemes / segments' }, description: 'Segments noticeably lengthened.' },
  { code: 'art-slow-alternate-motion', domainCode: 'articulation', labels: { ar: 'بطء الحركات التناوبية (AMR/SMR)', fr: 'Ralentissement des mouvements alternatifs (AMR/SMR)', en: 'Slowed alternate motion rates (AMR/SMR)' }, description: 'Diadochokinetic rates slower than expected.' },
  { code: 'art-imprecise-alternate-motion', domainCode: 'articulation', labels: { ar: 'عدم دقة الحركات التناوبية (AMR/SMR)', fr: 'Imprécision des mouvements alternatifs (AMR/SMR)', en: 'Imprecise alternate motion rates (AMR/SMR)' }, description: 'Diadochokinetic productions imprecise or irregular.' },
  { code: 'art-normal-articulation', domainCode: 'articulation', labels: { ar: 'دقة نطق طبيعية', fr: 'Articulation normale', en: 'Normal articulatory precision' }, description: 'No articulatory imprecision noted.' },
  // ---- Resonance ----
  { code: 'res-hypernasality', domainCode: 'resonance', labels: { ar: 'فرط الأنفية', fr: 'Hypernasalité', en: 'Hypernasality' }, description: 'Excessive nasal resonance on vowels/voiced consonants.' },
  { code: 'res-nasal-emission', domainCode: 'resonance', labels: { ar: 'تسرب هواء أنفي', fr: 'Émission nasale d’air', en: 'Nasal air emission' }, description: 'Audible air escape through the nose on pressure consonants.' },
  { code: 'res-weak-pressure-consonants', domainCode: 'resonance', labels: { ar: 'ضعف الحروف الساكنة الضغطية', fr: 'Affaiblissement des consonnes occlusives', en: 'Weak pressure consonants' }, description: 'Reduced intraoral pressure audible on plosives/fricatives.' },
  { code: 'res-hyponasality', domainCode: 'resonance', labels: { ar: 'نقص الأنفية', fr: 'Hyponasalité', en: 'Hyponasality' }, description: 'Denasal resonance, as with nasal obstruction.' },
  { code: 'res-normal-resonance', domainCode: 'resonance', labels: { ar: 'رنين طبيعي', fr: 'Résonance normale', en: 'Normal resonance' }, description: 'No resonance abnormality noted.' },
  // ---- Prosody ----
  { code: 'pros-slow-rate', domainCode: 'prosody', labels: { ar: 'بطء سرعة الكلام', fr: 'Débit de parole ralenti', en: 'Slow speech rate' }, description: 'Overall speaking rate slower than expected.' },
  { code: 'pros-fast-rate', domainCode: 'prosody', labels: { ar: 'تسارع سرعة الكلام', fr: 'Débit de parole accéléré', en: 'Accelerated speech rate' }, description: 'Speaking rate faster than expected, possibly with rushes.' },
  { code: 'pros-irregular-rate', domainCode: 'prosody', labels: { ar: 'سرعة كلام غير منتظمة / متقلبة', fr: 'Débit irrégulier / fluctuant', en: 'Irregular, fluctuating speech rate' }, description: 'Rate varies unpredictably within and across utterances.' },
  { code: 'pros-reduced-stress', domainCode: 'prosody', labels: { ar: 'ضعف النبر / التشديد', fr: 'Réduction de l’accentuation', en: 'Reduced (lexical/sentential) stress' }, description: 'Lexical or sentential stress diminished or absent.' },
  { code: 'pros-monopitch', domainCode: 'prosody', labels: { ar: 'رتابة الطبقة (Monopitch)', fr: 'Monotonie de hauteur (monopitch)', en: 'Monopitch' }, description: 'Reduced pitch variation across speech.' },
  { code: 'pros-monoloudness', domainCode: 'prosody', labels: { ar: 'رتابة الشدة (Monoloudness)', fr: 'Monotonie d’intensité (monoloudness)', en: 'Monoloudness' }, description: 'Reduced loudness variation across speech.' },
  { code: 'pros-equal-stress-excess', domainCode: 'prosody', labels: { ar: 'إفراط في التساوي النبري (Equal/Excess stress)', fr: 'Accentuation égale / excessive (equal/excess stress)', en: 'Excess and equal stress' }, description: 'Syllables given undue, equal prominence.' },
  { code: 'pros-excess-loudness-variation', domainCode: 'prosody', labels: { ar: 'تقلب مفرط في الشدة عبر الكلام', fr: 'Variation d’intensité excessive dans la parole', en: 'Excess loudness variation across speech' }, description: 'Loudness swings beyond normal emphasis.' },
  { code: 'pros-normal-prosody', domainCode: 'prosody', labels: { ar: 'تنغيم وإيقاع طبيعيان', fr: 'Prosodie normale', en: 'Normal prosody' }, description: 'Rate, stress and melody within normal range.' },
  // ---- Oral-motor ----
  { code: 'om-tongue-atrophy', domainCode: 'oral-motor', labels: { ar: 'ضمور اللسان', fr: 'Atrophie linguale', en: 'Tongue atrophy' }, description: 'Visible loss of tongue muscle bulk.' },
  { code: 'om-fasciculations', domainCode: 'oral-motor', labels: { ar: 'تقلصات حزمية باللسان أو الوجه', fr: 'Fasciculations linguales / faciales', en: 'Fasciculations of tongue / face' }, description: 'Fine rippling involuntary movements at rest.' },
  { code: 'om-facial-weakness-uni', domainCode: 'oral-motor', labels: { ar: 'ضعف وجهي سفلي أحادي الجانب', fr: 'Faiblesse faciale inférieure unilatérale', en: 'Unilateral lower facial weakness' }, description: 'Lower-face weakness on one side.' },
  { code: 'om-tongue-weakness-uni', domainCode: 'oral-motor', labels: { ar: 'ضعف لساني أحادي الجانب', fr: 'Faiblesse linguale unilatérale', en: 'Unilateral tongue weakness' }, description: 'Tongue weakness lateralized to one side.' },
  { code: 'om-bilateral-facial-weakness', domainCode: 'oral-motor', labels: { ar: 'ضعف وجهي ثنائي الجانب', fr: 'Faiblesse faciale bilatérale', en: 'Bilateral facial weakness' }, description: 'Facial weakness on both sides.' },
  { code: 'om-reduced-lip-tongue-strength', domainCode: 'oral-motor', labels: { ar: 'قوة شفوية / لسانية منخفضة', fr: 'Force labiale / linguale réduite', en: 'Reduced lip / tongue strength' }, description: 'Reduced strength on manual motor examination.' },
  { code: 'om-normal-oral-motor', domainCode: 'oral-motor', labels: { ar: 'فحص فموي وجهي طبيعي', fr: 'Examen oro-facial normal', en: 'Normal oral-motor examination' }, description: 'No structural or motor abnormality noted.' },
];

export const CLASSIFICATION_TYPES = [
  'flaccid',
  'spastic',
  'ataxic',
  'hypokinetic',
  'hyperkinetic',
  'uumn',
  'mixed',
  'undetermined',
] as const;

export const TYPE_DISPLAY_NAMES: Record<string, Trilingual> = {
  flaccid: { ar: 'الرخو', fr: 'Flasque', en: 'Flaccid' },
  spastic: { ar: 'التشنجي', fr: 'Spastique', en: 'Spastic' },
  ataxic: { ar: 'المخيخي', fr: 'Ataxique', en: 'Ataxic' },
  hypokinetic: { ar: 'نقص الحركة', fr: 'Hypocinétique', en: 'Hypokinetic' },
  hyperkinetic: { ar: 'فرط الحركة', fr: 'Hypercinétique', en: 'Hyperkinetic' },
  uumn: { ar: 'العصبون العلوي أحادي الجانب', fr: 'Motoneurone supérieur unilatéral', en: 'Unilateral Upper Motor Neuron' },
  mixed: { ar: 'مختلط', fr: 'Mixte', en: 'Mixed' },
  undetermined: { ar: 'غير محدد', fr: 'Indéterminé', en: 'Undetermined' },
};


export function signByCode(code: string): SignDef | undefined {
  return SIGN_CATALOGUE.find((s) => s.code === code);
}

/** Short citation labels for the engine evidence references (REFERENCES keys
 *  in subtypes.ts; mirrored here for display only). */
export const REFERENCE_LABELS: Record<string, Trilingual> = {
  duffyMsd: { ar: 'دوفي — اضطرابات النطق الحركي', fr: 'Duffy — Motor Speech Disorders', en: 'Duffy — Motor Speech Disorders' },
  ashaAdults: { ar: 'بوابة ممارسة ASHA — عسر النطق عند البالغين', fr: 'ASHA Practice Portal — Dysarthria in Adults', en: 'ASHA Practice Portal — Dysarthria in Adults' },
  ashaPerceptual: { ar: 'ASHA — التقييم الإدراكي السمعي', fr: 'ASHA — Évaluation perceptuelle auditive', en: 'ASHA — Auditory-perceptual assessment' },
};
