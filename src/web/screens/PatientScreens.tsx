import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DEFAULT_PATIENT_ID, DEMO_ASSESSMENT_ID, routePaths } from '../../navigation/routes';
import type { ConsentRecord, ConsentType, PatientFormValues, PatientRecord } from '../../types/clinical';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { patientSaveFailedFeedback } from '../state/uiFeedback';
import { periodStartDate } from '../state/dashboardMetrics';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { Icon } from '../components/Icon';
import { useAuthOptional } from '../state/AuthStore';
import { useDismissOnOutside, useTranslation, useWindowWidth } from '../components/LocaleHelpers';
import { NotificationsBell } from '../components/NotificationsBell';
import { computeAgeParts, finalizeDateInput, formatDateInput, validateDateField } from '../state/dateValidation';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { consentDateLabel, resolveConsentStatus } from '../state/consentState';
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
  knownCause: '',
  specialistNotes: '',
  consultReasonOptions: [],
  medicalConditions: [],
  symptomOnsetDate: '',
  medicalEvaluation: '',
  medicalExams: '',
  imagingModalities: [],
  imagingReport: '',
  clinicianName: '',
  audioConsent: false,
  clinicalDataConsent: false,
};

// ---- Section 2: Motif de consultation (owner-provided option wording) ----
// Single selection (radio) per the original document; 'AUTRE' pairs with the
// existing consultReason free-text column (no duplicate storage).
const CONSULT_REASON_AUTRE = 'AUTRE';
const CONSULTATION_REASON_OPTIONS = [
  { code: 'TROUBLE_PAROLE', label: 'اضطراب الكلام' },
  { code: 'PAROLE_ININTELLIGIBLE', label: 'كلام غير مفهوم' },
  { code: 'RETARDS_NOTOIRES', label: 'تأخرات ملحوظة' },
  { code: 'LENTEUR_PAROLE', label: 'بطء في الكلام' },
  { code: 'DIFFICULTES_ARTICULATION', label: 'صعوبات في النطق' },
] as const;

// ---- Section 3: Antécédents médicaux (owner-provided option wording) ----
// Multiple selection (checkbox); 'AUTRES' pairs with the existing
// medicalHistory free-text column.
const MEDICAL_CONDITION_AUTRES = 'AUTRES';
const MEDICAL_CONDITION_OPTIONS = [
  { code: 'AVC', label: 'AVC' },
  { code: 'TRAUMATISME_CRANIEN', label: 'Traumatisme crânien' },
  { code: 'MALADIE_NEURODEGENERATIVE', label: 'Maladie neurodégénérative' },
  { code: 'PARKINSON', label: 'Parkinson' },
  { code: 'ALZHEIMER', label: 'Alzheimer' },
  { code: 'SLA', label: 'SLA/ALS' },
  { code: 'TUMEUR', label: 'Tumeur' },
  { code: 'MALADIE_NEUROMUSCULAIRE', label: 'Maladie neuromusculaire' },
] as const;

// ---- Section 4: Imagerie médicale — the MODALITY (Scanner/IRM), distinct
// from the imaging RESULT/report (kept in its own free-text column).
const IMAGING_MODALITY_OPTIONS = [
  { code: 'SCANNER', label: 'Scanner' },
  { code: 'IRM', label: 'IRM' },
] as const;

function toggleCode(list: string[], code: string): string[] {
  return list.includes(code) ? list.filter((item) => item !== code) : [...list, code];
}

/** Section 2 rule: ≥1 option selected, and 'Autre' requires its free text. */
function reasonSelected(values: Pick<PatientFormValues, 'consultReasonOptions' | 'consultReason'>): boolean {
  if (values.consultReasonOptions.length === 0) return false;
  if (values.consultReasonOptions.includes(CONSULT_REASON_AUTRE) && !values.consultReason.trim()) return false;
  return true;
}

function reasonSummary(codes: string[]): string {
  return codes
    .map((code) => CONSULTATION_REASON_OPTIONS.find((option) => option.code === code)?.label ?? (code === CONSULT_REASON_AUTRE ? 'Autre' : code))
    .join(' · ');
}

function conditionSummary(codes: string[]): string {
  const labels = codes
    .filter((code) => code !== MEDICAL_CONDITION_AUTRES)
    .map((code) => MEDICAL_CONDITION_OPTIONS.find((option) => option.code === code)?.label ?? code);
  if (codes.includes(MEDICAL_CONDITION_AUTRES)) labels.push('Autres');
  return labels.join(' · ');
}

