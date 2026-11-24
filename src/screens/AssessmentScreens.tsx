import { ThemedPressable as Pressable, ThemedText as Text, ThemedView as View } from '../components/LocaleTheme';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from '../components/LocaleTheme';
import { useRouter, type Href } from 'expo-router';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice, StatusChoices } from '../components/ClinicalControls';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { DEMO_ASSESSMENT_ID, routePaths, statusText } from '../navigation/routes';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import type { ClinicalStatus } from '../types/clinical';
import { colors, font, radius } from '../theme/tokens';

export type ModuleId = 'oral-motor' | 'respiration' | 'phonation' | 'resonance' | 'articulation' | 'prosody' | 'intelligibility' | 'clinical-signs';
type FieldDef = { id: string; label: string; kind?: 'status' | 'text' | 'number' | 'note' | 'check' | 'choice'; placeholder?: string; options?: string[]; helper?: string };
type GroupDef = { title: string; fields: FieldDef[] };
type ModuleDef = { id: ModuleId; number: string; title: string; french?: string; description: string; groups: GroupDef[]; audio?: boolean; tabs?: string[] };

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
  { id: 'phonation', number: '03', title: 'التصويت والصوت', french: 'Phonation / Voix', description: 'افصل الملاحظة الإدراكية عن أي قياس صوتي. لا تتوفر هنا خدمة تسجيل أو DSP فعلية.', audio: true, tabs: ['الملاحظات السريرية', 'التسجيل الصوتي', 'التحليل الصوتي (DSP)'], groups: [
    { title: 'الملاحظات السريرية', fields: [{ id: 'quality', label: 'جودة الصوت (Qualité vocale)', kind: 'status' }, { id: 'volume-pitch', label: 'شدة الصوت / طبقة الصوت / الاستمرارية', kind: 'status' }, { id: 'hoarse-tremor', label: 'البحة / الرجفان / الإجهاد الصوتي', kind: 'status' }, { id: 'duration', label: 'مدة التصويت المستمر وتغيرات الكلام', kind: 'status' }, { id: 'observation', label: 'النتيجة أو الملاحظة السريرية', kind: 'note', placeholder: 'النتيجة أو الملاحظة السريرية...' }, { id: 'continuous-notes', label: 'ملاحظات حول تغيرات الصوت أثناء الحديث المتواصل', kind: 'note', placeholder: 'ملاحظات سريرية اختيارية حول تغيرات الصوت أثناء الحديث المتواصل...' }] },
    { title: 'التسجيل الصوتي الاختياري', fields: [{ id: 'recording-consent', label: 'موافقة التسجيل الصوتي موثقة', kind: 'check' }, { id: 'recording-condition', label: 'مدة التسجيل / وصف العينة', kind: 'text', placeholder: 'المدة بالثواني (عند القياس) أو ملاحظة...' }] },
    { title: 'التحليل الصوتي (DSP)', fields: [{ id: 'dsp-note', label: 'حالة التحليل الصوتي', kind: 'text', placeholder: 'لا توجد قياسات DSP فعلية مرتبطة بهذا النموذج.' }] },
  ] },
  { id: 'resonance', number: '04', title: 'الرنين الصوتي', french: 'Résonance', description: 'تسجيل إدراكي للأخصائي وقياسات آلية اختيارية عند توفر جهاز متخصص.', groups: [
    { title: 'عناصر التقييم السريري للرنين', fields: [{ id: 'hypernasality', label: 'فرط الأنفية (Hypernasalité)', kind: 'status' }, { id: 'hyper-note', label: 'ملاحظة فرط الأنفية', kind: 'note', placeholder: 'الملاحظة السريرية المباشرة لفرط الأنفية...' }, { id: 'hyponasality', label: 'نقص الأنفية (Hyponasalité)', kind: 'status' }, { id: 'hypo-note', label: 'ملاحظة نقص الأنفية', kind: 'note', placeholder: 'الملاحظة السريرية المباشرة لنقص الأنفية...' }, { id: 'nasal-emission', label: 'تسرب الهواء من الأنف (Échappement)', kind: 'status' }, { id: 'emission-note', label: 'ملاحظة تسرب الهواء الأنفي', kind: 'note', placeholder: 'الملاحظة السريرية لتسرب الهواء الأنفي أثناء الفحص...' }, { id: 'coordination', label: 'التنسيق بين الرنين والكلام', kind: 'status' }, { id: 'coordination-note', label: 'وصف التنسيق', kind: 'note', placeholder: 'توصيف التنسيق بين الرنين وإنتاج الكلام...' }, { id: 'professional-notes', label: 'ملاحظات مهنية إضافية للأخصائي', kind: 'note', placeholder: 'أدخل أي ملاحظات سريرية إضافية حول سلوك الرنين...' }] },
    { title: 'القياسات الآلية للرنين (اختياري)', fields: [{ id: 'nasometer', label: 'يتوفر جهاز Nasometer أو معدات متخصصة', kind: 'check' }, { id: 'oral-nasalance', label: 'مقطع فموي — Nasalance (%)', kind: 'number', placeholder: '—' }, { id: 'nasal-nasalance', label: 'مقطع أنفي — Nasalance (%)', kind: 'number', placeholder: '—' }, { id: 'device', label: 'الجهاز / المرجع المرفق', kind: 'text', placeholder: 'اسم الجهاز أو رقم الملف...' }] },
  ] },
  { id: 'articulation', number: '05', title: 'النطق ومخارج الأصوات', french: 'Articulation', description: 'توثيق دقة إنتاج الحروف وأنواع الأخطاء كما لاحظها المختص.', audio: true, tabs: ['المجالات النطقية (8)', 'ملاحظات إنتاج الكلام', 'التسجيل الصوتي'], groups: [
    { title: 'أولاً: إنتاج الحروف المتحركة', fields: [{ id: 'vowel-accuracy', label: 'دقة نطق الحروف المتحركة', kind: 'status' }, { id: 'vowels-affected', label: 'الحروف المتحركة المتأثرة', kind: 'text', placeholder: 'أمثلة الحروف المتحركة أو الكلمات المتأثرة (اختياري)...' }] },
    { title: 'ثانياً: إنتاج الحروف الساكنة', fields: [{ id: 'consonant-accuracy', label: 'دقة نطق الحروف الساكنة', kind: 'status' }, { id: 'consonants-affected', label: 'الحروف الساكنة المتأثرة', kind: 'text', placeholder: 'أمثلة الحروف الساكنة أو الكلمات المتأثرة...' }] },
    { title: 'ثالثاً: أنواع الأخطاء النطقية', fields: [{ id: 'omissions', label: 'حذف الأصوات (Omissions)', kind: 'status' }, { id: 'omission-examples', label: 'الأصوات المحذوفة', kind: 'text', placeholder: 'الأصوات المحذوفة (Omissions)...' }, { id: 'substitutions', label: 'استبدال الأصوات (Substitutions)', kind: 'status' }, { id: 'substitution-examples', label: 'الأصوات المستبدلة', kind: 'text', placeholder: 'الأصوات المستبدلة (Substitutions)...' }, { id: 'distortions', label: 'تشويه الأصوات (Distorsions)', kind: 'status' }, { id: 'distortion-examples', label: 'الأصوات المشوهة', kind: 'text', placeholder: 'الأصوات المشوهة (Distorsions)...' }] },
    { title: 'رابعاً: ملاحظات الحركات النطقية', fields: [{ id: 'slow', label: 'بطء النطق', kind: 'status' }, { id: 'irregular', label: 'عدم انتظام النطق', kind: 'status' }, { id: 'motor-accuracy', label: 'دقة الحركات النطقية', kind: 'status' }, { id: 'articulation-notes', label: 'ملاحظات نطقية إضافية', kind: 'note', placeholder: 'ملاحظات نطقية إضافية...' }] },
    { title: 'تسجيل المهمة (اختياري)', fields: [{ id: 'recording-consent', label: 'تم التحقق من موافقة المريض على التسجيل الصوتي الاختياري', kind: 'check' }] },
  ] },
  { id: 'prosody', number: '06', title: 'التنغيم والإيقاع', french: 'Prosodie', description: 'سجّل خصائص السرعة والإيقاع والتنغيم والوقفات دون استنتاجات آلية.', audio: true, tabs: ['المجالات السريرية (4)', 'أنماط الكلام', 'التسجيل و DSP'], groups: [
    { title: '1. سرعة الكلام والإيقاع', fields: [{ id: 'speech-rate', label: 'سرعة الكلام', kind: 'status' }, { id: 'rhythm', label: 'الإيقاع', kind: 'status' }, { id: 'rate-notes', label: 'أمثلة أو ملاحظات أثناء الكلام', kind: 'text', placeholder: 'أمثلة ملاحظة أثناء الكلام (اختياري)...' }] },
    { title: '2. التنغيم والنبر والتشديد', fields: [{ id: 'intonation', label: 'التنغيم', kind: 'status' }, { id: 'stress', label: 'النبر والتشديد', kind: 'status' }, { id: 'intonation-low', label: 'انخفاض تنوع التنغيم', kind: 'status' }, { id: 'stress-pattern', label: 'نبر مفرط أو متساوٍ (عند الملاحظة)', kind: 'status' }] },
    { title: '3. الوقفات', fields: [{ id: 'pauses', label: 'الوقفات أثناء الكلام', kind: 'status' }, { id: 'pause-examples', label: 'مواضع الوقفات الملاحظة', kind: 'text', placeholder: 'أمثلة مواضع الوقفات الملاحظة...' }, { id: 'unusual-pauses', label: 'وقفات غير معتادة', kind: 'status' }] },
    { title: '4. الملخص السريري والملاحظات', fields: [{ id: 'prosody-disorder', label: 'اضطراب التنغيم', kind: 'status' }, { id: 'slow-rate', label: 'بطء سرعة الكلام', kind: 'status' }, { id: 'fast-rate', label: 'تسارع سرعة الكلام', kind: 'status' }, { id: 'irregular-rate', label: 'عدم انتظام سرعة الكلام', kind: 'status' }, { id: 'irregular-rhythm', label: 'عدم انتظام الإيقاع', kind: 'status' }, { id: 'summary', label: 'ملخص الملاحظات السريرية للتنغيم والإيقاع', kind: 'note', placeholder: 'ملخص الملاحظات السريرية...' }, { id: 'other', label: 'ملاحظات تنغيمية وإيقاعية أخرى', kind: 'note', placeholder: 'ملاحظات تنغيمية وإيقاعية أخرى...' }] },
    { title: 'التسجيل الصوتي المرتبط', fields: [{ id: 'recording-consent', label: 'موافقة التسجيل الصوتي موثقة', kind: 'check' }] },
  ] },
  { id: 'intelligibility', number: '07', title: 'وضوح الكلام', french: 'Intelligibilité', description: 'توثيق إدراك المختص والمستمع، وربط أي توثيق كمي ببروتوكول محدد يختاره المختص.', audio: true, tabs: ['المجالات السريرية (5)', 'التوثيق الكمي الاختياري', 'مهمة التسجيل'], groups: [
    { title: '1. الوضوح العام للكلام', fields: [{ id: 'global', label: 'الفهم العام للكلام', kind: 'status' }, { id: 'global-notes', label: 'أمثلة سهولة فهم الكلام', kind: 'text', placeholder: 'سهولة فهم كلام المريض والأمثلة السريرية الملاحظة...' }] },
    { title: '2. فهم الكلمات والجمل', fields: [{ id: 'words-understood', label: 'الكلمات المفهومة', kind: 'status' }, { id: 'word-notes', label: 'ملاحظات الكلمات المفردة', kind: 'text', placeholder: 'ملاحظات أو أمثلة حول فهم الكلمات المفردة...' }, { id: 'sentences-understood', label: 'الجمل المفهومة', kind: 'status' }, { id: 'sentence-notes', label: 'ملاحظات الجمل المتواصلة', kind: 'text', placeholder: 'ملاحظات أو أمثلة حول فهم الجمل المتواصلة...' }] },
    { title: '3. مجهود المستمع', fields: [{ id: 'listener-effort', label: 'المجهود اللازم لفهم الكلام', kind: 'status' }, { id: 'repetition', label: 'يحتاج المستمع إلى إعادة أو تكرار الكلام لفهمه', kind: 'status' }, { id: 'effort-notes', label: 'وصف المجهود الإضافي', kind: 'text', placeholder: 'توصيف المجهود الإضافي المطلوب من المستمع...' }] },
    { title: '4. تغير الوضوح والسياق', fields: [{ id: 'context-variation', label: 'تغير وضوح الكلام حسب الموقف', kind: 'status' }, { id: 'context-notes', label: 'اختلاف السياقات', kind: 'text', placeholder: 'حوار مباشر، قراءة، إرهاق، ضوضاء...' }] },
    { title: '5. التوثيق الكمي الاختياري وملاحظات المختص', fields: [{ id: 'protocol', label: 'البروتوكول المعتمد / المصدر', kind: 'text', placeholder: 'اسم البروتوكول السريري المعتمد...' }, { id: 'presented-words', label: 'عدد الكلمات المقدمة', kind: 'number', placeholder: '—' }, { id: 'correct-words', label: 'الكلمات المفهومة صحيحاً', kind: 'number', placeholder: '—' }, { id: 'interpretation', label: 'التفسير السريري للأخصائي', kind: 'note', placeholder: 'ملاحظات المختص والملخص السريري لوضوح الكلام...' }] },
    { title: 'ربط عينة صوتية بالمهمة', fields: [{ id: 'recording-consent', label: 'موافقة التسجيل الصوتي موثقة', kind: 'check' }, { id: 'record-ref', label: 'مرجع التسجيل أو وصف المهمة', kind: 'text', placeholder: 'مرجع التسجيل أو وصف المهمة...' }] },
  ] },
  { id: 'clinical-signs', number: '08', title: 'ملخص العلامات السريرية', french: 'Synthèse des signes cliniques', description: 'مراجعة العناصر الموثقة والناقصة مع مصدر كل ملاحظة؛ الخلاصة المهنية تُكتب يدوياً.', groups: [{ title: 'مراجعة العلامات السريرية', fields: [{ id: 'summary-note', label: 'ملخص وصفي للمشاهدات السريرية', kind: 'note', placeholder: 'اكتب ملخصاً وصفياً مع الإشارة إلى مصادر الملاحظة...' }, { id: 'missing-items', label: 'عناصر لم يتم تقييمها أو معلومات ناقصة', kind: 'note', placeholder: 'دوّن العناصر غير المقيّمة أو التي تحتاج متابعة...' }, { id: 'professional-conclusion', label: 'قراءة المختص المهنية (اختياري)', kind: 'note', placeholder: 'قراءة مهنية مستقلة بعد مراجعة الملف، دون توليد آلي...' }] }] }
];

