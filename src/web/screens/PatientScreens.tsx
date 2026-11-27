import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DEFAULT_PATIENT_ID, DEMO_ASSESSMENT_ID, routePaths } from '../../navigation/routes';
import type { PatientFormValues, PatientRecord } from '../../types/clinical';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { patientSaveFailedFeedback } from '../state/uiFeedback';
import { periodStartDate } from '../state/dashboardMetrics';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { Icon } from '../components/Icon';
import { useTranslation, useWindowWidth } from '../components/LocaleHelpers';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { APP_MODE } from '../state/appMode';

const EMPTY_FORM: PatientFormValues = {
  displayName: '',
  birthDate: '',
  sex: 'unspecified',
  phone: '',
  email: '',
  address: '',
  consultReason: '',
  referralReason: '',
  medicalHistory: '',
  priorConditions: '',
  medications: '',
  neurologicalHistory: '',
  knownDiagnosis: '',
  knownLesionLocation: '',
  specialistNotes: '',
  audioConsent: false,
  clinicalDataConsent: false,
};

export function PatientDirectoryScreen() {
  const { patients, assessments } = useDemoClinicalStore();
  const width = useWindowWidth();
  const { t } = useTranslation();
  const desktop = width >= 1200;
  const tablet = width >= 700;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const saved = searchParams.get('saved');
  const draft = searchParams.get('draft');

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('جميع الحالات');
  const [period, setPeriod] = useState('جميع التواريخ');

  const filtered = useMemo(
    () =>
      patients.filter((patient) => {
        const haystack = `${patient.code || ''} ${patient.id} ${patient.displayName}`.toLocaleLowerCase();
        const matchesQuery = haystack.includes(query.trim().toLocaleLowerCase());
        const matchesStatus =
          status === 'جميع الحالات' ||
          (status === 'نشط'
            ? patient.active
            : status === 'غير نشط'
              ? !patient.active
              : assessments.some((a) => a.patientId === patient.id && a.status === 'draft'));
        // Static-data elimination (S10): the previous filter compared against
        // HARDCODED absolute dates (fake logic frozen in time). Windows are
        // now computed relative to today (pure helper, unit-tested).
        const periodFrom = periodStartDate(new Date(), period);
        const matchesPeriod = periodFrom === null || patient.lastActivity >= periodFrom;
        return matchesQuery && matchesStatus && matchesPeriod;
      }),
    [patients, assessments, period, query, status],
  );

  return (
    <WorkspaceShell title="المرضى" subtitle="إدارة الملفات السريرية التجريبية والبحث فيها" activeKey="patients">
      {patients.every((p) => p.demo) && <DemoNotice>كل السجلات المعروضة بيانات تجريبية. لا تُدخل بيانات مرضى حقيقية في هذا النموذج المحلي.</DemoNotice>}
      {saved && (
        <InlineNotice
          tone="success"
          text={`${draft === '1' ? t('حُفظت مسودة') : t('حُفظ الملف محلياً')} · ${saved} · ${t('مؤقت لهذه الجلسة فقط.')}`}
        />
      )}
      <PageSection title="البحث والتصفية" subtitle="ابحث بالاسم أو الرمز، ثم اختر حالة الملف والفترة.">
        <Surface contentClassName="w-full min-w-0 flex flex-col gap-4">
          <FormTextField label="بحث" value={query} onChange={setQuery} placeholder="ابحث عن مريض بالاسم أو الرمز" />
          <div className={`w-full min-w-0 flex ${tablet ? 'flex-row' : 'flex-col'} gap-[14px]`}>
            <ChoiceField
              label="حالة الملف"
              value={status}
              options={['جميع الحالات', 'نشط', 'غير نشط', 'مسودة']}
              onChange={setStatus}
            />
            <ChoiceField
              label="تاريخ التسجيل"
              value={period}
              options={['جميع التواريخ', 'هذا الأسبوع', 'هذا الشهر', 'آخر 3 أشهر']}
              onChange={setPeriod}
            />
          </div>
          <ActionButton label="إضافة مريض جديد" icon="account-plus-outline" onPress={() => navigate(routePaths.addPatient)} />
        </Surface>
      </PageSection>
      <PageSection title="سجل المرضى" subtitle={patients.every((p) => p.demo) ? `${filtered.length} ملف · بيانات تجريبية` : `${filtered.length} ملف`}>
        {desktop ? (
          <DirectoryTable rows={filtered} onOpen={(id) => navigate(routePaths.patient(id))} />
        ) : (
          <div className="w-full min-w-0 flex flex-row flex-wrap gap-3">
            {filtered.map((patient) => (
              <PatientDirectoryCard
                key={patient.id}
                patient={patient}
                tablet={tablet}
                onOpen={() => navigate(routePaths.patient(patient.id))}
              />
            ))}
          </div>
        )}
        {filtered.length === 0 && <EmptyResults />}
      </PageSection>
    </WorkspaceShell>
  );
}

