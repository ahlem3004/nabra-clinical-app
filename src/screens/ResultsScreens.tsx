import { ThemedPressable as Pressable, ThemedText as Text, ThemedView as View } from '../components/LocaleTheme';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedMaterialCommunityIcons as MaterialCommunityIcons } from '../components/LocaleTheme';
import { useRouter, type Href } from 'expo-router';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { DEMO_ASSESSMENT_ID, routePaths } from '../navigation/routes';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { MODULES } from './AssessmentScreens';
import { colors, font } from '../theme/tokens';

const PROFILE_NAMES = [
  'Flasque — النمط الرخو', 'Spastique — النمط التشنجي', 'Ataxique — النمط الرنحي',
  'Hypokinétique — النمط ناقص الحراك', 'Hyperkinétique — النمط مفرط الحراك',
  'Unilatérale UMN — النمط العصبوني العلوي أحادي الجانب', 'Mixte — النمط المختلط',
  'Indéterminé — غير محدد',
];
const SCALE_OPTIONS = [
  'لم يتم اختيار مقياس معتمد بعد',
  'BECD — Batterie d’Évaluation Clinique de la Dysarthrie',
  'FDA-2 — Frenchay Dysarthria Assessment',
];

type ResultTab = 'dsp' | 'profiles' | 'severity';

export function ResultsAnalysisScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { professionalNotes, setProfessionalNote, questionnaireAnswers } = useDemoClinicalStore();
  const [tab, setTab] = useState<ResultTab>('dsp');
  const [message, setMessage] = useState('');
  const tabs: { id: ResultTab; title: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] }[] = [
    { id: 'dsp', title: '1. Analyse vocale — DSP', icon: 'waveform' },
    { id: 'profiles', title: '2. مقارنة الأنماط السريرية', icon: 'compare-horizontal' },
    { id: 'severity', title: '3. تقييم الشدة', icon: 'tune-variant' },
  ];
  const currentQ = questionnaireAnswers[`${assessmentId}:q3`] ?? '';
  const desktop = width >= 1200;
  const save = () => setMessage('حُفظت قراءة المختص في ذاكرة الجلسة فقط.');
  return (
    <WorkspaceShell title="تحليل النتائج" subtitle={`تحليل وصفي ومراجعة مهنية · ${assessmentId}`} activeKey="voice" backHref={routePaths.assessment(assessmentId)}>
      <DemoNotice>لا توجد تسجيلات صوتية أو قياسات DSP فعلية. لا يُصدر التطبيق تشخيصاً أو شدة تلقائية.</DemoNotice>
      <View style={[styles.tabs, desktop && styles.tabsDesktop]}>{tabs.map((item) => <Pressable key={item.id} onPress={() => setTab(item.id)} style={[styles.tab, tab === item.id && styles.tabActive]}><MaterialCommunityIcons name={item.icon} size={17} color={tab === item.id ? colors.white : colors.primary} /><Text style={[styles.tabText, tab === item.id && styles.tabTextActive]}>{item.title}</Text></Pressable>)}</View>
      {tab === 'dsp' && <>
        <PageSection title="التسجيلات الصوتية الموافق عليها"><Surface contentStyle={styles.emptyState}><MaterialCommunityIcons name="microphone-off" size={24} color={colors.primary} /><Text style={styles.body}>لا توجد تسجيلات مرفقة بهذا التقييم.</Text><Text style={styles.muted}>التقاط الصوت وتشغيله غير مفعّلين؛ لا توجد ملفات أو تكاملات وهمية.</Text></Surface></PageSection>
        <PageSection title="القياسات الصوتية المستخرجة (DSP)"><Surface contentStyle={styles.emptyState}><MaterialCommunityIcons name="chart-line-variant" size={24} color={colors.primary} /><Text style={styles.body}>لا توجد قياسات DSP متاحة.</Text><Text style={styles.muted}>يجب إضافة ملف صوتي ومحلل صالح قبل عرض أي قيم. لا تُستخدم هذه الشاشة للتشخيص.</Text></Surface></PageSection>
        <PageSection title="ملخص التوثيق الوصفي"><Surface contentStyle={styles.descriptionPanel}><Text style={styles.detailTitle}>إجابة جودة الصوت</Text><Text style={styles.body}>{currentQ || 'لم تتم الإجابة'}</Text><Text style={styles.muted}>هذه إجابة مقابلة منفصلة عن القياس الصوتي؛ راجعها المختص مع بقية الملاحظات.</Text><ActionButton label="فتح مقارنة الأنماط" icon="compare-horizontal" variant="secondary" onPress={() => router.push(routePaths.comparison(assessmentId) as Href)} /></Surface></PageSection>
      </>}
      {tab === 'profiles' && <ClinicalProfileComparisonContent assessmentId={assessmentId} compact={!desktop} />}
      {tab === 'severity' && <SeverityAssessmentContent assessmentId={assessmentId} compact={!desktop} />}
      <PageSection title="استنتاج وقراءة المختص (Orthophoniste)" subtitle="تفسير مهني مستقل بعد مراجعة الملف كاملاً."><FormTextField label="التفسير السريري النهائي للمختص" value={professionalNotes[assessmentId] ?? ''} onChange={(value) => setProfessionalNote(assessmentId, value)} multiline placeholder="دوّن قراءة المختص ومسوغاتها، دون استنتاج آلي..." /><ActionButton label="حفظ قراءة المختص" icon="content-save-outline" onPress={save} /></PageSection>
      {message ? <InlineNotice tone="success" text={message} /> : null}
      <View style={styles.footerActions}><ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={save} /><ActionButton label="معاينة التقرير السريري" icon="file-document-outline" onPress={() => router.push(routePaths.report(assessmentId) as Href)} /></View>
    </WorkspaceShell>
  );
}

export function ClinicalProfileComparisonScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const { width } = useWindowDimensions();
  const compact = width < 1200;
  return <WorkspaceShell title="مقارنة الأنماط السريرية" subtitle={`مراجعة مهنية وصفية · ${assessmentId}`} activeKey="voice" backHref={routePaths.results(assessmentId)}><DemoNotice>المقارنة في هذه النسخة ليست أداة تشخيص مُتحققاً من صلاحيتها. لا تُحسب احتمالات؛ الاختيار المهني مستقل.</DemoNotice><ClinicalProfileComparisonContent assessmentId={assessmentId} compact={compact} /></WorkspaceShell>;
}

function ClinicalProfileComparisonContent({ assessmentId, compact }: { assessmentId: string; compact: boolean }) {
  const { severityForms, setSeverityValue } = useDemoClinicalStore();
  const [openProfile, setOpenProfile] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const selected = severityForms[assessmentId]?.profile ?? '';
  const savedNote = severityForms[assessmentId]?.comparisonNote ?? '';
  const set = (key: string, value: string) => setSeverityValue(assessmentId, key, value);
  const documentedCount = useMemo(() => Object.keys(severityForms[assessmentId] ?? {}).filter((key) => key.startsWith('profileEvidence:')).length, [assessmentId, severityForms]);
  const choices = [...PROFILE_NAMES.slice(0, 7), PROFILE_NAMES[7]];
  const evidenceFor = (profile: string, kind: string) => severityForms[assessmentId]?.[`profileEvidence:${profile}:${kind}`] ?? '';
  const updateEvidence = (profile: string, kind: string, value: string) => set(`profileEvidence:${profile}:${kind}`, value);
  const profileChoice = <ChoiceField label={compact ? 'قراءة المختص (يشمل Mixte / Indéterminé)' : 'التفسير السريري المعتمد'} value={selected} options={choices} onChange={(value) => { set('profile', value); set('profileConfirmed', 'false'); }} helper="اختيار يدوي فقط؛ لا توجد توصية تشخيصية أو معايير آلية." />;
  return <PageSection title="مقارنة الأنماط السريرية" subtitle="لا تُطبّق الشاشة معايير سريرية أو قواعد تصنيف. يسجل المختص قراءته ومصادرها.">
    {compact ? <Surface contentStyle={styles.mobileComparisonPanel}>
      {profileChoice}
      {selected ? <ProfileEvidenceEditor profile={selected} values={{ supporting: evidenceFor(selected, 'supporting'), conflicting: evidenceFor(selected, 'conflicting'), missing: evidenceFor(selected, 'missing'), source: evidenceFor(selected, 'source') }} onChange={updateEvidence} /> : <InlineNotice text="اختر قراءة مهنية يدوية لعرض خانات توثيق الأدلة؛ لا يختار التطبيق نمطاً تلقائياً." />}
      <FormTextField label="ملاحظات المختص القابلة للتعديل" value={savedNote} onChange={(value) => set('comparisonNote', value)} multiline placeholder="سجّل قراءة المختص ومبرراتها..." />
      <CheckField label="تأكيد أن القراءة صادرة عن الأخصائي بعد مراجعة المعطيات" value={confirmed || severityForms[assessmentId]?.profileConfirmed === 'true'} onChange={(value) => { setConfirmed(value); set('profileConfirmed', String(value)); }} />
      <InlineNotice text="لا توجد معايير أو نتائج مقارنة مُتحقق منها؛ كل الأدلة أعلاه يكتبها المختص." />
    </Surface> : <View style={styles.profilesLayoutDesktop}>
      <View style={styles.profileAccordion}>{PROFILE_NAMES.map((name, index) => <Surface key={name} contentStyle={styles.profileCard}>
        <Pressable onPress={() => setOpenProfile(openProfile === index ? -1 : index)} style={styles.profileHeader}><View style={styles.profileTitleWrap}><Text style={styles.profileTitle}>{name}</Text><Text style={styles.profileState}>مراجعة يدوية · {Object.keys(severityForms[assessmentId] ?? {}).filter((key) => key.startsWith(`profileEvidence:${name}:`)).length ? 'توجد ملاحظات' : 'لا توجد أدلة مسجلة'}</Text></View><MaterialCommunityIcons name={openProfile === index ? 'chevron-up' : 'chevron-down'} size={20} color={colors.primary} /></Pressable>
        {openProfile === index && <ProfileEvidenceEditor profile={name} values={{ supporting: evidenceFor(name, 'supporting'), conflicting: evidenceFor(name, 'conflicting'), missing: evidenceFor(name, 'missing'), source: evidenceFor(name, 'source') }} onChange={updateEvidence} />}
      </Surface>)}</View>
      <Surface contentStyle={styles.professionalPanel}><Text style={styles.detailTitle}>المراجعة النهائية للمختص (Orthophoniste)</Text>{profileChoice}<Text style={styles.muted}>توجد {documentedCount} خانة أدلة يدوية محفوظة عبر الأنماط؛ لا تُجمع إلى درجة أو توصية.</Text><FormTextField label="ملاحظات المختص القابلة للتعديل" value={savedNote} onChange={(value) => set('comparisonNote', value)} multiline placeholder="سجّل قراءة المختص ومبرراتها..." /><CheckField label="تأكيد أن القراءة صادرة عن الأخصائي بعد مراجعة المعطيات" value={confirmed || severityForms[assessmentId]?.profileConfirmed === 'true'} onChange={(value) => { setConfirmed(value); set('profileConfirmed', String(value)); }} /><InlineNotice text="الحالة محفوظة في ذاكرة العرض؛ لا تمثل نظام مقارنة سريري معتمداً." /></Surface>
    </View>}
  </PageSection>;
}