const REGIONS = ['الشفاه • Lèvres', 'اللسان • Langue', 'الفك • Mâchoire', 'الحنك الرخو • Voile du palais', 'الوجه والتناظر • Face et symétrie'];
const initialDemoStatus: Record<ModuleId, 'completed' | 'inProgress' | 'notStarted' | 'notAssessed'> = { 'oral-motor': 'completed', respiration: 'completed', phonation: 'inProgress', resonance: 'inProgress', articulation: 'notStarted', prosody: 'notStarted', intelligibility: 'notAssessed', 'clinical-signs': 'notStarted' };
function initialStatusFor(assessmentId: string, moduleId: ModuleId) { return assessmentId === DEMO_ASSESSMENT_ID ? initialDemoStatus[moduleId] : 'notStarted' as const; }

export function ClinicalWorkspaceScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { patients, assessments, moduleStatuses } = useDemoClinicalStore();
  const assessment = assessments.find((item) => item.id === assessmentId) ?? assessments[0];
  const patient = patients.find((item) => item.id === assessment.patientId) ?? patients[0];
  const desktop = width >= 1200;
  return (
    <WorkspaceShell title="التقييم السريري" subtitle={`${patient.displayName} · ${assessmentId} · بيانات تجريبية`} activeKey="assessments" backHref={routePaths.patient(patient.id)}>
      <DemoNotice>مساحة عرض محلية. سجّل الملاحظات الوصفية، ولا يُصدر التطبيق تشخيصاً أو شدة تلقائية.</DemoNotice>
      <PageSection title="أقسام التقييم" subtitle="ثمانية مجالات ضمن مسار واحد؛ التقييم المهني مسؤولية الأخصائي.">
        <View style={[styles.moduleGrid, desktop && styles.moduleGridDesktop]}>{MODULES.map((module) => { const status = moduleStatuses[`${assessmentId}:${module.id}`] ?? initialStatusFor(assessmentId, module.id); return <Pressable key={module.id} onPress={() => router.push(routePaths.module(assessmentId, module.id) as Href)} style={({ pressed }) => [styles.moduleCard, desktop && styles.moduleCardDesktop, pressed && styles.pressed]}><View style={styles.moduleTop}><View style={styles.moduleIcon}><MaterialCommunityIcons name={moduleIcon(module.id)} size={20} color={colors.primary} /></View><Text style={styles.moduleNumber}>{module.number}</Text></View><Text style={styles.moduleTitle}>{module.title}</Text><Text style={styles.moduleFrench}>{module.french}</Text><ClinicalStatusBadge status={status as ClinicalStatus} /><Text style={styles.openLabel}>فتح القسم <MaterialCommunityIcons name="arrow-left" size={14} color={colors.primary} /></Text></Pressable>; })}</View>
      </PageSection>
      <PageSection title="الاستبيان والنتائج" subtitle="تُراجع الإجابات والقياسات ولا تُعامل كتشخيص مستقل.">
        <View style={[styles.actionGrid, desktop && styles.actionGridDesktop]}><LaunchCard desktop={desktop} title="الاستبيان السريري التكيفي" icon="help-circle-outline" description="سؤال واحد في كل خطوة مع متابعة تفرعية محفوظة." onPress={() => router.push(routePaths.questionnaire(assessmentId) as Href)} /><LaunchCard desktop={desktop} title="ملخص العلامات السريرية" icon="clipboard-list-outline" description="ملاحظات مجمعة حسب المجال ومصدرها." onPress={() => router.push(routePaths.module(assessmentId, 'clinical-signs') as Href)} /><LaunchCard desktop={desktop} title="تحليل النتائج وDSP" icon="chart-line" description="القياسات متاحة فقط عند وجود تحليل فعلي." onPress={() => router.push(routePaths.results(assessmentId) as Href)} /></View>
      </PageSection>
      <View style={styles.workflowButtons}><ActionButton label="مقارنة الأنماط السريرية" icon="compare-horizontal" variant="secondary" onPress={() => router.push(routePaths.comparison(assessmentId) as Href)} /><ActionButton label="تقييم الشدة" icon="tune-variant" variant="secondary" onPress={() => router.push(routePaths.severity(assessmentId) as Href)} /><ActionButton label="معاينة التقرير" icon="file-document-outline" variant="secondary" onPress={() => router.push(routePaths.report(assessmentId) as Href)} /></View>
    </WorkspaceShell>
  );
}

