import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { ActionButton, InlineNotice } from '../components/ClinicalControls';
import { Icon } from '../components/Icon';
import { useTranslation } from '../components/LocaleHelpers';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';
import { APP_MODE } from '../state/appMode';

const IS_API_MODE = APP_MODE === 'api';

/**
 * Audio-analysis landing page (`/audio-analysis`).
 *
 * Replaces the sidebar's dead deep link to the DEMO assessment id's results
 * page (which always showed static "no recordings / no measurements" even in
 * API mode). This landing explains the REAL audio workflow (consent → record
 * → automatic DSP analysis → results) and links every real assessment to its
 * per-assessment results screen, where recordings and DSP measurements are
 * actually loaded from the backend.
 */

/** Pure workflow steps (unit-tested): each step carries a clear next action. */
export const AUDIO_WORKFLOW_STEPS: { titleKey: string; detailKey: string; icon: 'shield-check-outline' | 'microphone-outline' | 'progress-clock' | 'chart-line' }[] = [
  {
    titleKey: '1. توثيق موافقة التسجيل',
    detailKey: 'من ملف المريض: وثّق موافقة AUDIO_RECORDING. لا يمكن البدء دون موافقة سارية.',
    icon: 'shield-check-outline',
  },
  {
    titleKey: '2. تسجيل العينة الصوتية',
    detailKey: 'من مساحة عمل التقييم: شاشة التسجيل تطلب إذن الميكروفون عند التسجيل فقط.',
    icon: 'microphone-outline',
  },
  {
    titleKey: '3. التحليل الآلي (DSP)',
    detailKey: 'بعد الرفع يعالج الخادم التسجيل ويستخرج القياسات الصوتية الفعلية.',
    icon: 'progress-clock',
  },
  {
    titleKey: '4. المراجعة والقراءة السريرية',
    detailKey: 'القياسات داعمة للقرار فقط — القراءة السريرية والتفسير للأخصائي.',
    icon: 'chart-line',
  },
];

export function AudioAnalysisScreen() {
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { patients, assessments, dataLoadState } = useDemoClinicalStore();

  const loading = dataLoadState === 'loading';
  const hasError = dataLoadState === 'error';

  const patientName = useMemo(() => {
    const map = new Map(patients.map((p) => [p.id, p.displayName]));
    return (patientId: string) => map.get(patientId) ?? null;
  }, [patients]);

  return (
    <WorkspaceShell
      title={t('تحليل الصوت')}
      subtitle={t('مسار التسجيل الصوتي والقياسات المستخرجة — لكل تقييم تسجيلاته الخاصة.')}
      activeKey="voice"
      backHref={routePaths.dashboard}
    >
      {!IS_API_MODE && <DemoNotice>{t('وضع العرض التجريبي — بيانات محلية فقط، لا خادم.')}</DemoNotice>}

      <PageSection title={t('كيف يعمل التحليل الصوتي؟')} subtitle={t('أربع خطوات بالترتيب — التطبيق لا يعرض أي قياسات لم تُنتجها المعالجة الفعلية.')}>
        <div className="w-full min-w-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
          {AUDIO_WORKFLOW_STEPS.map((step) => (
            <Surface key={step.titleKey} contentClassName="flex flex-col gap-[6px] !p-[14px]">
              <div className="flex flex-row items-center gap-2">
                <Icon name={step.icon} size={18} color={dark ? '#60A5FA' : '#0037B0'} />
                <span className={`font-semibold text-[12px] leading-[18px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t(step.titleKey)}
                </span>
              </div>
              <span className={`text-[11px] leading-[17px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t(step.detailKey)}
              </span>
            </Surface>
          ))}
        </div>
      </PageSection>

      {loading && <InlineNotice tone="info" text={t('جارٍ تحميل التقييمات...')} />}
      {hasError && (
        <InlineNotice
          tone="warning"
          text={t('تعذر تحميل التقييمات من الخادم. تحقق من الاتصال ثم أعد تحميل الصفحة — لا توجد بيانات بديلة معروضة.')}
        />
      )}

      {!loading && !hasError && assessments.length === 0 && (
        <InlineNotice tone="info" text={t('لا توجد تقييمات بعد. أنشئ تقييماً من ملف مريض ثم سجّل العينة الصوتية من مساحة عمله.')} />
      )}

      {!loading && !hasError && assessments.length > 0 && (
        <PageSection
          title={t('التسجيلات والقياسات حسب التقييم')}
          subtitle={t('افتح تقييماً لعرض تسجيلاته وقياساته الفعلية، أو لبدء تسجيل جديد.')}
        >
          <div className="w-full min-w-0 flex flex-col gap-2">
            {assessments.map((assessment) => (
              <div
                key={assessment.id}
                className={`w-full min-w-0 p-4 flex flex-row items-center justify-between gap-3 rounded-[14px] border flex-wrap ${
                  dark ? 'border-[#35445A] bg-[#172235]/80' : 'border-white/90 bg-white/80'
                }`}
              >
                <div className="min-w-0 flex flex-col gap-[4px]">
                  <span className={`font-semibold text-[13px] leading-[20px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                    {patientName(assessment.patientId) ?? t('مريض')}
                  </span>
                  <span dir="ltr" className="text-[10px] font-mono-code opacity-60 text-start">
                    {assessment.id}
                  </span>
                </div>
                <div className="flex flex-row flex-wrap gap-2">
                  <ActionButton
                    label={t('التحليل والقياسات')}
                    icon="chart-line"
                    variant="secondary"
                    onPress={() => navigate(routePaths.results(assessment.id))}
                  />
                  <ActionButton
                    label={t('شاشة التسجيل')}
                    icon="microphone-outline"
                    onPress={() => navigate(routePaths.module(assessment.id, 'voice'))}
                  />
                </div>
              </div>
            ))}
          </div>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}