function ProfileEvidenceEditor({ profile, values, onChange }: { profile: string; values: Record<'supporting' | 'conflicting' | 'missing' | 'source', string>; onChange: (profile: string, kind: string, value: string) => void }) {
  return <View style={styles.evidenceEditor}>
    <Text style={styles.detailTitle}>توثيق المختص لهذه القراءة فقط</Text>
    <FormTextField label="ملاحظات يراها المختص داعمة (ليست معايير نظامية)" value={values.supporting} onChange={(value) => onChange(profile, 'supporting', value)} multiline placeholder="أدخل المشاهدات التي اختار المختص توثيقها ومصدرها..." />
    <FormTextField label="ملاحظات متعارضة أو بديلة" value={values.conflicting} onChange={(value) => onChange(profile, 'conflicting', value)} multiline placeholder="دوّن الملاحظات المتعارضة أو البدائل التي يجب مراجعتها..." />
    <FormTextField label="معلومات ناقصة / تحتاج استكمالاً" value={values.missing} onChange={(value) => onChange(profile, 'missing', value)} multiline placeholder="ما البيانات أو الفحوص التي لم تتوفر بعد؟" />
    <FormTextField label="مصدر الملاحظات" value={values.source} onChange={(value) => onChange(profile, 'source', value)} placeholder="رقم التقييم أو المهمة أو الملاحظة المصدر..." />
  </View>;
}