function LaunchCard({ title, icon, description, onPress, desktop }: { title: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; description: string; onPress: () => void; desktop: boolean }) {
  return <Pressable onPress={onPress} style={[styles.launchCard, desktop && styles.launchCardDesktop]}><View style={styles.moduleIcon}><MaterialCommunityIcons name={icon} size={21} color={colors.primary} /></View><Text style={styles.moduleTitle}>{title}</Text><Text style={styles.launchDescription}>{description}</Text><Text style={styles.openLabel}>فتح <MaterialCommunityIcons name="arrow-left" size={14} color={colors.primary} /></Text></Pressable>;
}

export function AssessmentModuleScreen({ assessmentId = DEMO_ASSESSMENT_ID, moduleId }: { assessmentId?: string; moduleId: ModuleId }) {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { assessments, observations, moduleStatuses, setObservation, setModuleStatus, saveAssessment } = useDemoClinicalStore();
  const module = MODULES.find((item) => item.id === moduleId)!;
  const [regionIndex, setRegionIndex] = useState(0);
  const [activeTab, setActiveTab] = useState(0);
  const [savedMessage, setSavedMessage] = useState('');
  const desktop = width >= 1200;
  const groups = module.id === 'oral-motor' ? [{ ...module.groups[0], title: REGIONS[regionIndex], fields: module.groups[0].fields.map((field) => ({ ...field, id: `${REGIONS[regionIndex].split(' ')[0]}-${field.id}` })) }] : module.groups;
  const visibleGroups = module.id === 'phonation' && module.tabs ? module.groups.slice(activeTab, activeTab + 1) : module.id === 'articulation' && module.tabs ? (activeTab === 0 ? module.groups.slice(0, 3) : activeTab === 1 ? module.groups.slice(3, 4) : module.groups.slice(4, 5)) : module.id === 'prosody' && module.tabs ? (activeTab === 0 ? module.groups.slice(0, 2) : activeTab === 1 ? module.groups.slice(2, 4) : module.groups.slice(4)) : module.id === 'intelligibility' && module.tabs ? (activeTab === 0 ? module.groups.slice(0, 4) : activeTab === 1 ? module.groups.slice(4, 5) : module.groups.slice(5)) : groups;
  const previous = MODULES[Math.max(0, MODULES.findIndex((item) => item.id === moduleId) - 1)];
  const next = MODULES[Math.min(MODULES.length - 1, MODULES.findIndex((item) => item.id === moduleId) + 1)];
  const statusKey = `${assessmentId}:${moduleId}`;
  const currentStatus = moduleStatuses[statusKey];
  const currentAssessment = assessments.find((item) => item.id === assessmentId);
  const saveOverallStatus = (status: 'inProgress' | 'completed') => { if (currentAssessment) saveAssessment({ ...currentAssessment, status }); };
  const saveProgress = () => { setModuleStatus(assessmentId, moduleId, currentStatus === 'completed' ? 'completed' : 'inProgress'); saveOverallStatus('inProgress'); setSavedMessage('حُفظ التقدم في ذاكرة هذه الجلسة فقط.'); };
  const complete = () => { const hasEntries = moduleId === 'oral-motor' ? REGIONS.every((region) => observations[`${assessmentId}:oral-motor:${region.split(' ')[0]}-region-status`] === 'مكتمل') : Object.entries(observations).some(([key, value]) => key.startsWith(`${assessmentId}:${moduleId}:`) && value.trim().length > 0); if (!hasEntries) { setSavedMessage(moduleId === 'oral-motor' ? 'حدّد كل منطقة تشريحية كمكتملة بعد توثيق ملاحظاتها.' : 'أضف ملاحظة أو حدد استجابة واحدة على الأقل قبل إتمام القسم.'); return; } const allOtherComplete = MODULES.filter((item) => item.id !== moduleId).every((item) => (moduleStatuses[`${assessmentId}:${item.id}`] ?? initialStatusFor(assessmentId, item.id)) === 'completed'); setModuleStatus(assessmentId, moduleId, 'completed'); saveOverallStatus(allOtherComplete ? 'completed' : 'inProgress'); setSavedMessage(allOtherComplete ? 'اكتملت كل الأقسام المسجلة محلياً؛ راجعها مهنياً قبل اعتماد التقييم.' : 'تم إتمام القسم محلياً؛ تبقى أقسام أخرى قيد المراجعة.'); };
  const fieldValue = (fieldId: string) => observations[`${assessmentId}:${moduleId}:${fieldId}`] ?? '';
  const setField = (fieldId: string, value: string) => setObservation(assessmentId, moduleId, fieldId, value);
  const go = (id: ModuleId) => router.push(routePaths.module(assessmentId, id) as Href);

  return (
    <WorkspaceShell title={`${module.number} — ${module.title}`} subtitle={`${module.french ?? ''} · ${assessmentId} · بيانات تجريبية`} activeKey="assessments" backHref={routePaths.assessment(assessmentId)}>
      <DemoNotice>{module.description} لا تُحوّل القياسات إلى تشخيص، ولا تُعرض نتائج مُصطنعة.</DemoNotice>
      {!desktop && <MobileAssessmentNavigation assessmentId={assessmentId} current={moduleId} />}
      <View style={[styles.modulePageGrid, desktop && styles.modulePageGridDesktop]}>
        <View style={[styles.moduleMain, desktop && styles.moduleMainDesktop]}>
          {module.tabs && <View style={styles.tabs}>{module.tabs.map((tab, index) => <Pressable key={tab} onPress={() => setActiveTab(index)} style={[styles.tab, !desktop && styles.mobileTab, activeTab === index && styles.tabActive]}><Text style={[styles.tabText, activeTab === index && styles.tabTextActive]}>{tab}</Text></Pressable>)}</View>}
          {module.id === 'oral-motor' && <View style={styles.regionTabs}>{REGIONS.map((region, index) => <Pressable key={region} onPress={() => setRegionIndex(index)} style={[styles.regionTab, !desktop && styles.mobileRegionTab, regionIndex === index && styles.regionTabActive]}><Text style={[styles.regionText, regionIndex === index && styles.regionTextActive]}>{region}</Text></Pressable>)}</View>}
          <PageSection title={groups[0]?.title ?? module.title} subtitle={module.id === 'oral-motor' ? 'قيّم العناصر التشريحية كلّاً على حدة.' : undefined}>
            {visibleGroups.map((group) => <Surface key={group.title} contentStyle={styles.groupPanel}><Text style={styles.groupTitle}>{group.title}</Text><View style={styles.fieldsGrid}>{group.fields.map((field) => <ModuleField key={field.id} field={field} value={fieldValue(field.id)} onChange={(value) => setField(field.id, value)} />)}</View>{module.id === 'oral-motor' && <ActionButton label="تحديد المنطقة كمكتملة" icon="check-circle-outline" variant="secondary" onPress={() => setField(`${REGIONS[regionIndex].split(' ')[0]}-region-status`, 'مكتمل')} />}</Surface>)}
          </PageSection>
          {module.audio && (!module.tabs || activeTab === module.tabs.length - 1 || module.id === 'phonation' && activeTab === 1) && <PageSection title="التسجيل الصوتي المرتبط" subtitle="التسجيل غير مفعّل في هذا الإصدار؛ لا يتم التقاط أو حفظ صوت."><InlineNotice tone="warning" text="لا توجد خدمة تسجيل أو DSP موصولة. لا تُظهر الواجهة تسجيلاً وهمياً." />{module.id !== 'phonation' && <CheckField label="موافقة المريض على التسجيل موثقة" value={fieldValue('recording-consent') === 'true'} onChange={(v) => setField('recording-consent', String(v))} />}<View style={styles.actionRow}><ActionButton label="بدء التسجيل" icon="microphone-outline" variant="secondary" disabled onPress={() => undefined} /><ActionButton label="عرض التسجيلات" icon="playlist-play" variant="quiet" disabled onPress={() => undefined} /></View></PageSection>}
          {savedMessage ? <InlineNotice tone={savedMessage.startsWith('أضف') ? 'warning' : 'success'} text={savedMessage} /> : null}
          <View style={styles.moduleFooter}>{previous.id !== moduleId && <ActionButton label={`السابق · ${previous.title}`} icon="arrow-right" variant="secondary" onPress={() => go(previous.id)} />}<View style={styles.footerSpacer} /><ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={saveProgress} /><ActionButton label={`إتمام القسم ${module.number}`} icon="check-circle-outline" onPress={complete} />{next.id !== moduleId && <ActionButton label="التالي" icon="arrow-left" onPress={() => go(next.id)} />}</View>
        </View>
        {desktop && <View style={styles.progressRailWrap}><ModuleProgressRail assessmentId={assessmentId} current={moduleId} /></View>}
      </View>
    </WorkspaceShell>
  );
}

