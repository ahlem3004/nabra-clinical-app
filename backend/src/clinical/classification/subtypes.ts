/**
 * Dysarthria subtype catalogue and clinical rules (Phase 2).
 *
 * Grounding: criteria reflect the standard perceptual characteristics of the
 * recognized dysarthria types as described in the published motor-speech
 * disorder classification literature — REFERENCES below (Duffy's
 * classification framework; ASHA Practice Portal). Rules were NOT derived
 * from patient cases and contain NO thresholds beyond the transparent,
 * documented engine constants. The whole catalogue is flagged
 * requiresClinicalReview: a qualified clinician must validate this mapping
 * before production diagnostic use.
 *
 * ASHA Practice Portal pages are outside this repository environment's
 * network allowlist; they are cited by URL and the mapping follows the
 * standard published classification tables. No invented associations.
 */
import type { AssessmentDomainCode } from './sign-catalogue.js';

export const REFERENCES = {
  duffyMsd: {
    key: 'duffy-msd',
    citation:
      'Duffy JR. Motor Speech Disorders: Substrates, Differential Diagnosis, and Management (classification framework for the dysarthria types and their perceptual characteristics).',
    url: null as string | null,
  },
  ashaAdults: {
    key: 'asha-portal-dysarthria-in-adults',
    citation: 'ASHA Practice Portal — Dysarthria in Adults.',
    url: 'https://www.asha.org/practice-portal/clinical-topics/dysarthria-in-adults/',
  },
  ashaPerceptual: {
    key: 'asha-portal-distinguishing-perceptual-characteristics',
    citation: 'ASHA Practice Portal — Dysarthria in Adults: Distinguishing Perceptual Characteristics and Physiologic Findings by Dysarthria Type.',
    url: 'https://www.asha.org/practice-portal/clinical-topics/dysarthria-in-adults/distinguishing-perceptual-characteristics-and-physiologic-findings-by-dysarthria-type/',
  },
} as const;

export type ReferenceKey = keyof typeof REFERENCES;

export type EtiologyGroup =
  | 'lower-motor-neuron'
  | 'upper-motor-bilateral'
  | 'cerebellar'
  | 'basal-ganglia'
  | 'upper-motor-unilateral';

export interface Criterion {
  signCode: string;
  domainCode: AssessmentDomainCode;
  /** core: characteristic finding of the type's perceptual cluster.
   *  supporting: frequently associated finding that reinforces but alone is
   *  not characteristic. */
  role: 'core' | 'supporting';
  rationale: string;
  reference: ReferenceKey;
}

export interface ContraCriterion {
  signCode: string;
  domainCode: AssessmentDomainCode;
  rationale: string;
  reference: ReferenceKey;
}

export interface SubtypeProfile {
  code: 'flaccid' | 'spastic' | 'ataxic' | 'hypokinetic' | 'hyperkinetic' | 'uumn';
  displayName: { ar: string; fr: string; en: string };
  etiologyGroup: EtiologyGroup;
  definition: { ar: string; fr: string; en: string };
  motorSpeechSystem: { ar: string; fr: string; en: string };
  perceptualCharacteristics: { ar: string; fr: string; en: string }[];
  criteria: Criterion[];
  contra: ContraCriterion[];
  assessmentPoints: { ar: string; fr: string; en: string }[];
  differentials: string[];
  references: ReferenceKey[];
}