function ComparisonRow({ label, value }: { label: string; value: string }) { return <View style={styles.comparisonRow}><Text style={styles.comparisonLabel}>{label}</Text><Text style={styles.comparisonValue}>{value}</Text></View>; }

export function SeverityAssessmentScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const { width } = useWindowDimensions();
  const compact = width < 1200;
  return <WorkspaceShell title="تقييم شدة اضطراب النطق" subtitle={`تقييم يدوي وفق مقياس يحدده الأخصائي · ${assessmentId}`} activeKey="voice" backHref={routePaths.results(assessmentId)}><DemoNotice>لا توجد عتبات أو درجات آلية. أدخل فقط الدرجة التي سجلها المختص وفق المقياس المحدد.</DemoNotice><SeverityAssessmentContent assessmentId={assessmentId} compact={compact} /></WorkspaceShell>;
}

function SeverityAssessmentContent({ assessmentId, compact }: { assessmentId: string; compact: boolean }) {
  const { severityForms, setSeverityValue } = useDemoClinicalStore();
  const [message, setMessage] = useState('');
  const values = severityForms[assessmentId] ?? {};
  const set = (key: string, value: string) => setSeverityValue(assessmentId, key, value);
  const save = () => { if (!values.scale || values.scale === SCALE_OPTIONS[0]) { setMessage('لم يتم اختيار مقياس سريري؛ لم تُسجل درجة.'); return; } setMessage('حُفظت ملاحظات تقييم الشدة محلياً. لم تُحسب أي درجة تلقائياً.'); };
  return <>
    <View style={[styles.severityGrid, !compact && styles.severityGridDesktop]}>
      <View style={styles.severityColumn}>
        <PageSection title={compact ? 'المقياس السريري المُعتمد' : 'حالة التقييم'}>
          <Surface contentStyle={styles.groupPanel}>
            {!compact && <ChoiceField label="حالة التقييم" value={values.status ?? 'Not assessed — لم يتم التقييم'} options={['Not assessed — لم يتم التقييم', 'In progress — قيد الإنجاز', 'Incomplete — غير مكتمل', 'Completed — مكتمل']} onChange={(value) => set('status', value)} />}
            <ChoiceField label={compact ? 'المقياس المُعتمد' : 'المقياس السريري أو البروتوكول المختار'} value={values.scale ?? SCALE_OPTIONS[0]} options={SCALE_OPTIONS} onChange={(value) => set('scale', value)} helper="اختر مقياساً مناسباً؛ لا يتم احتساب الدرجات في NABRA." />
            <FormTextField label="تقييم المختص وفق المقياس المختار" value={values.scaleNote ?? ''} onChange={(value) => set('scaleNote', value)} multiline placeholder="أدخل ما دوّنه المختص وفق المقياس، دون استنتاج آلي..." helper="لا تُحتسب عتبة أو درجة تلقائياً." />
          </Surface>
        </PageSection>
      </View>
      <View style={styles.severityColumn}>
        <PageSection title={compact ? 'وضوح الكلام والأثر الوظيفي وملاحظات المختص' : 'المراجعة الوظيفية والملاحظات'}>
          <Surface contentStyle={styles.groupPanel}>
            <FormTextField label="تقييم وضوح الكلام (Intelligibilité)" value={values.intelligibility ?? ''} onChange={(value) => set('intelligibility', value)} multiline placeholder="وصف وضوح الكلام في السياق..." />
            <FormTextField label="الأثر الوظيفي على التواصل اليومي" value={values.functionalImpact ?? ''} onChange={(value) => set('functionalImpact', value)} multiline placeholder="تأثير الاضطراب على التواصل اليومي..." />
            <FormTextField label="ملاحظات وتفسير المختص النهائي" value={values.notes ?? ''} onChange={(value) => set('notes', value)} multiline placeholder="الخلاصة السريرية للمختص..." />
          </Surface>
        </PageSection>
      </View>
    </View>
    {message ? <InlineNotice text={message} tone={message.startsWith('لم') ? 'warning' : 'success'} /> : null}
    <ActionButton label={compact ? 'حفظ تقييم الشدة' : 'حفظ التقييم يدوياً'} icon="content-save-outline" onPress={save} />
  </>;
}