function ModuleField({ field, value, onChange }: { field: FieldDef; value: string; onChange: (value: string) => void }) {
  if (field.kind === 'status') return <StatusChoices label={field.label} value={value} onChange={onChange} />;
  if (field.kind === 'check') return <CheckField label={field.label} value={value === 'true'} onChange={(checked) => onChange(String(checked))} />;
  if (field.kind === 'choice' && field.options) return <ChoiceField label={field.label} value={value} options={field.options} onChange={onChange} helper={field.helper} />;
  return <FormTextField label={field.label} value={value} onChange={onChange} placeholder={field.placeholder} multiline={field.kind === 'note'} keyboardType={field.kind === 'number' ? 'decimal-pad' : 'default'} helper={field.helper} />;
}

function ModuleProgressRail({ assessmentId, current }: { assessmentId: string; current: ModuleId }) {
  const router = useRouter(); const { moduleStatuses } = useDemoClinicalStore();
  return <Surface contentStyle={styles.progressRail}><Text style={styles.groupTitle}>أقسام التقييم</Text>{MODULES.map((module) => { const status = moduleStatuses[`${assessmentId}:${module.id}`] ?? initialStatusFor(assessmentId, module.id); return <Pressable key={module.id} onPress={() => router.push(routePaths.module(assessmentId, module.id) as Href)} style={[styles.railItem, current === module.id && styles.railItemActive]}><Text style={styles.moduleNumber}>{module.number}</Text><View style={styles.railText}><Text style={styles.railTitle}>{module.title}</Text><Text style={styles.railStatus}>{statusText[status as ClinicalStatus]}</Text></View></Pressable>; })}</Surface>;
}

function MobileAssessmentNavigation({ assessmentId, current }: { assessmentId: string; current: ModuleId }) {
  const { width } = useWindowDimensions();
  const { moduleStatuses } = useDemoClinicalStore();
  const router = useRouter();
  if (width >= 1200) return null;
  return <Surface contentStyle={styles.mobileProgressPanel}>
    <Text style={styles.groupTitle}>أقسام التقييم · اختر قسماً للانتقال مباشرة</Text>
    <View style={styles.mobileProgressGrid}>
      {MODULES.map((module) => {
        const status = moduleStatuses[`${assessmentId}:${module.id}`] ?? initialStatusFor(assessmentId, module.id);
        return <Pressable key={module.id} accessibilityRole="button" accessibilityLabel={`${module.number} · ${module.title} · ${statusText[status as ClinicalStatus]}`} accessibilityState={{ selected: current === module.id }} onPress={() => router.push(routePaths.module(assessmentId, module.id) as Href)} style={[styles.mobileProgressItem, current === module.id && styles.mobileProgressItemActive]}>
          <Text style={styles.mobileProgressNumber}>{module.number}</Text>
          <Text numberOfLines={3} style={[styles.mobileProgressTitle, current === module.id && styles.mobileProgressTitleActive]}>{module.title}</Text>
        </Pressable>;
      })}
    </View>
  </Surface>;
}

export function ClinicalSignsSummaryScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { assessments, observations, moduleStatuses, setObservation, setModuleStatus, saveAssessment, professionalNotes, setProfessionalNote } = useDemoClinicalStore();
  const [sourceModule, setSourceModule] = useState(MODULES[0].title);
  const [taskName, setTaskName] = useState('');
  const [observationText, setObservationText] = useState('');
  const [review, setReview] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const captured = Object.entries(observations).filter(([key, value]) => key.startsWith(`${assessmentId}:`) && value && value !== 'غير معروف' && value !== 'لم يتم التقييم');
  const addObservation = () => { if (!observationText.trim()) return; setObservation(assessmentId, 'clinical-signs', `${sourceModule}:${taskName || 'ملاحظة'}`, observationText); setObservationText(''); };
  return (
    <WorkspaceShell title="ملخص العلامات السريرية" subtitle={`08 · مراجعة حسب المصدر · ${assessmentId}`} activeKey="assessments" backHref={routePaths.assessment(assessmentId)}>
      <DemoNotice>الخلاصة هنا تُحررها الأخصائية. لا يتم توليد تشخيص أو نوع عسر تلفظ آلياً.</DemoNotice>
      <MobileAssessmentNavigation assessmentId={assessmentId} current="clinical-signs" />
      <View style={styles.sectionTabs}>{['العلامات', 'الناقصة', 'الخلاصة'].map((tab) => <Pressable key={tab} onPress={() => setReview(tab === 'الخلاصة')} style={[styles.tab, width < 1200 && styles.mobileTab, review === (tab === 'الخلاصة') && styles.tabActive]}><Text style={[styles.tabText, review === (tab === 'الخلاصة') && styles.tabTextActive]}>{tab}</Text></Pressable>)}</View>
      {!review ? <>
        <PageSection title="1. نظرة عامة على العلامات المسجلة (حسب المصدر)"><Surface contentStyle={styles.findingsPanel}>{captured.length === 0 ? <Text style={styles.muted}>لا توجد ملاحظات مسجلة بعد. تُجمع إجابات الحالات والملاحظات من وحدات التقييم.</Text> : captured.map(([key, value]) => <View key={key} style={styles.findingRow}><Text style={styles.findingSource}>{sourceLabel(key)}</Text><Text style={styles.findingValue}>{value}</Text></View>)}</Surface></PageSection>
        <PageSection title="2. المعلومات الناقصة والعناصر غير المقيّمة"><Surface contentStyle={styles.findingsPanel}>{MODULES.filter((m) => m.id !== 'clinical-signs').map((module) => { const count = Object.keys(observations).filter((key) => key.startsWith(`${assessmentId}:${module.id}:`)).length; return <View key={module.id} style={styles.findingRow}><Text style={styles.findingSource}>{module.number} · {module.title}</Text><Text style={styles.findingValue}>{count ? `${count} عنصر موثق يدوياً` : 'لم تُسجل ملاحظات'}</Text></View>; })}</Surface></PageSection>
        <PageSection title="إضافة ملاحظة بمصدرها"><Surface contentStyle={styles.groupPanel}><ChoiceField label="القسم المصدر" value={sourceModule} options={MODULES.map((module) => module.title)} onChange={setSourceModule} /><FormTextField label="اسم المهمة أو الفحص المصدر" value={taskName} onChange={setTaskName} placeholder="اسم المهمة أو الفحص المصدر..." /><FormTextField label="نص الملاحظة السريرية" value={observationText} onChange={setObservationText} multiline placeholder="نص الملاحظة السريرية..." /><ActionButton label="إضافة ملاحظة بمصدرها" icon="plus-circle-outline" onPress={addObservation} /></Surface></PageSection>
      </> : <PageSection title="3. الخلاصة السريرية للمختص"><FormTextField label="الخلاصة السريرية المعتمدة للأخصائي" value={professionalNotes[assessmentId] ?? ''} onChange={(value) => setProfessionalNote(assessmentId, value)} multiline placeholder="يحررها الأخصائي دون توليد آلي للتشخيص أو نوع عسر التلفظ..." /><InlineNotice text="لا توجد صياغة سريرية تُولّد تلقائياً. راجع كل الملاحظات ومصادرها." /></PageSection>}
      {statusMessage ? <InlineNotice tone={statusMessage.startsWith('أضف') ? 'warning' : 'success'} text={statusMessage} /> : null}<View style={styles.moduleFooter}><ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={() => { const record = assessments.find((item) => item.id === assessmentId); if (record && record.status !== 'completed') saveAssessment({ ...record, status: 'inProgress' }); setModuleStatus(assessmentId, 'clinical-signs', 'inProgress'); setStatusMessage('حُفظت خلاصة التقييم في الذاكرة المحلية.'); }} /><ActionButton label="إتمام مجال العلامات" icon="check-circle-outline" variant="secondary" onPress={() => { const hasEntries = Object.entries(observations).some(([key, value]) => key.startsWith(`${assessmentId}:clinical-signs:`) && value.trim()); if (!hasEntries) { setStatusMessage('أضف ملاحظة أو خلاصة مهنية قبل إتمام هذا المجال.'); return; } setModuleStatus(assessmentId, 'clinical-signs', 'completed'); const record = assessments.find((item) => item.id === assessmentId); const otherComplete = MODULES.filter((item) => item.id !== 'clinical-signs').every((item) => (moduleStatuses[`${assessmentId}:${item.id}`] ?? initialStatusFor(assessmentId, item.id)) === 'completed'); if (record) saveAssessment({ ...record, status: otherComplete ? 'completed' : 'inProgress' }); setStatusMessage('تم تحديث حالة المجال محلياً؛ راجع الخلاصة مهنياً.'); }} /><View style={styles.footerSpacer} /><ActionButton label="مراجعة وإعداد التقرير السريري" icon="clipboard-check-outline" onPress={() => router.push(routePaths.report(assessmentId) as Href)} /></View>
    </WorkspaceShell>
  );
}

function sourceLabel(key: string) { const parts = key.split(':'); const module = MODULES.find((item) => item.id === parts[1]); return `${module?.number ?? ''} · ${module?.title ?? parts[1]} · ${parts.slice(2).join(' / ')}`; }

const QUESTIONS = [
  { id: 'q3', num: 'السؤال 03', domain: 'التصويت والصوت', french: 'Phonation / Voix', text: 'كيف تصف جودة الصوت؟', description: 'اختر الوصف الإدراكي الأنسب لجودة الصوت (Qualité vocale). سيُحدد اختيارك سؤال المتابعة التالي.', options: [{ value: 'breathy', label: 'صوت لاهث / نفسي', french: 'Voix soufflée (Breathy)' }, { value: 'hoarse', label: 'صوت مبحوح', french: 'Voix rauque (Hoarse)' }, { value: 'strained', label: 'صوت مجهد / متشنج', french: 'Voix forcée (Strained)' }, { value: 'tremulous', label: 'صوت مرتجف', french: 'Voix tremblante (Tremulous)' }, { value: 'normal', label: 'طبيعي', french: 'Normal' }, { value: 'not_assessed', label: 'لم يتم التقييم', french: 'Non évalué' }, { value: 'unknown', label: 'غير معروف', french: 'Inconnu' }] },
  { id: 'q3_breathy', num: 'السؤال 03-أ (متابعة)', domain: 'التصويت والصوت', french: 'Suivi — Voix soufflée', text: 'متى يظهر الطابع اللاهث (Soufflée) في الصوت؟', description: 'سؤال متابعة سياقي مرتبط باختيار الصوت الهوائي.', options: [{ value: 'persistent', label: 'مستمر طوال الكلام' }, { value: 'fatigue', label: 'يظهر بعد فترة من الحديث' }, { value: 'intermittent', label: 'متقطع' }, { value: 'other', label: 'أخرى' }, { value: 'not_assessed', label: 'لم يتم التقييم' }, { value: 'unknown', label: 'غير معروف' }] },
  { id: 'q3_hoarse', num: 'السؤال 03-ب (متابعة)', domain: 'التصويت والصوت', french: 'Suivi — Voix rauque', text: 'هل تتغير البحة أثناء الكلام المتواصل أو بعد التنحنح؟', description: 'سؤال متابعة سياقي مرتبط باختيار الصوت المبحوح.', options: [{ value: 'stable', label: 'بحة ثابتة طوال الكلام' }, { value: 'worsens', label: 'تزداد مع استمرار الحديث' }, { value: 'clears', label: 'تتحسن مؤقتاً بعد التنحنح' }, { value: 'not_assessed', label: 'لم يتم التقييم' }, { value: 'unknown', label: 'غير معروف' }] },
  { id: 'q4', num: 'السؤال 04', domain: 'الرنين', french: 'Résonance', text: 'هل لوحظ تغير في الرنين الأنفي أثناء الكلام؟', description: 'تغطية مجال الرنين الصوتي دون استنتاج آلي.', options: [{ value: 'hyper', label: 'فرط الأنفية', french: 'Hypernasalité' }, { value: 'hypo', label: 'نقص الأنفية', french: 'Hyponasalité' }, { value: 'none', label: 'غير مُلاحظ بعد الفحص' }, { value: 'not_assessed', label: 'لم يتم التقييم' }, { value: 'unknown', label: 'غير معروف' }, { value: 'na', label: 'غير قابل للتطبيق' }] },
] as const;