function DirectoryTable({ rows, onOpen }: { rows: PatientRecord[]; onOpen: (id: string) => void }) {
  const { assessments } = useDemoClinicalStore();
  const { t, dark } = useTranslation();
  return (
    <Surface contentClassName="!p-0 overflow-hidden">
      <div
        className={`min-h-[46px] px-[13px] flex flex-row items-center border-b ${
          dark ? 'bg-[#202D42]/85 border-[#35445A]' : 'bg-[rgba(238,244,253,0.85)] border-[rgba(196,197,215,0.35)]'
        }`}
      >
        <span className={`flex-[1.1] font-semibold text-[10px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t('رمز المريض')}</span>
        <span className={`flex-[1.6] font-semibold text-[10px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t('اسم المريض')}</span>
        <span className={`flex-[1.2] font-semibold text-[10px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t('تاريخ الميلاد')}</span>
        <span className={`flex-[1.2] font-semibold text-[10px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t('تاريخ آخر تقييم')}</span>
        <span className={`flex-[0.8] font-semibold text-[10px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t('حالة الملف')}</span>
        <span className={`flex-[0.7] font-semibold text-[10px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t('الإجراء')}</span>
      </div>
      {rows.map((patient) => {
        const last = assessments.find((item) => item.patientId === patient.id);
        return (
          <div
            key={patient.id}
            className={`min-h-[58px] px-[13px] flex flex-row items-center border-b last:border-b-0 ${
              dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.25)]'
            }`}
          >
            <span dir="ltr" className="flex-[1.1] text-[#0037B0] font-mono-code text-[11px] leading-[17px] text-left">
              {patient.code || patient.id}
            </span>
            <span className={`flex-[1.6] font-medium text-[12px] text-start truncate ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
              {patient.displayName}
            </span>
            <span dir="ltr" className={`flex-[1.2] font-mono-code text-[10px] text-left ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
              {patient.birthDate || '—'}
            </span>
            <span dir="ltr" className={`flex-[1.2] font-mono-code text-[10px] text-left ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
              {last?.date ?? '—'}
            </span>
            <span className={`flex-[0.8] font-medium text-[11px] text-start ${patient.active ? 'text-[#0F766E]' : 'text-[#475569]'}`}>
              {t(patient.active ? 'نشط' : 'غير نشط')}
            </span>
            <button type="button" onClick={() => onOpen(patient.id)} className="flex-[0.7] text-start cursor-pointer">
              <span className="text-[#0037B0] font-semibold text-[11px]">{t('عرض الملف')}</span>
            </button>
          </div>
        );
      })}
    </Surface>
  );
}

function PatientDirectoryCard({
  patient,
  onOpen,
  tablet = false,
}: {
  patient: PatientRecord;
  onOpen: () => void;
  tablet?: boolean;
}) {
  const { assessments } = useDemoClinicalStore();
  const { t, dark } = useTranslation();
  const status = assessments.find((item) => item.patientId === patient.id)?.status;
  return (
    <Surface className={tablet ? '!w-auto basis-[48%] grow min-w-[260px]' : ''} contentClassName="w-full min-w-0 flex flex-col gap-[11px] !p-[15px]">
      <div className="w-full min-w-0 flex flex-row flex-wrap justify-between items-center gap-2">
        <span dir="ltr" className="text-[#0037B0] font-mono-code text-[11px] leading-[17px]">
          {patient.code || patient.id}
        </span>
        <span className={`font-medium text-[11px] ${patient.active ? 'text-[#0F766E]' : 'text-[#475569]'}`}>
          {t(patient.active ? 'نشط' : 'غير نشط')}
        </span>
      </div>
      <span className={`w-full min-w-0 font-semibold text-[15px] leading-[23px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {patient.displayName}
      </span>
      <div
        className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-[6px] border-t pt-2 ${
          dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.32)]'
        }`}
      >
        <span className={`text-[11px] ${dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'}`}>{t('تاريخ الميلاد')}</span>
        <span dir="ltr" className={`font-mono-code text-[10px] ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
          {patient.birthDate || '—'}
        </span>
      </div>
      <div
        className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-[6px] border-t pt-2 ${
          dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.32)]'
        }`}
      >
        <span className={`text-[11px] ${dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'}`}>{t('آخر تقييم')}</span>
        {status ? (
          <ClinicalStatusBadge status={status} />
        ) : (
          <span className={`text-[11px] ${dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'}`}>{t('لا يوجد تقييم')}</span>
        )}
      </div>
      <ActionButton label="عرض الملف" icon="arrow-left" variant="quiet" onPress={onOpen} />
    </Surface>
  );
}

export function PatientProfileScreen() {
  const { patientId = DEFAULT_PATIENT_ID } = useParams<{ patientId: string }>();
  const { patients, assessments, createAssessment, updatePatient } = useDemoClinicalStore();
  const width = useWindowWidth();
  const { t, dark } = useTranslation();
  const desktop = width >= 1200;
  const IS_API_MODE = APP_MODE === 'api';
  const navigate = useNavigate();
  // Static-data elimination (S13): never silently fall back to another
  // patient's record. In API mode a missing id is an honest loading /
  // not-found state; demo mode keeps its local fixtures fallback.
  const foundPatient = patients.find((item) => item.id === patientId);
  const patient = foundPatient ?? patients[0];
  const patientAssessments = assessments.filter((item) => item.patientId === patient.id);

  const goEdit = () => navigate(`/patients/new?patientId=${encodeURIComponent(patient.id)}`);
  // Archive/restore integration: the backend PATCH accepts status
  // ACTIVE|ARCHIVED — exposed here as an honest, guarded action.
  const [archiving, setArchiving] = useState(false);
  const [archiveMessage, setArchiveMessage] = useState('');
  const toggleArchive = () => {
    if (archiving) return; // duplicate-submission guard
    setArchiving(true);
    void (async () => {
      try {
        await updatePatient(patient.id, { active: !patient.active });
        setArchiveMessage(patient.active ? 'تم أرشفة الملف. لن يظهر ضمن المرضى النشطين.' : 'تمت استعادة الملف إلى قائمة المرضى النشطين.');
      } catch {
        setArchiveMessage('تعذر تحديث حالة الملف — تحقق من الاتصال وأعد المحاولة.');
      } finally {
        setArchiving(false);
      }
    })();
  };
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const startAssessment = () => {
    if (starting) return; // never create two assessments on a double-click
    const existing = patientAssessments[0];
    if (existing) {
      navigate(routePaths.assessment(existing.id));
      return;
    }
    setStarting(true);
    setStartError('');
    void (async () => {
      try {
        const record = await createAssessment(patient.id);
        navigate(routePaths.assessment(record.id));
      } catch {
        setStartError('تعذر بدء التقييم — تحقق من الاتصال وأعد المحاولة.');
      } finally {
        setStarting(false);
      }
    })();
  };

  if (IS_API_MODE && !foundPatient) {
    return (
      <WorkspaceShell title="الملف الطبي" translateTitle={false} activeKey="patients">
        <Surface contentClassName="flex flex-col items-center justify-center gap-[10px] !p-6">
          <Icon name="account-multiple-outline" size={26} color="#0037B0" />
          <span className="text-[13px] leading-[20px] text-[#161C22]">
            {patients.length === 0
              ? 'جارٍ تحميل بيانات المرضى من الخادم…'
              : 'لم يتم العثور على ملف المريض المطلوب.'}
          </span>
          <ActionButton label="العودة إلى سجل المرضى" icon="arrow-right" variant="secondary" onPress={() => navigate(routePaths.patients)} />
        </Surface>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title={patient.displayName}
      translateTitle={false}
      subtitle={
        patient.demo
          ? `ملف طبي · ${patient.code || patient.id} · عرض توضيحي`
          : `ملف طبي · ${patient.code || patient.id}`
      }
      activeKey="patients"
      backHref={routePaths.patients}
    >
      {patient.demo && <DemoNotice>ملف تجريبي مجهول الهوية. التشخيص وموقع الإصابة لا يُستنتجان من بيانات الصوت.</DemoNotice>}
      {startError ? <InlineNotice tone="warning" text={startError} /> : null}
      <div className="flex flex-row flex-wrap gap-[9px]">
        <ActionButton label="تعديل الملف" icon="pencil-outline" variant="secondary" onPress={goEdit} />
        <ActionButton label="بدء تقييم سريري" icon="microphone-outline" onPress={startAssessment} disabled={starting} />
        <ActionButton
          label={patient.active ? 'أرشفة الملف' : 'استعادة الملف'}
          icon={patient.active ? 'folder-multiple-outline' : 'folder-search-outline'}
          variant="secondary"
          onPress={toggleArchive}
          disabled={archiving}
        />
      </div>
      {archiveMessage ? <InlineNotice tone={archiveMessage.startsWith('تعذر') ? 'warning' : 'info'} text={archiveMessage} /> : null}

      <PageSection title="بيانات المريض والسيرة السريرية">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-[14px]">
          <Surface contentClassName="!p-4 flex flex-col gap-[10px]">
            <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('المعلومات الشخصية')}
            </h3>
            <Detail label="رمز المريض" value={patient.code || patient.id} code />
            <Detail label="الاسم" value={patient.displayName} />
            <Detail label="تاريخ الميلاد" value={patient.birthDate || '—'} code />
            <Detail label="الجنس" value={sexLabel(patient.sex)} />
            <Detail label="الهاتف" value={patient.phone || 'غير مسجل'} />
            <Detail label="البريد الإلكتروني" value={patient.email || 'غير مسجل'} />
            <Detail label="العنوان" value={patient.address || 'غير مسجل'} />
          </Surface>

          <Surface contentClassName="!p-4 flex flex-col gap-[10px]">
            <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('سبب الاستشارة والإحالة')}
            </h3>
            <Detail label="سبب الاستشارة" value={patient.consultReason || 'غير مسجل'} />
            <Detail label="سبب الإحالة" value={patient.referralReason || 'غير مسجل'} />
          </Surface>

          <Surface contentClassName="!p-4 flex flex-col gap-[10px]">
            <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('التاريخ الطبي')}
            </h3>
            <Detail label="التاريخ الطبي" value={patient.medicalHistory || 'غير متوفر'} />
            <Detail label="الأمراض السابقة" value={patient.priorConditions || 'غير متوفر'} />
            <Detail label="الأدوية والمعلومات الإضافية" value={patient.medications || 'غير متوفر'} />
          </Surface>

          <Surface contentClassName="!p-4 flex flex-col gap-[10px]">
            <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('التاريخ العصبي')}
            </h3>
            <Detail label="التاريخ العصبي" value={patient.neurologicalHistory || 'غير متوفر'} />
            <Detail label="تشخيص طبي موثق مسبقاً" value={patient.knownDiagnosis || 'غير مسجل'} />
            <Detail label="موقع إصابة موثق مسبقاً" value={patient.knownLesionLocation || 'غير مسجل'} />
            <p className="text-[#B45309] text-[10px] leading-[17px] text-start m-0">
              {t('هذه البيانات تُعرض كما وثقها المختص أو الطبيب المحيل؛ لا تُستنتج تلقائياً.')}
            </p>
          </Surface>

          <Surface contentClassName="!p-4 flex flex-col gap-[10px]">
            <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('ملاحظات المختص')}
            </h3>
            <p className={`w-full min-w-0 text-[12px] leading-[21px] text-start m-0 ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
              {patient.specialistNotes ? t(patient.specialistNotes) : t('لا توجد ملاحظات مسجلة.')}
            </p>
          </Surface>
        </div>
      </PageSection>

      <PageSection title="سجل التقييمات السريرية">
        {patientAssessments.length ? (
          patientAssessments.map((assessment) => (
            <button
              type="button"
              key={assessment.id}
              onClick={() => navigate(routePaths.assessment(assessment.id))}
              className={`w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-[9px] px-[13px] py-3 rounded-[12px] border cursor-pointer ${
                dark ? 'bg-[#172235]/80 border-[#35445A]' : 'bg-white/74 border-white/90'
              }`}
            >
              <span dir="ltr" className="text-[#0037B0] font-mono-code text-[11px] leading-[17px]">
                {assessment.id}
              </span>
              <span dir="ltr" className={`font-mono-code text-[10px] ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
                {assessment.date}
              </span>
              <ClinicalStatusBadge status={assessment.status} />
              <span className="text-[#0037B0] font-semibold text-[11px]">{t('عرض التقييم')}</span>
            </button>
          ))
        ) : (
          <EmptyResults label="لا توجد تقييمات سريرية مسجلة لهذا الملف." />
        )}
      </PageSection>

      <div className="flex flex-col gap-[14px]">
        <PageSection title="التسجيلات الصوتية">
          <Surface contentClassName="flex flex-col items-start gap-[10px] !p-4">
            <Icon name="microphone-off" size={23} color="#7A8799" />
            <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
              {t('لا توجد تسجيلات صوتية مرتبطة بهذا الملف.')}
            </span>
            <span className={`text-[10px] leading-[16px] ${dark ? 'text-[#AAB8CB]' : 'text-[#738098]'}`}>
              {t('يتطلب التسجيل موافقة موثقة وخدمة تسجيل مفعلة.')}
            </span>
          </Surface>
        </PageSection>
        <PageSection title="التقارير السريرية">
          <Surface contentClassName="flex flex-col items-start gap-[10px] !p-4">
            {(() => {
              // Static-data elimination (S11): report info derives from the
              // real backend counts (_count.reports) instead of a hardcoded
              // empty claim. Demo fixtures keep the demo behaviour.
              const assessmentsWithReports = patientAssessments.filter((a) => (a.reportCount ?? 0) > 0);
              const totalReports = patientAssessments.reduce((sum, a) => sum + (a.reportCount ?? 0), 0);
              if (assessmentsWithReports.length > 0) {
                return (
                  <>
                    <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
                      {t(`${totalReports} تقرير محفوظ على الخادم لهذا المريض.`)}
                    </span>
                    <ActionButton
                      label="فتح معاينة التقرير"
                      icon="file-document-outline"
                      variant="secondary"
                      onPress={() => navigate(routePaths.report(assessmentsWithReports[0].id))}
                    />
                  </>
                );
              }
              const hasAssessments = patientAssessments.length > 0;
              return (
                <>
                  <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
                    {t(hasAssessments ? 'لا توجد تقارير محفوظة بعد لتقييمات هذا المريض.' : 'لا توجد تقارير معتمدة متاحة للعرض.')}
                  </span>
                  {(hasAssessments || !IS_API_MODE) && (
                    <ActionButton
                      label="فتح معاينة التقرير"
                      icon="file-document-outline"
                      variant="secondary"
                      onPress={() => navigate(routePaths.report(patientAssessments[0]?.id ?? DEMO_ASSESSMENT_ID))}
                    />
                  )}
                </>
              );
            })()}
          </Surface>
        </PageSection>
      </div>

      <PageSection title="المتابعة السريرية">
        <Surface contentClassName="flex flex-col items-start gap-[10px] !p-4">
          <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
            {t('المتابعة العلاجية منفصلة عن النتائج التشخيصية.')}
          </span>
          <ActionButton
            label="عرض متابعة العلاج"
            icon="trending-up"
            variant="secondary"
            onPress={() => navigate(routePaths.therapy)}
          />
        </Surface>
      </PageSection>
    </WorkspaceShell>
  );
}

function Detail({ label, value, code = false }: { label: string; value: string; code?: boolean }) {
  const { t, dark } = useTranslation();
  return (
    <div
      className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-[9px] border-b py-[7px] ${
        dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.2)]'
      }`}
    >
      <span className={`basis-[34%] grow shrink min-w-[85px] text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'}`}>
        {t(label)}
      </span>
      <span
        dir={code ? 'ltr' : undefined}
        className={`basis-[56%] grow shrink min-w-[120px] text-[12px] leading-[20px] ${
          code ? 'text-[#0037B0] font-mono-code text-[11px] text-left' : `font-medium text-end ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`
        }`}
      >
        {code ? value : t(value)}
      </span>
    </div>
  );
}