export function ClinicalReportScreen({ assessmentId = DEMO_ASSESSMENT_ID }: { assessmentId?: string }) {
  const { patients, assessments, observations, professionalNotes, severityForms, reportReview, reportConfirmed, setReportReviewed, setReportConfirmed } = useDemoClinicalStore();
  const router = useRouter();
  const assessment = assessments.find((item) => item.id === assessmentId) ?? assessments[0];
  const patient = patients.find((item) => item.id === assessment.patientId) ?? patients[0];
  const [message, setMessage] = useState('');
  const [printMode, setPrintMode] = useState(false);
  const captured = Object.entries(observations).filter(([key, value]) => key.startsWith(`${assessmentId}:`) && value && value !== 'false');
  const reviewed = reportReview[assessmentId] ?? false;
  const confirmed = reportConfirmed[assessmentId] ?? false;
  const statuses = MODULES.map((module) => ({ module, hasNotes: captured.some(([key]) => key.startsWith(`${assessmentId}:${module.id}:`)) }));
  const tryPrint = () => { if (Platform.OS === 'web' && typeof window !== 'undefined') { setPrintMode(true); setTimeout(() => { window.print(); setPrintMode(false); setMessage('أُرسل أمر الطباعة للمتصفح. لم يُنشأ ملف PDF داخل التطبيق.'); }, 180); } else setMessage('الطباعة غير متاحة على هذا الجهاز في النموذج؛ لم يتم إنشاء ملف.'); };
  const confirm = () => { if (!reviewed) { setMessage('يرجى تأكيد مراجعة المختص أولاً.'); return; } setReportConfirmed(assessmentId, true); setMessage('تم تسجيل تأكيد المراجعة في ذاكرة الجلسة؛ لا يوجد اعتماد سريري حقيقي.'); };
  return <WorkspaceShell title="معاينة التقرير السريري" subtitle="Aperçu du rapport clinique · تقرير تجريبي للمراجعة فقط" activeKey="reports" backHref={routePaths.results(assessmentId)} contentStyle={styles.reportScroll} printMode={printMode}>
    {!printMode && <DemoNotice>هذه معاينة تقرير تجريبية وليست وثيقة طبية معتمدة. لا توجد قياسات صوتية أو استنتاجات تشخيصية.</DemoNotice>}
    {!printMode && <View style={styles.reportActions}><ActionButton label="حفظ مسودة" icon="content-save-outline" variant="secondary" onPress={() => { setReportConfirmed(assessmentId, false); setMessage('حُفظت حالة المسودة في ذاكرة الجلسة فقط.'); }} /><ActionButton label="مراجعة التقرير" icon="clipboard-check-outline" variant="secondary" onPress={() => setMessage('راجع الأقسام أدناه قبل التأكيد.')} /><ActionButton label={confirmed ? 'تم التأكيد محلياً' : 'تأكيد التقرير'} icon="check-circle-outline" onPress={confirm} /><ActionButton label="طباعة المعاينة" icon="printer-outline" variant="secondary" onPress={tryPrint} /></View>}
    <View style={[styles.reportPaper, printMode && styles.reportPaperPrint]}>
      <View style={styles.reportTitleBlock}><Text style={styles.reportBrand}>نَبْرَة · NABRA</Text><Text style={styles.reportTitle}>التقرير السريري — معاينة تجريبية</Text><Text style={styles.reportSubtitle}>مخصص للمراجعة المهنية · غير معتمد</Text></View>
      <PageSection title="1. بيانات المريض والتقييم"><Surface contentStyle={styles.reportGrid}><ReportData label="المريض" value={patient.displayName} /><ReportData label="رمز الملف" value={patient.id} code /><ReportData label="معرف التقييم" value={assessmentId} code /><ReportData label="التاريخ" value={assessment.date} code /><ReportData label="الحالة" value={assessment.status === 'completed' ? 'مكتمل — عرض تجريبي' : 'قيد المراجعة — عرض تجريبي'} /></Surface></PageSection>
      <PageSection title="2. ملخص إنجاز المجالات السريرية الثمانية"><Surface contentStyle={styles.reportModules}>{statuses.map(({ module, hasNotes }) => <View key={module.id} style={styles.reportModuleRow}><Text style={[styles.body, styles.reportModuleLabel]}>{module.number} · {module.title}</Text><Text style={styles.reportState}>{hasNotes ? 'توجد مدخلات محلية' : 'لا توجد مدخلات'}</Text></View>)}</Surface></PageSection>
      <PageSection title="3. العلامات السريرية المسجلة حسب المجال"><Surface contentStyle={styles.reportModules}>{captured.length ? captured.map(([key, value]) => <View key={key} style={styles.reportModuleRow}><Text style={[styles.body, styles.reportModuleLabel]}>{reportFieldLabel(key)}</Text><Text style={styles.reportState}>{value}</Text></View>) : <Text style={styles.muted}>لا توجد ملاحظات مسجلة لهذا العرض.</Text>}</Surface></PageSection>
      <PageSection title="4. التحليل الصوتي (DSP)"><InlineNotice text="لا توجد قياسات DSP فعلية أو تسجيل صوتي في هذا التقرير." /></PageSection>
      <PageSection title="5. مقارنة الأنماط السريرية (دون تشخيص آلي)"><Surface contentStyle={styles.groupPanel}><Text style={styles.body}>{severityForms[assessmentId]?.profile || 'لم يسجل المختص قراءة بعد.'}</Text><Text style={styles.muted}>لا تُنتج المقارنة الآلية تشخيصاً أو احتمالاً.</Text></Surface></PageSection>
      <PageSection title="6. تقييم الشدة (Severity)"><Surface contentStyle={styles.groupPanel}><ReportData label="المقياس المختار" value={severityForms[assessmentId]?.scale ?? 'لم يتم اختيار مقياس'} /><ReportData label="ملاحظات المختص" value={severityForms[assessmentId]?.scaleNote ?? severityForms[assessmentId]?.notes ?? 'لم يتم تسجيل تقييم يدوي.'} /></Surface></PageSection>
      <PageSection title="7. استنتاج المختص (Orthophoniste Conclusion)"><FormTextField label="النص التحريري لاستنتاج المختص" value={professionalNotes[assessmentId] ?? ''} onChange={() => undefined} editable={false} multiline placeholder="لا يوجد استنتاج مسجل. يحرره المختص في مساحة النتائج." /><Text style={styles.muted}>يُحرر الاستنتاج المهني من شاشة تحليل النتائج؛ لا تُنشأ استنتاجات تلقائياً.</Text></PageSection>
      <CheckField label="أؤكد أنني راجعت جميع المعطيات والقيود السريرية أعلاه قبل اعتماد التقرير." value={reviewed} onChange={(value) => { setReportReviewed(assessmentId, value); if (!value) setReportConfirmed(assessmentId, false); setMessage(value ? 'تم تحديد المراجعة المهنية في بيانات الجلسة.' : 'أُلغي تحديد المراجعة.'); }} />
      {!printMode && message ? <InlineNotice tone={message.startsWith('يرجى') ? 'warning' : 'info'} text={message} /> : null}
    </View>
    {!printMode && <View style={styles.reportFooter}><ActionButton label="العودة إلى تحليل النتائج" icon="arrow-right" variant="secondary" onPress={() => router.push(routePaths.results(assessmentId) as Href)} /><View style={styles.footerSpace} /><ActionButton label={confirmed ? 'تم التأكيد محلياً' : 'تأكيد التقرير'} icon="check-circle-outline" onPress={confirm} /></View>}
  </WorkspaceShell>;
}

