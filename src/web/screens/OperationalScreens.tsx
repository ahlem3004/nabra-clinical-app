import { useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_PATIENT_ID, DEMO_ASSESSMENT_ID, routePaths } from '../../navigation/routes';
import type { TherapySession } from '../../types/clinical';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { Icon } from '../components/Icon';
import { InstallAppButton } from '../components/InstallAppButton';
import { useTranslation, useWindowWidth } from '../components/LocaleHelpers';
import { DemoNotice, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { APP_MODE } from '../state/appMode';
import { finalizeDateInput, formatDateInput, validateDateField } from '../state/dateValidation';
import { therapySessionSaveFeedback } from '../state/uiFeedback';
import { useAuthOptional } from '../state/AuthStore';

// ---------------------------------------------------------------------------
// Real microphone permission state (Settings): the browser's Permissions API
// reports the CURRENT permission without requesting it. The microphone is
// requested ONLY inside the recording screen when the clinician starts
// recording — never from Settings.
// ---------------------------------------------------------------------------
export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export function micPermissionLabelKey(state: MicPermissionState): string {
  switch (state) {
    case 'granted':
      return 'الإذن ممنوح — الميكروفون جاهز لشاشة التسجيل';
    case 'denied':
      return 'الإذن مرفوض — فعّله من إعدادات المتصفح عند الحاجة';
    case 'prompt':
      return 'سيُطلب الإذن عند بدء التسجيل فقط';
    default:
      return 'المتصفح لا يوفر فحص الإذن — سيُطلب عند بدء التسجيل فقط';
  }
}

async function queryMicPermission(): Promise<MicPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'unsupported';
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return status.state === 'granted' || status.state === 'denied' || status.state === 'prompt'
      ? status.state
      : 'unsupported';
  } catch {
    // Some browsers throw for 'microphone' — treat as unsupported honestly.
    return 'unsupported';
  }
}

