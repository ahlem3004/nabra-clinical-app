import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StructuredFindingsPanel } from './FindingsPanel';
import { DEMO_ASSESSMENT_ID, routePaths, statusText } from '../../navigation/routes';
import type { ClinicalStatus } from '../../types/clinical';
import {
  ActionButton,
  CheckField,
  CheckboxGroupField,
  ChoiceField,
  FormTextField,
  InlineNotice,
  RadioGroupField,
  StatusChoices,
} from '../components/ClinicalControls';
import {
  FICHE_QUESTION_IDS,
  ORAL_MOTOR_CRITERIA,
  ORAL_MOTOR_EXERCISES,
  ORAL_MOTOR_SEQUENCES,
  PHONATION_INTENSITY_OPTIONS,
  PHONATION_PITCH_OPTIONS,
  PHONATION_QUALITY_OPTIONS,
  RESPIRATION_COORDINATION_QUESTIONS,
  RESPIRATION_REST_OPTIONS,
  RESONANCE_EMISSION_OPTIONS,
  RESONANCE_NASALITY_OPTIONS,
  ficheQuestionIdsForModule,
  hasFicheEntriesForModule,
  isFicheModule,
  parseMultiSelection,
  toggleMultiSelection,
  validatePhonationDuration,
  type FicheModuleId,
} from '../state/ficheEvaluationSchema';
import {
  fichePart2QuestionIdsForModule,
  hasFichePart2EntriesForModule,
  isFichePart2Module,
  type FichePart2ModuleId,
} from '../state/ficheEvaluationPart2Schema';
import {
  ArticulationPages1011Section,
  AutomaticSpeechPage16Section,
  IntelligibilityPage18Section,
  NonwordRepetitionSection,
  ProsodyPage15Section,
  SpontaneousSpeechPage17Section,
} from './FichePart2Sections';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { Icon, type IconName } from '../components/Icon';
import { useTranslation, useWindowWidth } from '../components/LocaleHelpers';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { APP_MODE } from '../state/appMode';

export type ModuleId =
  | 'oral-motor'
  | 'respiration'
  | 'phonation'
  | 'resonance'
  | 'articulation'
  | 'prosody'
  | 'intelligibility'
  | 'clinical-signs';

type FieldDef = {
  id: string;
  label: string;
  kind?: 'status' | 'text' | 'number' | 'note' | 'check' | 'choice';
  placeholder?: string;
  options?: string[];
  helper?: string;
};
type GroupDef = { title: string; fields: FieldDef[] };
type ModuleDef = {
  id: ModuleId;
  number: string;
  title: string;
  french?: string;
  description: string;
  groups: GroupDef[];
  audio?: boolean;
  tabs?: string[];
};

export const MODULES: ModuleDef[] = [
  { id: 'oral-motor', number: '01', title: 'الحركة الفموية الوجهية', french: 'Motricité oro-faciale', description: 'توثيق المشاهدات الحركية الفموية الوجهية حسب المنطقة التشريحية، دون تفسير آلي.', groups: [{ title: 'الشفاه • Lèvres', fields: [{ id: 'amplitude', label: 'سعة الحركة (Amplitude)', kind: 'status' }, { id: 'speed', label: 'السرعة (Vitesse)', kind: 'status' }, { id: 'coordination', label: 'التنسيق (Coordination)', kind: 'status' }, { id: 'strength', label: 'القوة العضلية / التوتر العضلي', kind: 'status' }, { id: 'asymmetry', label: 'الضعف / عدم التناظر / الضمور', kind: 'status' }, { id: 'involuntary', label: 'التقلصات الحزمية / الحركات اللاإرادية', kind: 'status' }, { id: 'notes', label: 'ملاحظات سريرية خاصة بهذه المنطقة', kind: 'note', placeholder: 'دوّن الملاحظات السريرية الوصفية لهذه المنطقة التشريحية...' }] }] },
  { id: 'respiration', number: '02', title: 'التنفس', french: 'Respiration', description: 'سجّل الحالة السريرية والقياسات الوصفية كما رصدها المختص أثناء المهمة.', audio: true, groups: [
    { title: '01 — التحكم التنفسي', fields: [{ id: 'control', label: 'حالة التحكم التنفسي', kind: 'status' }] },
    { title: '02 — مدة الزفير', fields: [{ id: 'expiration', label: 'مدة الزفير (ثانية)', kind: 'number', placeholder: 'مثال: 8.5', helper: 'قيمة يدوّنها المختص؛ لا تُفسّر تلقائياً.' }] },
    { title: '03 — الصوت أثناء الزفير', fields: [{ id: 'voice-expiration', label: 'الصوت أثناء الزفير', kind: 'status' }] },
    { title: '04 — التنسيق التنفسي الكلامي', fields: [{ id: 'coordination', label: 'التنسيق التنفسي الكلامي', kind: 'status' }] },
    { title: '05 — المقاطع / الكلمات في النفس', fields: [{ id: 'syllables', label: 'عدد المقاطع في النفس', kind: 'number', placeholder: 'مثال: 12' }, { id: 'words', label: 'عدد الكلمات في النفس', kind: 'number', placeholder: 'مثال: 7' }] },
    { title: '06 — الانقطاعات وعدم الاستقرار', fields: [{ id: 'interruptions', label: 'الانقطاعات وعدم الاستقرار', kind: 'status' }, { id: 'notes', label: 'الملاحظة السريرية والنتيجة', kind: 'note', placeholder: 'صف الانقطاعات الملاحظة أثناء التنفس والكلام...' }, { id: 'additional', label: 'ملاحظات إضافية (اختياري)', kind: 'note', placeholder: 'ظروف الفحص أو ملاحظات المختص...' }] },
  ] },
  { id: 'phonation', number: '03', title: 'التصويت والصوت', french: 'Phonation / Voix', description: 'افصل الملاحظة الإدراكية عن أي قياس صوتي. التسجيل الفعلي والتحليل في شاشة التسجيل الصوتي المخصصة.', audio: true, tabs: ['الملاحظات السريرية', 'التسجيل الصوتي', 'التحليل الصوتي (DSP)'], groups: [
    { title: 'الملاحظات السريرية', fields: [{ id: 'quality', label: 'جودة الصوت (Qualité vocale)', kind: 'status' }, { id: 'volume-pitch', label: 'شدة الصوت / طبقة الصوت / الاستمرارية', kind: 'status' }, { id: 'hoarse-tremor', label: 'البحة / الرجفان / الإجهاد الصوتي', kind: 'status' }, { id: 'duration', label: 'مدة التصويت المستمر وتغيرات الكلام', kind: 'status' }, { id: 'observation', label: 'النتيجة أو الملاحظة السريرية', kind: 'note', placeholder: 'النتيجة أو الملاحظة السريرية...' }, { id: 'continuous-notes', label: 'ملاحظات حول تغيرات الصوت أثناء الحديث المتواصل', kind: 'note', placeholder: 'ملاحظات سريرية اختيارية حول تغيرات الصوت أثناء الحديث المتواصل...' }] },
    { title: 'التسجيل الصوتي الاختياري', fields: [{ id: 'recording-consent', label: 'موافقة التسجيل الصوتي موثقة', kind: 'check' }, { id: 'recording-condition', label: 'مدة التسجيل / وصف العينة', kind: 'text', placeholder: 'المدة بالثواني (عند القياس) أو ملاحظة...' }] },
    { title: 'التحليل الصوتي (DSP)', fields: [{ id: 'dsp-note', label: 'حالة التحليل الصوتي', kind: 'text', placeholder: 'القياسات الفعلية مرتبطة بالتسجيل — راجع شاشة التسجيل الصوتي المخصصة.' }] },
  ] },
  { id: 'resonance', number: '04', title: 'الرنين الصوتي', french: 'Résonance', description: 'تسجيل إدراكي للأخصائي وقياسات آلية اختيارية عند توفر جهاز متخصص.', groups: [
    { title: 'عناصر التقييم السريري للرنين', fields: [{ id: 'hypernasality', label: 'فرط الأنفية (Hypernasalité)', kind: 'status' }, { id: 'hyper-note', label: 'ملاحظة فرط الأنفية', kind: 'note', placeholder: 'الملاحظة السريرية المباشرة لفرط الأنفية...' }, { id: 'hyponasality', label: 'نقص الأنفية (Hyponasalité)', kind: 'status' }, { id: 'hypo-note', label: 'ملاحظة نقص الأنفية', kind: 'note', placeholder: 'الملاحظة السريرية المباشرة لنقص الأنفية...' }, { id: 'nasal-emission', label: 'تسرب الهواء من الأنف (Échappement)', kind: 'status' }, { id: 'emission-note', label: 'ملاحظة تسرب الهواء الأنفي', kind: 'note', placeholder: 'الملاحظة السريرية لتسرب الهواء الأنفي أثناء الفحص...' }, { id: 'coordination', label: 'التنسيق بين الرنين والكلام', kind: 'status' }, { id: 'coordination-note', label: 'وصف التنسيق', kind: 'note', placeholder: 'توصيف التنسيق بين الرنين وإنتاج الكلام...' }, { id: 'professional-notes', label: 'ملاحظات مهنية إضافية للأخصائي', kind: 'note', placeholder: 'أدخل أي ملاحظات سريرية إضافية حول سلوك الرنين...' }] },
    { title: 'القياسات الآلية للرنين (اختياري)', fields: [{ id: 'nasometer', label: 'يتوفر جهاز Nasometer أو معدات متخصصة', kind: 'check' }, { id: 'oral-nasalance', label: 'مقطع فموي — Nasalance (%)', kind: 'number', placeholder: '—' }, { id: 'nasal-nasalance', label: 'مقطع أنفي — Nasalance (%)', kind: 'number', placeholder: '—' }, { id: 'device', label: 'الجهاز / المرجع المرفق', kind: 'text', placeholder: 'اسم الجهاز أو رقم الملف...' }] },
  ] },
  { id: 'articulation', number: '05', title: 'النطق ومخارج الأصوات', french: 'Articulation', description: 'توثيق دقة إنتاج الحروف وأنواع الأخطاء كما لاحظها المختص.', audio: true, tabs: ['النطق والمقاطع (10–11)', 'تكرار اللا كلمات (12–14)', 'التسجيل الصوتي'], groups: [
    { title: 'أولاً: إنتاج الحروف المتحركة', fields: [{ id: 'vowel-accuracy', label: 'دقة نطق الحروف المتحركة', kind: 'status' }, { id: 'vowels-affected', label: 'الحروف المتحركة المتأثرة', kind: 'text', placeholder: 'أمثلة الحروف المتحركة أو الكلمات المتأثرة (اختياري)...' }] },
    { title: 'ثانياً: إنتاج الحروف الساكنة', fields: [{ id: 'consonant-accuracy', label: 'دقة نطق الحروف الساكنة', kind: 'status' }, { id: 'consonants-affected', label: 'الحروف الساكنة المتأثرة', kind: 'text', placeholder: 'أمثلة الحروف الساكنة أو الكلمات المتأثرة...' }] },
    { title: 'ثالثاً: أنواع الأخطاء النطقية', fields: [{ id: 'omissions', label: 'حذف الأصوات (Omissions)', kind: 'status' }, { id: 'omission-examples', label: 'الأصوات المحذوفة', kind: 'text', placeholder: 'الأصوات المحذوفة (Omissions)...' }, { id: 'substitutions', label: 'استبدال الأصوات (Substitutions)', kind: 'status' }, { id: 'substitution-examples', label: 'الأصوات المستبدلة', kind: 'text', placeholder: 'الأصوات المستبدلة (Substitutions)...' }, { id: 'distortions', label: 'تشويه الأصوات (Distorsions)', kind: 'status' }, { id: 'distortion-examples', label: 'الأصوات المشوهة', kind: 'text', placeholder: 'الأصوات المشوهة (Distorsions)...' }] },
    { title: 'رابعاً: ملاحظات الحركات النطقية', fields: [{ id: 'slow', label: 'بطء النطق', kind: 'status' }, { id: 'irregular', label: 'عدم انتظام النطق', kind: 'status' }, { id: 'motor-accuracy', label: 'دقة الحركات النطقية', kind: 'status' }, { id: 'articulation-notes', label: 'ملاحظات نطقية إضافية', kind: 'note', placeholder: 'ملاحظات نطقية إضافية...' }] },
    { title: 'تسجيل المهمة (اختياري)', fields: [{ id: 'recording-consent', label: 'تم التحقق من موافقة المريض على التسجيل الصوتي الاختياري', kind: 'check' }] },
  ] },
  { id: 'prosody', number: '06', title: 'التنغيم والإيقاع', french: 'Prosodie', description: 'سجّل خصائص السرعة والإيقاع والتنغيم والوقفات دون استنتاجات آلية.', audio: true, tabs: ['التنغيم وDDK (15)', 'السلاسل الآلية (16)', 'التسجيل و DSP'], groups: [
    { title: '1. سرعة الكلام والإيقاع', fields: [{ id: 'speech-rate', label: 'سرعة الكلام', kind: 'status' }, { id: 'rhythm', label: 'الإيقاع', kind: 'status' }, { id: 'rate-notes', label: 'أمثلة أو ملاحظات أثناء الكلام', kind: 'text', placeholder: 'أمثلة ملاحظة أثناء الكلام (اختياري)...' }] },
    { title: '2. التنغيم والنبر والتشديد', fields: [{ id: 'intonation', label: 'التنغيم', kind: 'status' }, { id: 'stress', label: 'النبر والتشديد', kind: 'status' }, { id: 'intonation-low', label: 'انخفاض تنوع التنغيم', kind: 'status' }, { id: 'stress-pattern', label: 'نبر مفرط أو متساوٍ (عند الملاحظة)', kind: 'status' }] },
    { title: '3. الوقفات', fields: [{ id: 'pauses', label: 'الوقفات أثناء الكلام', kind: 'status' }, { id: 'pause-examples', label: 'مواضع الوقفات الملاحظة', kind: 'text', placeholder: 'أمثلة مواضع الوقفات الملاحظة...' }, { id: 'unusual-pauses', label: 'وقفات غير معتادة', kind: 'status' }] },
    { title: '4. الملخص السريري والملاحظات', fields: [{ id: 'prosody-disorder', label: 'اضطراب التنغيم', kind: 'status' }, { id: 'slow-rate', label: 'بطء سرعة الكلام', kind: 'status' }, { id: 'fast-rate', label: 'تسارع سرعة الكلام', kind: 'status' }, { id: 'irregular-rate', label: 'عدم انتظام سرعة الكلام', kind: 'status' }, { id: 'irregular-rhythm', label: 'عدم انتظام الإيقاع', kind: 'status' }, { id: 'summary', label: 'ملخص الملاحظات السريرية للتنغيم والإيقاع', kind: 'note', placeholder: 'ملخص الملاحظات السريرية...' }, { id: 'other', label: 'ملاحظات تنغيمية وإيقاعية أخرى', kind: 'note', placeholder: 'ملاحظات تنغيمية وإيقاعية أخرى...' }] },
    { title: 'التسجيل الصوتي المرتبط', fields: [{ id: 'recording-consent', label: 'موافقة التسجيل الصوتي موثقة', kind: 'check' }] },
  ] },
  { id: 'intelligibility', number: '07', title: 'وضوح الكلام', french: 'Intelligibilité', description: 'توثيق إدراك المختص والمستمع، وربط أي توثيق كمي ببروتوكول محدد يختاره المختص.', audio: true, tabs: ['وضوح الكلام (18)', 'الكلام التلقائي (17)', 'مهمة التسجيل'], groups: [
    { title: '1. الوضوح العام للكلام', fields: [{ id: 'global', label: 'الفهم العام للكلام', kind: 'status' }, { id: 'global-notes', label: 'أمثلة سهولة فهم الكلام', kind: 'text', placeholder: 'سهولة فهم كلام المريض والأمثلة السريرية الملاحظة...' }] },
    { title: '2. فهم الكلمات والجمل', fields: [{ id: 'words-understood', label: 'الكلمات المفهومة', kind: 'status' }, { id: 'word-notes', label: 'ملاحظات الكلمات المفردة', kind: 'text', placeholder: 'ملاحظات أو أمثلة حول فهم الكلمات المفردة...' }, { id: 'sentences-understood', label: 'الجمل المفهومة', kind: 'status' }, { id: 'sentence-notes', label: 'ملاحظات الجمل المتواصلة', kind: 'text', placeholder: 'ملاحظات أو أمثلة حول فهم الجمل المتواصلة...' }] },
    { title: '3. مجهود المستمع', fields: [{ id: 'listener-effort', label: 'المجهود اللازم لفهم الكلام', kind: 'status' }, { id: 'repetition', label: 'يحتاج المستمع إلى إعادة أو تكرار الكلام لفهمه', kind: 'status' }, { id: 'effort-notes', label: 'وصف المجهود الإضافي', kind: 'text', placeholder: 'توصيف المجهود الإضافي المطلوب من المستمع...' }] },
    { title: '4. تغير الوضوح والسياق', fields: [{ id: 'context-variation', label: 'تغير وضوح الكلام حسب الموقف', kind: 'status' }, { id: 'context-notes', label: 'اختلاف السياقات', kind: 'text', placeholder: 'حوار مباشر، قراءة، إرهاق، ضوضاء...' }] },
    { title: '5. التوثيق الكمي الاختياري وملاحظات المختص', fields: [{ id: 'protocol', label: 'البروتوكول المعتمد / المصدر', kind: 'text', placeholder: 'اسم البروتوكول السريري المعتمد...' }, { id: 'presented-words', label: 'عدد الكلمات المقدمة', kind: 'number', placeholder: '—' }, { id: 'correct-words', label: 'الكلمات المفهومة صحيحاً', kind: 'number', placeholder: '—' }, { id: 'interpretation', label: 'التفسير السريري للأخصائي', kind: 'note', placeholder: 'ملاحظات المختص والملخص السريري لوضوح الكلام...' }] },
    { title: 'ربط عينة صوتية بالمهمة', fields: [{ id: 'recording-consent', label: 'موافقة التسجيل الصوتي موثقة', kind: 'check' }, { id: 'record-ref', label: 'مرجع التسجيل أو وصف المهمة', kind: 'text', placeholder: 'مرجع التسجيل أو وصف المهمة...' }] },
  ] },
  { id: 'clinical-signs', number: '08', title: 'ملخص العلامات السريرية', french: 'Synthèse des signes cliniques', description: 'مراجعة العناصر الموثقة والناقصة مع مصدر كل ملاحظة؛ الخلاصة المهنية تُكتب يدوياً.', groups: [{ title: 'مراجعة العلامات السريرية', fields: [{ id: 'summary-note', label: 'ملخص وصفي للمشاهدات السريرية', kind: 'note', placeholder: 'اكتب ملخصاً وصفياً مع الإشارة إلى مصادر الملاحظة...' }, { id: 'missing-items', label: 'عناصر لم يتم تقييمها أو معلومات ناقصة', kind: 'note', placeholder: 'دوّن العناصر غير المقيّمة أو التي تحتاج متابعة...' }, { id: 'professional-conclusion', label: 'قراءة المختص المهنية (اختياري)', kind: 'note', placeholder: 'قراءة مهنية مستقلة بعد مراجعة الملف، دون توليد آلي...' }] }] },
];