function ReportData({ label, value, code = false }: { label: string; value: string; code?: boolean }) { return <View style={styles.reportData}><Text style={styles.reportLabel}>{label}</Text><Text style={[styles.reportValue, code && styles.code]}>{value}</Text></View>; }
function reportFieldLabel(key: string) { const parts = key.split(':'); return `${parts[1]} · ${parts.slice(2).join(' / ')}`; }

const styles = StyleSheet.create({
  tabs: { width: '100%', minWidth: 0, gap: 8 }, tabsDesktop: { flexDirection: 'row', flexWrap: 'wrap' },
  tab: { maxWidth: '100%', minWidth: 0, flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 11, backgroundColor: 'rgba(238,244,253,0.8)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.4)' },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary }, tabText: { flex: 1, minWidth: 0, color: colors.navy, fontFamily: font.medium, fontSize: 11, lineHeight: 18, textAlign: 'right' }, tabTextActive: { color: colors.white },
  emptyState: { width: '100%', minWidth: 0, alignItems: 'center', gap: 10, padding: 18 },
  descriptionPanel: { width: '100%', minWidth: 0, gap: 10, padding: 16 }, detailTitle: { width: '100%', minWidth: 0, color: colors.navy, fontFamily: font.semibold, fontSize: 14, lineHeight: 22, textAlign: 'right' },
  body: { maxWidth: '100%', minWidth: 0, color: colors.ink, fontFamily: font.regular, fontSize: 12, lineHeight: 21, textAlign: 'right' }, muted: { maxWidth: '100%', minWidth: 0, color: '#687488', fontFamily: font.regular, fontSize: 11, lineHeight: 19, textAlign: 'right' },
  footerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  profilesLayout: { width: '100%', minWidth: 0, gap: 15 }, profilesLayoutDesktop: { flexDirection: 'row', alignItems: 'flex-start', gap: 15 }, profileAccordion: { flex: 1, minWidth: 0, gap: 10 }, mobileComparisonPanel: { gap: 13, padding: 15 }, evidenceEditor: { gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.25)' },
  profileCard: { width: '100%', minWidth: 0, padding: 14, gap: 13 }, profileHeader: { width: '100%', minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 9 }, profileTitleWrap: { flex: 1, minWidth: 0, gap: 6, alignItems: 'stretch' }, profileTitle: { width: '100%', color: colors.navy, fontFamily: font.semibold, fontSize: 13, lineHeight: 20, textAlign: 'right' }, profileState: { maxWidth: '100%', flexShrink: 1, color: colors.draft, fontFamily: font.medium, fontSize: 10, lineHeight: 16, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.draftBg }, profileDetails: { width: '100%', minWidth: 0, gap: 9, paddingTop: 11, borderTopWidth: 1, borderTopColor: 'rgba(196,197,215,0.25)' }, professionalPanel: { width: '100%', minWidth: 0, gap: 14, padding: 16 }, comparisonRow: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }, comparisonLabel: { flexGrow: 1, flexShrink: 1, flexBasis: '34%', color: colors.primary, fontFamily: font.medium, fontSize: 10, lineHeight: 17, minWidth: 85, textAlign: 'right' }, comparisonValue: { flex: 1, minWidth: 110, color: '#596579', fontFamily: font.regular, fontSize: 10, lineHeight: 18, textAlign: 'right' },
  groupPanel: { width: '100%', minWidth: 0, gap: 16, padding: 16 }, severityGrid: { width: '100%', minWidth: 0, gap: 16 }, severityGridDesktop: { flexDirection: 'row', alignItems: 'flex-start' }, severityColumn: { flex: 1, minWidth: 0 }, reportScroll: { width: '100%', minWidth: 0, paddingBottom: 50 }, reportActions: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, reportPaper: { width: '100%', minWidth: 0, gap: 18, padding: 18, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: 'rgba(196,197,215,0.35)' }, reportPaperPrint: { borderWidth: 0, borderRadius: 0, padding: 0, backgroundColor: '#FFFFFF' }, reportTitleBlock: { alignItems: 'center', gap: 6, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.35)' }, reportBrand: { color: colors.primary, fontFamily: font.bold, fontSize: 16 }, reportTitle: { color: colors.navy, fontFamily: font.bold, fontSize: 20, textAlign: 'center' }, reportSubtitle: { color: '#687488', fontFamily: font.regular, fontSize: 11 },
  reportGrid: { width: '100%', minWidth: 0, gap: 9, padding: 14 }, reportData: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 9, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.2)' }, reportLabel: { flexGrow: 1, flexShrink: 1, flexBasis: '36%', minWidth: 85, color: '#687488', fontFamily: font.regular, fontSize: 11, lineHeight: 18, textAlign: 'right' }, reportValue: { flexGrow: 1, flexShrink: 1, flexBasis: '56%', minWidth: 120, color: colors.ink, fontFamily: font.medium, fontSize: 11, lineHeight: 18, textAlign: 'left' }, code: { color: colors.primary, fontFamily: font.mono, fontSize: 11, writingDirection: 'ltr' }, reportModules: { width: '100%', minWidth: 0, gap: 6, padding: 13 }, reportModuleRow: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(196,197,215,0.2)', paddingVertical: 7 }, reportModuleLabel: { flex: 1, minWidth: 125 }, reportState: { flexGrow: 1, flexShrink: 1, flexBasis: '40%', minWidth: 110, color: '#667287', fontFamily: font.regular, fontSize: 10, lineHeight: 17, textAlign: 'left' }, reportFooter: { width: '100%', minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, footerSpace: { flex: 1 },
});
