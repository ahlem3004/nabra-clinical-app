import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DEMO_ASSESSMENT_ID, routePaths } from '../../navigation/routes';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { Icon, type IconName } from '../components/Icon';
import { useTranslation, useWindowWidth } from '../components/LocaleHelpers';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { MODULES } from './AssessmentScreens';

const PROFILE_NAMES = [
  'Flasque — النمط الرخو',
  'Spastique — النمط التشنجي',
  'Ataxique — النمط الرنحي',
  'Hypokinétique — النمط ناقص الحراك',
  'Hyperkinétique — النمط مفرط الحراك',
  'Unilatérale UMN — النمط العصبوني العلوي أحادي الجانب',
  'Mixte — النمط المختلط',
  'Indéterminé — غير محدد',
];

const SCALE_OPTIONS = [
  'لم يتم اختيار مقياس معتمد بعد',
  'BECD — Batterie d’Évaluation Clinique de la Dysarthrie',
  'FDA-2 — Frenchay Dysarthria Assessment',
];

type ResultTab = 'dsp' | 'profiles' | 'severity';

export function ResultsAnalysisScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const width = useWindowWidth();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { professionalNotes, setProfessionalNote, questionnaireAnswers } = useDemoClinicalStore();
  const [tab, setTab] = useState<ResultTab>('dsp');
  const [message, setMessage] = useState('');

  const tabs: { id: ResultTab; title: string; icon: IconName }[] = [
    { id: 'dsp', title: '1. Analyse vocale — DSP', icon: 'waveform' },
    { id: 'profiles', title: '2. مقارنة الأنماط السريرية', icon: 'compare-horizontal' },
    { id: 'severity', title: '3. تقييم الشدة', icon: 'tune-variant' },
  ];

  const currentQ = questionnaireAnswers[`${assessmentId}:q3`] ?? '';
  const desktop = width >= 1200;
  const save = () => setMessage('حُفظت قراءة المختص في ذاكرة الجلسة فقط.');

  return (
    <WorkspaceShell
      title="تحليل النتائج"
      subtitle={`تحليل وصفي ومراجعة مهنية · ${assessmentId}`}
      activeKey="voice"
      backHref={routePaths.assessment(assessmentId)}
    >
      <DemoNotice>لا توجد تسجيلات صوتية أو قياسات DSP فعلية. لا يُصدر التطبيق تشخيصاً أو شدة تلقائية.</DemoNotice>

      <div className={`w-full min-w-0 flex ${desktop ? 'flex-row flex-wrap' : 'flex-col'} gap-2`}>
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`max-w-full min-w-0 shrink flex flex-row flex-wrap items-center gap-2 px-[13px] py-[11px] rounded-[11px] border cursor-pointer ${
                active
                  ? 'bg-[#0037B0] border-[#0037B0]'
                  : dark
                    ? 'bg-[#202D42] border-[#35445A]'
                    : 'bg-[rgba(238,244,253,0.8)] border-[rgba(196,197,215,0.4)]'
              }`}
            >
              <Icon name={item.icon} size={17} color={active ? '#FFFFFF' : '#0037B0'} />
              <span
                className={`flex-1 min-w-0 font-medium text-[11px] leading-[18px] text-start ${
                  active ? 'text-white' : dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'
                }`}
              >
                {t(item.title)}
              </span>
            </button>
          );
        })}
      </div>

      {tab === 'dsp' && (
        <>
          <PageSection title="التسجيلات الصوتية الموافق عليها">
            <Surface contentClassName="w-full min-w-0 flex flex-col items-center gap-[10px] !p-[18px]">
              <Icon name="microphone-off" size={24} color="#0037B0" />
              <span className={`max-w-full min-w-0 text-[12px] leading-[21px] text-center ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                {t('لا توجد تسجيلات مرفقة بهذا التقييم.')}
              </span>
              <span className={`max-w-full min-w-0 text-[11px] leading-[19px] text-center ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('التقاط الصوت وتشغيله غير مفعّلين؛ لا توجد ملفات أو تكاملات وهمية.')}
              </span>
            </Surface>
          </PageSection>

          <PageSection title="القياسات الصوتية المستخرجة (DSP)">
            <Surface contentClassName="w-full min-w-0 flex flex-col items-center gap-[10px] !p-[18px]">
              <Icon name="chart-line-variant" size={24} color="#0037B0" />
              <span className={`max-w-full min-w-0 text-[12px] leading-[21px] text-center ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                {t('لا توجد قياسات DSP متاحة.')}
              </span>
              <span className={`max-w-full min-w-0 text-[11px] leading-[19px] text-center ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('يجب إضافة ملف صوتي ومحلل صالح قبل عرض أي قيم. لا تُستخدم هذه الشاشة للتشخيص.')}
              </span>
            </Surface>
          </PageSection>

          <PageSection title="ملخص التوثيق الوصفي">
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-[10px] !p-4">
              <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('إجابة جودة الصوت')}
              </span>
              <span className={`max-w-full min-w-0 text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                {currentQ ? t(currentQ) : t('لم تتم الإجابة')}
              </span>
              <span className={`max-w-full min-w-0 text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('هذه إجابة مقابلة منفصلة عن القياس الصوتي؛ راجعها المختص مع بقية الملاحظات.')}
              </span>
              <ActionButton
                label="فتح مقارنة الأنماط"
                icon="compare-horizontal"
                variant="secondary"
                onPress={() => navigate(routePaths.comparison(assessmentId))}
              />
            </Surface>
          </PageSection>
        </>
      )}

      {tab === 'profiles' && <ClinicalProfileComparisonContent assessmentId={assessmentId} compact={!desktop} />}
      {tab === 'severity' && <SeverityAssessmentContent assessmentId={assessmentId} compact={!desktop} />}

      <PageSection title="استنتاج وقراءة المختص (Orthophoniste)" subtitle="تفسير مهني مستقل بعد مراجعة الملف كاملاً.">
        <FormTextField
          label="التفسير السريري النهائي للمختص"
          value={professionalNotes[assessmentId] ?? ''}
          onChange={(value) => setProfessionalNote(assessmentId, value)}
          multiline
          placeholder="دوّن قراءة المختص ومسوغاتها، دون استنتاج آلي..."
        />
        <ActionButton label="حفظ قراءة المختص" icon="content-save-outline" onPress={save} />
      </PageSection>

      {message ? <InlineNotice tone="success" text={message} /> : null}

      <div className="flex flex-row flex-wrap gap-[9px]">
        <ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={save} />
        <ActionButton
          label="معاينة التقرير السريري"
          icon="file-document-outline"
          onPress={() => navigate(routePaths.report(assessmentId))}
        />
      </div>
    </WorkspaceShell>
  );
}

export function ClinicalProfileComparisonScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const width = useWindowWidth();
  const compact = width < 1200;
  return (
    <WorkspaceShell
      title="مقارنة الأنماط السريرية"
      subtitle={`مراجعة مهنية وصفية · ${assessmentId}`}
      activeKey="voice"
      backHref={routePaths.results(assessmentId)}
    >
      <DemoNotice>المقارنة في هذه النسخة ليست أداة تشخيص مُتحققاً من صلاحيتها. لا تُحسب احتمالات؛ الاختيار المهني مستقل.</DemoNotice>
      <ClinicalProfileComparisonContent assessmentId={assessmentId} compact={compact} />
    </WorkspaceShell>
  );
}

function ClinicalProfileComparisonContent({ assessmentId, compact }: { assessmentId: string; compact: boolean }) {
  const { severityForms, setSeverityValue } = useDemoClinicalStore();
  const { t, dark } = useTranslation();
  const [openProfile, setOpenProfile] = useState(0);
  const [confirmed, setConfirmed] = useState(false);

  const selected = severityForms[assessmentId]?.profile ?? '';
  const savedNote = severityForms[assessmentId]?.comparisonNote ?? '';
  const set = (key: string, value: string) => setSeverityValue(assessmentId, key, value);

  const documentedCount = useMemo(
    () => Object.keys(severityForms[assessmentId] ?? {}).filter((key) => key.startsWith('profileEvidence:')).length,
    [assessmentId, severityForms],
  );
  const choices = [...PROFILE_NAMES.slice(0, 7), PROFILE_NAMES[7]];
  const evidenceFor = (profile: string, kind: string) => severityForms[assessmentId]?.[`profileEvidence:${profile}:${kind}`] ?? '';
  const updateEvidence = (profile: string, kind: string, value: string) => set(`profileEvidence:${profile}:${kind}`, value);

  const profileChoice = (
    <ChoiceField
      label={compact ? 'قراءة المختص (يشمل Mixte / Indéterminé)' : 'التفسير السريري المعتمد'}
      value={selected}
      options={choices}
      onChange={(value) => {
        set('profile', value);
        set('profileConfirmed', 'false');
      }}
      helper="اختيار يدوي فقط؛ لا توجد توصية تشخيصية أو معايير آلية."
    />
  );

  return (
    <PageSection title="مقارنة الأنماط السريرية" subtitle="لا تُطبّق الشاشة معايير سريرية أو قواعد تصنيف. يسجل المختص قراءته ومصادرها.">
      {compact ? (
        <Surface contentClassName="flex flex-col gap-[13px] !p-[15px]">
          {profileChoice}
          {selected ? (
            <ProfileEvidenceEditor
              profile={selected}
              values={{
                supporting: evidenceFor(selected, 'supporting'),
                conflicting: evidenceFor(selected, 'conflicting'),
                missing: evidenceFor(selected, 'missing'),
                source: evidenceFor(selected, 'source'),
              }}
              onChange={updateEvidence}
            />
          ) : (
            <InlineNotice text="اختر قراءة مهنية يدوية لعرض خانات توثيق الأدلة؛ لا يختار التطبيق نمطاً تلقائياً." />
          )}
          <FormTextField
            label="ملاحظات المختص القابلة للتعديل"
            value={savedNote}
            onChange={(value) => set('comparisonNote', value)}
            multiline
            placeholder="سجّل قراءة المختص ومبرراتها..."
          />
          <CheckField
            label="تأكيد أن القراءة صادرة عن الأخصائي بعد مراجعة المعطيات"
            value={confirmed || severityForms[assessmentId]?.profileConfirmed === 'true'}
            onChange={(value) => {
              setConfirmed(value);
              set('profileConfirmed', String(value));
            }}
          />
          <InlineNotice text="لا توجد معايير أو نتائج مقارنة مُتحقق منها؛ كل الأدلة أعلاه يكتبها المختص." />
        </Surface>
      ) : (
        <div className="w-full min-w-0 flex flex-row items-start gap-[15px]">
          <div className="flex-1 min-w-0 flex flex-col gap-[10px]">
            {PROFILE_NAMES.map((name, index) => {
              const hasNotes = Object.keys(severityForms[assessmentId] ?? {}).some((key) => key.startsWith(`profileEvidence:${name}:`));
              return (
                <Surface key={name} contentClassName="w-full min-w-0 !p-[14px] flex flex-col gap-[13px]">
                  <button
                    type="button"
                    onClick={() => setOpenProfile(openProfile === index ? -1 : index)}
                    className="w-full min-w-0 flex flex-row items-start justify-between gap-[9px] cursor-pointer text-start"
                  >
                    <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
                      <span className={`w-full font-semibold text-[13px] leading-[20px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                        {t(name)}
                      </span>
                      <span
                        className={`self-start font-medium text-[10px] leading-[16px] px-2 py-1 rounded-full ${
                          dark ? 'bg-[#263449] text-[#CBD5E1]' : 'bg-[#E2E8F0] text-[#475569]'
                        }`}
                      >
                        {t('مراجعة يدوية')} · {t(hasNotes ? 'توجد ملاحظات' : 'لا توجد أدلة مسجلة')}
                      </span>
                    </div>
                    <Icon name={openProfile === index ? 'chevron-up' : 'chevron-down'} size={20} color="#0037B0" />
                  </button>
                  {openProfile === index && (
                    <ProfileEvidenceEditor
                      profile={name}
                      values={{
                        supporting: evidenceFor(name, 'supporting'),
                        conflicting: evidenceFor(name, 'conflicting'),
                        missing: evidenceFor(name, 'missing'),
                        source: evidenceFor(name, 'source'),
                      }}
                      onChange={updateEvidence}
                    />
                  )}
                </Surface>
              );
            })}
          </div>

          <Surface className="flex-1 min-w-0" contentClassName="w-full min-w-0 flex flex-col gap-[14px] !p-4">
            <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('المراجعة النهائية للمختص (Orthophoniste)')}
            </span>
            {profileChoice}
            <span className={`max-w-full min-w-0 text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
              {t(`توجد ${documentedCount} خانة أدلة يدوية محفوظة عبر الأنماط؛ لا تُجمع إلى درجة أو توصية.`)}
            </span>
            <FormTextField
              label="ملاحظات المختص القابلة للتعديل"
              value={savedNote}
              onChange={(value) => set('comparisonNote', value)}
              multiline
              placeholder="سجّل قراءة المختص ومبرراتها..."
            />
            <CheckField
              label="تأكيد أن القراءة صادرة عن الأخصائي بعد مراجعة المعطيات"
              value={confirmed || severityForms[assessmentId]?.profileConfirmed === 'true'}
              onChange={(value) => {
                setConfirmed(value);
                set('profileConfirmed', String(value));
              }}
            />
            <InlineNotice text="الحالة محفوظة في ذاكرة العرض؛ لا تمثل نظام مقارنة سريري معتمداً." />
          </Surface>
        </div>
      )}
    </PageSection>
  );
}

function ProfileEvidenceEditor({
  profile,
  values,
  onChange,
}: {
  profile: string;
  values: Record<'supporting' | 'conflicting' | 'missing' | 'source', string>;
  onChange: (profile: string, kind: string, value: string) => void;
}) {
  const { t, dark } = useTranslation();
  return (
    <div className={`flex flex-col gap-3 pt-3 border-t ${dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.25)]'}`}>
      <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t('توثيق المختص لهذه القراءة فقط')}
      </span>
      <FormTextField
        label="ملاحظات يراها المختص داعمة (ليست معايير نظامية)"
        value={values.supporting}
        onChange={(value) => onChange(profile, 'supporting', value)}
        multiline
        placeholder="أدخل المشاهدات التي اختار المختص توثيقها ومصدرها..."
      />
      <FormTextField
        label="ملاحظات متعارضة أو بديلة"
        value={values.conflicting}
        onChange={(value) => onChange(profile, 'conflicting', value)}
        multiline
        placeholder="دوّن الملاحظات المتعارضة أو البدائل التي يجب مراجعتها..."
      />
      <FormTextField
        label="معلومات ناقصة / تحتاج استكمالاً"
        value={values.missing}
        onChange={(value) => onChange(profile, 'missing', value)}
        multiline
        placeholder="ما البيانات أو الفحوص التي لم تتوفر بعد؟"
      />
      <FormTextField
        label="مصدر الملاحظات"
        value={values.source}
        onChange={(value) => onChange(profile, 'source', value)}
        placeholder="رقم التقييم أو المهمة أو الملاحظة المصدر..."
      />
    </div>
  );
}

export function SeverityAssessmentScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const width = useWindowWidth();
  const compact = width < 1200;
  return (
    <WorkspaceShell
      title="تقييم شدة اضطراب النطق"
      subtitle={`تقييم يدوي وفق مقياس يحدده الأخصائي · ${assessmentId}`}
      activeKey="voice"
      backHref={routePaths.results(assessmentId)}
    >
      <DemoNotice>لا توجد عتبات أو درجات آلية. أدخل فقط الدرجة التي سجلها المختص وفق المقياس المحدد.</DemoNotice>
      <SeverityAssessmentContent assessmentId={assessmentId} compact={compact} />
    </WorkspaceShell>
  );
}

function SeverityAssessmentContent({ assessmentId, compact }: { assessmentId: string; compact: boolean }) {
  const { severityForms, setSeverityValue } = useDemoClinicalStore();
  const [message, setMessage] = useState('');
  const values = severityForms[assessmentId] ?? {};
  const set = (key: string, value: string) => setSeverityValue(assessmentId, key, value);

  const save = () => {
    if (!values.scale || values.scale === SCALE_OPTIONS[0]) {
      setMessage('لم يتم اختيار مقياس سريري؛ لم تُسجل درجة.');
      return;
    }
    setMessage('حُفظت ملاحظات تقييم الشدة محلياً. لم تُحسب أي درجة تلقائياً.');
  };

  return (
    <>
      <div className={`w-full min-w-0 flex ${!compact ? 'flex-row items-start' : 'flex-col'} gap-4`}>
        <div className="flex-1 min-w-0">
          <PageSection title={compact ? 'المقياس السريري المُعتمد' : 'حالة التقييم'}>
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
              {!compact && (
                <ChoiceField
                  label="حالة التقييم"
                  value={values.status ?? 'Not assessed — لم يتم التقييم'}
                  options={[
                    'Not assessed — لم يتم التقييم',
                    'In progress — قيد الإنجاز',
                    'Incomplete — غير مكتمل',
                    'Completed — مكتمل',
                  ]}
                  onChange={(value) => set('status', value)}
                />
              )}
              <ChoiceField
                label={compact ? 'المقياس المُعتمد' : 'المقياس السريري أو البروتوكول المختار'}
                value={values.scale ?? SCALE_OPTIONS[0]}
                options={SCALE_OPTIONS}
                onChange={(value) => set('scale', value)}
                helper="اختر مقياساً مناسباً؛ لا يتم احتساب الدرجات في NABRA."
              />
              <FormTextField
                label="تقييم المختص وفق المقياس المختار"
                value={values.scaleNote ?? ''}
                onChange={(value) => set('scaleNote', value)}
                multiline
                placeholder="أدخل ما دوّنه المختص وفق المقياس، دون استنتاج آلي..."
                helper="لا تُحتسب عتبة أو درجة تلقائياً."
              />
            </Surface>
          </PageSection>
        </div>

        <div className="flex-1 min-w-0">
          <PageSection title={compact ? 'وضوح الكلام والأثر الوظيفي وملاحظات المختص' : 'المراجعة الوظيفية والملاحظات'}>
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
              <FormTextField
                label="تقييم وضوح الكلام (Intelligibilité)"
                value={values.intelligibility ?? ''}
                onChange={(value) => set('intelligibility', value)}
                multiline
                placeholder="وصف وضوح الكلام في السياق..."
              />
              <FormTextField
                label="الأثر الوظيفي على التواصل اليومي"
                value={values.functionalImpact ?? ''}
                onChange={(value) => set('functionalImpact', value)}
                multiline
                placeholder="تأثير الاضطراب على التواصل اليومي..."
              />
              <FormTextField
                label="ملاحظات وتفسير المختص النهائي"
                value={values.notes ?? ''}
                onChange={(value) => set('notes', value)}
                multiline
                placeholder="الخلاصة السريرية للمختص..."
              />
            </Surface>
          </PageSection>
        </div>
      </div>

      {message ? <InlineNotice text={message} tone={message.startsWith('لم') ? 'warning' : 'success'} /> : null}
      <ActionButton label={compact ? 'حفظ تقييم الشدة' : 'حفظ التقييم يدوياً'} icon="content-save-outline" onPress={save} />
    </>
  );
}

export function ClinicalReportScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const {
    patients,
    assessments,
    observations,
    professionalNotes,
    severityForms,
    reportReview,
    reportConfirmed,
    setReportReviewed,
    setReportConfirmed,
  } = useDemoClinicalStore();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();

  const assessment = assessments.find((item) => item.id === assessmentId) ?? assessments[0];
  const patient = patients.find((item) => item.id === assessment.patientId) ?? patients[0];
  const [message, setMessage] = useState('');
  const [printMode, setPrintMode] = useState(false);

  const captured = Object.entries(observations).filter(
    ([key, value]) => key.startsWith(`${assessmentId}:`) && value && value !== 'false',
  );
  const reviewed = reportReview[assessmentId] ?? false;
  const confirmed = reportConfirmed[assessmentId] ?? false;
  const statuses = MODULES.map((module) => ({
    module,
    hasNotes: captured.some(([key]) => key.startsWith(`${assessmentId}:${module.id}:`)),
  }));

  const tryPrint = () => {
    setPrintMode(true);
    setTimeout(() => {
      window.print();
      setPrintMode(false);
      setMessage('أُرسل أمر الطباعة للمتصفح. لم يُنشأ ملف PDF داخل التطبيق.');
    }, 180);
  };

  const confirm = () => {
    if (!reviewed) {
      setMessage('يرجى تأكيد مراجعة المختص أولاً.');
      return;
    }
    setReportConfirmed(assessmentId, true);
    setMessage('تم تسجيل تأكيد المراجعة في ذاكرة الجلسة؛ لا يوجد اعتماد سريري حقيقي.');
  };

  return (
    <WorkspaceShell
      title="معاينة التقرير السريري"
      subtitle="Aperçu du rapport clinique · تقرير تجريبي للمراجعة فقط"
      activeKey="reports"
      backHref={routePaths.results(assessmentId)}
      contentClassName="w-full min-w-0 pb-[50px]"
      printMode={printMode}
    >
      {!printMode && (
        <DemoNotice>هذه معاينة تقرير تجريبية وليست وثيقة طبية معتمدة. لا توجد قياسات صوتية أو استنتاجات تشخيصية.</DemoNotice>
      )}
      {!printMode && (
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          <ActionButton
            label="حفظ مسودة"
            icon="content-save-outline"
            variant="secondary"
            onPress={() => {
              setReportConfirmed(assessmentId, false);
              setMessage('حُفظت حالة المسودة في ذاكرة الجلسة فقط.');
            }}
          />
          <ActionButton
            label="مراجعة التقرير"
            icon="clipboard-check-outline"
            variant="secondary"
            onPress={() => setMessage('راجع الأقسام أدناه قبل التأكيد.')}
          />
          <ActionButton
            label={confirmed ? 'تم التأكيد محلياً' : 'تأكيد التقرير'}
            icon="check-circle-outline"
            onPress={confirm}
          />
          <ActionButton label="طباعة المعاينة" icon="printer-outline" variant="secondary" onPress={tryPrint} />
        </div>
      )}

      <div
        className={`w-full min-w-0 flex flex-col gap-[18px] ${
          printMode
            ? 'border-0 rounded-none p-0 bg-white'
            : `p-[18px] rounded-[16px] border ${
                dark ? 'bg-[#172235]/90 border-[#35445A]' : 'bg-white/90 border-[rgba(196,197,215,0.35)]'
              }`
        }`}
      >
        <div
          className={`flex flex-col items-center gap-[6px] pb-[14px] border-b ${
            dark && !printMode ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.35)]'
          }`}
        >
          <span className="text-[#0037B0] font-bold text-[16px]">{t('نَبْرَة · NABRA')}</span>
          <span className={`font-bold text-[20px] text-center ${dark && !printMode ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('التقرير السريري — معاينة تجريبية')}
          </span>
          <span className={`text-[11px] ${dark && !printMode ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
            {t('مخصص للمراجعة المهنية · غير معتمد')}
          </span>
        </div>

        <PageSection title="1. بيانات المريض والتقييم">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[9px] !p-[14px]">
            <ReportData label="المريض" value={patient.displayName} />
            <ReportData label="رمز الملف" value={patient.id} code />
            <ReportData label="معرف التقييم" value={assessmentId} code />
            <ReportData label="التاريخ" value={assessment.date} code />
            <ReportData
              label="الحالة"
              value={assessment.status === 'completed' ? 'مكتمل — عرض تجريبي' : 'قيد المراجعة — عرض تجريبي'}
            />
          </Surface>
        </PageSection>

        <PageSection title="2. ملخص إنجاز المجالات السريرية الثمانية">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[6px] !p-[13px]">
            {statuses.map(({ module, hasNotes }) => (
              <div
                key={module.id}
                className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-2 border-b last:border-b-0 py-[7px] ${
                  dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.2)]'
                }`}
              >
                <span className={`flex-1 min-w-[125px] text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                  {module.number} · {t(module.title)}
                </span>
                <span className={`grow shrink basis-[40%] min-w-[110px] text-[10px] leading-[17px] text-end ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
                  {t(hasNotes ? 'توجد مدخلات محلية' : 'لا توجد مدخلات')}
                </span>
              </div>
            ))}
          </Surface>
        </PageSection>

        <PageSection title="3. العلامات السريرية المسجلة حسب المجال">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[6px] !p-[13px]">
            {captured.length ? (
              captured.map(([key, value]) => (
                <div
                  key={key}
                  className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-2 border-b last:border-b-0 py-[7px] ${
                    dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.2)]'
                  }`}
                >
                  <span className={`flex-1 min-w-[125px] text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                    {reportFieldLabel(key)}
                  </span>
                  <span className={`grow shrink basis-[40%] min-w-[110px] text-[10px] leading-[17px] text-end ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
                    {t(value)}
                  </span>
                </div>
              ))
            ) : (
              <span className={`text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('لا توجد ملاحظات مسجلة لهذا العرض.')}
              </span>
            )}
          </Surface>
        </PageSection>

        <PageSection title="4. التحليل الصوتي (DSP)">
          <InlineNotice text="لا توجد قياسات DSP فعلية أو تسجيل صوتي في هذا التقرير." />
        </PageSection>

        <PageSection title="5. مقارنة الأنماط السريرية (دون تشخيص آلي)">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
            <span className={`text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
              {severityForms[assessmentId]?.profile ? t(severityForms[assessmentId].profile) : t('لم يسجل المختص قراءة بعد.')}
            </span>
            <span className={`text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
              {t('لا تُنتج المقارنة الآلية تشخيصاً أو احتمالاً.')}
            </span>
          </Surface>
        </PageSection>

        <PageSection title="6. تقييم الشدة (Severity)">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
            <ReportData label="المقياس المختار" value={severityForms[assessmentId]?.scale ?? 'لم يتم اختيار مقياس'} />
            <ReportData
              label="ملاحظات المختص"
              value={severityForms[assessmentId]?.scaleNote ?? severityForms[assessmentId]?.notes ?? 'لم يتم تسجيل تقييم يدوي.'}
            />
          </Surface>
        </PageSection>

        <PageSection title="7. استنتاج المختص (Orthophoniste Conclusion)">
          <FormTextField
            label="النص التحريري لاستنتاج المختص"
            value={professionalNotes[assessmentId] ?? ''}
            onChange={() => undefined}
            editable={false}
            multiline
            placeholder="لا يوجد استنتاج مسجل. يحرره المختص في مساحة النتائج."
          />
          <span className={`text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
            {t('يُحرر الاستنتاج المهني من شاشة تحليل النتائج؛ لا تُنشأ استنتاجات تلقائياً.')}
          </span>
        </PageSection>

        <CheckField
          label="أؤكد أنني راجعت جميع المعطيات والقيود السريرية أعلاه قبل اعتماد التقرير."
          value={reviewed}
          onChange={(value) => {
            setReportReviewed(assessmentId, value);
            if (!value) setReportConfirmed(assessmentId, false);
            setMessage(value ? 'تم تحديد المراجعة المهنية في بيانات الجلسة.' : 'أُلغي تحديد المراجعة.');
          }}
        />
        {!printMode && message ? <InlineNotice tone={message.startsWith('يرجى') ? 'warning' : 'info'} text={message} /> : null}
      </div>

      {!printMode && (
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          <ActionButton
            label="العودة إلى تحليل النتائج"
            icon="arrow-right"
            variant="secondary"
            onPress={() => navigate(routePaths.results(assessmentId))}
          />
          <div className="flex-1" />
          <ActionButton label={confirmed ? 'تم التأكيد محلياً' : 'تأكيد التقرير'} icon="check-circle-outline" onPress={confirm} />
        </div>
      )}
    </WorkspaceShell>
  );
}

function ReportData({ label, value, code = false }: { label: string; value: string; code?: boolean }) {
  const { t, dark } = useTranslation();
  return (
    <div
      className={`w-full min-w-0 flex flex-row flex-wrap items-start justify-between gap-[9px] py-[6px] border-b last:border-b-0 ${
        dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.2)]'
      }`}
    >
      <span className={`grow shrink basis-[36%] min-w-[85px] text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
        {t(label)}
      </span>
      <span
        dir={code ? 'ltr' : undefined}
        className={`grow shrink basis-[56%] min-w-[120px] text-[11px] leading-[18px] ${
          code ? 'text-[#0037B0] font-mono-code text-left' : `font-medium text-end ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`
        }`}
      >
        {code ? value : t(value)}
      </span>
    </div>
  );
}

function reportFieldLabel(key: string) {
  const parts = key.split(':');
  return `${parts[1]} · ${parts.slice(2).join(' / ')}`;
}
