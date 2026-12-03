import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { ActionButton, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { ClinicalStatusBadge } from '../components/ClinicalStatusBadge';
import { useTranslation } from '../components/LocaleHelpers';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';
import { APP_MODE } from '../state/appMode';

const IS_API_MODE = APP_MODE === 'api';

/**
 * Files & Reports landing page (`/reports`).
 *
 * Gives the "الملفات والتقارير" sidebar and quick-action entry its own dedicated
 * route (instead of redirecting to `/assessments` or deep-linking a demo id),
 * surfacing patient records and per-assessment clinical reports honestly in
 * both API and demo modes.
 */
export function ReportsListScreen() {
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { patients, assessments, dataLoadState } = useDemoClinicalStore();
  const [query, setQuery] = useState('');

  const patientMap = useMemo(
    () => new Map(patients.map((p) => [p.id, p])),
    [patients],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return assessments;
    return assessments.filter((a) => {
      const patient = patientMap.get(a.patientId);
      const haystack = `${a.id} ${patient?.code ?? ''} ${patient?.displayName ?? ''}`.toLocaleLowerCase();
      return haystack.includes(q);
    });
  }, [assessments, patientMap, query]);

  const loading = dataLoadState === 'loading';
  const hasError = dataLoadState === 'error';

  return (
    <WorkspaceShell
      title="الملفات والتقارير"
      subtitle="الوصول إلى ملفات المرضى ومعاينة التقارير السريرية واعتمادها."
      activeKey="reports"
      backHref={routePaths.dashboard}
    >
      {!IS_API_MODE && <DemoNotice>وضع العرض التجريبي — تقارير المعاينة محلية وليست وثائق طبية معتمدة.</DemoNotice>}

      {loading && <InlineNotice tone="info" text="جارٍ تحميل الملفات والتقارير..." />}

      {hasError && (
        <InlineNotice
          tone="warning"
          text="تعذر تحميل التقييمات من الخادم. تحقق من الاتصال ثم أعد تحميل الصفحة — لا توجد بيانات بديلة معروضة."
        />
      )}

      {!loading && !hasError && assessments.length === 0 && (
        <PageSection
          title="لا توجد تقارير بعد"
          subtitle="تُنشأ التقارير من داخل التقييم السريري لكل مريض."
        >
          <Surface contentClassName="flex flex-col gap-3">
            <span className={`text-[12px] leading-[20px] ${dark ? 'text-[#CBD5E1]' : 'text-[#596579]'}`}>
              {t('افتح ملف مريض وأنشئ تقييماً سريرياً لتتمكن من معاينة التقرير أو اعتماده هنا.')}
            </span>
            <div className="flex flex-row flex-wrap gap-2">
              <ActionButton label="فتح قائمة المرضى" icon="account-multiple-outline" onPress={() => navigate(routePaths.patients)} />
              <ActionButton label="العودة إلى لوحة التحكم" icon="arrow-right" variant="secondary" onPress={() => navigate(routePaths.dashboard)} />
            </div>
          </Surface>
        </PageSection>
      )}

      {!loading && !hasError && assessments.length > 0 && (
        <PageSection
          title="تقارير التقييمات السريرية"
          subtitle="اختر تقييماً لفتح التقرير السريري أو الانتقال إلى ملف المريض."
        >
          <Surface contentClassName="!p-4">
            <FormTextField
              label="بحث في الملفات والتقارير"
              value={query}
              onChange={setQuery}
              placeholder="ابحث باسم المريض أو معرف التقييم..."
            />
          </Surface>

          <div className="w-full min-w-0 flex flex-col gap-2">
            {filtered.map((assessment) => {
              const patient = patientMap.get(assessment.patientId);
              const reportCount = assessment.reportCount ?? 0;
              return (
                <div
                  key={assessment.id}
                  className={`w-full min-w-0 p-4 flex flex-row flex-wrap items-center justify-between gap-3 rounded-[14px] border ${
                    dark ? 'border-[#35445A] bg-[#172235]/80' : 'border-white/90 bg-white/80'
                  }`}
                >
                  <div className="min-w-0 flex flex-col gap-[6px]">
                    <div className="flex flex-row flex-wrap items-center gap-2">
                      <span className={`font-semibold text-[14px] leading-[22px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                        {patient?.displayName ?? t('مريض')}
                      </span>
                      <ClinicalStatusBadge status={assessment.status} />
                      {reportCount > 0 && (
                        <span
                          className={`px-2 py-[3px] rounded-full text-[10px] font-semibold ${
                            dark ? 'bg-[#1D2D45] text-[#93C5FD]' : 'bg-[#E7F2FF] text-[#0037B0]'
                          }`}
                        >
                          {reportCount} {t('تقرير محفوظ')}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-row flex-wrap items-center gap-3">
                      <span dir="ltr" className={`text-[11px] font-mono-code ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                        {assessment.id}
                      </span>
                      {patient?.code && (
                        <span dir="ltr" className={`text-[10px] font-mono-code ${dark ? 'text-[#94A3B8]' : 'text-[#687488]'}`}>
                          {patient.code}
                        </span>
                      )}
                      <span dir="ltr" className={`text-[10px] font-mono-code ${dark ? 'text-[#94A3B8]' : 'text-[#687488]'}`}>
                        {assessment.date}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-row flex-wrap gap-2">
                    <ActionButton
                      label="الملف الطبي"
                      icon="account-outline"
                      variant="secondary"
                      onPress={() => navigate(routePaths.patient(assessment.patientId))}
                    />
                    <ActionButton
                      label="معاينة التقرير"
                      icon="file-document-outline"
                      onPress={() => navigate(routePaths.report(assessment.id))}
                    />
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <InlineNotice tone="info" text="لا توجد ملفات أو تقارير مطابقة لبحثك." />
            )}
          </div>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}