function MicPermissionRow({ desktop }: { desktop: boolean }) {
  const { t, dark } = useTranslation();
  const [state, setState] = useState<MicPermissionState | null>(null);
  const [checking, setChecking] = useState(false);
  const check = () => {
    setChecking(true);
    void queryMicPermission().then((result) => {
      setState(result);
      setChecking(false);
    });
  };
  return (
    <div className={desktop ? 'basis-[48%] grow min-w-[230px] flex flex-col gap-[5px]' : 'w-full flex flex-col gap-[5px]'}>
      <span className={`font-medium text-[12px] leading-[19px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t('المايكروفون والتسجيل الصوتي')}
      </span>
      <span className={`text-[11px] leading-[17px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
        {t('يُستخدم الميكروفون فقط داخل شاشة التسجيل، وبعد توثيق موافقة المريض. التسجيل يبدأ فقط بعد موافقتك الصريحة على طلب الإذن.')}
      </span>
      {state && (
        <span
          className={`self-start px-[9px] py-[3px] rounded-full border text-[10px] font-semibold ${
            state === 'granted' ? 'text-[#0F766E]' : state === 'denied' ? 'text-[#B45309]' : dark ? 'text-[#CBD5E1]' : 'text-[#64748B]'
          }`}
          style={{ borderColor: `${state === 'granted' ? '#0F766E' : state === 'denied' ? '#B45309' : '#64748B'}55` }}
        >
          {t(micPermissionLabelKey(state))}
        </span>
      )}
      <button
        type="button"
        onClick={check}
        disabled={checking}
        className={`self-start text-[11px] font-semibold cursor-pointer disabled:opacity-60 ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}
      >
        {checking ? t('جارٍ الفحص...') : t('فحص حالة إذن الميكروفون الآن')}
      </button>
    </div>
  );
}

/** Honest static row for capabilities that do not exist yet — clearly NOT a
 *  toggle (no checkbox, no click target). */
function UnavailableCapabilityRow({ label, description, desktop }: { label: string; description: string; desktop: boolean }) {
  const { t, dark } = useTranslation();
  return (
    <div className={desktop ? 'basis-[48%] grow min-w-[230px] min-h-[58px] p-3 rounded-[10px] flex flex-col gap-[3px]' : 'w-full flex flex-col gap-[3px] py-[7px]'}>
      <span className={`font-medium text-[12px] leading-[19px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t(label)}
      </span>
      <span className={`text-[11px] leading-[17px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>{t(description)}</span>
    </div>
  );
}

export function TherapyTrackingScreen() {
  const width = useWindowWidth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedPatientId = searchParams.get('patientId')?.trim() || '';
  const { t, dark } = useTranslation();
  const { patients, therapySessions, addTherapySession, loadTherapySessionsForPatient } = useDemoClinicalStore();
  // Frontend-audit fix: the session save used to fire-and-forget the store
  // call and claim success even when the backend POST failed (API mode).
  // Now: in-flight guard, awaited store call, honest mode-specific feedback
  // (pure decision in therapySessionSaveFeedback — unit-tested).
  const IS_API_MODE = APP_MODE === 'api';
  const [savingSession, setSavingSession] = useState(false);

  // Experimental-data elimination: API mode starts with NO patient selected —
  // the demo PAT-001 default never prefills a real-clinic form.
  const [patientId, setPatientId] = useState(
    requestedPatientId || (IS_API_MODE ? '' : DEFAULT_PATIENT_ID),
  );
  useEffect(() => {
    if (!requestedPatientId) return;
    setPatientId(requestedPatientId);
    if (IS_API_MODE && requestedPatientId !== DEFAULT_PATIENT_ID) {
      Promise.resolve(loadTherapySessionsForPatient(requestedPatientId)).catch(() => {
        setMessage('تعذّر تحميل جلسات المريض من الخادم. تحقق من الاتصال وأعد المحاولة.');
      });
    }
  }, [IS_API_MODE, loadTherapySessionsForPatient, requestedPatientId]);
  // Therapy history integration (static-data elimination): the backend has
  // GET/POST per patient only — sessions for a patient are loaded when that
  // patient is chosen. The list stays honestly empty until then.
  const onSelectPatient = (id: string) => {
    setPatientId(id);
    if (IS_API_MODE && id && id !== DEFAULT_PATIENT_ID) {
      Promise.resolve(loadTherapySessionsForPatient(id)).catch(() => {
        setMessage('تعذّر تحميل جلسات المريض من الخادم. تحقق من الاتصال وأعد المحاولة.');
      });
    }
  };
  const [date, setDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [durationMinutes, setDuration] = useState('');
  const [goals, setGoals] = useState('');
  const [exercise, setExercise] = useState('');
  const [repetitions, setRepetitions] = useState('');
  const [notes, setNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [dateTouched, setDateTouched] = useState(false);
  const [followUpTouched, setFollowUpTouched] = useState(false);
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [message, setMessage] = useState('');

  const dateFormatError = validateDateField(date);
  const followUpFormatError = validateDateField(followUpDate);

  const desktop = width >= 1200;

  const monthlyTrend = useMemo(() => {
    const counts = new Map<string, number>();
    therapySessions.forEach((session) => {
      const key = session.date.slice(0, 7);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6);
  }, [therapySessions]);

  const maxMonthlyCount = Math.max(1, ...monthlyTrend.map(([, count]) => count));

  const save = () => {
    if (savingSession) return; // duplicate-submission guard: one POST per click
    if (!patientId || !date.trim() || !goals.trim()) {
      setMessage('اختر مريضاً وأدخل التاريخ وهدف الجلسة قبل الحفظ.');
      return;
    }
    if (dateFormatError) {
      setDateTouched(true);
      setMessage(dateFormatError);
      return;
    }
    if (followUpDate.trim() && followUpFormatError) {
      setFollowUpTouched(true);
      setMessage(followUpFormatError);
      return;
    }
    const session: Omit<TherapySession, 'id' | 'demo'> = {
      patientId,
      date,
      durationMinutes,
      goals,
      exercise,
      repetitions,
      notes,
      followUpDate,
      recordingConsent,
    };
    setSavingSession(true);
    void (async () => {
      try {
        await addTherapySession(session);
        setMessage(
          therapySessionSaveFeedback(IS_API_MODE ? 'api' : 'demo', 'saved'),
        );
        setDuration('');
        setGoals('');
        setExercise('');
        setRepetitions('');
        setNotes('');
        setFollowUpDate('');
        setRecordingConsent(false);
      } catch {
        setMessage(therapySessionSaveFeedback(IS_API_MODE ? 'api' : 'demo', 'failed'));
      } finally {
        setSavingSession(false);
      }
    })();
  };

  return (
    <WorkspaceShell title="متابعة العلاج" subtitle="سجل منفصل للجلسات والأهداف العلاجية" activeKey="therapy">
      {IS_API_MODE ? (
        <InlineNotice tone="info" text="سجلات العلاج ليست تشخيصاً أو نتيجة تقييم. الجلسات تُحفَظ على الخادم ضمن عيادتك المصادَقة عليها." />
      ) : (
        <DemoNotice>سجلات العلاج ليست تشخيصاً أو نتيجة تقييم. تحفظ هذه الواجهة بيانات تجريبية في الذاكرة فقط.</DemoNotice>
      )}

      <div className="w-full min-w-0 flex flex-col lg:flex-row lg:items-start gap-6">
        <div className="min-w-0 flex flex-col gap-6 w-full lg:w-auto lg:flex-[1.08]">
          <TherapySection title="تسجيل جلسة علاجية" description="أدخل ما تم تنفيذه وملاحظات المختص.">
            <Surface contentClassName="flex flex-col gap-[17px] !p-[18px]">
              <ChoiceField
                label="المريض"
                value={patients.find((patient) => patient.id === patientId)?.displayName ?? ''}
                options={patients.map((patient) => patient.displayName)}
                onChange={(name) => onSelectPatient(patients.find((patient) => patient.displayName === name)?.id ?? DEFAULT_PATIENT_ID)}
              />
              <div className="w-full min-w-0 flex flex-col sm:flex-row gap-[15px]">
                <FormTextField
                  className="w-full sm:w-auto sm:flex-1 min-w-0"
                  label="التاريخ"
                  required
                  value={date}
                  onChange={(v) => setDate(formatDateInput(v, date))}
                  onBlur={() => {
                    setDate(finalizeDateInput(date));
                    setDateTouched(true);
                  }}
                  placeholder="YYYY-MM-DD"
                  error={dateTouched ? dateFormatError : null}
                  maxLength={10}
                  dir="ltr"
                />
                <FormTextField
                  className="w-full sm:w-auto sm:flex-1 min-w-0"
                  label="مدة الجلسة (دقيقة)"
                  value={durationMinutes}
                  onChange={setDuration}
                  inputType="number"
                  placeholder="مثال: 45"
                />
              </div>
              <FormTextField
                label="الهدف أو المجال العلاجي"
                value={goals}
                onChange={setGoals}
                multiline
                placeholder="سجّل الهدف العلاجي المتفق عليه مع المريض..."
              />
              <FormTextField
                label="التمرين أو النشاط"
                value={exercise}
                onChange={setExercise}
                multiline
                placeholder="وصف التمرين المنفذ خلال الجلسة..."
              />
              <div className="w-full min-w-0 flex flex-col sm:flex-row gap-[15px]">
                <FormTextField
                  className="w-full sm:w-auto sm:flex-1 min-w-0"
                  label="عدد التكرارات أو المحاولات (اختياري)"
                  value={repetitions}
                  onChange={setRepetitions}
                  placeholder="—"
                />
                <FormTextField
                  className="w-full sm:w-auto sm:flex-1 min-w-0"
                  label="موعد المتابعة (اختياري)"
                  value={followUpDate}
                  onChange={(v) => setFollowUpDate(formatDateInput(v, followUpDate))}
                  onBlur={() => {
                    setFollowUpDate(finalizeDateInput(followUpDate));
                    setFollowUpTouched(true);
                  }}
                  placeholder="YYYY-MM-DD"
                  error={followUpTouched ? followUpFormatError : null}
                  maxLength={10}
                  dir="ltr"
                />
              </div>
              <FormTextField
                label="ملاحظات الجلسة"
                value={notes}
                onChange={setNotes}
                multiline
                placeholder="ملاحظات وصفية دون استنتاجات تشخيصية..."
              />
              <CheckField
                label="تم توثيق الموافقة قبل تسجيل صوت في نشاط علاجي"
                value={recordingConsent}
                onChange={setRecordingConsent}
                helper="هذه النسخة لا تسجل الصوت؛ الموافقة هنا حقل توثيقي فقط."
              />
              <div
                className={`w-full min-w-0 flex flex-col gap-[13px] pt-4 mt-[2px] border-t ${
                  dark ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.45)]'
                }`}
              >
                <ActionButton
                  label={IS_API_MODE ? 'حفظ الجلسة (على الخادم)' : 'حفظ الجلسة محلياً'}
                  icon="content-save-outline"
                  onPress={save}
                  disabled={savingSession}
                />
                {message ? (
                  <InlineNotice
                    tone={
                      message.startsWith('اختر') || message.startsWith('يرجى') || message.startsWith('تاريخ')
                        ? 'warning'
                        : 'success'
                    }
                    text={message}
                  />
                ) : null}
              </div>
            </Surface>
          </TherapySection>
        </div>

        <div className="min-w-0 flex flex-col gap-6 w-full lg:w-auto lg:flex-[0.92]">
          <TherapySection title="تواتر الجلسات المسجلة" description="عدد الجلسات التي أُدخلت محلياً حسب الشهر؛ لا يقيس التحسن العلاجي.">
            <Surface contentClassName="flex flex-col gap-[14px] !p-4">
              {monthlyTrend.length === 0 ? (
                <span className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
                  {t('سيظهر ملخص التواتر بعد إضافة جلسة. لا توجد بيانات أداء علاجية مستنتجة.')}
                </span>
              ) : (
                monthlyTrend.map(([month, count]) => (
                  <div key={month} className="min-h-[32px] flex flex-row items-center gap-[10px]">
                    <span dir="ltr" className={`w-[70px] font-mono-code text-[10px] text-left ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                      {month}
                    </span>
                    <div className={`flex-1 min-w-0 h-3 rounded-[6px] overflow-hidden ${dark ? 'bg-[#253247]' : 'bg-[#E8EEF7]'}`}>
                      <div
                        className={`h-full rounded-[6px] ${dark ? 'bg-[#3B82F6]' : 'bg-[#0037B0]'}`}
                        style={{ width: `${Math.max(10, (count / maxMonthlyCount) * 100)}%` }}
                      />
                    </div>
                    <span className={`w-[54px] font-medium text-[10px] text-left ${dark ? 'text-[#CBD5E1]' : 'text-[#657187]'}`}>
                      {count} {t('جلسة')}
                    </span>
                  </div>
                ))
              )}
              <InlineNotice text="هذا عرض لعدد السجلات فقط، وليس مقياساً للفعالية أو نتيجة سريرية." />
            </Surface>
          </TherapySection>

          <TherapySection
            title="سجل الجلسات وتطور التوثيق"
            description={
              IS_API_MODE
                ? `${therapySessions.length} جلسة محمّلة من الخادم للمرضى المحددين`
                : `${therapySessions.length} جلسة أضيفت لهذه الجلسة`
            }
          >
            {therapySessions.length === 0 ? (
              <Surface contentClassName="min-h-[170px] flex flex-col items-center justify-center gap-[10px] !p-[18px]">
                <Icon name="calendar-blank-outline" size={24} color={dark ? '#60A5FA' : '#0037B0'} />
                <span className={`font-semibold text-[14px] leading-[21px] text-center ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('لا توجد جلسات أضيفت بعد.')}
                </span>
                <span className={`text-[11px] leading-[18px] text-center ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
                  {t(IS_API_MODE ? 'اختر مريضاً أعلاه لتحميل جلساته المسجلة على الخادم.' : 'تظهر الجلسات التي تسجلها هنا فقط إلى أن تغلق التطبيق.')}
                </span>
              </Surface>
            ) : (
              therapySessions.map((session) => (
                <TherapySessionCard
                  key={session.id}
                  session={session}
                  patientName={patients.find((patient) => patient.id === session.patientId)?.displayName ?? 'مريض غير معروف'}
                />
              ))
            )}
          </TherapySection>

          <div className="w-full pt-[2px]">
            {!IS_API_MODE && (
              <ActionButton
                label="فتح التقييم المرتبط"
                icon="clipboard-text-outline"
                variant="secondary"
                onPress={() => navigate(routePaths.assessment(DEMO_ASSESSMENT_ID))}
              />
            )}
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}

