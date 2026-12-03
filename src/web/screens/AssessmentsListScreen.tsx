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
 * Clinical-assessments landing page (`/assessments`).
 *
 * Replaces the broken deep link to the DEMO assessment id that the sidebar
 * used to target in API mode (which rendered the "assessment not found"
 * warning as permanent content). This page shows the clinic's REAL
 * assessments from the store (loaded from PostgreSQL via GET /assessments),
 * with distinct loading / error / empty states and per-assessment actions.
 * No fake assessments are ever created to fill the page.
 */

/** Pure status → display-state mapper (unit-tested). */
export function assessmentDisplayState(status: string): { key: string; color: string; darkColor: string } {
  switch (status) {
    case 'COMPLETED':
      return { key: 'مكتمل', color: '#0F766E', darkColor: '#2DD4BF' };
    case 'IN_PROGRESS':
      return { key: 'قيد الإنجاز', color: '#0037B0', darkColor: '#60A5FA' };
    case 'DRAFT':
      return { key: 'مسودة', color: '#B45309', darkColor: '#FBBF24' };
    default:
      return { key: 'بدأت', color: '#64748B', darkColor: '#94A3B8' };
  }
}

export function AssessmentsListScreen() {
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { patients, assessments, dataLoadState } = useDemoClinicalStore();

  const patientName = useMemo(() => {
    const map = new Map(patients.map((p) => [p.id, p.displayName]));
    return (patientId: string) => map.get(patientId) ?? null;
  }, [patients]);

  const loading = dataLoadState === 'loading';
  const hasError = dataLoadState === 'error';

  return (
    <WorkspaceShell
      title={t('التقييمات السريرية')}
      subtitle={t('كل تقييمات العيادة في مكان واحد — افتح التقييم لمتابعة المسار الكامل.')}
      activeKey="assessments"
      backHref={routePaths.dashboard}
    >
      {!IS_API_MODE && <DemoNotice>{t('وضع العرض التجريبي — بيانات محلية فقط، لا خادم.')}</DemoNotice>}

      {loading && (
        <InlineNotice tone="info" text={t('جارٍ تحميل التقييمات...')} />
      )}

      {hasError && (
        <InlineNotice
          tone="warning"
          text={t('تعذر تحميل التقييمات من الخادم. تحقق من الاتصال ثم أعد تحميل الصفحة — لا توجد بيانات بديلة معروضة.')}
        />
      )}

      {!loading && !hasError && assessments.length === 0 && (
        <PageSection title={t('لا توجد تقييمات بعد')} subtitle={t('ابدأ من ملف مريض: أنشئ التقييم من صفحة المريض ثم تابع هنا.')}>
          <Surface contentClassName="flex flex-col gap-3">
            <span className="text-[12px] leading-[20px] opacity-85">
              {t('التقييم يُنشأ من داخل ملف المريض لضمان ربطه بالسجل الصحيح. يمكنك أيضاً إضافة مريض جديد من قائمة المرضى.')}
            </span>
            <div className="flex flex-row flex-wrap gap-2">
              <ActionButton label={t('فتح قائمة المرضى')} icon="account-multiple-outline" onPress={() => navigate(routePaths.patients)} />
              <ActionButton label={t('العودة إلى لوحة التحكم')} icon="arrow-right" variant="secondary" onPress={() => navigate(routePaths.dashboard)} />
            </div>
          </Surface>
        </PageSection>
      )}

      {!loading && !hasError && assessments.length > 0 && (
        <PageSection
          title={t('قائمة التقييمات')}
          subtitle={t('اختر تقييماً لفتح مساحة العمل: المجالات، التسجيل الصوتي، التصنيف، والتقرير.')}
        >
          <div className="w-full min-w-0 flex flex-col gap-2">
            {assessments.map((assessment) => {
              const display = assessmentDisplayState(assessment.status);
              return (
                <button
                  key={assessment.id}
                  type="button"
                  onClick={() => navigate(routePaths.assessment(assessment.id))}
                  className={`w-full min-w-0 p-4 flex flex-col gap-[6px] rounded-[14px] border text-start cursor-pointer hover:opacity-90 ${
                    dark ? 'border-[#35445A] bg-[#172235]/80' : 'border-white/90 bg-white/80'
                  }`}
                >
                  <div className="flex flex-row items-center justify-between gap-2 flex-wrap">
                    <span className={`font-semibold text-[13px] leading-[20px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                      {patientName(assessment.patientId) ?? t('مريض')}
                    </span>
                    <span
                      className="px-[9px] py-[3px] rounded-full border text-[10px] font-semibold"
                      style={{
                        borderColor: `${dark ? display.darkColor : display.color}55`,
                        color: dark ? display.darkColor : display.color,
                      }}
                    >
                      {t(display.key)}
                    </span>
                  </div>
                  <span dir="ltr" className="text-[10px] font-mono-code opacity-60 text-start">
                    {assessment.id}
                  </span>
                  <span className={`inline-flex flex-row items-center gap-1 font-semibold text-[11px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                    {t('فتح التقييم')} <Icon name="arrow-left" size={14} color={dark ? '#60A5FA' : '#0037B0'} />
                  </span>
                </button>
              );
            })}
          </div>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}