export const SUBTYPE_PROFILES: SubtypeProfile[] = [
  {
    code: 'flaccid',
    displayName: { ar: 'الرخو (Flaccid)', fr: 'Flasque (Flaccid)', en: 'Flaccid' },
    etiologyGroup: 'lower-motor-neuron',
    definition: {
      ar: 'اضطراب نطق حركي ناتج عن آفة العصبون الحركي السفلي (الأعصاب القحفية) أو العضلة.',
      fr: 'Trouble moteur de la parole lié à une lésion du motoneurone inférieur (nerfs crâniens) ou musculaire.',
      en: 'Motor speech disorder associated with lower motor neuron (cranial nerve) or muscle involvement.',
    },
    motorSpeechSystem: {
      ar: 'ضعف، نقص التوتر، أو ضمور في العضلات المنطوقة (الحنجرة، الحنك، اللسان، الشفاه).',
      fr: 'Faiblesse, hypotonie ou atrophie des muscles de la parole (larynx, voile, langue, lèvres).',
      en: 'Weakness, hypotonia or atrophy of the speech musculature (larynx, velum, tongue, lips).',
    },
    perceptualCharacteristics: [
      { ar: 'صوت لاهث متواصل', fr: 'Voix soufflée continue', en: 'Continuous breathy voice' },
      { ar: 'فرط الأنفية وتسرب الهواء الأنفي', fr: 'Hypernasalité et émission nasale', en: 'Hypernasality and nasal emission' },
      { ar: 'حروف ساكنة ضغطية ضعيفة ودقة نطق أقل', fr: 'Consonnes occlusives affaiblies et imprécision articulatoire', en: 'Weak pressure consonants and imprecise articulation' },
    ],
    criteria: [
      { signCode: 'phon-breathy-voice', domainCode: 'phonation', role: 'core', rationale: 'Continuous breathy voice reflects inadequate vocal fold closure from laryngeal weakness — a characteristic finding of the flaccid cluster.', reference: 'ashaPerceptual' },
      { signCode: 'res-hypernasality', domainCode: 'resonance', role: 'core', rationale: 'Hypernasality reflects velopharyngeal insufficiency from velar weakness — characteristic of the flaccid cluster.', reference: 'ashaPerceptual' },
      { signCode: 'res-nasal-emission', domainCode: 'resonance', role: 'core', rationale: 'Audible nasal air emission accompanies velopharyngeal incompetence in flaccid dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'res-weak-pressure-consonants', domainCode: 'resonance', role: 'core', rationale: 'Weak pressure consonants reflect loss of intraoral pressure from weak oral musculature.', reference: 'ashaPerceptual' },
      { signCode: 'om-tongue-atrophy', domainCode: 'oral-motor', role: 'core', rationale: 'Tongue atrophy is a hallmark of lower motor neuron involvement.', reference: 'duffyMsd' },
      { signCode: 'om-fasciculations', domainCode: 'oral-motor', role: 'core', rationale: 'Fasciculations indicate lower motor neuron degeneration.', reference: 'duffyMsd' },
      { signCode: 'art-imprecise-consonants', domainCode: 'articulation', role: 'supporting', rationale: 'Imprecise consonants commonly accompany weakness of the articulators.', reference: 'ashaPerceptual' },
      { signCode: 'om-bilateral-facial-weakness', domainCode: 'oral-motor', role: 'supporting', rationale: 'Bilateral facial weakness is consistent with cranial-nerve involvement in flaccid dysarthria.', reference: 'duffyMsd' },
      { signCode: 'resp-short-phrase-length', domainCode: 'respiration', role: 'supporting', rationale: 'Short phrases occur with inefficient laryngeal closure and air wastage.', reference: 'ashaPerceptual' },
      { signCode: 'phon-harsh-voice', domainCode: 'phonation', role: 'supporting', rationale: 'Harsh voice quality is a frequent associated phonatory finding.', reference: 'ashaPerceptual' },
    ],
    contra: [
      { signCode: 'phon-strained-strangled', domainCode: 'phonation', rationale: 'Strained-strangled phonation indicates hyperadduction typical of spastic rather than flaccid dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'om-normal-oral-motor', domainCode: 'oral-motor', rationale: 'A normal oral-motor examination argues against a flaccid (LMN) pattern.', reference: 'duffyMsd' },
    ],
    assessmentPoints: [
      { ar: 'فحص الحنك الرخو والبلعوم لعدم الكفاءة', fr: 'Examen du voile et du pharynx (insuffisance vélopharyngée)', en: 'Examine velopharyngeal competence' },
      { ar: 'تقييم إغلاق الحنجرة وتسرب الهواء', fr: 'Évaluer la fermeture glottique et la fuite d’air', en: 'Assess glottal closure and air escape' },
      { ar: 'فحص اللسان (ضمور، تقلصات حزمية)', fr: 'Examen lingual (atrophie, fasciculations)', en: 'Examine the tongue (atrophy, fasciculations)' },
    ],
    differentials: ['spastic', 'uumn', 'myasthenia-fatigue-pattern'],
    references: ['duffyMsd', 'ashaAdults', 'ashaPerceptual'],
  },
  {
    code: 'spastic',
    displayName: { ar: 'التشنجي (Spastic)', fr: 'Spastique (Spastic)', en: 'Spastic' },
    etiologyGroup: 'upper-motor-bilateral',
    definition: {
      ar: 'اضطراب نطق حركي ناتج عن آفة العصبون الحركي العلوي ثنائية الجانب (شلل كاذب البصلة).',
      fr: 'Trouble moteur de la parole lié à une lésion bilatérale du motoneurone supérieur (paralysie pseudobulbaire).',
      en: 'Motor speech disorder associated with bilateral upper motor neuron involvement (pseudobulbar palsy).',
    },
    motorSpeechSystem: {
      ar: 'ضعف وبطء وتشنج في العضلات المنطوقة مع فرط المنعكسات.',
      fr: 'Faiblesse, lenteur et spasticité des muscles de la parole avec hyperréflexie.',
      en: 'Weakness, slowness and spasticity of the speech musculature with hyperreflexia.',
    },
    perceptualCharacteristics: [
      { ar: 'صوت مجهد مختنق', fr: 'Voix forcée / étranglée', en: 'Strained-strangled voice' },
      { ar: 'بطء الكلام ودقة نطق أقل', fr: 'Débit ralenti et articulation imprécise', en: 'Slow rate and imprecise articulation' },
      { ar: 'رتابة الطبقة والشدة', fr: 'Monotonie de hauteur et d’intensité', en: 'Reduced pitch and loudness variability' },
    ],
    criteria: [
      { signCode: 'phon-strained-strangled', domainCode: 'phonation', role: 'core', rationale: 'Strained-strangled voice from hyperadduction is the hallmark of spastic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'pros-slow-rate', domainCode: 'prosody', role: 'core', rationale: 'Slow rate reflects increased muscle tone and slowed movements in bilateral UMN involvement.', reference: 'ashaPerceptual' },
      { signCode: 'res-hypernasality', domainCode: 'resonance', role: 'core', rationale: 'Hypernasality occurs in spastic dysarthria from bilateral velar weakness with retained reflexes.', reference: 'ashaPerceptual' },
      { signCode: 'art-imprecise-consonants', domainCode: 'articulation', role: 'core', rationale: 'Imprecise consonants from slowed, effortful articulatory movements are characteristic.', reference: 'ashaPerceptual' },
      { signCode: 'pros-monopitch', domainCode: 'prosody', role: 'supporting', rationale: 'Reduced pitch variation accompanies spastic phonation.', reference: 'ashaPerceptual' },
      { signCode: 'pros-monoloudness', domainCode: 'prosody', role: 'supporting', rationale: 'Reduced loudness variation is a frequent prosodic finding in spastic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'phon-low-pitch', domainCode: 'phonation', role: 'supporting', rationale: 'Low pitch is commonly associated with strained spastic phonation.', reference: 'ashaPerceptual' },
      { signCode: 'om-bilateral-facial-weakness', domainCode: 'oral-motor', role: 'supporting', rationale: 'Bilateral facial weakness fits bilateral upper motor neuron involvement.', reference: 'duffyMsd' },
      { signCode: 'art-slow-alternate-motion', domainCode: 'articulation', role: 'supporting', rationale: 'Slowed AMR/SMR reflects the slowed movements of bilateral UMN disease.', reference: 'duffyMsd' },
      { signCode: 'resp-short-phrase-length', domainCode: 'respiration', role: 'supporting', rationale: 'Short breath groups occur with effortful, slow speech.', reference: 'ashaPerceptual' },
    ],
    contra: [
      { signCode: 'om-tongue-atrophy', domainCode: 'oral-motor', rationale: 'Atrophy indicates lower motor neuron involvement, arguing against a purely spastic pattern.', reference: 'duffyMsd' },
      { signCode: 'om-fasciculations', domainCode: 'oral-motor', rationale: 'Fasciculations indicate lower motor neuron involvement, arguing against a purely spastic pattern.', reference: 'duffyMsd' },
      { signCode: 'art-irregular-breakdowns', domainCode: 'articulation', rationale: 'Irregular, unpredictable breakdowns are characteristic of ataxic, not spastic, dysarthria.', reference: 'ashaPerceptual' },
    ],
    assessmentPoints: [
      { ar: 'تقييم جودة الصوت المجهد عبر مهام متواصلة', fr: 'Évaluer la voix forcée en parole continue', en: 'Assess strained voice in continuous speech' },
      { ar: 'قياس سرعة الكلام والحركات التناوبية', fr: 'Mesurer le débit et les mouvements alternatifs', en: 'Measure rate and diadochokinesis' },
      { ar: 'فحص المنعكسات الفموية (تأكيد سريري)', fr: 'Examen des réflexes oraux (confirmation clinique)', en: 'Examine oral reflexes (clinical confirmation)' },
    ],
    differentials: ['flaccid', 'uumn'],
    references: ['duffyMsd', 'ashaAdults', 'ashaPerceptual'],
  },
  {
    code: 'ataxic',
    displayName: { ar: 'الترهل الدماغي / المخيخي (Ataxic)', fr: 'Ataxique (Ataxic)', en: 'Ataxic' },
    etiologyGroup: 'cerebellar',
    definition: {
      ar: 'اضطراب نطق حركي ناتج عن آفة المخيخ أو مساراته.',
      fr: 'Trouble moteur de la parole lié à une lésion cérébelleuse ou de ses voies.',
      en: 'Motor speech disorder associated with cerebellar or cerebellar-pathway involvement.',
    },
    motorSpeechSystem: {
      ar: 'خلل تناسق حركي في العضلات المنطوقة (رجفان خطأي، توقيت غير منتظم).',
      fr: 'Incoordination motrice des muscles de la parole (erreurs rythmées, minutage irrégulier).',
      en: 'Motor incoordination of the speech musculature (timing and force errors).',
    },
    perceptualCharacteristics: [
      { ar: 'تشويه الحروف المتحركة', fr: 'Distorsion des voyelles', en: 'Distorted vowels' },
      { ar: 'انحرافات نطقية غير منتظمة', fr: 'Déviations articulatoires irrégulières', en: 'Irregular articulatory breakdowns' },
      { ar: 'إفراط التساوي النبري', fr: 'Accentuation égale / excessive', en: 'Excess and equal stress' },
    ],
    criteria: [
      { signCode: 'art-distorted-vowels', domainCode: 'articulation', role: 'core', rationale: 'Vowel distortion reflects incoordination of articulatory force and timing — characteristic of ataxic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'art-irregular-breakdowns', domainCode: 'articulation', role: 'core', rationale: 'Irregular, unpredictable articulatory breakdowns are the hallmark of cerebellar incoordination.', reference: 'ashaPerceptual' },
      { signCode: 'pros-equal-stress-excess', domainCode: 'prosody', role: 'core', rationale: 'Excess and equal stress (scanning speech) is a defining prosodic sign of ataxic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'pros-irregular-rate', domainCode: 'prosody', role: 'core', rationale: 'Irregular rate reflects impaired timing regulation by the cerebellum.', reference: 'ashaPerceptual' },
      { signCode: 'pros-slow-rate', domainCode: 'prosody', role: 'supporting', rationale: 'Rate is often slow in cerebellar dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'phon-loudness-varability-excess', domainCode: 'phonation', role: 'supporting', rationale: 'Excess, forceful loudness variability ("explosive" quality) is associated with ataxic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'art-imprecise-alternate-motion', domainCode: 'articulation', role: 'supporting', rationale: 'AMR/SMR are often irregular in rhythm and imprecise.', reference: 'duffyMsd' },
      { signCode: 'art-imprecise-consonants', domainCode: 'articulation', role: 'supporting', rationale: 'Consonant imprecision is common though less characteristic than vowel distortion.', reference: 'ashaPerceptual' },
    ],
    contra: [
      { signCode: 'phon-strained-strangled', domainCode: 'phonation', rationale: 'Strained-strangled phonation indicates spastic hyperadduction, arguing against ataxic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'om-fasciculations', domainCode: 'oral-motor', rationale: 'Fasciculations indicate lower motor neuron involvement, arguing against a cerebellar pattern.', reference: 'duffyMsd' },
    ],
    assessmentPoints: [
      { ar: 'تقييم انتظام AMR/SMR (الإيقاع والتوقيت)', fr: 'Évaluer la régularité des AMR/SMR (rythme, minutage)', en: 'Assess AMR/SMR regularity (rhythm, timing)' },
      { ar: 'الإنصات لتساوي النبر في النص المتواصل', fr: 'Repérer l’accentuation égale en parole continue', en: 'Listen for equal stress in connected speech' },
      { ar: 'ملاحظة تقلب الشدة والصوت الانفجاري', fr: 'Observer la variabilité d’intensité (qualité explosive)', en: 'Observe loudness variability (explosive quality)' },
    ],
    differentials: ['hyperkinetic', 'spastic'],
    references: ['duffyMsd', 'ashaAdults', 'ashaPerceptual'],
  },
  {
    code: 'hypokinetic',
    displayName: { ar: 'نقص الحركة (Hypokinetic)', fr: 'Hypocinétique (Hypokinetic)', en: 'Hypokinetic' },
    etiologyGroup: 'basal-ganglia',
    definition: {
      ar: 'اضطراب نطق حركي مرتبط بنقص الحركة (كما في مرض باركنسون).',
      fr: 'Trouble moteur de la parole associé à l’hypocinésie (p. ex. maladie de Parkinson).',
      en: 'Motor speech disorder associated with hypokinesia (as in Parkinson’s disease).',
    },
    motorSpeechSystem: {
      ar: 'تيبس وقلّة حركة وتأخر بدء الحركة في العضلات المنطوقة.',
      fr: 'Rigidité, réduction de l’amplitude et difficulté d’initiation des mouvements de la parole.',
      en: 'Rigidity, reduced movement amplitude and initiation difficulty of the speech musculature.',
    },
    perceptualCharacteristics: [
      { ar: 'ضعف النبر والرتابة الطبقية والشدة', fr: 'Réduction de l’accentuation, monopitch, monoloudness', en: 'Reduced stress, monopitch, monoloudness' },
      { ar: 'سرعة كلام متسارعة / رشقات', fr: 'Débit accéléré / précipitations', en: 'Accelerated rate / rushes' },
      { ar: 'شدة صوت منخفضة', fr: 'Intensité vocale réduite', en: 'Reduced loudness' },
    ],
    criteria: [
      { signCode: 'pros-reduced-stress', domainCode: 'prosody', role: 'core', rationale: 'Reduced lexical and sentential stress is a defining prosodic sign of hypokinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'pros-monopitch', domainCode: 'prosody', role: 'core', rationale: 'Monopitch reflects reduced pitch variation characteristic of hypokinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'pros-monoloudness', domainCode: 'prosody', role: 'core', rationale: 'Monoloudness is a characteristic prosodic sign of hypokinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'pros-fast-rate', domainCode: 'prosody', role: 'core', rationale: 'Accelerated rate with rushes is characteristic of hypokinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'phon-low-pitch', domainCode: 'phonation', role: 'supporting', rationale: 'Reduced pitch level and range commonly accompany hypokinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'resp-short-phrase-length', domainCode: 'respiration', role: 'supporting', rationale: 'Short phrases can occur with reduced speech amplitude.', reference: 'ashaPerceptual' },
      { signCode: 'art-imprecise-consonants', domainCode: 'articulation', role: 'supporting', rationale: 'Consonant imprecision occurs with reduced articulatory amplitude (errors typically consistent).', reference: 'ashaPerceptual' },
      { signCode: 'art-imprecise-alternate-motion', domainCode: 'articulation', role: 'supporting', rationale: 'AMR/SMR may be rapid with reduced amplitude and breakdown.', reference: 'duffyMsd' },
      { signCode: 'phon-hoarse-rough-voice', domainCode: 'phonation', role: 'supporting', rationale: 'Hoarse, rough phonation is a frequent associated finding.', reference: 'ashaPerceptual' },
    ],
    contra: [
      { signCode: 'om-tongue-atrophy', domainCode: 'oral-motor', rationale: 'Atrophy indicates lower motor neuron involvement, arguing against hypokinetic dysarthria.', reference: 'duffyMsd' },
      { signCode: 'om-fasciculations', domainCode: 'oral-motor', rationale: 'Fasciculations indicate lower motor neuron involvement, arguing against hypokinetic dysarthria.', reference: 'duffyMsd' },
      { signCode: 'art-irregular-breakdowns', domainCode: 'articulation', rationale: 'Irregular, unpredictable breakdowns are typical of ataxic rather than hypokinetic dysarthria.', reference: 'ashaPerceptual' },
    ],
    assessmentPoints: [
      { ar: 'قياس الشدة الصوتية في المهام المتواصلة', fr: 'Mesurer l’intensité vocale en parole continue', en: 'Measure vocal loudness in continuous speech' },
      { ar: 'تقييم النبر والرتابة الطبقية/الشدة', fr: 'Évaluer l’accentuation et les monotonies', en: 'Assess stress and pitch/loudness monotony' },
      { ar: 'ملاحظة تسارع الكلام والرشقات', fr: 'Repérer le débit accéléré et les précipitations', en: 'Observe accelerated rate and rushes' },
    ],
    differentials: ['hyperkinetic', 'spastic'],
    references: ['duffyMsd', 'ashaAdults', 'ashaPerceptual'],
  },
  {
    code: 'hyperkinetic',
    displayName: { ar: 'فرط الحركة (Hyperkinetic)', fr: 'Hypercinétique (Hyperkinetic)', en: 'Hyperkinetic' },
    etiologyGroup: 'basal-ganglia',
    definition: {
      ar: 'اضطراب نطق حركي مرتبط بحركات لاإرادية مفرطة (خلل التوتر العضلي، الرقاص، التكات).',
      fr: 'Trouble moteur de la parole associé à des mouvements involontaires excessifs (dystonie, chorée, tics).',
      en: 'Motor speech disorder associated with excess involuntary movements (dystonia, chorea, tics).',
    },
    motorSpeechSystem: {
      ar: 'حركات لاإرادية غير منتظمة تقطع أو تشوه إنتاج الكلام.',
      fr: 'Mouvements involontaires irréguliers interrompant ou déformant la parole.',
      en: 'Irregular involuntary movements interrupting or distorting speech.',
    },
    perceptualCharacteristics: [
      { ar: 'تقلب مفرط في الشدة والطبقة', fr: 'Variations excessives d’intensité et de hauteur', en: 'Excess loudness and pitch variability' },
      { ar: 'انقطاعات صوتية وتوقفات', fr: 'Cassures et arrêts phonatoires', en: 'Pitch breaks and phonation stoppages' },
      { ar: 'دقة نطق متقلبة / تشوهات متقطعة', fr: 'Précision articulatoire fluctuante / distorsions intermittentes', en: 'Fluctuating articulatory precision / intermittent distortions' },
    ],
    criteria: [
      { signCode: 'phon-pitch-breaks', domainCode: 'phonation', role: 'core', rationale: 'Sudden pitch breaks from involuntary movements are characteristic of hyperkinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'pros-excess-loudness-variation', domainCode: 'prosody', role: 'core', rationale: 'Excess loudness variation reflects involuntary respiratory-laryngeal force changes.', reference: 'ashaPerceptual' },
      { signCode: 'phon-phonation-breaks', domainCode: 'phonation', role: 'core', rationale: 'Voice stoppages from involuntary movements are characteristic of hyperkinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'phon-loudness-varability-excess', domainCode: 'phonation', role: 'core', rationale: 'Unpredictable loudness swings are characteristic of hyperkinetic dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'art-irregular-breakdowns', domainCode: 'articulation', role: 'supporting', rationale: 'Articulation is intermittently disrupted by the involuntary movements.', reference: 'ashaPerceptual' },
      { signCode: 'pros-irregular-rate', domainCode: 'prosody', role: 'supporting', rationale: 'Rate fluctuates as movements intrude on speech.', reference: 'ashaPerceptual' },
      { signCode: 'phon-voice-tremor', domainCode: 'phonation', role: 'supporting', rationale: 'Voice tremor may accompany hyperkinetic movement disorders.', reference: 'ashaPerceptual' },
      { signCode: 'art-distorted-vowels', domainCode: 'articulation', role: 'supporting', rationale: 'Intermittent vowel distortions occur as movements interrupt articulation.', reference: 'ashaPerceptual' },
    ],
    contra: [
      { signCode: 'pros-reduced-stress', domainCode: 'prosody', rationale: 'Reduced stress is typical of hypokinetic dysarthria and argues against a hyperkinetic pattern.', reference: 'ashaPerceptual' },
      { signCode: 'om-tongue-atrophy', domainCode: 'oral-motor', rationale: 'Atrophy indicates lower motor neuron involvement, arguing against hyperkinetic dysarthria.', reference: 'duffyMsd' },
    ],
    assessmentPoints: [
      { ar: 'ملاحظة الحركات اللاإرادية أثناء الكلام والسكون', fr: 'Observer les mouvements involontaires en parole et au repos', en: 'Observe involuntary movements during speech and rest' },
      { ar: 'تقييم الانقطاعات الصوتية وتقلب الشدة/الطبقة', fr: 'Évaluer les cassures vocales et la variabilité d’intensité/hauteur', en: 'Assess voice breaks and loudness/pitch variability' },
      { ar: 'وصف نمط الحركة (توزيعه وتأثيره على الكلام)', fr: 'Décrire le pattern moteur (distribution et impact sur la parole)', en: 'Describe the movement pattern (distribution, speech impact)' },
    ],
    differentials: ['ataxic', 'hypokinetic'],
    references: ['duffyMsd', 'ashaAdults', 'ashaPerceptual'],
  },
  {
    code: 'uumn',
    displayName: { ar: 'العصبون العلوي أحادي الجانب (UUMN)', fr: 'Motoneurone supérieur unilatéral (UUMN)', en: 'Unilateral Upper Motor Neuron (UUMN)' },
    etiologyGroup: 'upper-motor-unilateral',
    definition: {
      ar: 'اضطراب نطق حركي ناتج عن آفة عصبون حركي علوي أحادية الجانب.',
      fr: 'Trouble moteur de la parole lié à une lésion unilatérale du motoneurone supérieur.',
      en: 'Motor speech disorder associated with a unilateral upper motor neuron lesion.',
    },
    motorSpeechSystem: {
      ar: 'ضعف أحادي الجانب في العضلات المنطوقة السفلية للوجه واللسان (التعصيب الثنائي يحفظ البلعوم غالباً).',
      fr: 'Faiblesse unilatérale des muscles inférieurs de la parole (face, langue) ; le double innervation préserve souvent le voile.',
      en: 'Unilateral weakness of the lower face and tongue speech muscles; bilateral velar innervation often preserves resonance.',
    },
    perceptualCharacteristics: [
      { ar: 'دقة نطق أقل (خفيفة إلى متوسطة)', fr: 'Articulation imprécise (légère à modérée)', en: 'Imprecise articulation (mild-moderate)' },
      { ar: 'ضعف وجهي/لساني أحادي الجانب', fr: 'Faiblesse faciale/linguale unilatérale', en: 'Unilateral facial / tongue weakness' },
      { ar: 'صوت أجش مجهد خفيف', fr: 'Voix éraillée / légèrement forcée', en: 'Harsh-mildly strained voice' },
    ],
    criteria: [
      { signCode: 'om-facial-weakness-uni', domainCode: 'oral-motor', role: 'core', rationale: 'Unilateral lower facial weakness is a defining physical sign of UUMN dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'om-tongue-weakness-uni', domainCode: 'oral-motor', role: 'core', rationale: 'Unilateral tongue weakness is a defining physical sign of UUMN dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'art-imprecise-consonants', domainCode: 'articulation', role: 'core', rationale: 'Imprecise consonants (usually mild-moderate) are the most common perceptual sign of UUMN dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'art-slow-alternate-motion', domainCode: 'articulation', role: 'supporting', rationale: 'Slowed AMR/SMR on the weak side is a typical UUMN finding.', reference: 'duffyMsd' },
      { signCode: 'phon-strained-strangled', domainCode: 'phonation', role: 'supporting', rationale: 'Mild harshness or strain may occur in UUMN dysarthria.', reference: 'ashaPerceptual' },
      { signCode: 'phon-harsh-voice', domainCode: 'phonation', role: 'supporting', rationale: 'Harsh voice quality is a common UUMN phonatory finding.', reference: 'ashaPerceptual' },
      { signCode: 'pros-slow-rate', domainCode: 'prosody', role: 'supporting', rationale: 'Rate may be mildly slowed in UUMN dysarthria.', reference: 'ashaPerceptual' },
    ],
    contra: [
      { signCode: 'om-tongue-atrophy', domainCode: 'oral-motor', rationale: 'Atrophy indicates lower motor neuron involvement, arguing against UUMN dysarthria.', reference: 'duffyMsd' },
      { signCode: 'om-fasciculations', domainCode: 'oral-motor', rationale: 'Fasciculations indicate lower motor neuron involvement, arguing against UUMN dysarthria.', reference: 'duffyMsd' },
    ],
    assessmentPoints: [
      { ar: 'فحص الوجه واللسان ومقارنة الجانبين', fr: 'Examen facial et lingual comparatif', en: 'Compare facial and tongue function side-to-side' },
      { ar: 'قياس AMR/SMR ومقارنة الدقة بين الجانبين', fr: 'Mesurer et comparer les AMR/SMR', en: 'Measure and compare AMR/SMR precision' },
      { ar: 'تقييم دقة الحروف الساكنة في الكلام المتواصل', fr: 'Évaluer la précision des consonnes en parole continue', en: 'Assess consonant precision in connected speech' },
    ],
    differentials: ['spastic', 'flaccid'],
    references: ['duffyMsd', 'ashaAdults', 'ashaPerceptual'],
  },
];

export function profileByCode(code: string): SubtypeProfile | undefined {
  return SUBTYPE_PROFILES.find((p) => p.code === code);
}

/** Fixed type identifiers for clinician decisions (includes the non-profile categories). */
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

export type ClassificationType = (typeof CLASSIFICATION_TYPES)[number];

export const TYPE_DISPLAY_NAMES: Record<ClassificationType, { ar: string; fr: string; en: string }> = {
  flaccid: { ar: 'الرخو', fr: 'Flasque', en: 'Flaccid' },
  spastic: { ar: 'التشنجي', fr: 'Spastique', en: 'Spastic' },
  ataxic: { ar: 'المخيخي', fr: 'Ataxique', en: 'Ataxic' },
  hypokinetic: { ar: 'نقص الحركة', fr: 'Hypocinétique', en: 'Hypokinetic' },
  hyperkinetic: { ar: 'فرط الحركة', fr: 'Hypercinétique', en: 'Hyperkinetic' },
  uumn: { ar: 'العصبون العلوي أحادي الجانب', fr: 'Motoneurone supérieur unilatéral', en: 'Unilateral Upper Motor Neuron' },
  mixed: { ar: 'مختلط', fr: 'Mixte', en: 'Mixed' },
  undetermined: { ar: 'غير محدد', fr: 'Indéterminé', en: 'Undetermined' },
};