function TherapySection({ title, description, children }: PropsWithChildren<{ title: string; description: string }>) {
  const { t, dark } = useTranslation();
  return (
    <div className="w-full min-w-0 flex flex-col gap-[14px]">
      <div className="w-full min-w-0 flex flex-col gap-2 px-[2px]">
        <h2 className={`font-semibold text-[20px] leading-[29px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t(title)}
        </h2>
        <p className={`text-[12px] leading-[20px] text-start m-0 ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
          {t(description)}
        </p>
      </div>
      {children}
    </div>
  );
}

function TherapySessionCard({ session, patientName }: { session: TherapySession; patientName: string }) {
  const { t, dark } = useTranslation();
  return (
    <Surface className="mb-3" contentClassName="flex flex-col gap-[9px] !p-4">
      <div className="w-full flex flex-row flex-wrap items-center justify-between gap-2">
        <span dir="ltr" className={`font-mono-code text-[11px] leading-[18px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
          {session.date}
        </span>
        <span dir="ltr" className={`font-mono-code text-[10px] leading-[17px] ${dark ? 'text-[#C0CAD8]' : 'text-[#6B7689]'}`}>
          {session.id} · {t('تجريبي')}
        </span>
      </div>
      <span className={`w-full font-semibold text-[13px] leading-[21px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {patientName}
      </span>
      <span className={`w-full text-[12px] leading-[20px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>{session.goals}</span>
      {session.exercise ? (
        <span className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
          {t('النشاط')}: {session.exercise}
        </span>
      ) : null}
      {session.durationMinutes ? (
        <span className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
          {t('المدة')}: {session.durationMinutes} {t('دقيقة')}
        </span>
      ) : null}
      {session.repetitions ? (
        <span className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
          {t('المحاولات / التكرارات المسجلة')}: {session.repetitions}
        </span>
      ) : null}
      {session.followUpDate ? (
        <span className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
          {t('المتابعة المخططة')}: {session.followUpDate}
        </span>
      ) : null}
      {session.notes ? (
        <span className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
          {t('ملاحظات المختص')}: {session.notes}
        </span>
      ) : null}
      <span className={`text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#69768A]'}`}>
        {t('موافقة تسجيل موثقة')}: {t(session.recordingConsent ? 'نعم كحقل محلي فقط' : 'غير مسجلة')} · {t('لا يوجد تسجيل صوتي.')}
      </span>
    </Surface>
  );
}

export function SettingsScreen() {
  const width = useWindowWidth();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { preferences, setPreference } = useDemoClinicalStore();
  const auth = useAuthOptional();
  const session = auth?.session ?? null;
  const [message, setMessage] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const desktop = width >= 1200;
  const displayName = session
    ? [session.firstName, session.lastName].filter(Boolean).join(' ')
    : null;

  const languageLabels = {
    ar: 'العربية (Arabic — RTL)',
    fr: 'Français (French)',
    en: 'English (الإنجليزية)',
  };

  const savePreference = async (
    key: 'locale' | 'appearance' | 'highContrast' | 'microphoneConsentRequired' | 'exportBackup' | 'notifications',
    value: 'ar' | 'fr' | 'en' | 'light' | 'dark' | boolean,
  ) => {
    try {
      await setPreference(key, value as never);
      setMessage('تم حفظ التفضيلات على هذا الجهاز.');
    } catch {
      setMessage('تعذر حفظ التفضيل على هذا الجهاز.');
    }
  };

  const language = (mobile = false) => (
    <div className="basis-[48%] grow min-w-[230px] flex flex-col gap-[5px]">
      <ChoiceField
        label={mobile ? 'اللغة (AR / FR / EN)' : 'اختيار اللغة'}
        value={languageLabels[preferences.locale]}
        options={Object.values(languageLabels)}
        onChange={(choice) => {
          const locale = choice.startsWith('Français') ? 'fr' : choice.startsWith('English') ? 'en' : 'ar';
          void savePreference('locale', locale);
        }}
      />
    </div>
  );

  const profile = (
    <div
      className={`w-full min-w-0 flex flex-row items-center rounded-[18px] border ${
        desktop ? 'min-h-[94px] flex-wrap gap-[14px] p-5' : 'min-h-[76px] flex-nowrap gap-3 p-[14px]'
      } ${
        dark
          ? 'bg-[#172235]/86 border-[#35445A] shadow-[0_2px_8px_rgba(0,0,0,0.2)]'
          : 'bg-white/86 border-white/90 shadow-[0_2px_8px_rgba(15,23,42,0.035)]'
      }`}
    >
      <div
        className={`w-14 h-14 shrink-0 flex items-center justify-center rounded-full border ${
          dark ? 'bg-[#1D2D45] border-[#35445A]' : 'bg-[#E7F2FF] border-[rgba(196,197,215,0.4)]'
        }`}
      >
        <Icon name="account" size={desktop ? 29 : 25} color={dark ? '#60A5FA' : '#0037B0'} />
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <span className={`font-semibold text-[16px] leading-[24px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t(
            desktop
              ? displayName ?? 'د. أمينة بن يوسف (حساب تجريبي)'
              : displayName ?? 'د. أمينة بن يوسف',
          )}
        </span>
        <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
          {session
            ? session.email
            : t(desktop ? 'أخصائية تقويم النطق (Orthophoniste) • ORD-ORTHO-204' : 'Orthophoniste • حساب تجريبي')}
        </span>
      </div>
      {desktop && (session ? (
        <button
          type="button"
          onClick={async () => {
            if (signingOut) return;
            setSigningOut(true);
            setMessage('جارٍ تسجيل الخروج...');
            try {
              await auth!.logout();
            } catch {
              setMessage('تعذر تسجيل الخروج. حاول مجدداً.');
            } finally {
              setSigningOut(false);
            }
          }}
          disabled={signingOut}
          className={`min-h-[40px] flex flex-row items-center justify-center gap-[6px] px-[14px] rounded-[10px] cursor-pointer disabled:opacity-60 disabled:cursor-default ${
            dark ? 'bg-[#3A2429] border border-[#F87171]/30' : 'bg-[#FFF3F1]'
          }`}
        >
          <Icon name="logout" size={18} color={dark ? '#FCA5A5' : '#9B353B'} />
          <span className={`font-semibold text-[12px] ${dark ? 'text-[#FCA5A5]' : 'text-[#9B353B]'}`}>{t('تسجيل الخروج')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setMessage('تسجيل الخروج غير متاح: لا يوجد حساب أو نظام مصادقة موصول.')}
          className={`min-h-[40px] flex flex-row items-center justify-center gap-[6px] px-[14px] rounded-[10px] cursor-pointer ${
            dark ? 'bg-[#3A2429] border border-[#F87171]/30' : 'bg-[#FFF3F1]'
          }`}
        >
          <Icon name="logout" size={18} color={dark ? '#FCA5A5' : '#9B353B'} />
          <span className={`font-semibold text-[12px] ${dark ? 'text-[#FCA5A5]' : 'text-[#9B353B]'}`}>{t('تسجيل الخروج')}</span>
        </button>
      ))}
    </div>
  );

  const mobileHeader = (
    <div className="w-full min-h-[48px] flex flex-row items-center gap-[11px] mb-3 px-[2px]">
      <button
        type="button"
        onClick={() => navigate(routePaths.dashboard, { replace: true })}
        aria-label={t('العودة')}
        className={`w-9 h-9 flex items-center justify-center rounded-[8px] cursor-pointer ${
          dark ? 'bg-[#202D42]' : 'bg-[#EEF4FD]'
        }`}
      >
        <Icon name="arrow-right" size={19} color={dark ? '#F1F5F9' : '#0F172A'} />
      </button>
      <span className={`flex-1 font-semibold text-[16px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{t('الإعدادات')}</span>
    </div>
  );

  const settingsBody = (
    <div className={`w-full min-w-0 flex flex-col pb-[14px] ${desktop ? 'max-w-[896px] mx-auto gap-4' : 'gap-[14px]'}`}>
      {profile}
      {desktop ? (
        <div
          className={`w-full min-w-0 flex flex-row flex-wrap gap-3 p-[18px] rounded-[18px] border ${
            dark
              ? 'bg-[#172235]/86 border-[#35445A] shadow-[0_2px_8px_rgba(0,0,0,0.2)]'
              : 'bg-white/86 border-white/90 shadow-[0_2px_8px_rgba(15,23,42,0.035)]'
          }`}
        >
          {language()}
          <div className="basis-[48%] grow min-w-[230px] flex flex-col gap-[5px]">
            <ChoiceField
              label="تفضيلات الواجهة"
              value={preferences.appearance === 'dark' ? 'داكن' : 'Blue Liquid Glass (الافتراضي)'}
              options={['Blue Liquid Glass (الافتراضي)', 'داكن']}
              onChange={async (choice) => {
                await savePreference('appearance', choice === 'داكن' ? 'dark' : 'light');
                if (preferences.highContrast) {
                  await savePreference('highContrast', false);
                }
              }}
            />
          </div>
          <MicPermissionRow desktop />
          <UnavailableCapabilityRow
            label="موافقة المريض على التسجيل"
            description="تُوثَّق موافقة التسجيل من ملف المريض قبل أي تسجيل — إلزامية ولا يمكن تجاوزها."
            desktop
          />
          <UnavailableCapabilityRow
            label="النسخ الاحتياطي وتصدير التقارير"
            description="غير متاح حالياً في هذا الإصدار."
            desktop
          />
          <div className="basis-[48%] grow min-w-[230px] p-3 rounded-[10px] flex flex-col justify-center">
            <CheckField
              label="التنبيهات والتذكيرات"
              value={preferences.notifications}
              helper="عرض تذكيرات متابعة العلاج والتقييمات المعلّقة وتحليل الصوت."
              onChange={(value) => void savePreference('notifications', value)}
            />
          </div>
        </div>
      ) : (
        <div
          className={`w-full min-w-0 flex flex-col gap-3 p-[14px] rounded-[18px] border ${
            dark ? 'bg-[#172235]/86 border-[#35445A]' : 'bg-white/86 border-white/90'
          }`}
        >
          {language(true)}
          <ChoiceField
            label="تفضيلات الواجهة"
            value={preferences.appearance === 'dark' ? 'داكن' : 'Blue Liquid Glass (الافتراضي)'}
            options={['Blue Liquid Glass (الافتراضي)', 'داكن']}
            onChange={async (choice) => {
              await savePreference('appearance', choice === 'داكن' ? 'dark' : 'light');
              if (preferences.highContrast) {
                await savePreference('highContrast', false);
              }
            }}
          />
          <MicPermissionRow desktop={false} />
          <UnavailableCapabilityRow
            label="موافقة المريض على التسجيل"
            description="تُوثَّق من ملف المريض قبل أي تسجيل — إلزامية."
            desktop={false}
          />
          <UnavailableCapabilityRow
            label="النسخ الاحتياطي والتصدير"
            description="غير متاح حالياً في هذا الإصدار."
            desktop={false}
          />
          <div className="w-full py-[7px]">
            <CheckField
              label="التنبيهات والتذكيرات"
              value={preferences.notifications}
              helper="عرض تذكيرات متابعة العلاج والتقييمات المعلّقة وتحليل الصوت."
              onChange={(value) => void savePreference('notifications', value)}
            />
          </div>
        </div>
      )}

      {!desktop && (session ? (
        <button
          type="button"
          onClick={async () => {
            if (signingOut) return;
            setSigningOut(true);
            setMessage('جارٍ تسجيل الخروج...');
            try {
              await auth!.logout();
            } catch {
              setMessage('تعذر تسجيل الخروج. حاول مجدداً.');
            } finally {
              setSigningOut(false);
            }
          }}
          disabled={signingOut}
          className={`w-full min-h-[44px] flex items-center justify-center px-[14px] py-[10px] rounded-[12px] cursor-pointer disabled:opacity-60 disabled:cursor-default ${
            dark ? 'bg-[#3A2429] border border-[#F87171]/30' : 'bg-[#FCE8E6]'
          }`}
        >
          <span className={`font-semibold text-[12px] ${dark ? 'text-[#FCA5A5]' : 'text-[#9B353B]'}`}>{t('تسجيل الخروج')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setMessage('تسجيل الخروج غير متاح: لا يوجد حساب أو نظام مصادقة موصول.')}
          className={`w-full min-h-[44px] flex items-center justify-center px-[14px] py-[10px] rounded-[12px] cursor-pointer ${
            dark ? 'bg-[#3A2429] border border-[#F87171]/30' : 'bg-[#FCE8E6]'
          }`}
        >
          <span className={`font-semibold text-[12px] ${dark ? 'text-[#FCA5A5]' : 'text-[#9B353B]'}`}>{t('تسجيل الخروج')}</span>
        </button>
      ))}

      {desktop && (
        <div
          className={`w-full min-h-[80px] flex flex-row flex-wrap items-center justify-between gap-3 p-[18px] rounded-[18px] border ${
            dark ? 'bg-[#172235]/86 border-[#35445A]' : 'bg-white/86 border-white/90'
          }`}
        >
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <span className={`font-semibold text-[15px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('حول تطبيق نَبْرَة (NABRA)')}
            </span>
            <span className={`text-[11px] leading-[17px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
              {t('منصة دعم سريري لأخصائيي تقويم النطق في تقييم عسر التلفظ.')}
            </span>
          </div>
          <div className="flex flex-row items-center gap-2">
            <InstallAppButton variant="button" />
          </div>
        </div>
      )}
      {!desktop && <InstallAppButton variant="button" />}

      {message ? <InlineNotice tone={message.startsWith('تعذر') ? 'warning' : 'info'} text={message} /> : null}
    </div>
  );

  return (
    <WorkspaceShell
      title="الإعدادات — Settings"
      subtitle="تفضيلات الحساب، اللغة، الخصوصية، والتسجيل الصوتي."
      activeKey="settings"
      hideMobilePageHeader
      hidePageHeading
      contentClassName={desktop ? 'gap-4' : 'gap-2'}
    >
      {!desktop && mobileHeader}
      {desktop && (
        <div
          className={`w-full min-h-[76px] flex flex-row flex-wrap items-center justify-between gap-3 mb-4 p-4 rounded-[18px] border ${
            dark ? 'bg-[#172235]/86 border-[#35445A]' : 'bg-white/82 border-white/95'
          }`}
        >
          <div>
            <h1 className={`font-semibold text-[20px] leading-[30px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('الإعدادات — Settings')}
            </h1>
            <p className={`text-[11px] leading-[17px] text-start m-0 ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
              {t('تفضيلات الحساب، اللغة، الخصوصية، والتسجيل الصوتي.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMessage('تم حفظ التفضيلات على هذا الجهاز.')}
            className={`min-h-[42px] flex flex-row items-center justify-center gap-[7px] px-[17px] rounded-[12px] cursor-pointer ${
              dark ? 'bg-[#2563EB] hover:bg-[#1D4ED8]' : 'bg-[#0037B0] hover:opacity-95'
            }`}
          >
            <Icon name="content-save-outline" size={19} color="#FFFFFF" />
            <span className="text-white font-semibold text-[13px]">{t('حفظ الإعدادات')}</span>
          </button>
        </div>
      )}
      {settingsBody}
    </WorkspaceShell>
  );
}