type QuestionId = typeof QUESTIONS[number]['id'];

export function AdaptiveQuestionnaireScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const router = useRouter();
  const { questionnaireAnswers, setQuestionnaireAnswer, observations, moduleStatuses } = useDemoClinicalStore();
  const [history, setHistory] = useState<QuestionId[]>(['q3']);
  const [review, setReview] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const currentId = history[history.length - 1];
  const question = QUESTIONS.find((item) => item.id === currentId)!;
  const answer = questionnaireAnswers[`${assessmentId}:${currentId}`] ?? '';
  const nextId = (): QuestionId => { if (currentId === 'q3') return answer === 'breathy' ? 'q3_breathy' : answer === 'hoarse' ? 'q3_hoarse' : 'q4'; if (currentId === 'q3_breathy' || currentId === 'q3_hoarse') return 'q4'; return 'q4'; };
  const changeAnswer = (value: string) => { setQuestionnaireAnswer(assessmentId, currentId, value); };
  const goNext = () => { if (!answer) return; if (currentId === 'q4') { setReview(true); return; } const next = nextId(); setHistory((items) => [...items.slice(0, history.length), next]); };
  const goPrevious = () => { if (history.length > 1) setHistory((items) => items.slice(0, -1)); else router.back(); };
  const editAnswer = (id: QuestionId) => { setReview(false); setHistory((items) => { const existing = items.indexOf(id); return existing >= 0 ? items.slice(0, existing + 1) : [...items, id]; }); };
  const coverage = MODULES.map((module) => {
    const starts = `${assessmentId}:${module.id}:`;
    let documented = Object.entries(observations).some(([key, value]) => key.startsWith(starts) && value.trim() && value !== 'false');
    if (module.id === 'phonation') documented ||= Boolean(questionnaireAnswers[`${assessmentId}:q3`]);
    if (module.id === 'resonance') documented ||= Boolean(questionnaireAnswers[`${assessmentId}:q4`]);
    const status = moduleStatuses[`${assessmentId}:${module.id}`];
    return { module, documented: documented || status === 'completed' };
  });
  const recordedAnswers = QUESTIONS.filter((item) => Boolean(questionnaireAnswers[`${assessmentId}:${item.id}`]));
  const unknownAnswers = recordedAnswers.filter((item) => ['unknown', 'not_assessed'].includes(questionnaireAnswers[`${assessmentId}:${item.id}`]));
  const confirmedAnswers = recordedAnswers.filter((item) => !['unknown', 'not_assessed'].includes(questionnaireAnswers[`${assessmentId}:${item.id}`]));
  const missingDomains = coverage.filter((item) => !item.documented);
  const conflictNotes = questionnaireAnswers[`${assessmentId}:q_conflicts`] ?? '';

  return (
    <WorkspaceShell title="الاستبيان السريري التكيفي" subtitle={`سؤال تفاعلي · ${assessmentId} · إجابات محلية`} activeKey="assessments" backHref={routePaths.assessment(assessmentId)}>
      <DemoNotice>الأسئلة تساعد على تنظيم المقابلة فقط. لا تكفي إجابة منفردة لتحديد نوع عسر التلفظ ولا تُنتج تشخيصاً.</DemoNotice>
      <PageSection title="تغطية المجالات السريرية الثمانية" subtitle="افتح أي مجال لإضافة ملاحظات مباشرة. عدم وجود إجابة في الاستبيان لا يعني أن المجال طبيعي.">
        <View style={styles.coverageStrip}>{coverage.map(({ module, documented }) => <Pressable key={module.id} onPress={() => router.push(routePaths.module(assessmentId, module.id) as Href)} style={[styles.coverageChip, documented && styles.coverageChipDone]}><Text style={[styles.coverageNumber, documented && styles.coverageTextDone]}>{module.number}</Text><Text style={[styles.coverageText, documented && styles.coverageTextDone]}>{module.title}</Text><Text style={[styles.coverageState, documented && styles.coverageTextDone]}>{documented ? 'موثق' : 'لم يُسجل'}</Text></Pressable>)}</View>
      </PageSection>
      {!review ? <PageSection title={question.text} subtitle={`${question.num} · ${question.domain} (${question.french})`}>
        <Surface contentStyle={styles.questionPanel}><Text style={styles.questionDescription}>{question.description}</Text><View style={styles.answerList}>{question.options.map((option) => <Pressable key={option.value} onPress={() => { changeAnswer(option.value); setSaveMessage(''); }} style={[styles.answerChoice, answer === option.value && styles.answerSelected]}><View style={[styles.radio, answer === option.value && styles.radioSelected]} /><View style={styles.answerCopy}><Text style={styles.answerLabel}>{option.label}</Text>{'french' in option && option.french ? <Text style={styles.french}>{option.french}</Text> : null}</View></Pressable>)}</View>
          {currentId === 'q3' && <ActionButton label="فتح متابعة سريرية تفرعية" icon="source-branch" variant="secondary" disabled={!answer} onPress={() => router.push(routePaths.breathyFollowup(assessmentId) as Href)} />}
          <View style={styles.questionActions}><ActionButton label="السؤال السابق" icon="arrow-right" variant="secondary" onPress={goPrevious} /><View style={styles.footerSpacer} /><ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={() => setSaveMessage('حُفظت الإجابات في ذاكرة هذه الجلسة فقط.')} /><ActionButton label="عرض الملخص" icon="clipboard-list-outline" variant="quiet" onPress={() => setReview(true)} /><ActionButton label={currentId === 'q4' ? 'إنهاء الأسئلة' : 'السؤال التالي'} icon="arrow-left" onPress={goNext} disabled={!answer} /></View>
          {saveMessage ? <InlineNotice tone="success" text={saveMessage} /> : null}
        </Surface>
      </PageSection> : <PageSection title="ملخص الاستبيان السريري التكيفي" subtitle="اختر تعديل للعودة إلى أي إجابة؛ القيم غير المعروفة تبقى ظاهرة ولا تُحوّل إلى استنتاج.">
        <Surface contentStyle={styles.reviewPanel}>
          <ReviewAnswerGroup title="الإجابات المؤكدة / المسجلة" rows={confirmedAnswers.map((item) => ({ id: item.id, label: `${item.num} · ${item.domain}`, value: item.options.find((option) => option.value === questionnaireAnswers[`${assessmentId}:${item.id}`])?.label ?? '', edit: () => editAnswer(item.id) }))} empty="لم تُسجل إجابات مؤكدة بعد." />
          <ReviewAnswerGroup title="لم يتم التقييم / غير معروف" rows={unknownAnswers.map((item) => ({ id: item.id, label: `${item.num} · ${item.domain}`, value: item.options.find((option) => option.value === questionnaireAnswers[`${assessmentId}:${item.id}`])?.label ?? '', edit: () => editAnswer(item.id) }))} empty="لا توجد إجابات من هذا النوع مسجلة." />
          <View style={styles.reviewSubsection}><Text style={styles.groupTitle}>إجابات متعارضة تتطلب مراجعة المختص</Text><Text style={styles.muted}>لا يكتشف التطبيق التعارضات آلياً. دوّنها يدوياً ولا تعتمد على استنتاج النظام.</Text><FormTextField label="ملاحظات التعارض / ما يحتاج مراجعة" value={conflictNotes} onChange={(value) => setQuestionnaireAnswer(assessmentId, 'q_conflicts', value)} multiline placeholder="أدخل الإجابات التي تحتاج مراجعة مع الإشارة إلى مصدرها..." /></View>
          <View style={styles.reviewSubsection}><Text style={styles.groupTitle}>مجالات تتطلب معلومات إضافية / لم تُسجل بعد</Text>{missingDomains.map(({ module }) => <Pressable key={module.id} onPress={() => router.push(routePaths.module(assessmentId, module.id) as Href)} style={styles.missingDomain}><Text style={styles.link}>{module.number} · {module.title} — فتح المجال</Text></Pressable>)}{missingDomains.length === 0 && <Text style={styles.muted}>تم توثيق مدخلات لكل مجال؛ راجعها يدوياً.</Text>}</View>
          <InlineNotice text="ملخص وصفي فقط؛ لا توجد قواعد لتحديد نمط أو شدة أو موقع إصابة." />
        </Surface>
        <View style={styles.questionActions}><ActionButton label="العودة إلى آخر سؤال" icon="arrow-right" variant="secondary" onPress={() => setReview(false)} /><View style={styles.footerSpacer} /><ActionButton label="فتح ملخص العلامات السريرية" icon="clipboard-list-outline" onPress={() => router.push(routePaths.module(assessmentId, 'clinical-signs') as Href)} /></View>
      </PageSection>}
    </WorkspaceShell>
  );
}