const initialDemoStatus: Record<ModuleId, 'completed' | 'inProgress' | 'notStarted' | 'notAssessed'> = {
  'oral-motor': 'completed',
  'respiration': 'completed',
  'phonation': 'inProgress',
  'resonance': 'inProgress',
  'articulation': 'notStarted',
  'prosody': 'notStarted',
  'intelligibility': 'notAssessed',
  'clinical-signs': 'notStarted',
};

function initialStatusFor(assessmentId: string, moduleId: ModuleId) {
  return assessmentId === DEMO_ASSESSMENT_ID ? initialDemoStatus[moduleId] : ('notStarted' as const);
}

export function ClinicalWorkspaceScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const width = useWindowWidth();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { patients, assessments, moduleStatuses } = useDemoClinicalStore();
  const IS_API_MODE = APP_MODE === 'api';
  // Frontend-audit fix (API mode): a deep link to an unknown/still-loading
  // assessment used to crash on the empty list (assessment.patientId of
  // undefined) or silently substitute the FIRST assessment's data under the
  // requested URL. API mode now renders an honest notice instead; demo mode
  // keeps its legacy fallback untouched.
  const assessment =
    assessments.find((item) => item.id === assessmentId) ??
    (IS_API_MODE ? undefined : assessments[0]);
  const desktop = width >= 1200;

  // Data-elimination fix: the API-mode not-found guard MUST run BEFORE any
  // patient/assessment cross-reference — the previous order evaluated
  // `(undefined).patientId` inside patients.find(...) and crashed whenever
  // the store already held at least one assessment but the requested id was
  // unknown (e.g. a stale deep link). No patients[0] substitution in API mode.
  if (IS_API_MODE && !assessment) {
    return (
      <WorkspaceShell
        title="التقييم السريري"
        subtitle={assessmentId}
        activeKey="assessments"
        backHref={routePaths.assessmentsList}
      >
        <InlineNotice
          tone="warning"
          text="التقييم المطلوب غير موجود في هذه العيادة. اختر تقييماً من القائمة أو عد إلى ملف المريض."
        />
        <div className="flex flex-row flex-wrap gap-2">
          <ActionButton label="عرض قائمة التقييمات" icon="clipboard-text-outline" variant="secondary" onPress={() => navigate(routePaths.assessmentsList)} />
        </div>
      </WorkspaceShell>
    );
  }
  if (IS_API_MODE && !patients.find((item) => item.id === (assessment as { patientId: string }).patientId)) {
    // Honest state: the assessment exists but its patient record is not (yet)
    // available — never substitute another patient's data.
    return (
      <WorkspaceShell
        title="التقييم السريري"
        subtitle={assessmentId}
        activeKey="assessments"
        backHref={routePaths.dashboard}
      >
        <InlineNotice
          tone="warning"
          text="جارٍ تحميل بيانات المريض أو ملف المريض غير متاح حالياً."
        />
      </WorkspaceShell>
    );
  }
  // After the guards: assessment is defined, and its real patient record is
  // loaded (demo mode keeps the legacy fallbacks untouched).
  const patient = patients.find(
    (item) => item.id === (assessment as { patientId: string }).patientId,
  ) ?? patients[0];

  return (
    <WorkspaceShell
      title="التقييم السريري"
      subtitle={
        IS_API_MODE
          ? `${patient.displayName} · ${assessmentId}`
          : `${patient.displayName} · ${assessmentId} · بيانات تجريبية`
      }
      activeKey="assessments"
      backHref={routePaths.patient(patient.id)}
    >
      {!IS_API_MODE && (
        <DemoNotice>مساحة عرض محلية. سجّل الملاحظات الوصفية.</DemoNotice>
      )}
      <PageSection title="أقسام التقييم">
        <div className="w-full min-w-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {MODULES.map((module) => {
            const status = moduleStatuses[`${assessmentId}:${module.id}`] ?? initialStatusFor(assessmentId, module.id);
            return (
              <button
                type="button"
                key={module.id}
                onClick={() => navigate(routePaths.module(assessmentId, module.id))}
                className={`w-full min-w-0 p-4 flex flex-col gap-[9px] rounded-[18px] border text-start cursor-pointer transition-opacity hover:opacity-90 ${
                  dark
                    ? 'border-[#35445A] bg-[#172235]/80 shadow-[0_4px_11px_rgba(0,0,0,0.2)]'
                    : 'border-white/92 bg-white/78 shadow-[0_4px_11px_rgba(15,23,42,0.04)]'
                }`}
              >
                <div className="w-full min-w-0 flex flex-row items-center justify-between gap-2">
                  <div className={`w-[38px] h-[38px] rounded-[12px] flex items-center justify-center ${dark ? 'bg-[#1D2D45]' : 'bg-[#E7F2FF]'}`}>
                    <Icon name={moduleIcon(module.id)} size={20} color={dark ? '#60A5FA' : '#0037B0'} />
                  </div>
                  <span dir="ltr" className={`font-mono-code text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                    {module.number}
                  </span>
                </div>
                <span className={`w-full min-w-0 font-semibold text-[14px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t(module.title)}
                </span>
                <span className={`w-full min-w-0 text-[10px] leading-[16px] text-start ${dark ? 'text-[#AAB8CB]' : 'text-[#737F92]'}`}>
                  {module.french}
                </span>
                <ClinicalStatusBadge status={status as ClinicalStatus} />
                <span className={`inline-flex flex-row items-center gap-1 font-semibold text-[11px] leading-[17px] mt-[3px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                  {t('فتح القسم')} <Icon name="arrow-left" size={14} color={dark ? '#60A5FA' : '#0037B0'} />
                </span>
              </button>
            );
          })}
        </div>
      </PageSection>

      <PageSection title="الاستبيان والنتائج" subtitle="تُراجع الإجابات والقياسات ولا تُعامل كتشخيص مستقل.">
        <div className="w-full min-w-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <LaunchCard
            title="الاستبيان السريري التكيفي"
            icon="help-circle-outline"
            description="سؤال واحد في كل خطوة مع متابعة تفرعية محفوظة."
            onPress={() => navigate(routePaths.questionnaire(assessmentId))}
          />
          <LaunchCard
            title="ملخص العلامات السريرية"
            icon="clipboard-list-outline"
            description="ملاحظات مجمعة حسب المجال ومصدرها."
            onPress={() => navigate(routePaths.module(assessmentId, 'clinical-signs'))}
          />
          <LaunchCard
            title="تحليل النتائج وDSP"
            icon="chart-line"
            description="القياسات متاحة فقط عند وجود تحليل فعلي."
            onPress={() => navigate(routePaths.results(assessmentId))}
          />
          <LaunchCard
            title="تصنيف عسر النطق (دعم القرار)"
            icon="ear-hearing"
            description="تحليل العلامات السريرية وتحديد النمط المرجّح."
            onPress={() => navigate(routePaths.dysarthriaClassification(assessmentId))}
          />
        </div>
      </PageSection>

      <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
        <ActionButton
          label={t('تحليل التقييم')}
          icon="waves"
          onPress={() => navigate(routePaths.dysarthriaClassification(assessmentId))}
        />
        <ActionButton
          label="تقييم الشدة"
          icon="tune-variant"
          variant="secondary"
          onPress={() => navigate(routePaths.severity(assessmentId))}
        />
        <ActionButton
          label="معاينة التقرير"
          icon="file-document-outline"
          variant="secondary"
          onPress={() => navigate(routePaths.report(assessmentId))}
        />
      </div>
    </WorkspaceShell>
  );
}

function LaunchCard({
  title,
  icon,
  description,
  onPress,
}: {
  title: string;
  icon: IconName;
  description: string;
  onPress: () => void;
}) {
  const { t, dark } = useTranslation();
  return (
    <button
      type="button"
      onClick={onPress}
      className={`w-full min-w-0 p-4 flex flex-col gap-[9px] rounded-[16px] border text-start cursor-pointer hover:opacity-90 ${
        dark ? 'border-[#35445A] bg-[#172235]/80' : 'border-white/90 bg-white/77'
      }`}
    >
      <div className={`w-[38px] h-[38px] rounded-[12px] flex items-center justify-center ${dark ? 'bg-[#1D2D45]' : 'bg-[#E7F2FF]'}`}>
        <Icon name={icon} size={21} color={dark ? '#60A5FA' : '#0037B0'} />
      </div>
      <span className={`w-full min-w-0 font-semibold text-[14px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t(title)}
      </span>
      <span className={`text-[11px] leading-[19px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
        {t(description)}
      </span>
      <span className={`inline-flex flex-row items-center gap-1 font-semibold text-[11px] leading-[17px] mt-[3px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
        {t('فتح')} <Icon name="arrow-left" size={14} color={dark ? '#60A5FA' : '#0037B0'} />
      </span>
    </button>
  );
}

export function AssessmentModuleRouteScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID, moduleId = 'oral-motor' } = useParams<{ assessmentId: string; moduleId: string }>();
  return moduleId === 'clinical-signs' ? (
    <ClinicalSignsSummaryScreen assessmentId={assessmentId} />
  ) : (
    <AssessmentModuleScreen assessmentId={assessmentId} moduleId={moduleId as ModuleId} />
  );
}

export function AssessmentModuleScreen({
  assessmentId = DEMO_ASSESSMENT_ID,
  moduleId,
}: {
  assessmentId?: string;
  moduleId: ModuleId;
}) {
  const width = useWindowWidth();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const {
    assessments,
    observations,
    questionnaireAnswers,
    persistState,
    moduleStatuses,
    setObservation,
    setQuestionnaireAnswer,
    setModuleStatus,
    saveAssessment,
  } = useDemoClinicalStore();
  const module = MODULES.find((item) => item.id === moduleId) ?? MODULES[0];
  const [activeTab, setActiveTab] = useState(0);
  const [savedMessage, setSavedMessage] = useState('');
  const [durationDraft, setDurationDraft] = useState<string | null>(null);
  const [durationError, setDurationError] = useState<string | null>(null);
  const desktop = width >= 1200;
  const isApiMode = APP_MODE === 'api';
  const structuredFiche = isFicheModule(module.id);
  const structuredFichePart2 = isFichePart2Module(module.id);
  const structuredFicheAny = structuredFiche || structuredFichePart2;

  const visibleGroups =
    module.id === 'phonation' && module.tabs
      ? module.groups.slice(activeTab, activeTab + 1)
      : module.id === 'articulation' && module.tabs
        ? activeTab === 0
          ? module.groups.slice(0, 3)
          : activeTab === 1
            ? module.groups.slice(3, 4)
            : module.groups.slice(4, 5)
        : module.id === 'prosody' && module.tabs
          ? activeTab === 0
            ? module.groups.slice(0, 2)
            : activeTab === 1
              ? module.groups.slice(2, 4)
              : module.groups.slice(4)
          : module.id === 'intelligibility' && module.tabs
            ? activeTab === 0
              ? module.groups.slice(0, 4)
              : activeTab === 1
                ? module.groups.slice(4, 5)
                : module.groups.slice(5)
            : module.groups;

  const previous = MODULES[Math.max(0, MODULES.findIndex((item) => item.id === module.id) - 1)];
  const next = MODULES[Math.min(MODULES.length - 1, MODULES.findIndex((item) => item.id === module.id) + 1)];
  const statusKey = `${assessmentId}:${module.id}`;
  const currentStatus = moduleStatuses[statusKey];
  const currentAssessment = assessments.find((item) => item.id === assessmentId);

  const saveOverallStatus = (status: 'inProgress' | 'completed') => {
    if (currentAssessment) saveAssessment({ ...currentAssessment, status });
  };

  const fichePersistStatus = structuredFicheAny
    ? (() => {
        const qids = structuredFiche
          ? ficheQuestionIdsForModule(module.id as FicheModuleId)
          : fichePart2QuestionIdsForModule(module.id as FichePart2ModuleId);
        const states = qids
          .map((qid) => persistState[`questionnaire:${assessmentId}:${qid}`])
          .filter(Boolean);
        if (states.includes('error')) return 'error';
        if (states.includes('saving')) return 'saving';
        if (states.includes('saved')) return 'saved';
        return undefined;
      })()
    : undefined;

  const saveProgress = () => {
    setModuleStatus(assessmentId, module.id, currentStatus === 'completed' ? 'completed' : 'inProgress');
    saveOverallStatus('inProgress');
    setSavedMessage(
      structuredFicheAny && isApiMode
        ? 'حُفظ التقدم على الخادم.'
        : 'حُفظ التقدم في ذاكرة هذه الجلسة فقط.',
    );
  };

  const complete = () => {
    const hasEntries = structuredFiche
      ? hasFicheEntriesForModule(module.id as FicheModuleId, assessmentId, questionnaireAnswers)
      : structuredFichePart2
        ? hasFichePart2EntriesForModule(module.id as FichePart2ModuleId, assessmentId, questionnaireAnswers)
        : Object.entries(observations).some(([key, value]) => key.startsWith(`${assessmentId}:${module.id}:`) && value.trim().length > 0);

    if (!hasEntries) {
      setSavedMessage('أضف ملاحظة أو حدد إجابة واحدة على الأقل قبل إتمام القسم.');
      return;
    }

    const allOtherComplete = MODULES.filter((item) => item.id !== module.id).every(
      (item) => (moduleStatuses[`${assessmentId}:${item.id}`] ?? initialStatusFor(assessmentId, item.id)) === 'completed',
    );
    setModuleStatus(assessmentId, module.id, 'completed');
    saveOverallStatus(allOtherComplete ? 'completed' : 'inProgress');
    setSavedMessage(
      allOtherComplete
        ? 'اكتملت كل الأقسام المسجلة؛ راجعها مهنياً قبل اعتماد التقييم.'
        : 'تم إتمام القسم؛ تبقى أقسام أخرى قيد المراجعة.',
    );
  };

  const fieldValue = (fieldId: string) => observations[`${assessmentId}:${module.id}:${fieldId}`] ?? '';
  const setField = (fieldId: string, value: string) => setObservation(assessmentId, module.id, fieldId, value);
  const qValue = (questionId: string) => questionnaireAnswers[`${assessmentId}:${questionId}`] ?? '';
  const setQ = (questionId: string, value: string) => setQuestionnaireAnswer(assessmentId, questionId, value);
  const go = (id: ModuleId) => navigate(routePaths.module(assessmentId, id));

  const storedDuration = qValue(FICHE_QUESTION_IDS.phonationDurationSec);
  const displayedDuration = durationDraft !== null ? durationDraft : storedDuration;
  const handleDurationChange = (raw: string) => {
    setDurationDraft(raw);
    const result = validatePhonationDuration(raw);
    if (result.valid) {
      setDurationError(null);
      setQ(FICHE_QUESTION_IDS.phonationDurationSec, result.normalized ?? '');
    } else {
      setDurationError(result.error ?? null);
    }
  };
  const handleDurationBlur = () => {
    const result = validatePhonationDuration(displayedDuration);
    if (result.valid) {
      setDurationError(null);
      setDurationDraft(null);
      setQ(FICHE_QUESTION_IDS.phonationDurationSec, result.normalized ?? '');
    } else {
      setDurationError(result.error ?? null);
    }
  };

  return (
    <WorkspaceShell
      title={`${module.number} — ${t(module.title)}`}
      translateTitle={false}
      subtitle={`${module.french ?? ''} · ${assessmentId}${isApiMode ? '' : ` · ${t('بيانات تجريبية')}`}`}
      activeKey="assessments"
      backHref={routePaths.assessment(assessmentId)}
    >
      {!(structuredFicheAny && isApiMode) && (
        <DemoNotice>{t(module.description)}</DemoNotice>
      )}
      {fichePersistStatus && (
        <div className="flex flex-row items-center gap-2">
          <span
            role="status"
            className="text-[11px] font-medium"
            style={{
              color:
                fichePersistStatus === 'error'
                  ? '#B91C1C'
                  : fichePersistStatus === 'saving'
                    ? '#687488'
                    : '#15803D',
            }}
          >
            {t(
              fichePersistStatus === 'error'
                ? 'تعذر الحفظ'
                : fichePersistStatus === 'saving'
                  ? 'جارٍ الحفظ...'
                  : 'محفوظ',
            )}
          </span>
        </div>
      )}
      {!desktop && <MobileAssessmentNavigation assessmentId={assessmentId} current={module.id} />}
      <div className={`w-full min-w-0 flex ${desktop ? 'flex-row items-start' : 'flex-col'} gap-5`}>
        <div className={`${desktop ? 'flex-1' : 'w-full'} min-w-0 flex flex-col gap-[18px]`}>
          {module.tabs && (
            <div className="w-full min-w-0 flex flex-row flex-wrap items-stretch gap-[7px]">
              {module.tabs.map((tab, index) => (
                <button
                  type="button"
                  key={tab}
                  onClick={() => setActiveTab(index)}
                  className={`max-w-full min-w-0 shrink min-h-[38px] px-3 py-2 flex items-center justify-center rounded-[10px] border cursor-pointer ${
                    activeTab === index
                      ? dark
                        ? 'bg-[#2563EB] border-[#3B82F6]'
                        : 'bg-[#0037B0] border-[#0037B0]'
                      : dark
                        ? 'bg-[#202D42] border-[#35445A]'
                        : 'bg-[rgba(238,244,253,0.8)] border-[rgba(196,197,215,0.35)]'
                  }`}
                >
                  <span
                    className={`font-medium text-[11px] leading-[17px] text-center ${
                      activeTab === index ? 'text-white' : dark ? 'text-[#CBD5E1]' : 'text-[#596579]'
                    }`}
                  >
                    {t(tab)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {module.id === 'respiration' && (
            <PageSection title={module.title} subtitle={module.description}>
              <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
                <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('أ. الملاحظة أثناء الراحة')}
                </h3>
                <CheckboxGroupField
                  helper="يمكن للأخصائي تحديد أكثر من ملاحظة."
                  options={RESPIRATION_REST_OPTIONS}
                  selectedCodes={parseMultiSelection(qValue(FICHE_QUESTION_IDS.respirationRest), RESPIRATION_REST_OPTIONS)}
                  onToggle={(code) =>
                    setQ(
                      FICHE_QUESTION_IDS.respirationRest,
                      toggleMultiSelection(qValue(FICHE_QUESTION_IDS.respirationRest), code, RESPIRATION_REST_OPTIONS),
                    )
                  }
                  columns={2}
                />
              </Surface>

              <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
                <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('ب. التنسيق التنفسي الصوتي (Coordination pneumo-phonique)')}
                </h3>
                <span className={`text-[11px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
                  {t('حدد إجابة واحدة لكل سؤال.')}
                </span>
                <div className="w-full min-w-0 flex flex-col gap-4">
                  {RESPIRATION_COORDINATION_QUESTIONS.map((q, idx) => (
                    <div
                      key={q.questionId}
                      className={`w-full min-w-0 pb-3 ${idx < RESPIRATION_COORDINATION_QUESTIONS.length - 1 ? `border-b ${dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.4)]'}` : ''}`}
                    >
                      <RadioGroupField
                        name={`${assessmentId}-${q.questionId}`}
                        label={q.label}
                        options={q.options}
                        value={qValue(q.questionId)}
                        onChange={(val) => setQ(q.questionId, val)}
                      />
                    </div>
                  ))}
                </div>
              </Surface>
            </PageSection>
          )}

          {module.id === 'phonation' && activeTab === 0 && (
            <PageSection title={module.title} subtitle={module.description}>
              <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
                <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('أ. جودة الصوت (Qualité vocale)')}
                </h3>
                <CheckboxGroupField
                  helper="يمكن للأخصائي تحديد أكثر من ملاحظة."
                  options={PHONATION_QUALITY_OPTIONS}
                  selectedCodes={parseMultiSelection(qValue(FICHE_QUESTION_IDS.phonationQuality), PHONATION_QUALITY_OPTIONS)}
                  onToggle={(code) =>
                    setQ(
                      FICHE_QUESTION_IDS.phonationQuality,
                      toggleMultiSelection(qValue(FICHE_QUESTION_IDS.phonationQuality), code, PHONATION_QUALITY_OPTIONS),
                    )
                  }
                  columns={2}
                />
              </Surface>

              <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
                <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('ب. الشدة (Intensité)')}
                </h3>
                <CheckboxGroupField
                  helper="يمكن للأخصائي تحديد أكثر من ملاحظة."
                  options={PHONATION_INTENSITY_OPTIONS}
                  selectedCodes={parseMultiSelection(qValue(FICHE_QUESTION_IDS.phonationIntensity), PHONATION_INTENSITY_OPTIONS)}
                  onToggle={(code) =>
                    setQ(
                      FICHE_QUESTION_IDS.phonationIntensity,
                      toggleMultiSelection(qValue(FICHE_QUESTION_IDS.phonationIntensity), code, PHONATION_INTENSITY_OPTIONS),
                    )
                  }
                  columns={2}
                />
              </Surface>

              <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
                <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('ج. الطبقة الصوتية (Hauteur)')}
                </h3>
                <CheckboxGroupField
                  helper="يمكن للأخصائي تحديد أكثر من ملاحظة."
                  options={PHONATION_PITCH_OPTIONS}
                  selectedCodes={parseMultiSelection(qValue(FICHE_QUESTION_IDS.phonationPitch), PHONATION_PITCH_OPTIONS)}
                  onToggle={(code) =>
                    setQ(
                      FICHE_QUESTION_IDS.phonationPitch,
                      toggleMultiSelection(qValue(FICHE_QUESTION_IDS.phonationPitch), code, PHONATION_PITCH_OPTIONS),
                    )
                  }
                  columns={2}
                />
              </Surface>

              <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
                <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('د. المهمة الصوتية (Tâche vocale)')}
                </h3>
                <InlineNotice tone="info" text="اطلب من المريض إنتاج صوت /a/ ممتد ومتواصل." />
                <div className="w-full min-w-0 flex flex-row flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[200px]">
                    <FormTextField
                      label="مدة التصويت (ثانية)"
                      value={displayedDuration}
                      onChange={handleDurationChange}
                      onBlur={handleDurationBlur}
                      inputType="number"
                      placeholder="مثال: 12.5"
                      dir="ltr"
                      error={durationError}
                      helper="تقبل القيم العشرية الموجبة فقط، وتُعرض الوحدة بالثواني."
                    />
                  </div>
                  <div
                    className={`min-h-[46px] px-3.5 rounded-[10px] border flex items-center justify-center text-[12px] font-semibold shrink-0 ${
                      durationError ? 'mb-[26px]' : 'mb-[26px]'
                    } ${
                      dark
                        ? 'bg-[#202D42] border-[#35445A] text-[#CBD5E1]'
                        : 'bg-[#EEF4FD] border-[rgba(196,197,215,0.5)] text-[#0037B0]'
                    }`}
                  >
                    {t('ثانية')}
                  </div>
                </div>
              </Surface>
            </PageSection>
          )}

          {module.id === 'resonance' && (
            <PageSection title={module.title} subtitle={module.description}>
              <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
                <RadioGroupField
                  name={`${assessmentId}-${FICHE_QUESTION_IDS.resonanceNasality}`}
                  label="أ. الأنفية (Nasalité)"
                  helper="اختيار واحد"
                  options={RESONANCE_NASALITY_OPTIONS}
                  value={qValue(FICHE_QUESTION_IDS.resonanceNasality)}
                  onChange={(val) => setQ(FICHE_QUESTION_IDS.resonanceNasality, val)}
                />
              </Surface>
              <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
                <RadioGroupField
                  name={`${assessmentId}-${FICHE_QUESTION_IDS.resonanceEmission}`}
                  label="ب. التسرب الأنفي (Émission nasale)"
                  helper="اختيار واحد"
                  options={RESONANCE_EMISSION_OPTIONS}
                  value={qValue(FICHE_QUESTION_IDS.resonanceEmission)}
                  onChange={(val) => setQ(FICHE_QUESTION_IDS.resonanceEmission, val)}
                />
              </Surface>
            </PageSection>
          )}

          {module.id === 'oral-motor' && (
            <PageSection title={module.title} subtitle={module.description}>
              <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
                <div className="flex flex-col gap-1">
                  <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                    {t('الحركات والتمارين الفموية اللسانية الوجهية')}
                  </h3>
                  <span className={`text-[11px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
                    {t('حدد نتيجة واحدة لكل تمرين.')}
                  </span>
                </div>
                <div className="w-full min-w-0 flex flex-col gap-3">
                  {ORAL_MOTOR_EXERCISES.map((ex, idx) => (
                    <div
                      key={ex.questionId}
                      className={`w-full min-w-0 p-3 rounded-[12px] border flex flex-col gap-2.5 ${
                        dark
                          ? 'bg-[#172235]/65 border-[#35445A]'
                          : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
                      }`}
                    >
                      <div className="w-full min-w-0 flex flex-row flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            dark ? 'bg-[#1D2D45] text-[#93C5FD]' : 'bg-[#E7F2FF] text-[#0037B0]'
                          }`}
                        >
                          {t(ex.region)}
                        </span>
                        <span className={`flex-1 min-w-0 font-semibold text-[13px] leading-[20px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                          {idx + 1}. {t(ex.label)}
                        </span>
                      </div>
                      <RadioGroupField
                        name={`${assessmentId}-${ex.questionId}`}
                        options={ORAL_MOTOR_CRITERIA}
                        value={qValue(ex.questionId)}
                        onChange={(val) => setQ(ex.questionId, val)}
                        compact
                      />
                    </div>
                  ))}
                </div>
              </Surface>

              <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
                <div className="flex flex-col gap-1">
                  <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                    {t('التسلسلات الحركية (Séquences motrices)')}
                  </h3>
                  <span className={`text-[11px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
                    {t('حدد معيار الأداء لكل تسلسل حركي.')}
                  </span>
                </div>
                <div className="w-full min-w-0 flex flex-col gap-3">
                  {ORAL_MOTOR_SEQUENCES.map((seq) => (
                    <div
                      key={seq.questionId}
                      className={`w-full min-w-0 p-3 rounded-[12px] border flex flex-col gap-2.5 ${
                        dark
                          ? 'bg-[#172235]/65 border-[#35445A]'
                          : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
                      }`}
                    >
                      <span className={`w-full min-w-0 font-semibold text-[13px] leading-[20px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                        {seq.index}. {t(seq.label)}
                      </span>
                      <RadioGroupField
                        name={`${assessmentId}-${seq.questionId}`}
                        options={ORAL_MOTOR_CRITERIA}
                        value={qValue(seq.questionId)}
                        onChange={(val) => setQ(seq.questionId, val)}
                        compact
                      />
                    </div>
                  ))}
                </div>
              </Surface>
            </PageSection>
          )}

          {module.id === 'articulation' && activeTab === 0 && (
            <ArticulationPages1011Section assessmentId={assessmentId} qValue={qValue} setQ={setQ} />
          )}

          {module.id === 'articulation' && activeTab === 1 && (
            <NonwordRepetitionSection />
          )}

          {module.id === 'prosody' && activeTab === 0 && (
            <ProsodyPage15Section assessmentId={assessmentId} qValue={qValue} setQ={setQ} />
          )}

          {module.id === 'prosody' && activeTab === 1 && (
            <AutomaticSpeechPage16Section assessmentId={assessmentId} qValue={qValue} setQ={setQ} />
          )}

          {module.id === 'intelligibility' && activeTab === 0 && (
            <IntelligibilityPage18Section assessmentId={assessmentId} qValue={qValue} setQ={setQ} />
          )}

          {module.id === 'intelligibility' && activeTab === 1 && (
            <SpontaneousSpeechPage17Section assessmentId={assessmentId} qValue={qValue} setQ={setQ} />
          )}

          {(!structuredFicheAny ||
            (module.id === 'phonation' && activeTab > 0) ||
            (structuredFichePart2 && activeTab === 2)) && (
            <PageSection
              title={visibleGroups[0]?.title ?? module.title}
            >
              {visibleGroups.map((group) => (
                <Surface key={group.title} contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
                  <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                    {t(group.title)}
                  </h3>
                  <div className="w-full min-w-0 flex flex-col gap-4">
                    {group.fields.map((field) => (
                      <ModuleField key={field.id} field={field} value={fieldValue(field.id)} onChange={(value) => setField(field.id, value)} />
                    ))}
                  </div>
                </Surface>
              ))}
            </PageSection>
          )}

          {module.audio && (!module.tabs || activeTab === module.tabs.length - 1 || (module.id === 'phonation' && activeTab === 1)) && (
            <PageSection
              title="التسجيل الصوتي المرتبط"
              subtitle="التسجيل الحقيقي متاح في شاشة التسجيل المخصصة — مرتبطة بالموافقة الموثقة ونوع العينة الكلامية."
            >
              {module.id !== 'phonation' && (
                <CheckField
                  label="موافقة المريض على التسجيل موثقة"
                  value={fieldValue('recording-consent') === 'true'}
                  onChange={(v) => setField('recording-consent', String(v))}
                />
              )}
              <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
                <ActionButton
                  label="التسجيل الصوتي الحقيقي"
                  icon="microphone-outline"
                  onPress={() => navigate(`/assessments/${assessmentId}/voice`)}
                />
                <ActionButton
                  label="عرض التسجيلات"
                  icon="playlist-play"
                  variant="quiet"
                  onPress={() => navigate(`/assessments/${assessmentId}/voice`)}
                />
              </div>
            </PageSection>
          )}

          {savedMessage ? <InlineNotice tone={savedMessage.startsWith('أضف') || savedMessage.startsWith('حدّد') ? 'warning' : 'success'} text={savedMessage} /> : null}

          <div
            className={`w-full min-w-0 flex flex-row flex-wrap items-center gap-2 pt-4 border-t ${
              dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.3)]'
            }`}
          >
            {previous.id !== module.id && (
              <ActionButton label={`السابق · ${previous.title}`} icon="arrow-right" variant="secondary" onPress={() => go(previous.id)} />
            )}
            <div className="flex-1 min-w-[8px]" />
            <ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={saveProgress} />
            <ActionButton label={`إتمام القسم ${module.number}`} icon="check-circle-outline" onPress={complete} />
            <ActionButton
              label={t('تحليل التقييم')}
              icon="waves"
              variant="secondary"
              onPress={() => navigate(routePaths.dysarthriaClassification(assessmentId))}
            />
            {next.id !== module.id && <ActionButton label="التالي" icon="arrow-left" onPress={() => go(next.id)} />}
          </div>
        </div>

        {desktop && (
          <div className="w-[260px] xl:w-[290px] max-w-[38%] min-w-0 shrink-0">
            <ModuleProgressRail assessmentId={assessmentId} current={module.id} />
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

function ModuleField({ field, value, onChange }: { field: FieldDef; value: string; onChange: (value: string) => void }) {
  if (field.kind === 'status') return <StatusChoices label={field.label} value={value} onChange={onChange} />;
  if (field.kind === 'check') return <CheckField label={field.label} value={value === 'true'} onChange={(checked) => onChange(String(checked))} />;
  if (field.kind === 'choice' && field.options)
    return <ChoiceField label={field.label} value={value} options={field.options} onChange={onChange} helper={field.helper} />;
  return (
    <FormTextField
      label={field.label}
      value={value}
      onChange={onChange}
      placeholder={field.placeholder}
      multiline={field.kind === 'note'}
      inputType={field.kind === 'number' ? 'number' : 'text'}
      helper={field.helper}
    />
  );
}

function ModuleProgressRail({ assessmentId, current }: { assessmentId: string; current: ModuleId }) {
  const navigate = useNavigate();
  const { moduleStatuses } = useDemoClinicalStore();
  const { t, dark } = useTranslation();

  return (
    <Surface contentClassName="w-full min-w-0 flex flex-col gap-2 !p-[15px]">
      <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t('أقسام التقييم')}
      </h3>
      {MODULES.map((module) => {
        const status = moduleStatuses[`${assessmentId}:${module.id}`] ?? initialStatusFor(assessmentId, module.id);
        const active = current === module.id;
        return (
          <button
            type="button"
            key={module.id}
            onClick={() => navigate(routePaths.module(assessmentId, module.id))}
            className={`w-full min-w-0 min-h-[46px] flex flex-row items-start gap-[9px] px-2 py-2 rounded-[10px] text-start cursor-pointer ${
              active ? (dark ? 'bg-[#1D2D45]' : 'bg-[#E7F2FF]') : dark ? 'hover:bg-white/[0.05]' : 'hover:bg-black/5'
            }`}
          >
            <span dir="ltr" className={`font-mono-code text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
              {module.number}
            </span>
            <div className="flex-1 min-w-0 flex flex-col items-stretch gap-[3px]">
              <span className={`w-full font-medium text-[11px] leading-[17px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t(module.title)}
              </span>
              <span className={`w-full text-[9px] leading-[15px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'}`}>
                {t(statusText[status as ClinicalStatus])}
              </span>
            </div>
          </button>
        );
      })}
    </Surface>
  );
}

function MobileAssessmentNavigation({ assessmentId, current }: { assessmentId: string; current: ModuleId }) {
  const width = useWindowWidth();
  const { moduleStatuses } = useDemoClinicalStore();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  if (width >= 1200) return null;

  return (
    <Surface contentClassName="flex flex-col gap-3 !p-[14px]">
      <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t('أقسام التقييم · اختر قسماً للانتقال مباشرة')}
      </span>
      <div className="w-full min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {MODULES.map((module) => {
          const status = moduleStatuses[`${assessmentId}:${module.id}`] ?? initialStatusFor(assessmentId, module.id);
          const active = current === module.id;
          return (
            <button
              type="button"
              key={module.id}
              aria-label={`${module.number} · ${t(module.title)} · ${t(statusText[status as ClinicalStatus])}`}
              onClick={() => navigate(routePaths.module(assessmentId, module.id))}
              className={`w-full min-w-0 min-h-[52px] flex flex-row items-center gap-2 px-[9px] py-2 rounded-[10px] border text-start cursor-pointer ${
                active
                  ? dark
                    ? 'bg-[#1D2D45] border-[#38BDF8]'
                    : 'bg-[#E7F2FF] border-[#0037B0]'
                  : dark
                    ? 'bg-[#202D42]/80 border-[#35445A]'
                    : 'bg-[rgba(238,244,253,0.78)] border-[rgba(196,197,215,0.38)]'
              }`}
            >
              <span dir="ltr" className={`font-mono-code text-[10px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                {module.number}
              </span>
              <span
                className={`flex-1 min-w-0 text-[10px] leading-[16px] text-start line-clamp-3 ${
                  active ? (dark ? 'text-[#93C5FD] font-semibold' : 'text-[#0037B0] font-semibold') : dark ? 'text-[#F1F5F9] font-medium' : 'text-[#0F172A] font-medium'
                }`}
              >
                {t(module.title)}
              </span>
            </button>
          );
        })}
      </div>
    </Surface>
  );
}

export function ClinicalSignsSummaryScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const {
    assessments,
    observations,
    moduleStatuses,
    setObservation,
    setModuleStatus,
    saveAssessment,
    professionalNotes,
    setProfessionalNote,
  } = useDemoClinicalStore();

  const [sourceModule, setSourceModule] = useState(MODULES[0].title);
  const [taskName, setTaskName] = useState('');
  const [observationText, setObservationText] = useState('');
  const [review, setReview] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const captured = Object.entries(observations).filter(
    ([key, value]) => key.startsWith(`${assessmentId}:`) && value && value !== 'غير معروف' && value !== 'لم يتم التقييم',
  );

  const addObservation = () => {
    if (!observationText.trim()) return;
    setObservation(assessmentId, 'clinical-signs', `${sourceModule}:${taskName || 'ملاحظة'}`, observationText);
    setObservationText('');
  };

  return (
    <WorkspaceShell
      title="ملخص العلامات السريرية"
      subtitle={`08 · مراجعة حسب المصدر · ${assessmentId}`}
      activeKey="assessments"
      backHref={routePaths.assessment(assessmentId)}
    >
      <DemoNotice>الخلاصة هنا تُحررها الأخصائية. لا يتم توليد تشخيص أو نوع عسر تلفظ آلياً.</DemoNotice>
      <MobileAssessmentNavigation assessmentId={assessmentId} current="clinical-signs" />
      <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
        {['العلامات', 'الناقصة', 'الخلاصة'].map((tab) => {
          const active = review === (tab === 'الخلاصة');
          return (
            <button
              type="button"
              key={tab}
              onClick={() => setReview(tab === 'الخلاصة')}
              className={`max-w-full min-w-0 shrink min-h-[38px] px-3 py-2 flex items-center justify-center rounded-[10px] border cursor-pointer ${
                active
                  ? dark
                    ? 'bg-[#2563EB] border-[#3B82F6]'
                    : 'bg-[#0037B0] border-[#0037B0]'
                  : dark
                    ? 'bg-[#202D42] border-[#35445A]'
                    : 'bg-[rgba(238,244,253,0.8)] border-[rgba(196,197,215,0.35)]'
              }`}
            >
              <span className={`font-medium text-[11px] leading-[17px] ${active ? 'text-white' : dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
                {t(tab)}
              </span>
            </button>
          );
        })}
      </div>

      {!review ? (
        <>
          <PageSection title="1. نظرة عامة على العلامات المسجلة (حسب المصدر)">
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-[10px] !p-4">
              {captured.length === 0 ? (
                <span className={`w-full min-w-0 text-[12px] leading-[20px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {t('لا توجد ملاحظات مسجلة بعد. تُجمع إجابات الحالات والملاحظات من وحدات التقييم.')}
                </span>
              ) : (
                captured.map(([key, value]) => (
                  <div
                    key={key}
                    className={`w-full min-w-0 flex flex-row flex-wrap items-start justify-between gap-[10px] py-3 border-b last:border-b-0 ${
                      dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.25)]'
                    }`}
                  >
                    <span className={`font-medium text-[11px] leading-[19px] text-start grow shrink basis-[42%] min-w-[128px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                      {sourceLabel(key, t)}
                    </span>
                    <span className={`text-[11px] leading-[19px] text-start grow shrink basis-[42%] min-w-[128px] ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                      {t(value)}
                    </span>
                  </div>
                ))
              )}
            </Surface>
          </PageSection>

          <PageSection title="2. المعلومات الناقصة والعناصر غير المقيّمة">
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-[10px] !p-4">
              {MODULES.filter((m) => m.id !== 'clinical-signs').map((module) => {
                const count = Object.keys(observations).filter((key) => key.startsWith(`${assessmentId}:${module.id}:`)).length;
                return (
                  <div
                    key={module.id}
                    className={`w-full min-w-0 flex flex-row flex-wrap items-start justify-between gap-[10px] py-3 border-b last:border-b-0 ${
                      dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.25)]'
                    }`}
                  >
                    <span className={`font-medium text-[11px] leading-[19px] text-start grow shrink basis-[42%] min-w-[128px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                      {module.number} · {t(module.title)}
                    </span>
                    <span className={`text-[11px] leading-[19px] text-start grow shrink basis-[42%] min-w-[128px] ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                      {count ? `${count} ${t('عنصر موثق يدوياً')}` : t('لم تُسجل ملاحظات')}
                    </span>
                  </div>
                );
              })}
            </Surface>
          </PageSection>

          <PageSection title="إضافة ملاحظة بمصدرها">
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
              <ChoiceField
                label="القسم المصدر"
                value={t(sourceModule)}
                options={MODULES.map((module) => t(module.title))}
                onChange={(choice) => {
                  // Reverse-map to the verbatim Arabic title (stable
                  // observation keys); display-only translation.
                  const match = MODULES.find((module) => t(module.title) === choice);
                  if (match) setSourceModule(match.title);
                }}
              />
              <FormTextField label="اسم المهمة أو الفحص المصدر" value={taskName} onChange={setTaskName} placeholder="اسم المهمة أو الفحص المصدر..." />
              <FormTextField
                label="نص الملاحظة السريرية"
                value={observationText}
                onChange={setObservationText}
                multiline
                placeholder="نص الملاحظة السريرية..."
              />
              <ActionButton label="إضافة ملاحظة بمصدرها" icon="plus-circle-outline" onPress={addObservation} />
            </Surface>
          </PageSection>
          <StructuredFindingsPanel
            assessmentId={assessmentId}
            domainOptions={MODULES.map((module) => ({ code: module.id, title: module.title }))}
          />
        </>
      ) : (
        <PageSection title="3. الخلاصة السريرية للمختص">
          <FormTextField
            label="الخلاصة السريرية المعتمدة للأخصائي"
            value={professionalNotes[assessmentId] ?? ''}
            onChange={(value) => setProfessionalNote(assessmentId, value)}
            multiline
            placeholder="يحررها الأخصائي دون توليد آلي للتشخيص أو نوع عسر التلفظ..."
          />
          <InlineNotice text="لا توجد صياغة سريرية تُولّد تلقائياً. راجع كل الملاحظات ومصادرها." />
        </PageSection>
      )}

      {statusMessage ? <InlineNotice tone={statusMessage.startsWith('أضف') ? 'warning' : 'success'} text={statusMessage} /> : null}

      <div
        className={`w-full min-w-0 flex flex-row flex-wrap items-center gap-2 pt-4 border-t ${
          dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.3)]'
        }`}
      >
        <ActionButton
          label="حفظ التقدم"
          icon="content-save-outline"
          variant="secondary"
          onPress={() => {
            const record = assessments.find((item) => item.id === assessmentId);
            if (record && record.status !== 'completed') saveAssessment({ ...record, status: 'inProgress' });
            setModuleStatus(assessmentId, 'clinical-signs', 'inProgress');
            setStatusMessage('حُفظت خلاصة التقييم في الذاكرة المحلية.');
          }}
        />
        <ActionButton
          label="إتمام مجال العلامات"
          icon="check-circle-outline"
          variant="secondary"
          onPress={() => {
            const hasEntries = Object.entries(observations).some(
              ([key, value]) => key.startsWith(`${assessmentId}:clinical-signs:`) && value.trim(),
            );
            if (!hasEntries) {
              setStatusMessage('أضف ملاحظة أو خلاصة مهنية قبل إتمام هذا المجال.');
              return;
            }
            setModuleStatus(assessmentId, 'clinical-signs', 'completed');
            const record = assessments.find((item) => item.id === assessmentId);
            const otherComplete = MODULES.filter((item) => item.id !== 'clinical-signs').every(
              (item) => (moduleStatuses[`${assessmentId}:${item.id}`] ?? initialStatusFor(assessmentId, item.id)) === 'completed',
            );
            if (record) saveAssessment({ ...record, status: otherComplete ? 'completed' : 'inProgress' });
            setStatusMessage('تم تحديث حالة المجال محلياً؛ راجع الخلاصة مهنياً.');
          }}
        />
        <div className="flex-1 min-w-[8px]" />
        <ActionButton
          label="مراجعة وإعداد التقرير السريري"
          icon="clipboard-check-outline"
          onPress={() => navigate(routePaths.report(assessmentId))}
        />
      </div>
    </WorkspaceShell>
  );
}

function sourceLabel(key: string, t: (v: string) => string) {
  const parts = key.split(':');
  const module = MODULES.find((item) => item.id === parts[1]);
  return `${module?.number ?? ''} · ${t(module?.title ?? parts[1])} · ${parts.slice(2).join(' / ')}`;
}

const QUESTIONS = [
  { id: 'q3', num: 'السؤال 03', domain: 'التصويت والصوت', french: 'Phonation / Voix', text: 'كيف تصف جودة الصوت؟', description: 'اختر الوصف الإدراكي الأنسب لجودة الصوت (Qualité vocale). سيُحدد اختيارك سؤال المتابعة التالي.', options: [{ value: 'breathy', label: 'صوت لاهث / نفسي', french: 'Voix soufflée (Breathy)' }, { value: 'hoarse', label: 'صوت مبحوح', french: 'Voix rauque (Hoarse)' }, { value: 'strained', label: 'صوت مجهد / متشنج', french: 'Voix forcée (Strained)' }, { value: 'tremulous', label: 'صوت مرتجف', french: 'Voix tremblante (Tremulous)' }, { value: 'normal', label: 'طبيعي', french: 'Normal' }, { value: 'not_assessed', label: 'لم يتم التقييم', french: 'Non évalué' }, { value: 'unknown', label: 'غير معروف', french: 'Inconnu' }] },
  { id: 'q3_breathy', num: 'السؤال 03-أ (متابعة)', domain: 'التصويت والصوت', french: 'Suivi — Voix soufflée', text: 'متى يظهر الطابع اللاهث (Soufflée) في الصوت؟', description: 'سؤال متابعة سياقي مرتبط باختيار الصوت الهوائي.', options: [{ value: 'persistent', label: 'مستمر طوال الكلام' }, { value: 'fatigue', label: 'يظهر بعد فترة من الحديث' }, { value: 'intermittent', label: 'متقطع' }, { value: 'other', label: 'أخرى' }, { value: 'not_assessed', label: 'لم يتم التقييم' }, { value: 'unknown', label: 'غير معروف' }] },
  { id: 'q3_hoarse', num: 'السؤال 03-ب (متابعة)', domain: 'التصويت والصوت', french: 'Suivi — Voix rauque', text: 'هل تتغير البحة أثناء الكلام المتواصل أو بعد التنحنح؟', description: 'سؤال متابعة سياقي مرتبط باختيار الصوت المبحوح.', options: [{ value: 'stable', label: 'بحة ثابتة طوال الكلام' }, { value: 'worsens', label: 'تزداد مع استمرار الحديث' }, { value: 'clears', label: 'تتحسن مؤقتاً بعد التنحنح' }, { value: 'not_assessed', label: 'لم يتم التقييم' }, { value: 'unknown', label: 'غير معروف' }] },
  { id: 'q4', num: 'السؤال 04', domain: 'الرنين', french: 'Résonance', text: 'هل لوحظ تغير في الرنين الأنفي أثناء الكلام؟', description: 'تغطية مجال الرنين الصوتي دون استنتاج آلي.', options: [{ value: 'hyper', label: 'فرط الأنفية', french: 'Hypernasalité' }, { value: 'hypo', label: 'نقص الأنفية', french: 'Hyponasalité' }, { value: 'none', label: 'غير مُلاحظ بعد الفحص' }, { value: 'not_assessed', label: 'لم يتم التقييم' }, { value: 'unknown', label: 'غير معروف' }, { value: 'na', label: 'غير قابل للتطبيق' }] },
] as const;

type QuestionId = (typeof QUESTIONS)[number]['id'];

export function AdaptiveQuestionnaireScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { questionnaireAnswers, setQuestionnaireAnswer, observations, moduleStatuses, persistState } = useDemoClinicalStore();
  const [history, setHistory] = useState<QuestionId[]>(['q3']);
  const [review, setReview] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const isApiMode = APP_MODE === 'api';
  const currentId = history[history.length - 1];
  const question = QUESTIONS.find((item) => item.id === currentId) ?? QUESTIONS[0];
  const answer = questionnaireAnswers[`${assessmentId}:${currentId}`] ?? '';
  const q3Answer = questionnaireAnswers[`${assessmentId}:q3`] ?? '';
  const currentPersist = persistState[`questionnaire:${assessmentId}:${currentId}`];

  const nextId = (): QuestionId => {
    if (currentId === 'q3') return answer === 'breathy' ? 'q3_breathy' : answer === 'hoarse' ? 'q3_hoarse' : 'q4';
    if (currentId === 'q3_breathy' || currentId === 'q3_hoarse') return 'q4';
    return 'q4';
  };
  const changeAnswer = (value: string) => {
    setQuestionnaireAnswer(assessmentId, currentId, value);
    if (currentId === 'q3') {
      if (value !== 'breathy') {
        if (questionnaireAnswers[`${assessmentId}:q3_breathy`]) setQuestionnaireAnswer(assessmentId, 'q3_breathy', '');
        if (questionnaireAnswers[`${assessmentId}:followup_breathy`]) setQuestionnaireAnswer(assessmentId, 'followup_breathy', '');
      }
      if (value !== 'hoarse') {
        if (questionnaireAnswers[`${assessmentId}:q3_hoarse`]) setQuestionnaireAnswer(assessmentId, 'q3_hoarse', '');
        if (questionnaireAnswers[`${assessmentId}:followup_hoarse`]) setQuestionnaireAnswer(assessmentId, 'followup_hoarse', '');
      }
      if (value !== 'strained' && questionnaireAnswers[`${assessmentId}:followup_strained`]) {
        setQuestionnaireAnswer(assessmentId, 'followup_strained', '');
      }
    }
  };
  const goNext = () => {
    if (!answer) return;
    if (currentId === 'q4') {
      setReview(true);
      return;
    }
    const next = nextId();
    if (currentId === 'q3') {
      setHistory(['q3', next]);
    } else {
      setHistory((items) => (items[items.length - 1] === next ? items : [...items, next]));
    }
  };
  const goPrevious = () => {
    if (history.length > 1) setHistory((items) => items.slice(0, -1));
    else navigate(-1);
  };
  const editAnswer = (id: QuestionId) => {
    setReview(false);
    setHistory((items) => {
      const existing = items.indexOf(id);
      return existing >= 0 ? items.slice(0, existing + 1) : [...items, id];
    });
  };

  const coverage = MODULES.map((module) => {
    const starts = `${assessmentId}:${module.id}:`;
    let documented = Object.entries(observations).some(([key, value]) => key.startsWith(starts) && value.trim() && value !== 'false');
    if (module.id === 'phonation') documented ||= Boolean(questionnaireAnswers[`${assessmentId}:q3`]);
    if (module.id === 'resonance') documented ||= Boolean(questionnaireAnswers[`${assessmentId}:q4`]);
    const status = moduleStatuses[`${assessmentId}:${module.id}`];
    return { module, documented: documented || status === 'completed' };
  });

  const isConditionActive = (id: QuestionId) => {
    if (id === 'q3_breathy') return q3Answer === 'breathy';
    if (id === 'q3_hoarse') return q3Answer === 'hoarse';
    return true;
  };
  const recordedAnswers = QUESTIONS.filter(
    (item) => isConditionActive(item.id) && Boolean(questionnaireAnswers[`${assessmentId}:${item.id}`]),
  );
  const unknownAnswers = recordedAnswers.filter((item) => ['unknown', 'not_assessed'].includes(questionnaireAnswers[`${assessmentId}:${item.id}`]));
  const confirmedAnswers = recordedAnswers.filter((item) => !['unknown', 'not_assessed'].includes(questionnaireAnswers[`${assessmentId}:${item.id}`]));
  const missingDomains = coverage.filter((item) => !item.documented);
  const conflictNotes = questionnaireAnswers[`${assessmentId}:q_conflicts`] ?? '';

  return (
    <WorkspaceShell
      title="الاستبيان السريري التكيفي"
      subtitle={`${t('سؤال تفاعلي')} · ${assessmentId}${isApiMode ? '' : ` · ${t('إجابات محلية')}`}`}
      activeKey="assessments"
      backHref={routePaths.assessment(assessmentId)}
    >
      {!isApiMode && (
        <DemoNotice>الأسئلة تساعد على تنظيم المقابلة فقط. لا تكفي إجابة منفردة لتحديد نوع عسر التلفظ ولا تُنتج تشخيصاً.</DemoNotice>
      )}

      <PageSection
        title="تغطية المجالات السريرية الثمانية"
        subtitle="افتح أي مجال لإضافة ملاحظات مباشرة. عدم وجود إجابة في الاستبيان لا يعني أن المجال طبيعي."
      >
        <div className="w-full min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {coverage.map(({ module, documented }) => (
            <button
              type="button"
              key={module.id}
              onClick={() => navigate(routePaths.module(assessmentId, module.id))}
              className={`w-full min-w-0 p-[11px] rounded-[12px] border flex flex-col gap-[5px] text-start cursor-pointer ${
                documented
                  ? dark
                    ? 'bg-[#1D2D45] border-[#38BDF8]'
                    : 'bg-[#E7F2FF] border-[#B8CDF5]'
                  : dark
                    ? 'bg-[#172235]/80 border-[#35445A]'
                    : 'bg-white/74 border-[rgba(196,197,215,0.35)]'
              }`}
            >
              <span dir="ltr" className={`font-mono-code text-[10px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                {module.number}
              </span>
              <span
                className={`font-medium text-[10px] text-start ${
                  documented ? (dark ? 'text-[#93C5FD]' : 'text-[#0037B0]') : dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'
                }`}
              >
                {t(module.title)}
              </span>
              <span
                className={`text-[9px] text-start ${
                  documented ? (dark ? 'text-[#60A5FA]' : 'text-[#0037B0]') : dark ? 'text-[#B6C3D3]' : 'text-[#707C90]'
                }`}
              >
                {t(documented ? 'موثق' : 'لم يُسجل')}
              </span>
            </button>
          ))}
        </div>
      </PageSection>

      {!review ? (
        <PageSection title={t(question.text)} subtitle={`${t(question.num)} · ${t(question.domain)} (${question.french})`}>
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[18px] !p-[18px]">
            <p className={`w-full text-[12px] leading-[21px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#647086]'}`}>
              {t(question.description)}
            </p>
            <div className="w-full min-w-0 flex flex-col gap-[9px]">
              {question.options.map((option) => {
                const selected = answer === option.value;
                return (
                  <button
                    type="button"
                    key={option.value}
                    onClick={() => {
                      changeAnswer(option.value);
                      setSaveMessage('');
                    }}
                    className={`w-full min-w-0 min-h-[48px] flex flex-row items-start gap-[11px] px-[13px] py-3 rounded-[13px] border text-start cursor-pointer ${
                      selected
                        ? dark
                          ? 'bg-[#1D2D45] border-[#38BDF8]'
                          : 'bg-[#E7F2FF] border-[#0037B0]'
                        : dark
                          ? 'bg-[#202D42]/80 border-[#35445A]'
                          : 'bg-[rgba(238,244,253,0.76)] border-[rgba(196,197,215,0.42)]'
                    }`}
                  >
                    <span
                      className={`w-[18px] h-[18px] shrink-0 mt-[2px] rounded-full border-[1.5px] ${
                        selected
                          ? dark
                            ? 'border-[#38BDF8] bg-[#2563EB]'
                            : 'border-[#0037B0] bg-[#0037B0]'
                          : 'border-[#96A2B5]'
                      }`}
                    />
                    <div className="flex-1 min-w-0 flex flex-col gap-[3px]">
                      <span className={`font-medium text-[12px] leading-[19px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                        {t(option.label)}
                      </span>
                      {'french' in option && option.french ? (
                        <span className={`font-mono-code text-[10px] leading-[16px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#6D788A]'}`}>
                          {option.french}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
            {currentId === 'q3' && (
              <ActionButton
                label="فتح متابعة سريرية تفرعية"
                icon="source-branch"
                variant="secondary"
                disabled={!answer}
                onPress={() => navigate(routePaths.breathyFollowup(assessmentId))}
              />
            )}
            <div
              className={`w-full min-w-0 flex flex-row flex-wrap items-center gap-2 pt-[15px] border-t ${
                dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.28)]'
              }`}
            >
              <ActionButton label="السؤال السابق" icon="arrow-right" variant="secondary" onPress={goPrevious} />
              <div className="flex-1 min-w-[8px]" />
              <ActionButton
                label="حفظ التقدم"
                icon="content-save-outline"
                variant="secondary"
                onPress={() => {
                  if (answer) setQuestionnaireAnswer(assessmentId, currentId, answer);
                  setSaveMessage(
                    isApiMode
                      ? currentPersist === 'error'
                        ? t('فشل الحفظ — أعد المحاولة')
                        : t('تم الحفظ على الخادم ✓')
                      : t('حُفظت الإجابات في ذاكرة هذه الجلسة فقط.'),
                  );
                }}
              />
              <ActionButton label="عرض الملخص" icon="clipboard-list-outline" variant="quiet" onPress={() => setReview(true)} />
              <ActionButton label={currentId === 'q4' ? 'إنهاء الأسئلة' : 'السؤال التالي'} icon="arrow-left" onPress={goNext} disabled={!answer} />
            </div>
            {isApiMode && currentPersist === 'saving' ? (
              <InlineNotice tone="info" text={t('جارٍ الحفظ على الخادم...')} />
            ) : isApiMode && currentPersist === 'error' ? (
              <InlineNotice tone="warning" text={t('فشل الحفظ — أعد المحاولة')} />
            ) : saveMessage ? (
              <InlineNotice tone="success" text={saveMessage} />
            ) : null}
          </Surface>
        </PageSection>
      ) : (
        <PageSection
          title="ملخص الاستبيان السريري التكيفي"
          subtitle="اختر تعديل للعودة إلى أي إجابة؛ القيم غير المعروفة تبقى ظاهرة ولا تُحوّل إلى استنتاج."
        >
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[14px] !p-[18px]">
            <ReviewAnswerGroup
              title="الإجابات المؤكدة / المسجلة"
              rows={confirmedAnswers.map((item) => ({
                id: item.id,
                label: `${t(item.num)} · ${t(item.domain)}`,
                value: t(item.options.find((option) => option.value === questionnaireAnswers[`${assessmentId}:${item.id}`])?.label ?? ''),
                edit: () => editAnswer(item.id),
              }))}
              empty="لم تُسجل إجابات مؤكدة بعد."
            />
            <ReviewAnswerGroup
              title="لم يتم التقييم / غير معروف"
              rows={unknownAnswers.map((item) => ({
                id: item.id,
                label: `${t(item.num)} · ${t(item.domain)}`,
                value: t(item.options.find((option) => option.value === questionnaireAnswers[`${assessmentId}:${item.id}`])?.label ?? ''),
                edit: () => editAnswer(item.id),
              }))}
              empty="لا توجد إجابات من هذا النوع مسجلة."
            />
            <div className={`w-full min-w-0 flex flex-col gap-[10px] pt-3 border-t ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.3)]'}`}>
              <span className={`font-semibold text-[14px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('إجابات متعارضة تتطلب مراجعة المختص')}
              </span>
              <span className={`text-[12px] leading-[20px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('لا يكتشف التطبيق التعارضات آلياً. دوّنها يدوياً ولا تعتمد على استنتاج النظام.')}
              </span>
              <FormTextField
                label="ملاحظات التعارض / ما يحتاج مراجعة"
                value={conflictNotes}
                onChange={(value) => setQuestionnaireAnswer(assessmentId, 'q_conflicts', value)}
                multiline
                placeholder="أدخل الإجابات التي تحتاج مراجعة مع الإشارة إلى مصدرها..."
              />
            </div>
            <div className={`w-full min-w-0 flex flex-col gap-[10px] pt-3 border-t ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.3)]'}`}>
              <span className={`font-semibold text-[14px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('مجالات تتطلب معلومات إضافية / لم تُسجل بعد')}
              </span>
              {missingDomains.map(({ module }) => (
                <button
                  type="button"
                  key={module.id}
                  onClick={() => navigate(routePaths.module(assessmentId, module.id))}
                  className="py-[5px] text-start cursor-pointer"
                >
                  <span className={`font-semibold text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                    {module.number} · {t(module.title)} — {t('فتح المجال')}
                  </span>
                </button>
              ))}
              {missingDomains.length === 0 && (
                <span className={`text-[12px] leading-[20px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {t('تم توثيق مدخلات لكل مجال؛ راجعها يدوياً.')}
                </span>
              )}
            </div>
            <InlineNotice text="ملخص وصفي فقط؛ لا توجد قواعد لتحديد نمط أو شدة أو موقع إصابة." />
          </Surface>
          <div className="w-full min-w-0 flex flex-row flex-wrap items-center gap-2 pt-[15px]">
            <ActionButton label="العودة إلى آخر سؤال" icon="arrow-right" variant="secondary" onPress={() => setReview(false)} />
            <div className="flex-1 min-w-[8px]" />
            <ActionButton
              label="فتح ملخص العلامات السريرية"
              icon="clipboard-list-outline"
              onPress={() => navigate(routePaths.module(assessmentId, 'clinical-signs'))}
            />
          </div>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}

function ReviewAnswerGroup({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: Array<{ id: string; label: string; value: string; edit: () => void }>;
  empty: string;
}) {
  const { t, dark } = useTranslation();
  return (
    <div className={`w-full min-w-0 flex flex-col gap-[10px] pt-3 border-t first:border-t-0 first:pt-0 ${dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.3)]'}`}>
      <span className={`font-semibold text-[14px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t(title)}</span>
      {rows.length ? (
        rows.map((row) => (
          <div key={row.id} className={`w-full min-w-0 p-[13px] rounded-[12px] ${dark ? 'bg-[#202D42]/80' : 'bg-[rgba(238,244,253,0.68)]'}`}>
            <div className="w-full min-w-0 flex flex-row items-start justify-between gap-2">
              <div className="flex-1 min-w-0 flex flex-col gap-[7px]">
                <span className={`font-semibold text-[14px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{row.label}</span>
                <span className={`font-medium text-[12px] leading-[19px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>{row.value}</span>
              </div>
              <button type="button" onClick={row.edit} className="cursor-pointer">
                <span className={`font-semibold text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>{t('تعديل')}</span>
              </button>
            </div>
          </div>
        ))
      ) : (
        <span className={`text-[12px] leading-[20px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t(empty)}</span>
      )}
    </div>
  );
}

export function BreathinessFollowupScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const { questionnaireAnswers, setQuestionnaireAnswer } = useDemoClinicalStore();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const initialAnswer = questionnaireAnswers[`${assessmentId}:q3`];
  const [branch, setBranch] = useState<'breathy' | 'hoarse' | 'strained' | 'skip'>(() =>
    initialAnswer === 'hoarse'
      ? 'hoarse'
      : initialAnswer === 'strained'
        ? 'strained'
        : initialAnswer === 'normal' || initialAnswer === 'unknown' || initialAnswer === 'not_assessed'
          ? 'skip'
          : 'breathy',
  );
  const [review, setReview] = useState(false);

  const branches = {
    breathy: { label: 'صوت هوائي', num: 'السؤال 03-أ', domain: 'متابعة الصوت الهوائي', french: 'Suivi — Voix soufflée', text: 'متى يظهر الطابع الهوائي في الصوت؟', desc: 'متابعة سياقية مرتبطة باختيار Voix soufflée (Breathy).', options: ['مستمر طوال الكلام', 'يظهر بعد فترة من الحديث', 'متقطع', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
    hoarse: { label: 'صوت مبحوح', num: 'السؤال 03-ب', domain: 'متابعة البحة الصوتية', french: 'Suivi — Voix rauque', text: 'هل تتغير البحة أثناء الكلام المتواصل أو بعد التنحنح؟', desc: 'متابعة سياقية مرتبطة باختيار Voix rauque (Hoarse).', options: ['بحة ثابتة طوال الكلام', 'تزداد مع استمرار الحديث', 'تتحسن مؤقتاً بعد التنحنح', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
    strained: { label: 'صوت مجهد', num: 'السؤال 03-ج', domain: 'متابعة الإجهاد الصوتي', french: 'Suivi — Voix forcée', text: 'هل يرافق الإجهاد الصوتي انقطاعات في تدفق الصوت؟', desc: 'متابعة سياقية مرتبطة باختيار Voix forcée (Strained).', options: ['نعم، مع انقطاعات صوتية', 'جهد مستمر دون انقطاعات', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
    skip: { label: 'طبيعي / غير معروف (تخطي المتابعة)', num: 'السؤال 04', domain: 'الرنين الصوتي', french: 'Résonance', text: 'تم تخطي متابعة جودة الصوت — هل لوحظ تغير في الرنين الأنفي؟', desc: 'عند اختيار طبيعي أو غير معروف، تُتخطى المتابعة غير ذات الصلة.', options: ['فرط الأنفية (Hypernasalité)', 'نقص الأنفية (Hyponasalité)', 'غير مُلاحظ بعد الفحص', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
  } as const;

  const q = branches[branch];
  const key = `followup_${branch}`;
  const value = questionnaireAnswers[`${assessmentId}:${key}`] ?? '';

  const selectBranch = (next: typeof branch) => {
    setBranch(next);
    // R16 fix: 'skip' only skips the follow-up — it must not fabricate or
    // overwrite the persisted q3 answer. Clear stale follow-up answers for
    // branches that are no longer active.
    if (next !== 'skip') setQuestionnaireAnswer(assessmentId, 'q3', next);
    if (next !== 'breathy') {
      if (questionnaireAnswers[`${assessmentId}:followup_breathy`]) setQuestionnaireAnswer(assessmentId, 'followup_breathy', '');
      if (questionnaireAnswers[`${assessmentId}:q3_breathy`]) setQuestionnaireAnswer(assessmentId, 'q3_breathy', '');
    }
    if (next !== 'hoarse') {
      if (questionnaireAnswers[`${assessmentId}:followup_hoarse`]) setQuestionnaireAnswer(assessmentId, 'followup_hoarse', '');
      if (questionnaireAnswers[`${assessmentId}:q3_hoarse`]) setQuestionnaireAnswer(assessmentId, 'q3_hoarse', '');
    }
    if (next !== 'strained' && questionnaireAnswers[`${assessmentId}:followup_strained`]) {
      setQuestionnaireAnswer(assessmentId, 'followup_strained', '');
    }
  };

  const advance = () => {
    if (!value && branch !== 'skip') return;
    navigate(routePaths.module(assessmentId, 'resonance'));
  };

  return (
    <WorkspaceShell
      title="الاستبيان السريري التكيفي — متابعة تفرعية"
      subtitle={`${assessmentId} · إجابة سابقة محفوظة`}
      activeKey="assessments"
      backHref={routePaths.questionnaire(assessmentId)}
    >
      <DemoNotice>اختَر المسار بناءً على إجابة السؤال السابق. جميع الخيارات وصفية ولا تعيّن نوعاً تشخيصياً.</DemoNotice>
      <PageSection title="المسارات المتاحة">
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          {(Object.keys(branches) as Array<keyof typeof branches>).map((id) => (
            <button
              type="button"
              key={id}
              onClick={() => selectBranch(id)}
              className={`px-3 py-[9px] rounded-[10px] border cursor-pointer ${
                branch === id
                  ? dark
                    ? 'bg-[#2563EB] border-[#3B82F6]'
                    : 'bg-[#0037B0] border-[#0037B0]'
                  : dark
                    ? 'bg-[#202D42] border-[#35445A]'
                    : 'bg-[rgba(238,244,253,0.8)] border-[rgba(196,197,215,0.45)]'
              }`}
            >
              <span className={`font-medium text-[11px] ${branch === id ? 'text-white' : dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t(branches[id].label)}
              </span>
            </button>
          ))}
        </div>
      </PageSection>

      {!review ? (
        <PageSection title={t(q.text)} subtitle={`${t(q.num)} · ${t(q.domain)} (${q.french})`}>
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[18px] !p-[18px]">
            <p className={`w-full text-[12px] leading-[21px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#647086]'}`}>{t(q.desc)}</p>
            {branch === 'skip' && <InlineNotice text="تم تخطي أسئلة المتابعة الصوتية المرتبطة بمسارات أخرى." />}
            <div className="w-full min-w-0 flex flex-col gap-[9px]">
              {q.options.map((option) => {
                const selected = value === option;
                return (
                  <button
                    type="button"
                    key={option}
                    onClick={() => setQuestionnaireAnswer(assessmentId, key, option)}
                    className={`w-full min-w-0 min-h-[48px] flex flex-row items-start gap-[11px] px-[13px] py-3 rounded-[13px] border text-start cursor-pointer ${
                      selected
                        ? dark
                          ? 'bg-[#1D2D45] border-[#38BDF8]'
                          : 'bg-[#E7F2FF] border-[#0037B0]'
                        : dark
                          ? 'bg-[#202D42]/80 border-[#35445A]'
                          : 'bg-[rgba(238,244,253,0.76)] border-[rgba(196,197,215,0.42)]'
                    }`}
                  >
                    <span
                      className={`w-[18px] h-[18px] shrink-0 mt-[2px] rounded-full border-[1.5px] ${
                        selected
                          ? dark
                            ? 'border-[#38BDF8] bg-[#2563EB]'
                            : 'border-[#0037B0] bg-[#0037B0]'
                          : 'border-[#96A2B5]'
                      }`}
                    />
                    <span className={`flex-1 min-w-0 font-medium text-[12px] leading-[20px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                      {t(option)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div
              className={`w-full min-w-0 flex flex-row flex-wrap items-center gap-2 pt-[15px] border-t ${
                dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.28)]'
              }`}
            >
              <ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={() => setReview(true)} />
              <div className="flex-1 min-w-[8px]" />
              <ActionButton label="الانتقال إلى الرنين (04)" icon="arrow-left" onPress={advance} disabled={!value && branch !== 'skip'} />
            </div>
          </Surface>
        </PageSection>
      ) : (
        <PageSection title="المراجعة النهائية للاستبيان التكيفي">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[14px] !p-[18px]">
            <span className={`font-semibold text-[14px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t(q.num)} · {t(q.domain)}
            </span>
            <span className={`font-medium text-[12px] leading-[19px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
              {value ? t(value) : t('تم تخطي المتابعة')}
            </span>
            <ActionButton label="العودة للسؤال" variant="secondary" icon="arrow-right" onPress={() => setReview(false)} />
            <InlineNotice text="الإجابة المفرّعة تُحفظ منفصلة وتظل قابلة للتعديل." />
          </Surface>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}

function moduleIcon(id: ModuleId): IconName {
  const map: Record<ModuleId, IconName> = {
    'oral-motor': 'face-man-outline',
    'respiration': 'air-filter',
    'phonation': 'waveform',
    'resonance': 'waves',
    'articulation': 'account-voice',
    'prosody': 'music-note-outline',
    'intelligibility': 'ear-hearing',
    'clinical-signs': 'clipboard-list-outline',
  };
  return map[id];
}