export function PatientDirectoryScreen() {
  const { patients, assessments } = useDemoClinicalStore();
  const width = useWindowWidth();
  const { t, dark, isRtl } = useTranslation();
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

  const headerSearchAndNotifications = (
    <div className="w-full sm:w-auto max-w-full flex flex-row items-center gap-[10px]">
      <div
        className={`flex-1 sm:flex-initial sm:w-[250px] min-w-0 h-[42px] flex flex-row items-center gap-[9px] px-3.5 rounded-full border ${
          dark ? 'bg-[#172235]/85 border-[#35445A]' : 'bg-white/85 border-[rgba(116,118,134,0.3)]'
        }`}
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('ابحث برمز المريض...')}
          aria-label={t('البحث عن مريض أو تقييم')}
          autoCapitalize="none"
          className={`flex-1 min-w-0 p-0 bg-transparent border-0 outline-none text-[13px] ${
            isRtl ? 'text-right' : 'text-left'
          } ${dark ? 'text-[#F1F5F9] placeholder:text-[#91A0B4]' : 'text-[#0F172A] placeholder:text-[#778297]'}`}
        />
        <Icon name="magnify" size={20} color={dark ? '#94A3B8' : '#566276'} />
        {query.length > 0 && (
          <button type="button" onClick={() => setQuery('')} aria-label={t('إلغاء')} className="cursor-pointer">
            <Icon name="close-circle" size={17} color="#8490A3" />
          </button>
        )}
      </div>

      <NotificationsBell />
    </div>
  );

  return (
    <WorkspaceShell
      title="المرضى"
      subtitle="إدارة الملفات السريرية التجريبية والبحث فيها"
      activeKey="patients"
      headerAccessory={headerSearchAndNotifications}
    >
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
          <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((patient) => (
              <PatientDirectoryCard
                key={patient.id}
                patient={patient}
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
            <span dir="ltr" className={`flex-[1.1] font-mono-code text-[11px] leading-[17px] text-left ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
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
            <span
              className={`flex-[0.8] font-medium text-[11px] text-start ${
                patient.active ? (dark ? 'text-[#2DD4BF]' : 'text-[#0F766E]') : dark ? 'text-[#94A3B8]' : 'text-[#475569]'
              }`}
            >
              {t(patient.active ? 'نشط' : 'غير نشط')}
            </span>
            <button type="button" onClick={() => onOpen(patient.id)} className="flex-[0.7] text-start cursor-pointer">
              <span className={`font-semibold text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>{t('عرض الملف')}</span>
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
}: {
  patient: PatientRecord;
  onOpen: () => void;
}) {
  const { assessments } = useDemoClinicalStore();
  const { t, dark } = useTranslation();
  const status = assessments.find((item) => item.patientId === patient.id)?.status;
  return (
    <Surface className="w-full min-w-0" contentClassName="w-full min-w-0 flex flex-col gap-[11px] !p-[15px]">
      <div className="w-full min-w-0 flex flex-row flex-wrap justify-between items-center gap-2">
        <span dir="ltr" className={`font-mono-code text-[11px] leading-[17px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
          {patient.code || patient.id}
        </span>
        <span
          className={`font-medium text-[11px] ${
            patient.active ? (dark ? 'text-[#2DD4BF]' : 'text-[#0F766E]') : dark ? 'text-[#94A3B8]' : 'text-[#475569]'
          }`}
        >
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
  const { patients, assessments, createAssessment, updatePatient, consentsByPatient, loadConsentsForPatient } = useDemoClinicalStore();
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
          <Icon name="account-multiple-outline" size={26} color={dark ? '#60A5FA' : '#0037B0'} />
          <span className={`text-[13px] leading-[20px] ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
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

      <ConsentManagementSection patientId={patient.id} demo={patient.demo} />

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
              <span dir="ltr" className={`font-mono-code text-[11px] leading-[17px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                {assessment.id}
              </span>
              <span dir="ltr" className={`font-mono-code text-[10px] ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
                {assessment.date}
              </span>
              <ClinicalStatusBadge status={assessment.status} />
              <span className={`font-semibold text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>{t('عرض التقييم')}</span>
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
              {t('التسجيل الصوتي الفعلي متاح في شاشة التسجيل داخل التقييم، بعد توثيق موافقة صوتية سارية من قسم الموافقات أعلاه.')}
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

/** UI labels for one consent type. */
const CONSENT_TYPES: { type: ConsentType; title: string; description: string }[] = [
  {
    type: 'DATA_PROCESSING',
    title: 'الموافقة على معالجة البيانات السريرية',
    description: 'تسمح بمعالجة بيانات المريض السريرية ضمن هذه العيادة لأغراض التقييم والمتابعة.',
  },
  {
    type: 'AUDIO_RECORDING',
    title: 'الموافقة على التسجيل الصوتي',
    description: 'تسمح بتسجيل عينات صوتية أثناء جلسات تقييم النطق فقط، وهي شرط إلزامي لتفعيل شاشة التسجيل.',
  },
];

/**
 * Patient-profile consent management (API + demo).
 *
 * API mode: real persisted records from GET/POST /patients/:id/consents —
 * status + dates come from the server, granting requires an explicit
 * clinician confirmation checkbox (the patient or authorized representative
 * actually gave consent), withdrawal is confirmed too, and the backend gate
 * for audio recording consumes exactly these records. The app captures NO
 * signature and keeps NO consent-document version — these records are an
 * internal documentation trail, not legal proof.
 *
 * Demo mode: in-memory records seeded from demo fixtures; the panel says so
 * explicitly.
 */
function ConsentManagementSection({ patientId, demo }: { patientId: string; demo: boolean }) {
  const { t, dark } = useTranslation();
  const { consentsByPatient, loadConsentsForPatient, grantPatientConsent, withdrawPatientConsent } = useDemoClinicalStore();
  const records = consentsByPatient[patientId] ?? [];

  const [loaded, setLoaded] = useState(false);
  const [grantType, setGrantType] = useState<ConsentType | null>(null);
  const [grantConfirmed, setGrantConfirmed] = useState(false);
  const [grantExpiry, setGrantExpiry] = useState('');
  const [withdrawId, setWithdrawId] = useState<string | null>(null);
  const [withdrawConfirmed, setWithdrawConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (loaded) return;
    setLoaded(true);
    void loadConsentsForPatient(patientId);
  }, [loaded, loadConsentsForPatient, patientId]);

  const resetFlows = () => {
    setGrantType(null);
    setGrantConfirmed(false);
    setGrantExpiry('');
    setWithdrawId(null);
    setWithdrawConfirmed(false);
  };

  const submitGrant = (type: ConsentType) => {
    if (busy || !grantConfirmed) return;
    setBusy(true);
    setError('');
    void (async () => {
      try {
        await grantPatientConsent(patientId, type, grantExpiry ? new Date(`${grantExpiry}T23:59:59.999Z`).toISOString() : null);
        setMessage(demo ? 'تم توثيق الموافقة محلياً (عرض تجريبي فقط).' : 'تم توثيق الموافقة على الخادم وربطها بسجل التدقيق.');
        resetFlows();
      } catch {
        setError('تعذر توثيق الموافقة على الخادم — تحقق من الاتصال وأعد المحاولة.');
      } finally {
        setBusy(false);
      }
    })();
  };

  const submitWithdraw = (consentId: string) => {
    if (busy || !withdrawConfirmed) return;
    setBusy(true);
    setError('');
    void (async () => {
      try {
        await withdrawPatientConsent(patientId, consentId);
        setMessage(demo ? 'تم سحب الموافقة محلياً (عرض تجريبي فقط).' : 'تم سحب الموافقة على الخادم وربطها بسجل التدقيق.');
        resetFlows();
      } catch {
        setError('تعذر سحب الموافقة على الخادم — تحقق من الاتصال وأعد المحاولة.');
      } finally {
        setBusy(false);
      }
    })();
  };

  const stateBadge = (state: 'active' | 'expired' | 'withdrawn' | 'none') => {
    const map: Record<string, { label: string; cls: string }> = {
      active: { label: 'سارية', cls: 'bg-emerald-600 text-white' },
      expired: { label: 'منتهية الصلاحية', cls: 'bg-amber-500 text-white' },
      withdrawn: { label: 'مسحوبة', cls: 'bg-red-600 text-white' },
      none: { label: 'غير موثقة', cls: dark ? 'bg-[#233047] text-[#9FB0C8]' : 'bg-[#E7EAF2] text-[#5A6B85]' },
    };
    return map[state];
  };

  return (
    <PageSection
      title="الموافقات"
      subtitle={
        demo
          ? 'وضع عرض تجريبي — سجلات موافقات في الذاكرة المحلية فقط، لا تُحفَظ ولا تُسجَّل في التدقيق.'
          : 'الحالة والمواعيد من سجل الموافقات على الخادم؛ منح أو سحب الموافقة يُسجَّل في سجل التدقيق. لا يلتقط النظام توقيع المريض ولا يقدم إثباتاً قانونياً.'
      }
    >
      {!demo ? (
        records.length === 0 && loaded ? (
          <InlineNotice tone="info" text="لا توجد موافقات موثقة لهذا الملف بعد. المنح يتم فقط بتأكيد صريح من المختص." />
        ) : null
      ) : null}
      {message ? <InlineNotice tone="success" text={message} /> : null}
      {error ? <InlineNotice tone="warning" text={error} /> : null}

      <div className="flex flex-col gap-3">
        {CONSENT_TYPES.map(({ type, title, description }) => {
          const { state, activeRecord, latestRecord } = resolveConsentStatus(records, type);
          const badge = stateBadge(state);
          return (
            <Surface key={type} contentClassName="!p-4 flex flex-col gap-2">
              <div className="flex flex-row items-center justify-between gap-2 flex-wrap">
                <span className={`font-semibold text-[13px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t(title)}
                </span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full ${badge.cls}`}>{t(badge.label)}</span>
              </div>
              <p className={`text-[11px] leading-[18px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>{t(description)}</p>
              <div className={`text-[10px] leading-[16px] text-start flex flex-row gap-3 flex-wrap ${dark ? 'text-[#AAB8CB]' : 'text-[#738098]'}`}>
                <span>
                  {t('تاريخ المنح')}: {latestRecord ? consentDateLabel(latestRecord.grantedAt) || '—' : '—'}
                </span>
                {latestRecord?.withdrawnAt ? (
                  <span>
                    {t('تاريخ السحب')}: {consentDateLabel(latestRecord.withdrawnAt) || '—'}
                  </span>
                ) : null}
                {latestRecord?.expiresAt ? (
                  <span>
                    {t('تنتهي في')}: {consentDateLabel(latestRecord.expiresAt) || '—'}
                  </span>
                ) : null}
                {latestRecord ? (
                  <span className={latestRecord.demo ? 'text-amber-500' : ''}>
                    {latestRecord.demo ? 'سجل تجريبي محلي' : 'سجل محفوظ على الخادم'}
                  </span>
                ) : null}
              </div>

              {/* Grant flow — explicit two-step confirmation, never silent */}
              {state !== 'active' && grantType !== type ? (
                <div>
                  <ActionButton label="منح الموافقة" icon="check-circle-outline" variant="secondary" onPress={() => { resetFlows(); setGrantType(type); }} disabled={busy} />
                </div>
              ) : null}
              {grantType === type ? (
                <div className={`flex flex-col gap-2 p-3 rounded-[10px] border ${dark ? 'border-[#35445A] bg-[#172235]/70' : 'border-white/90 bg-white/70'}`}>
                  <CheckField
                    label="أؤكد أن المريض أو ممثله الشرعي منح هذه الموافقة فعلياً. لن تُوثَّق الموافقة دون هذا التأكيد الصريح."
                    value={grantConfirmed}
                    onChange={setGrantConfirmed}
                  />
                  <label className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'}`}>
                    {t('تاريخ انتهاء اختياري (بعد هذا التاريخ تعتبر الموافقة منتهية ويُغلق مسار التسجيل تلقائياً)')}
                    <input
                      type="date"
                      value={grantExpiry}
                      onChange={(e) => setGrantExpiry(e.target.value)}
                      className={`mt-1 w-full px-2 py-1.5 rounded border text-[12px] ${dark ? 'bg-[#0F1A2A] border-[#35445A] text-[#E2E8F0]' : 'bg-white border-[rgba(196,197,215,0.6)] text-[#161C22]'}`}
                    />
                  </label>
                  <div className="flex flex-row gap-2 flex-wrap">
                    <ActionButton label="توثيق الموافقة" icon="shield-check-outline" onPress={() => submitGrant(type)} disabled={busy || !grantConfirmed} />
                    <ActionButton label="إلغاء" icon="close" variant="quiet" onPress={resetFlows} disabled={busy} />
                  </div>
                </div>
              ) : null}

              {/* Withdraw flow — confirmed, targets the active record */}
              {activeRecord && withdrawId !== activeRecord.id ? (
                <div>
                  <ActionButton label="سحب الموافقة" icon="close-circle" variant="danger" onPress={() => { resetFlows(); setWithdrawId(activeRecord.id); }} disabled={busy} />
                </div>
              ) : null}
              {activeRecord && withdrawId === activeRecord.id ? (
                <div className={`flex flex-col gap-2 p-3 rounded-[10px] border ${dark ? 'border-[#35445A] bg-[#172235]/70' : 'border-white/90 bg-white/70'}`}>
                  <CheckField
                    label="أؤكد سحب موافقة المريض. سيُغلق المسار المرتبط بها فوراً (منح جديد يتطلب توثيقاً صريحاً لاحقاً)."
                    value={withdrawConfirmed}
                    onChange={setWithdrawConfirmed}
                  />
                  <div className="flex flex-row gap-2 flex-wrap">
                    <ActionButton label="تأكيد السحب" icon="close-circle" variant="danger" onPress={() => submitWithdraw(activeRecord.id)} disabled={busy || !withdrawConfirmed} />
                    <ActionButton label="إلغاء" icon="close" variant="quiet" onPress={resetFlows} disabled={busy} />
                  </div>
                </div>
              ) : null}
            </Surface>
          );
        })}
      </div>
    </PageSection>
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
          code ? `${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'} font-mono-code text-[11px] text-left` : `font-medium text-end ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`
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
  const { patients, addPatient, updatePatient, grantPatientConsent } = useDemoClinicalStore();
  const IS_API_MODE = APP_MODE === 'api';
  const width = useWindowWidth();
  const { t, dark } = useTranslation();
  const desktop = width >= 1200;
  const navigate = useNavigate();
  const editing = Boolean(patientId);
  const oldPatient = patients.find((item) => item.id === patientId);

  const [step, setStep] = useState(0);
  const [values, setValues] = useState<PatientFormValues>(() => (oldPatient ? formFromPatient(oldPatient) : EMPTY_FORM));
  const [birthDateTouched, setBirthDateTouched] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  // Section 1: Date de l'évaluation — ASSESSMENT CONTEXT (the date of the
  // consultation being recorded), explicitly distinct from the birth date.
  // It is deliberately NOT persisted on the patient record (the backend
  // patient model has no such column by design; assessments carry their own
  // assessmentDate) — it lives only in this session and is shown in the
  // review step for the clinician's reference.
  const [assessmentDate, setAssessmentDate] = useState('');
  const [assessmentDateTouched, setAssessmentDateTouched] = useState(false);

  const patch = <K extends keyof PatientFormValues>(key: K, value: PatientFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const birthDateFormatError = validateDateField(values.birthDate, { allowFuture: false });
  const visibleBirthDateError = birthDateTouched ? birthDateFormatError : null;
  const assessmentDateFormatError = validateDateField(assessmentDate, {
    allowFuture: false,
    futureMessage: 'تاريخ التقييم لا يمكن أن يكون في المستقبل.',
  });
  const visibleAssessmentDateError = assessmentDateTouched ? assessmentDateFormatError : null;

  // Section 1: Âge — ALWAYS derived from the birth date (computed, never a
  // stored or editable field). Empty/invalid/future dates render no age; the
  // birth-date field shows its own format error instead of an invented age.
  const ageParts = computeAgeParts(values.birthDate);
  const ageLabel = !ageParts
    ? ''
    : ageParts.months > 0
      ? `${ageParts.years} ${t('سنة')} · ${ageParts.months} ${t('أشهر')}`
      : `${ageParts.years} ${t('سنة')}`;

  // Section 1: Orthophoniste — the authenticated practitioner (API mode).
  // The backend keeps the real source of truth (creator membership +
  // assignment rows); the form displays it read-only and never lets the user
  // type an arbitrary clinician name.
  const auth = useAuthOptional();
  const sessionClinician = auth?.session ? `${auth.session.firstName} ${auth.session.lastName}`.trim() : '';
  const clinicianDisplay = values.clinicianName || sessionClinician;

  const steps = ['المعلومات الشخصية', 'المعلومات الطبية', 'المعلومات العصبية', 'الموافقة والخصوصية', 'مراجعة المعلومات'];

  const save = (asDraft: boolean) => {
    if (saving) return; // duplicate-submission guard: never double-POST a patient
    if (values.birthDate.trim() && birthDateFormatError) {
      setBirthDateTouched(true);
      setStep(0);
      setFeedback(birthDateFormatError);
      return;
    }
    if (assessmentDate.trim() && assessmentDateFormatError) {
      setAssessmentDateTouched(true);
      setStep(0);
      setFeedback(assessmentDateFormatError);
      return;
    }
    if (step < 4 && !asDraft) {
      if (!validStep()) return;
      setStep(4);
      return;
    }
    if (
      !asDraft &&
      (!values.displayName.trim() ||
        !values.birthDate.trim() ||
        Boolean(birthDateFormatError) ||
        values.sex === 'unspecified' ||
        !reasonSelected(values) ||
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
          // API mode: the step-3 consent checkboxes become REAL, audited
          // consent records (explicit clinician confirmation captured in the
          // form). A failed grant never loses the patient — the clinician is
          // pointed at the profile consent section, which shows the true
          // persisted state.
          if (IS_API_MODE) {
            let consentFailure = false;
            if (values.clinicalDataConsent) {
              try {
                await grantPatientConsent(savedId, 'DATA_PROCESSING');
              } catch {
                consentFailure = true;
              }
            }
            if (values.audioConsent) {
              try {
                await grantPatientConsent(savedId, 'AUDIO_RECORDING');
              } catch {
                consentFailure = true;
              }
            }
            if (consentFailure) {
              setSaving(false);
              setFeedback('تم إنشاء الملف، لكن تعذر توثيق الموافقة على الخادم. افتح الملف ووثّق الموافقة من قسم الموافقات.');
              return;
            }
          }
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
    if (step === 0 && birthDateFormatError) {
      setBirthDateTouched(true);
      setFeedback(birthDateFormatError);
      return false;
    }
    if (step === 0 && assessmentDateFormatError) {
      setAssessmentDateTouched(true);
      setFeedback(assessmentDateFormatError);
      return false;
    }
    if (step === 1 && !reasonSelected(values)) {
      setFeedback(
        values.consultReasonOptions.includes(CONSULT_REASON_AUTRE) && !values.consultReason.trim()
          ? 'لقد اخترت «Autre» — حدّد سبب الاستشارة نصياً للمتابعة.'
          : 'اختر سبب الاستشارة من الخيارات للمتابعة (أو «Autre» مع تحديد النص).',
      );
      return false;
    }
    if (step === 1 && values.medicalConditions.includes(MEDICAL_CONDITION_AUTRES) && !values.medicalHistory.trim()) {
      setFeedback('لقد اخترت «Autres» في الأمراض — حدّد التاريخ الطبي نصياً للمتابعة.');
      return false;
    }
    if (step === 2 && values.symptomOnsetDate.trim()) {
      const onsetError = validateDateField(values.symptomOnsetDate, {
        allowFuture: false,
        futureMessage: 'تاريخ ظهور الأعراض لا يمكن أن يكون في المستقبل.',
      });
      if (onsetError) {
        setFeedback(onsetError);
        return false;
      }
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
        <InlineNotice tone="info" text="تُحفَظ بيانات المريض على الخادم. التسجيل الصوتي الفعلي متاح بعد توثيق موافقة صوتية سارية (من الخطوة التالية أو من قسم الموافقات في الملف)." />
      ) : (
        <DemoNotice>استخدم بيانات تجريبية فقط. كل شيء هنا محلي في الذاكرة — لا حفظ ولا تسجيل صوتي فعلي في وضع العرض.</DemoNotice>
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
                    ? dark
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#0037B0] text-white'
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
                    index === step ? (dark ? 'text-[#60A5FA]' : 'text-[#0037B0]') : dark ? 'text-[#C0CAD8]' : 'text-[#69768B]'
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
              label="تاريخ الميلاد"
              required
              value={values.birthDate}
              onChange={(v) => patch('birthDate', formatDateInput(v, values.birthDate))}
              onBlur={() => {
                patch('birthDate', finalizeDateInput(values.birthDate));
                setBirthDateTouched(true);
              }}
              placeholder="YYYY-MM-DD"
              helper="الصيغة المطلوبة: YYYY-MM-DD"
              error={visibleBirthDateError}
              maxLength={10}
              dir="ltr"
            />
            <FormTextField
              label="العمر (يُحسب تلقائياً من تاريخ الميلاد)"
              value={ageLabel}
              onChange={() => {}} // read-only: age is derived, never stored or typed
              editable={false}
              dir="ltr"
              placeholder="—"
              helper="يُحدَّث فور إدخال تاريخ ميلاد صحيح، ولا يُخزَّن كحقل مستقل."
            />
            <FormTextField
              label="تاريخ التقييم (ليس تاريخ الميلاد)"
              value={assessmentDate}
              onChange={(v) => setAssessmentDate(formatDateInput(v, assessmentDate))}
              onBlur={() => {
                setAssessmentDate(finalizeDateInput(assessmentDate));
                setAssessmentDateTouched(true);
              }}
              placeholder="YYYY-MM-DD"
              helper="الصيغة: YYYY-MM-DD — تاريخ جلسة التقييم الحالية (سياق التقييم)، ولا يُحفظ في ملف المريض."
              error={visibleAssessmentDateError}
              maxLength={10}
              dir="ltr"
            />
            <ChoiceField
              label="الجنس"
              required
              value={sexLabel(values.sex)}
              options={['أنثى', 'ذكر']}
              onChange={(v) => patch('sex', v === 'أنثى' ? 'female' : 'male')}
            />
            {IS_API_MODE && (
              <FormTextField
                label="الأخصائي المعالج (Orthophoniste)"
                value={clinicianDisplay || '—'}
                onChange={() => {}} // read-only: bound to the authenticated session
                editable={false}
                helper="يُربط الملف تلقائياً بالحساب المصادق عليه عند الحفظ؛ لا يمكن إدخال اسم يدوياً."
              />
            )}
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
          <div className="w-full min-w-0 flex flex-col gap-2">
            <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                className={`flex flex-col gap-2 p-[13px] rounded-[12px] border md:col-span-2 ${
                  dark ? 'bg-[#202D42]/60 border-[#35445A]' : 'bg-[rgba(238,244,253,0.6)] border-white/90'
                }`}
              >
                <span className={`font-semibold text-[13px] leading-[20px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('سبب الاستشارة')} *
                </span>
                <span className={`text-[10px] leading-[16px] text-start ${dark ? 'text-[#AAB8CB]' : 'text-[#738098]'}`}>
                  {t('اختر خياراً واحداً (وفق الاستمارة الأصلية). إن اخترت «Autre» يجب تحديد النص.')}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                  {[...CONSULTATION_REASON_OPTIONS, { code: CONSULT_REASON_AUTRE, label: 'Autre' }].map((option) => (
                    <IntakeOptionRow
                      key={option.code}
                      mode="single"
                      label={option.label}
                      selected={values.consultReasonOptions.includes(option.code)}
                      onToggle={() => patch('consultReasonOptions', [option.code])}
                    />
                  ))}
                </div>
                {(values.consultReasonOptions.includes(CONSULT_REASON_AUTRE) || values.consultReason.trim() !== '') && (
                  <FormTextField
                    label="Autre — حدّد سبب الاستشارة"
                    required={values.consultReasonOptions.includes(CONSULT_REASON_AUTRE)}
                    value={values.consultReason}
                    onChange={(v) => patch('consultReason', v)}
                    multiline
                    placeholder="اكتب سبب الاستشارة كما ورد من المريض (تُحفظ في حقل سبب الاستشارة النصي)."
                    helper="بيانات قديمة أو نص سابق يبقى محفوظاً كما هو — لا يُحذف أبداً."
                  />
                )}
              </div>
              <div
                className={`flex flex-col gap-2 p-[13px] rounded-[12px] border md:col-span-2 ${
                  dark ? 'bg-[#202D42]/60 border-[#35445A]' : 'bg-[rgba(238,244,253,0.6)] border-white/90'
                }`}
              >
                <span className={`font-semibold text-[13px] leading-[20px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('Antécédents médicaux — الأمراض المرتبطة')}
                </span>
                <span className={`text-[10px] leading-[16px] text-start ${dark ? 'text-[#AAB8CB]' : 'text-[#738098]'}`}>
                  {t('يمكن تحديد أكثر من مرض (وفق الاستمارة الأصلية). «Autres» تتطلب توضيحاً نصياً.')}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
                  {MEDICAL_CONDITION_OPTIONS.map((option) => (
                    <IntakeOptionRow
                      key={option.code}
                      mode="multi"
                      label={option.label}
                      selected={values.medicalConditions.includes(option.code)}
                      onToggle={() => patch('medicalConditions', toggleCode(values.medicalConditions, option.code))}
                    />
                  ))}
                  <IntakeOptionRow
                    mode="multi"
                    label="Autres"
                    selected={values.medicalConditions.includes(MEDICAL_CONDITION_AUTRES)}
                    onToggle={() => patch('medicalConditions', toggleCode(values.medicalConditions, MEDICAL_CONDITION_AUTRES))}
                  />
                </div>
                {(values.medicalConditions.includes(MEDICAL_CONDITION_AUTRES) || values.medicalHistory.trim() !== '') && (
                  <FormTextField
                    label="Autres — حدّد التاريخ الطبي"
                    required={values.medicalConditions.includes(MEDICAL_CONDITION_AUTRES)}
                    value={values.medicalHistory}
                    onChange={(v) => patch('medicalHistory', v)}
                    multiline
                    placeholder="الحالات الصحية المزمنة أو المتابعات الطبية الحالية إن وجدت."
                    helper="بيانات قديمة أو نص سابق يبقى محفوظاً كما هو — لا يُحذف أبداً."
                  />
                )}
              </div>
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
          </div>
        )}

        {step === 2 && (
          <div className="w-full min-w-0 flex flex-col gap-2">
            <div className="w-full min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormTextField
                label="تاريخ ظهور الأعراض (اختياري)"
                value={values.symptomOnsetDate}
                onChange={(v) => patch('symptomOnsetDate', formatDateInput(v, values.symptomOnsetDate))}
                onBlur={() => patch('symptomOnsetDate', finalizeDateInput(values.symptomOnsetDate))}
                placeholder="YYYY-MM-DD"
                helper="الصيغة المطلوبة: YYYY-MM-DD — يُدخل فقط ما وثّقه المريض أو الملف الطبي؛ لا يُستنتج أبداً."
                maxLength={10}
                dir="ltr"
              />
              <FormTextField
                label="الإحالة الطبية (Évaluation médicale)"
                value={values.medicalEvaluation}
                onChange={(v) => patch('medicalEvaluation', v)}
                placeholder="الطبيب المُحيل والتقييم الطبي الموثق إن وجد."
              />
              <FormTextField
                label="الفحوصات الطبية (Examens médicaux)"
                value={values.medicalExams}
                onChange={(v) => patch('medicalExams', v)}
                multiline
                placeholder="الفحوصات المنجزة ونتائجها الموثقة كما وردت من الطبيب."
              />
              <FormTextField
                label="سبب الإحالة"
                value={values.referralReason}
                onChange={(v) => patch('referralReason', v)}
                placeholder="مثال: إحالة موثقة من الطبيب المحيل."
              />
              <div
                className={`flex flex-col gap-2 p-[13px] rounded-[12px] border md:col-span-2 ${
                  dark ? 'bg-[#202D42]/60 border-[#35445A]' : 'bg-[rgba(238,244,253,0.6)] border-white/90'
                }`}
              >
                <span className={`font-semibold text-[13px] leading-[20px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('Imagerie médicale — التصوير الطبي')}
                </span>
                <span className={`text-[10px] leading-[16px] text-start ${dark ? 'text-[#AAB8CB]' : 'text-[#738098]'}`}>
                  {t('حدد نوع التصوير المُنجز (اختيار متعدد). تحديد النوع لا يعني وجود نتيجة — النتيجة تُدخل نصياً فقط عند توفر تقرير موثق.')}
                </span>
                <div className="flex flex-row flex-wrap gap-x-6 gap-y-2">
                  {IMAGING_MODALITY_OPTIONS.map((option) => (
                    <div key={option.code} className="w-[150px]">
                      <IntakeOptionRow
                        mode="multi"
                        label={option.label}
                        selected={values.imagingModalities.includes(option.code)}
                        onToggle={() => patch('imagingModalities', toggleCode(values.imagingModalities, option.code))}
                      />
                    </div>
                  ))}
                </div>
                {values.imagingModalities.length > 0 && (
                  <FormTextField
                    label="نتائج التصوير (كما وردت في التقرير الطبي)"
                    value={values.imagingReport}
                    onChange={(v) => patch('imagingReport', v)}
                    multiline
                    placeholder="انسخ مضمون التقرير الطبي فقط (Scanner/IRM) — لا يُستنتج أي تشخيص أو موقع إصابة من التقييم الصوتي."
                    helper="يُحفظ منفصلاً عن نوع التصوير؛ يبقى فارغاً إن لم يكن تقرير موثق متوفراً."
                  />
                )}
              </div>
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
                label="السبب/الأسباب الموثقة (Étiologie/Cause)"
                value={values.knownCause}
                onChange={(v) => patch('knownCause', v)}
                placeholder="السبب كما وثّقه الطبيب المحيل فقط (إن وجد)"
                helper="لا تُستنتج الأسباب من التقييم الصوتي."
              />
              <FormTextField
                label="ملاحظات المختص / Autres informations"
                value={values.specialistNotes}
                onChange={(v) => patch('specialistNotes', v)}
                multiline
                placeholder="ملاحظات مهنية توثيقية أو أي معلومات أخرى وردت في الاستمارة الأصلية."
              />
            </div>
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
                label={
                  IS_API_MODE
                    ? 'أؤكد أن المريض وافق على تسجيل عينات صوتية أثناء جلسات تقييم النطق فقط. عند الحفظ ستُوثَّق هذه الموافقة فعلياً على الخادم (AUDIO_RECORDING).'
                    : 'الموافقة على التسجيل الصوتي تسمح بتسجيل عينات صوتية أثناء جلسات تقييم النطق فقط. (عرض تجريبي — تُحفَظ محلياً فقط.)'
                }
                value={values.audioConsent}
                onChange={(v) => patch('audioConsent', v)}
                helper={
                  IS_API_MODE
                    ? 'تُسجَّل الموافقة عبر نقطة الموافقات المُدفونة بعد إنشاء الملف؛ يمكن سحبها لاحقاً من الملف. التسجيل يبقى معطلاً حتى توجد موافقة سارية.'
                    : 'بيانات عرض تجريبية فقط — لا تُرسل إلى أي خادم.'
                }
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
                    ? 'أؤكد موافقة المريض على معالجة بياناته السريرية ضمن هذه العيادة. عند الحفظ ستُوثَّق هذه الموافقة فعلياً على الخادم (DATA_PROCESSING).'
                    : 'أؤكد أنني سأستخدم بيانات تجريبية فقط في هذا النموذج المحلي.'
                }
                value={values.clinicalDataConsent}
                onChange={(v) => patch('clinicalDataConsent', v)}
                helper={
                  IS_API_MODE
                    ? 'تُسجَّل الموافقة عبر نقطة الموافقات المُدفونة بعد إنشاء الملف؛ يمكن سحبها لاحقاً من الملف. لا يُنشَأ الملف دون هذا التأكيد.'
                    : 'لا يوفر النموذج المحلي تخزيناً آمناً أو تشفيراً، ولا ينبغي إدخال بيانات مرضى حقيقية.'
                }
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
                    <span className={`font-semibold text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>{t('تعديل')}</span>
                  </button>
                </div>
                <p className={`text-[11px] leading-[18px] text-start m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
                  {index === 0
                    ? `${values.displayName || '—'} · ${values.birthDate || '—'} · ${t(sexLabel(values.sex))}${ageLabel ? ` · ${t('العمر')}: ${ageLabel}` : ''}${assessmentDate ? ` · ${t('تاريخ التقييم')}: ${assessmentDate}` : ''}${IS_API_MODE && clinicianDisplay ? ` · ${t('الأخصائي المعالج (Orthophoniste)')}: ${clinicianDisplay}` : ''}`
                    : index === 1
                      ? `${reasonSummary(values.consultReasonOptions) || t('لا توجد معلومات')}${values.consultReason.trim() ? ` · ${t('Autre')}: ${values.consultReason}` : ''} · ${conditionSummary(values.medicalConditions) || t('لا يوجد تاريخ طبي')}`
                      : index === 2
                        ? [
                            values.symptomOnsetDate ? `${t('تاريخ ظهور الأعراض')}: ${values.symptomOnsetDate}` : '',
                            values.medicalEvaluation ? `${t('الإحالة الطبية (Évaluation médicale)')}: ${values.medicalEvaluation}` : '',
                            values.medicalExams ? `${t('الفحوصات الطبية (Examens médicaux)')}: ${values.medicalExams}` : '',
                            values.imagingModalities.length > 0 ? `${t('Imagerie médicale — التصوير الطبي')}: ${values.imagingModalities.map((code) => (code === 'SCANNER' ? 'Scanner' : 'IRM')).join(' · ')}` : '',
                            values.imagingReport ? `${t('نتائج التصوير (كما وردت في التقرير الطبي)')}: ${values.imagingReport}` : '',
                            values.neurologicalHistory || values.knownDiagnosis || values.knownCause || t('لا توجد معلومات موثقة'),
                          ]
                            .filter(Boolean)
                            .join(' · ')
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

/**
 * One selectable option row for the structured intake questions. `mode`
 * mirrors the original document's control symbols: 'single' renders a RADIO
 * (○, one answer at a time), 'multi' renders a CHECKBOX (□, several answers).
 * The exact symbol-per-question could not be verified against the original
 * PDF (not provided); the assignment is documented in the owner report.
 */
function IntakeOptionRow({
  label,
  selected,
  mode,
  onToggle,
}: {
  label: string;
  selected: boolean;
  mode: 'single' | 'multi';
  onToggle: () => void;
}) {
  const { t, dark } = useTranslation();
  const accent = dark ? '#60A5FA' : '#0037B0';
  return (
    <button
      type="button"
      role={mode === 'single' ? 'radio' : 'checkbox'}
      aria-checked={selected}
      onClick={onToggle}
      className="w-full min-w-0 flex flex-row items-start gap-[10px] cursor-pointer text-start"
    >
      {mode === 'single' ? (
        <span
          className={`w-5 h-5 rounded-full border-[1.5px] flex items-center justify-center shrink-0 mt-[1px] transition-colors ${
            selected ? '' : 'border-[#8E9AAF] bg-transparent'
          }`}
          style={selected ? { borderColor: accent } : undefined}
        >
          {selected && <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: accent }} />}
        </span>
      ) : (
        <span
          className={`w-5 h-5 rounded-[5px] border-[1.5px] flex items-center justify-center shrink-0 mt-[1px] transition-colors ${
            selected ? '' : 'border-[#8E9AAF] bg-transparent'
          }`}
          style={selected ? { backgroundColor: accent, borderColor: accent } : undefined}
        >
          {selected && <Icon name="check" size={14} color="#FFFFFF" />}
        </span>
      )}
      <span className={`flex-1 min-w-0 text-[12px] leading-[20px] ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>{t(label)}</span>
    </button>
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