function ReviewAnswerGroup({ title, rows, empty }: { title: string; rows: Array<{ id: string; label: string; value: string; edit: () => void }>; empty: string }) {
  return <View style={styles.reviewSubsection}><Text style={styles.groupTitle}>{title}</Text>{rows.length ? rows.map((row) => <View key={row.id} style={styles.reviewAnswer}><View style={styles.reviewHeader}><View style={styles.reviewClass}><Text style={styles.groupTitle}>{row.label}</Text><Text style={styles.answerLabel}>{row.value}</Text></View><Pressable onPress={row.edit} accessibilityRole="button"><Text style={styles.link}>تعديل</Text></Pressable></View></View>) : <Text style={styles.muted}>{empty}</Text>}</View>;
}

export function BreathinessFollowupScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const { questionnaireAnswers, setQuestionnaireAnswer } = useDemoClinicalStore(); const router = useRouter();
  const initialAnswer = questionnaireAnswers[`${assessmentId}:q3`];
  const [branch, setBranch] = useState<'breathy' | 'hoarse' | 'strained' | 'skip'>(() => initialAnswer === 'hoarse' ? 'hoarse' : initialAnswer === 'strained' ? 'strained' : initialAnswer === 'normal' || initialAnswer === 'unknown' || initialAnswer === 'not_assessed' ? 'skip' : 'breathy'); const [review, setReview] = useState(false);
  const branches = {
    breathy: { label: 'صوت هوائي', num: 'السؤال 03-أ', domain: 'متابعة الصوت الهوائي', french: 'Suivi — Voix soufflée', text: 'متى يظهر الطابع الهوائي في الصوت؟', desc: 'متابعة سياقية مرتبطة باختيار Voix soufflée (Breathy).', options: ['مستمر طوال الكلام', 'يظهر بعد فترة من الحديث', 'متقطع', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
    hoarse: { label: 'صوت مبحوح', num: 'السؤال 03-ب', domain: 'متابعة البحة الصوتية', french: 'Suivi — Voix rauque', text: 'هل تتغير البحة أثناء الكلام المتواصل أو بعد التنحنح؟', desc: 'متابعة سياقية مرتبطة باختيار Voix rauque (Hoarse).', options: ['بحة ثابتة طوال الكلام', 'تزداد مع استمرار الحديث', 'تتحسن مؤقتاً بعد التنحنح', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
    strained: { label: 'صوت مجهد', num: 'السؤال 03-ج', domain: 'متابعة الإجهاد الصوتي', french: 'Suivi — Voix forcée', text: 'هل يرافق الإجهاد الصوتي انقطاعات في تدفق الصوت؟', desc: 'متابعة سياقية مرتبطة باختيار Voix forcée (Strained).', options: ['نعم، مع انقطاعات صوتية', 'جهد مستمر دون انقطاعات', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
    skip: { label: 'طبيعي / غير معروف (تخطي المتابعة)', num: 'السؤال 04', domain: 'الرنين الصوتي', french: 'Résonance', text: 'تم تخطي متابعة جودة الصوت — هل لوحظ تغير في الرنين الأنفي؟', desc: 'عند اختيار طبيعي أو غير معروف، تُتخطى المتابعة غير ذات الصلة.', options: ['فرط الأنفية (Hypernasalité)', 'نقص الأنفية (Hyponasalité)', 'غير مُلاحظ بعد الفحص', 'لم يتم التقييم (Non évalué)', 'غير معروف (Inconnu)'] },
  } as const;
  const q = branches[branch]; const key = `followup_${branch}`; const value = questionnaireAnswers[`${assessmentId}:${key}`] ?? '';
  const selectBranch = (next: typeof branch) => { setBranch(next); setQuestionnaireAnswer(assessmentId, 'q3', next === 'skip' ? 'normal' : next); };
  const advance = () => { if (!value && branch !== 'skip') return; router.push(routePaths.module(assessmentId, 'resonance') as Href); };
  return (
    <WorkspaceShell title="الاستبيان السريري التكيفي — متابعة تفرعية" subtitle={`${assessmentId} · إجابة سابقة محفوظة`} activeKey="assessments" backHref={routePaths.questionnaire(assessmentId)}>
      <DemoNotice>اختَر المسار بناءً على إجابة السؤال السابق. جميع الخيارات وصفية ولا تعيّن نوعاً تشخيصياً.</DemoNotice>
      <PageSection title="المسارات المتاحة"><View style={styles.branchOptions}>{(Object.keys(branches) as Array<keyof typeof branches>).map((id) => <Pressable key={id} onPress={() => selectBranch(id)} style={[styles.branchButton, branch === id && styles.branchActive]}><Text style={[styles.branchText, branch === id && styles.branchTextActive]}>{branches[id].label}</Text></Pressable>)}</View></PageSection>
      {!review ? <PageSection title={q.text} subtitle={`${q.num} · ${q.domain} (${q.french})`}><Surface contentStyle={styles.questionPanel}><Text style={styles.questionDescription}>{q.desc}</Text>{branch === 'skip' && <InlineNotice text="تم تخطي أسئلة المتابعة الصوتية المرتبطة بمسارات أخرى." />}<View style={styles.answerList}>{q.options.map((option) => <Pressable key={option} onPress={() => setQuestionnaireAnswer(assessmentId, key, option)} style={[styles.answerChoice, value === option && styles.answerSelected]}><View style={[styles.radio, value === option && styles.radioSelected]} /><Text style={styles.answerChoiceText}>{option}</Text></Pressable>)}</View><View style={styles.questionActions}><ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={() => setReview(true)} /><View style={styles.footerSpacer} /><ActionButton label="الانتقال إلى الرنين (04)" icon="arrow-left" onPress={advance} disabled={!value && branch !== 'skip'} /></View></Surface></PageSection> : <PageSection title="المراجعة النهائية للاستبيان التكيفي"><Surface contentStyle={styles.reviewPanel}><Text style={styles.groupTitle}>{q.num} · {q.domain}</Text><Text style={styles.answerLabel}>{value || 'تم تخطي المتابعة'}</Text><ActionButton label="العودة للسؤال" variant="secondary" icon="arrow-right" onPress={() => setReview(false)} /><InlineNotice text="الإجابة المفرّعة تُحفظ منفصلة وتظل قابلة للتعديل." /></Surface></PageSection>}
    </WorkspaceShell>
  );
}

function moduleIcon(id: ModuleId): React.ComponentProps<typeof MaterialCommunityIcons>['name'] { const map: Record<ModuleId, React.ComponentProps<typeof MaterialCommunityIcons>['name']> = { 'oral-motor': 'face-man-outline', respiration: 'air-filter', phonation: 'waveform', resonance: 'waves', articulation: 'account-voice', prosody: 'music-note-outline', intelligibility: 'ear-hearing', 'clinical-signs': 'clipboard-list-outline' }; return map[id]; }

const styles = StyleSheet.create({
  mobileProgressPanel: { gap: 12, padding: 14 },
  mobileProgressGrid: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mobileProgressItem: { width: '48%', minWidth: 0, flexGrow: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 10, backgroundColor: 'rgba(238,244,253,0.78)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.38)' },
  mobileProgressItemActive: { backgroundColor: colors.iceBlue, borderColor: colors.primary },
  mobileProgressNumber: { color: colors.primary, fontFamily: font.mono, fontSize: 10 },
  mobileProgressTitle: { flex: 1, minWidth: 0, color: colors.navy, fontFamily: font.medium, fontSize: 10, lineHeight: 16, textAlign: 'right' },
  mobileProgressTitleActive: { color: colors.primary, fontFamily: font.semibold },
  moduleGrid: { width: '100%', minWidth: 0, gap: 16 },
  moduleGridDesktop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  moduleCard: { width: '100%', minWidth: 0, padding: 16, gap: 9, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.92)', backgroundColor: 'rgba(255,255,255,0.78)', shadowColor: colors.navy, shadowOpacity: 0.04, shadowRadius: 11, shadowOffset: { width: 0, height: 4 } },
  moduleCardDesktop: { width: 'auto', flexBasis: '48%', flexGrow: 1, minWidth: 250 },
  moduleTop: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  moduleIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.iceBlue, alignItems: 'center', justifyContent: 'center' },
  moduleNumber: { color: colors.primary, fontFamily: font.mono, fontSize: 11 },
  moduleTitle: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 14, lineHeight: 21, textAlign: 'right' },
  moduleFrench: { width: '100%', minWidth: 0, color: '#737F92', fontFamily: font.regular, fontSize: 10, lineHeight: 16, textAlign: 'right' },
  openLabel: { maxWidth: '100%', color: colors.primary, fontFamily: font.semibold, fontSize: 11, lineHeight: 17, textAlign: 'right', marginTop: 3 },
  actionGrid: { width: '100%', minWidth: 0, gap: 12 },
  actionGridDesktop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  launchCard: { width: '100%', minWidth: 0, padding: 16, gap: 9, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)', backgroundColor: 'rgba(255,255,255,0.77)' },
  launchCardDesktop: { width: 'auto', flexBasis: '30%', flexGrow: 1, minWidth: 220 },
  launchDescription: { color: '#667287', fontFamily: font.regular, fontSize: 11, lineHeight: 19, textAlign: 'right' },
  workflowButtons: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modulePageGrid: { width: '100%', minWidth: 0, gap: 20 },
  modulePageGridDesktop: { flexDirection: 'row', alignItems: 'flex-start' },
  moduleMain: { width: '100%', minWidth: 0, gap: 18 },
  moduleMainDesktop: { width: 'auto', flex: 1 },
  progressRailWrap: { width: 290, maxWidth: '42%', minWidth: 0, flexShrink: 0 },
  tabs: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 7 },
  tab: { maxWidth: '100%', minWidth: 0, flexShrink: 1, minHeight: 38, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: 'rgba(238,244,253,0.8)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.35)' },
  mobileTab: { minHeight: 44 },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { maxWidth: '100%', flexShrink: 1, color: '#596579', fontFamily: font.medium, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  tabTextActive: { color: colors.white },
  regionTabs: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  regionTab: { maxWidth: '100%', minWidth: 0, flexShrink: 1, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: 'rgba(238,244,253,0.8)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.4)' },
  mobileRegionTab: { minHeight: 44, justifyContent: 'center' },
  regionTabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  regionText: { maxWidth: '100%', flexShrink: 1, color: '#596579', fontFamily: font.medium, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  regionTextActive: { color: colors.white },
  groupPanel: { width: '100%', minWidth: 0, gap: 16, padding: 18 },
  groupTitle: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 14, lineHeight: 22, textAlign: 'right' },
  fieldsGrid: { width: '100%', minWidth: 0, gap: 16 },
  actionRow: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moduleFooter: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.3)' },
  footerSpacer: { flex: 1, minWidth: 8 },
  progressRail: { width: 290, maxWidth: '100%', minWidth: 0, gap: 8, padding: 15 },
  railItem: { width: '100%', minWidth: 0, minHeight: 46, flexDirection: 'row', alignItems: 'flex-start', gap: 9, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 10 },
  railItemActive: { backgroundColor: colors.iceBlue },
  railText: { flex: 1, minWidth: 0, alignItems: 'stretch', gap: 3 },
  railTitle: { width: '100%', color: colors.navy, fontFamily: font.medium, fontSize: 11, lineHeight: 17, textAlign: 'right' },
  railStatus: { width: '100%', color: '#69768B', fontFamily: font.regular, fontSize: 9, lineHeight: 15, textAlign: 'right' },
  findingsPanel: { width: '100%', minWidth: 0, gap: 10, padding: 16 },
  findingRow: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.25)' },
  findingSource: { color: colors.primary, fontFamily: font.medium, fontSize: 11, lineHeight: 19, textAlign: 'right', flexGrow: 1, flexShrink: 1, flexBasis: '42%', minWidth: 128 },
  findingValue: { color: colors.ink, fontFamily: font.regular, fontSize: 11, lineHeight: 19, textAlign: 'right', flexGrow: 1, flexShrink: 1, flexBasis: '42%', minWidth: 128 },
  sectionTabs: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  coverageStrip: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, coverageChip: { flexBasis: '23%', flexGrow: 1, minWidth: 120, padding: 11, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.74)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.35)', gap: 5 }, coverageChipDone: { backgroundColor: colors.iceBlue, borderColor: '#B8CDF5' }, coverageNumber: { color: colors.primary, fontFamily: font.mono, fontSize: 10, textAlign: 'right' }, coverageText: { color: colors.navy, fontFamily: font.medium, fontSize: 10, textAlign: 'right' }, coverageState: { color: '#707C90', fontFamily: font.regular, fontSize: 9, textAlign: 'right' }, coverageTextDone: { color: colors.primary }, missingDomain: { paddingVertical: 5 },
  muted: { width: '100%', minWidth: 0, color: '#687488', fontFamily: font.regular, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  pressed: { opacity: 0.83 },
  questionPanel: { width: '100%', minWidth: 0, gap: 18, padding: 18 },
  questionDescription: { width: '100%', color: '#647086', fontFamily: font.regular, fontSize: 12, lineHeight: 21, textAlign: 'right' },
  answerList: { width: '100%', minWidth: 0, gap: 9 },
  answerChoice: { width: '100%', minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingHorizontal: 13, paddingVertical: 12, borderRadius: 13, backgroundColor: 'rgba(238,244,253,0.76)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.42)' },
  answerSelected: { backgroundColor: colors.iceBlue, borderColor: colors.primary },
  radio: { width: 18, height: 18, flexShrink: 0, marginTop: 2, borderRadius: 9, borderWidth: 1.5, borderColor: '#96A2B5' },
  radioSelected: { borderColor: colors.primary, backgroundColor: colors.primary, shadowColor: colors.primary, shadowOpacity: 0.18, shadowRadius: 4 },
  answerCopy: { flex: 1, minWidth: 0, gap: 3 },
  answerLabel: { color: colors.ink, fontFamily: font.medium, fontSize: 12, lineHeight: 19, textAlign: 'right' },
  answerChoiceText: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: font.medium, fontSize: 12, lineHeight: 20, textAlign: 'right' },
  french: { color: '#6D788A', fontFamily: font.mono, fontSize: 10, lineHeight: 16, textAlign: 'right' },
  questionActions: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 15, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.28)' },
  reviewPanel: { width: '100%', minWidth: 0, gap: 14, padding: 18 },
  reviewAnswer: { width: '100%', minWidth: 0, padding: 13, borderRadius: 12, backgroundColor: 'rgba(238,244,253,0.68)' },
  reviewHeader: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  reviewClass: { flex: 1, minWidth: 0, alignItems: 'stretch', gap: 7 },
  reviewSubsection: { width: '100%', minWidth: 0, gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.3)' },
  link: { color: colors.primary, fontFamily: font.semibold, fontSize: 11 },
  branchOptions: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  branchButton: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: 'rgba(238,244,253,0.8)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.45)' },
  branchActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  branchText: { color: colors.navy, fontFamily: font.medium, fontSize: 11 },
  branchTextActive: { color: colors.white },
});