function sexLabel(sex: PatientRecord['sex']) {
  return sex === 'female' ? 'أنثى' : sex === 'male' ? 'ذكر' : 'غير محدد';
}

export function AddPatientScreen() {
  const [searchParams] = useSearchParams();
  const patientId = searchParams.get('patientId') ?? undefined;
  const { patients, addPatient, updatePatient } = useDemoClinicalStore();
  const IS_API_MODE = APP_MODE === 'api';
  const width = useWindowWidth();
  const { t, dark } = useTranslation();
  const desktop = width >= 1200;
  const navigate = useNavigate();
  const editing = Boolean(patientId);
  const oldPatient = patients.find((item) => item.id === patientId);

  const [step, setStep] = useState(0);
  const [values, setValues] = useState<PatientFormValues>(() => (oldPatient ? formFromPatient(oldPatient) : EMPTY_FORM));
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  const patch = <K extends keyof PatientFormValues>(key: K, value: PatientFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const steps = ['المعلومات الشخصية', 'المعلومات الطبية', 'المعلومات العصبية', 'الموافقة والخصوصية', 'مراجعة المعلومات'];

  const save = (asDraft: boolean) => {
    if (saving) return; // duplicate-submission guard: never double-POST a patient
    if (step < 4 && !asDraft) {
      setStep(4);
      return;
    }
    if (
      !asDraft &&
      (!values.displayName.trim() ||
        !values.birthDate.trim() ||
        values.sex === 'unspecified' ||
        !values.consultReason.trim() ||
        !values.clinicalDataConsent ||
        !confirmed)
    ) {
      setFeedback('أكمل الحقول الإلزامية وراجع المعلومات قبل الحفظ.');
      return;
    }
    const finish = (savedPatientId: string) =>
      navigate(`${routePaths.patients}?saved=${encodeURIComponent(savedPatientId)}&draft=${asDraft ? '1' : '0'}`, { replace: true });
    // Honest async handling: failures are surfaced (never silent), and the
    // in-flight guard prevents duplicate patient rows on double-clicks.
    setSaving(true);
    if (editing && patientId) {
      void (async () => {
        try {
          await updatePatient(patientId, values);
          finish(patientId);
        } catch {
          setFeedback(patientSaveFailedFeedback());
        } finally {
          setSaving(false);
        }
      })();
    } else {
      void (async () => {
        try {
          const created = await addPatient(values);
          const savedId = created.id;
          if (asDraft) await updatePatient(savedId, { active: false });
          finish(savedId);
        } catch {
          setFeedback(patientSaveFailedFeedback());
        } finally {
          setSaving(false);
        }
      })();
    }
  };

  const validStep = () => {
    if (step === 0 && (!values.displayName.trim() || !values.birthDate.trim() || values.sex === 'unspecified')) {
      setFeedback('أدخل الاسم وتاريخ الميلاد والجنس للمتابعة.');
      return false;
    }
    if (step === 1 && !values.consultReason.trim()) {
      setFeedback('أدخل سبب الاستشارة للمتابعة.');
      return false;
    }
    setFeedback('');
    return true;
  };

  return (
    <WorkspaceShell
      title={editing ? 'تعديل ملف المريض' : 'إضافة مريض جديد'}
      subtitle="نموذج محلي تجريبي · لا يتصل بقاعدة بيانات"
      activeKey="patients"
      backHref={routePaths.patients}
    >
      {IS_API_MODE ? (
        <InlineNotice tone="info" text="تسجيل الصوت اختياري ويظل معطلاً حتى توثيق الموافقة وتفعيل خدمة تسجيل فعلية. تُحفَظ بيانات المريض على الخادم." />
      ) : (
        <DemoNotice>استخدم بيانات تجريبية فقط. تسجيل الصوت اختياري ويظل معطلاً حتى توثيق الموافقة وتفعيل خدمة تسجيل فعلية.</DemoNotice>
      )}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-5 !p-[18px]">
        <div
          className={`w-full min-w-0 flex flex-row flex-wrap justify-between gap-[9px] pb-[15px] border-b ${
            dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.3)]'
          }`}
        >
          {steps.map((name, index) => (
            <button
              type="button"
              key={name}
              onClick={() => {
                if (index <= step || validStep()) setStep(index);
              }}
              className="max-w-full min-w-0 flex flex-row items-center gap-[7px] cursor-pointer"
            >
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center font-semibold text-[11px] ${
                  index === step
                    ? 'bg-[#0037B0] text-white'
                    : index < step
                      ? 'bg-[#0F766E] text-white'
                      : dark
                        ? 'bg-[#202D42] text-[#C0CAD8]'
                        : 'bg-[#EEF4FD] text-[#687488]'
                }`}
              >
                {index + 1}
              </span>
              {width >= 700 && (
                <span
                  className={`font-medium text-[10px] ${
                    index === step ? 'text-[#0037B0]' : dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'
                  }`}
                >
                  {t(name)}
                </span>
              )}
            </button>
          ))}
        </div>

        {feedback ? <InlineNotice text={feedback} tone="warning" /> : null}

        {step === 0 && (
          <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormTextField
              label="الاسم الكامل"
              required
              value={values.displayName}
              onChange={(v) => patch('displayName', v)}
              placeholder={IS_API_MODE ? 'مثال: كريم بن علي' : 'مثال: كريم بن علي (بيانات تجريبية)'}
            />
            <FormTextField
              label="رمز المريض (تلقائي)"
              value={editing ? patientId ?? '' : t('يُنشأ عند الحفظ')}
              onChange={() => undefined}
              editable={false}
            />
            <FormTextField
              label="تاريخ الميلاد"
              required
              value={values.birthDate}
              onChange={(v) => patch('birthDate', v)}
              placeholder="YYYY-MM-DD"
            />
            <ChoiceField
              label="الجنس"
              required
              value={sexLabel(values.sex)}
              options={['أنثى', 'ذكر']}
              onChange={(v) => patch('sex', v === 'أنثى' ? 'female' : 'male')}
            />
            <FormTextField
              label="رقم الهاتف (اختياري)"
              value={values.phone}
              onChange={(v) => patch('phone', v)}
              placeholder="+212 600 000 000"
              inputType="tel"
            />
            <FormTextField
              label="البريد الإلكتروني (اختياري)"
              value={values.email}
              onChange={(v) => patch('email', v)}
              placeholder="patient.demo@nabra.clinical"
              inputType="email"
            />
            <FormTextField
              label="العنوان (اختياري)"
              value={values.address}
              onChange={(v) => patch('address', v)}
              placeholder="مثال: الحي، المدينة (عنوان تجريبي)"
            />
          </div>
        )}

        {step === 1 && (
          <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormTextField
              label="سبب الاستشارة"
              required
              value={values.consultReason}
              onChange={(v) => patch('consultReason', v)}
              multiline
              placeholder="مثال: صعوبة في وضوح الكلام والتحكم بالنفس أثناء الحديث منذ ثلاثة أشهر."
            />
            <FormTextField
              label="التاريخ الطبي"
              value={values.medicalHistory}
              onChange={(v) => patch('medicalHistory', v)}
              multiline
              placeholder="الحالات الصحية المزمنة أو المتابعات الطبية الحالية إن وجدت."
            />
            <FormTextField
              label="الأمراض السابقة"
              value={values.priorConditions}
              onChange={(v) => patch('priorConditions', v)}
              multiline
              placeholder="الأمراض أو العمليات الجراحية السابقة ذات الصلة بالنطق أو البلع."
            />
            <FormTextField
              label="الأدوية والمعلومات الطبية الإضافية (اختياري)"
              value={values.medications}
              onChange={(v) => patch('medications', v)}
              multiline
              placeholder="الأدوية المنتظمة، المعينات السمعية أو البصرية، أو أي حساسية موثقة."
            />
          </div>
        )}

        {step === 2 && (
          <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormTextField
              label="سبب الإحالة"
              value={values.referralReason}
              onChange={(v) => patch('referralReason', v)}
              placeholder="مثال: إحالة موثقة من الطبيب المحيل."
            />
            <FormTextField
              label="التاريخ العصبي"
              value={values.neurologicalHistory}
              onChange={(v) => patch('neurologicalHistory', v)}
              multiline
              placeholder="الأحداث العصبية الموثقة وتاريخ حدوثها إن توفرت."
            />
            <FormTextField
              label="تشخيص طبي موثق مسبقاً (اختياري)"
              value={values.knownDiagnosis}
              onChange={(v) => patch('knownDiagnosis', v)}
              placeholder="أدخل التشخيص الذي وثقه الطبيب المحيل فقط"
              helper="لا يُستنتج التشخيص من نتائج الصوت."
            />
            <FormTextField
              label="موقع إصابة موثق مسبقاً (اختياري)"
              value={values.knownLesionLocation}
              onChange={(v) => patch('knownLesionLocation', v)}
              placeholder="الموقع كما ورد في تقرير طبي موثق (إن وجد)"
              helper="لا تُستنتج مواضع الإصابة من التقييم الصوتي."
            />
            <FormTextField
              label="ملاحظات المختص"
              value={values.specialistNotes}
              onChange={(v) => patch('specialistNotes', v)}
              multiline
              placeholder="ملاحظات مهنية توثيقية..."
            />
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-[13px]">
            <div
              className={`p-[14px] flex flex-col gap-[13px] rounded-[14px] border ${
                dark ? 'bg-[#202D42]/60 border-[#35445A]' : 'bg-[rgba(238,244,253,0.6)] border-white/90'
              }`}
            >
              <span className={`font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('الموافقة على التسجيل الصوتي')}
              </span>
              <CheckField
                label="الموافقة على التسجيل الصوتي تسمح بتسجيل عينات صوتية أثناء جلسات تقييم النطق فقط."
                value={values.audioConsent}
                onChange={(v) => patch('audioConsent', v)}
                helper="حقل توثيقي فقط؛ التسجيل الصوتي غير مفعّل في هذا الإصدار."
              />
            </div>
            <div
              className={`p-[14px] flex flex-col gap-[13px] rounded-[14px] border ${
                dark ? 'bg-[#202D42]/60 border-[#35445A]' : 'bg-[rgba(238,244,253,0.6)] border-white/90'
              }`}
            >
              <span className={`font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('تأكيد استخدام بيانات عرض تجريبية *')}
              </span>
              <CheckField
                label={
                  IS_API_MODE
                    ? 'أؤكد موافقة المريض على معالجة بياناته السريرية ضمن هذه العيادة.'
                    : 'أؤكد أنني سأستخدم بيانات تجريبية فقط في هذا النموذج المحلي.'
                }
                value={values.clinicalDataConsent}
                onChange={(v) => patch('clinicalDataConsent', v)}
                helper="لا يوفر النموذج تخزيناً آمناً أو تشفيراً، ولا ينبغي إدخال بيانات مرضى حقيقية."
              />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-[13px]">
            <div className="flex flex-col gap-1">
              <span className={`font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('راجع المعلومات قبل الحفظ')}
              </span>
              <span className={`text-[10px] leading-[16px] ${dark ? 'text-[#AAB8CB]' : 'text-[#738098]'}`}>
                {t('هذه مراجعة محلية للبيانات التي أدخلتها.')}
              </span>
            </div>
            {steps.slice(0, 4).map((section, index) => (
              <div
                key={section}
                className={`flex flex-col gap-2 p-[13px] rounded-[12px] ${dark ? 'bg-[#202D42]/70' : 'bg-[rgba(238,244,253,0.65)]'}`}
              >
                <div className="w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-2">
                  <span className={`font-semibold text-[14px] leading-[22px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t(section)}</span>
                  <button type="button" onClick={() => setStep(index)} className="cursor-pointer">
                    <span className="text-[#0037B0] font-semibold text-[11px]">{t('تعديل')}</span>
                  </button>
                </div>
                <p className={`text-[11px] leading-[18px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
                  {index === 0
                    ? `${values.displayName || '—'} · ${values.birthDate || '—'} · ${t(sexLabel(values.sex))}`
                    : index === 1
                      ? `${values.consultReason || t('لا توجد معلومات')} · ${values.medicalHistory || t('لا يوجد تاريخ طبي')}`
                      : index === 2
                        ? values.neurologicalHistory || values.knownDiagnosis || t('لا توجد معلومات موثقة')
                        : `${t('موافقة البيانات')}: ${values.clinicalDataConsent ? t('موثقة') : t('غير موثقة')} · ${t('موافقة الصوت')}: ${values.audioConsent ? t('موثقة') : t('غير ممنوحة')}`}
                </p>
              </div>
            ))}
            <CheckField label="تأكيد مراجعة المعلومات المدخلة ودقتها" value={confirmed} onChange={setConfirmed} />
          </div>
        )}

        <div
          className={`flex flex-row flex-wrap items-center gap-2 pt-[15px] border-t ${
            dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.3)]'
          }`}
        >
          {step > 0 && <ActionButton label="السابق" icon="arrow-right" variant="secondary" onPress={() => setStep((current) => current - 1)} disabled={saving} />}
          <div className="flex-1" />
          <ActionButton label="حفظ كمسودة" icon="content-save-outline" variant="secondary" onPress={() => save(true)} disabled={saving} />
          {step < 4 ? (
            <ActionButton label="التالي" icon="arrow-left" onPress={() => validStep() && setStep((current) => current + 1)} disabled={saving} />
          ) : (
            <ActionButton label={editing ? 'حفظ التعديلات' : 'حفظ الملف'} icon="check-circle-outline" onPress={() => save(false)} disabled={saving} />
          )}
        </div>
      </Surface>
    </WorkspaceShell>
  );
}

function formFromPatient(patient: PatientRecord): PatientFormValues {
  const { id: _id, lastActivity: _lastActivity, active: _active, demo: _demo, ...values } = patient;
  return values;
}

function EmptyResults({ label = 'لا توجد ملفات مطابقة لمعايير البحث.' }: { label?: string }) {
  const { t, dark } = useTranslation();
  return (
    <Surface contentClassName="flex flex-col items-center gap-[10px] !p-[22px]">
      <Icon name="folder-search-outline" size={28} color="#7A8799" />
      <span className={`text-[12px] leading-[19px] text-center ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>{t(label)}</span>
    </Surface>
  );
}
