import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ActionButton, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';
import {
  createUnifiedReportDraft,
  fetchReport,
  fetchReportHistory,
  isFeatureUnavailable,
  finalizeReport,
  type ReportHistoryRowDto,
  type UnifiedReportDto,
} from '../services/unifiedApi';

/**
 * Unified reports & history (Phase 2.2-E).
 *
 * Honest history: legacy reports (snapshotVersion=1) are shown as
 * "historical — preserved verbatim" and are NEVER reinterpreted as D01–D07;
 * unified reports (snapshotVersion=2) render their immutable snapshot with
 * the engine's PROPOSAL clearly separated from the orthophoniste's DECISION
 * (proposed ≠ approved). Finalization reuses the shared contract: a
 * clinician conclusion is required and the report is frozen forever. When
 * the unified workflow is disabled in the deployment, the API answers 404
 * and the screen shows an honest "unavailable" notice.
 */
export function UnifiedReportsScreen() {
  const { patientId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const assessmentId = searchParams.get('assessment') ?? '';
  const navigate = useNavigate();
  const { t, dark } = useTranslation();

  const [history, setHistory] = useState<ReportHistoryRowDto[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<UnifiedReportDto | null>(null);
  const [conclusion, setConclusion] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(false);
    try {
      setHistory(await fetchReportHistory(patientId));
    } catch (err) {
      if (isFeatureUnavailable(err)) setUnavailable(true);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (row: ReportHistoryRowDto) => {
    setError(null);
    setNotice(null);
    setConfirmed(false);
    setConclusion('');
    setRecommendations('');
    try {
      setDetail(await fetchReport(row.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const onCreateDraft = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createUnifiedReportDraft(assessmentId);
      setNotice(t('أُنشئت مسودة التقرير الموحّد (لحظة غير قابلة للتغيير).'));
      setHistory(await fetchReportHistory(patientId));
      setDetail(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onFinalize = async () => {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      const finalized = await finalizeReport(detail.id, {
        confirmed,
        conclusion: conclusion.trim(),
        recommendations: recommendations.trim() || undefined,
      });
      setDetail(finalized);
      setHistory(await fetchReportHistory(patientId));
      setNotice(t('اعتُمد التقرير نهائياً — لم يعد قابلاً للتعديل.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const grouped = useMemo(() => {
    const rows = history ?? [];
    return { unified: rows.filter((r) => r.kind === 'UNIFIED'), legacy: rows.filter((r) => r.kind === 'LEGACY') };
  }, [history]);

  if (loading) {
    return (
      <WorkspaceShell title="التقارير والتاريخ السريري" subtitle="جارٍ التحميل..." backHref={routePaths.patient(patientId)}>
        <InlineNotice tone="info" text={t('جارٍ تحميل تاريخ التقارير...')} />
      </WorkspaceShell>
    );
  }

  if (unavailable) {
    return (
      <WorkspaceShell title="التقارير والتاريخ السريري" backHref={routePaths.patient(patientId)}>
        <InlineNotice
          tone="warning"
          text={t(
            'مسار التقارير الموحّدة غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.',
          )}
        />
        <ActionButton
          label={t('العودة إلى ملف المريض')}
          icon="arrow-right"
          variant="secondary"
          onPress={() => navigate(routePaths.patient(patientId))}
        />
      </WorkspaceShell>
    );
  }

  const snapshot = detail?.snapshot as Record<string, any> | undefined;
  const isUnified = detail?.snapshotVersion === 2;

  return (
    <WorkspaceShell
      title="التقارير والتاريخ السريري"
      subtitle="تاريخ كامل صادق: التقارير التاريخية محفوظة كما هي ولا يُعاد تفسيرها، والتقارير الموحّدة لحظة غير قابلة للتغيير تُميّز بوضوح الاقتراح من القرار السريري."
      backHref={routePaths.patient(patientId)}
    >
      {notice && <InlineNotice tone="success" text={notice} />}
      {error && <InlineNotice tone="warning" text={error} />}

      {assessmentId && (
        <PageSection title="تقرير موحّد لهذا التقييم" subtitle={t('لحظة غير قابلة للتغيير من التقييم والسجل والبروفيل: الاقتراح يبقى اقتراحاً والقرار قرار المختص.')}>
          <Surface>
            <ActionButton
              label={t('إنشاء مسودة تقرير موحّد')}
              icon="file-document-outline"
              onPress={onCreateDraft}
              disabled={busy}
            />
          </Surface>
        </PageSection>
      )}

      <PageSection title="التاريخ الكامل" subtitle={t('كل التقارير القابلة للقراءة — القديمة والموحّدة — مرتبة من الأحدث.')}>
        <Surface>
          {history && history.length === 0 && (
            <InlineNotice tone="info" text={t('لا توجد تقارير محفوظة لهذا المريض بعد.')} />
          )}
          {grouped.unified.length > 0 && (
            <div className="w-full min-w-0 flex flex-col gap-2">
              <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#7DD3FC]' : 'text-[#0369A1]'}`}>
                {t('تقارير موحّدة (لحظة غير قابلة للتغيير)')}
              </p>
              {grouped.unified.map((row) => (
                <HistoryRow key={row.id} row={row} onOpen={() => openDetail(row)} selected={detail?.id === row.id} />
              ))}
            </div>
          )}
          {grouped.legacy.length > 0 && (
            <div className="w-full min-w-0 flex flex-col gap-2">
              <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('تقارير تاريخية — نظام سابق، محفوظة كما هي')}
              </p>
              {grouped.legacy.map((row) => (
                <HistoryRow key={row.id} row={row} onOpen={() => openDetail(row)} selected={detail?.id === row.id} />
              ))}
            </div>
          )}
        </Surface>
      </PageSection>

      {detail && (
        <PageSection
          title={t('محتوى التقرير')}
          subtitle={`${t('الإصدار')} ${detail.version} — ${detail.status === 'FINALIZED' ? t('معتمد نهائياً') : t('مسودة')}`}
        >
          <Surface>
            {!isUnified && (
              <InlineNotice
                tone="info"
                text={t(
                  'تقرير تاريخي: المحتوى المحفوظ من النظام السابق يُعرض كما هو بجواره الأقسام الرئيسية فقط — لا يُعاد تفسيره أبداً كأنواع D01–D07.',
                )}
              />
            )}
            {isUnified && snapshot?.provenance && (
              <div className={`w-full min-w-0 rounded-[12px] border p-[10px] ${dark ? 'border-[#334663]' : 'border-[#CBD5E1]'}`}>
                <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#7DD3FC]' : 'text-[#0369A1]'}`}>
                  {t('مصدر اللحظة (provenance)')}
                </p>
                <p className={`m-0 mt-1 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {t('محرك البروفيل')} : {String(snapshot.provenance.profilingEngineVersion ?? '—')}
                  {' · '}
                  {t('مرجع البروفيل')} : {String(snapshot.provenance.profilingResultId ?? '—')}
                </p>
                <p className={`m-0 mt-1 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {String(snapshot.provenance.immutabilityNote ?? '')}
                </p>
              </div>
            )}
            {isUnified && snapshot?.clinicalSigns && (
              <div className="w-full min-w-0 flex flex-col gap-2">
                <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('العلامات السريرية (السجل الموحّد)')}
                </p>
                {(snapshot.clinicalSigns.rows as Array<Record<string, unknown>>).slice(0, 8).map((row, index) => (
                  <p key={index} className={`m-0 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                    {String(row.signCode)} — {String(row.currentStatus ?? 'UNKNOWN')}
                  </p>
                ))}
                <p className={`m-0 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {t('الأدلة المؤكدة (مراجع دقيقة)')} : {(snapshot.clinicalSigns.confirmedEvidence as unknown[]).length}
                </p>
              </div>
            )}
            {isUnified && snapshot?.profiling && (
              <div className="w-full min-w-0 flex flex-col gap-2">
                <div className={`w-full min-w-0 rounded-[12px] border p-[10px] ${dark ? 'border-[#B45309]/40 bg-[#3A2A12]/60' : 'border-[#F59E0B]/40 bg-[#FFFBEB]'}`}>
                  <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#FBBF24]' : 'text-[#92400E]'}`}>
                    {t('اقتراح المحرك — دعم قرار، ليس تشخيصاً')}
                  </p>
                  <p className={`m-0 mt-1 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                    {snapshot.profiling.proposal?.blockedReason
                      ? String(snapshot.profiling.proposal.blockedReason)
                      : `${t('أنواع مقترحة (شفافة: مطابِق/نواقص)')} : ${((snapshot.profiling.proposal?.proposals ?? []) as unknown[]).length}`}
                  </p>
                </div>
                {snapshot.profiling.decision ? (
                  <div className={`w-full min-w-0 rounded-[12px] border p-[10px] ${dark ? 'border-[#0F766E]/50 bg-[#134E4A]/50' : 'border-[#0F766E]/40 bg-[#F0FDFA]'}`}>
                    <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#2DD4BF]' : 'text-[#0F766E]'}`}>
                      {t('القرار السريري — اعتماد المختص (مميّز عن الاقتراح)')}
                    </p>
                    <p className={`m-0 mt-1 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                      {String(snapshot.profiling.decision.decision)}
                      {snapshot.profiling.decision.decidedTypeCode
                        ? ` — ${String(snapshot.profiling.decision.decidedTypeCode)}`
                        : ''}
                      {snapshot.profiling.decision.comment ? ` — ${String(snapshot.profiling.decision.comment)}` : ''}
                    </p>
                  </div>
                ) : (
                  <p className={`m-0 text-[12px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                    {t('لا قرار سريري مسجّل بعد — الاقتراح ليس نتيجة معتمدة.')}
                  </p>
                )}
              </div>
            )}
            {isUnified && snapshot?.legacyAnnex && (
              <InlineNotice tone="info" text={t('ملحق النظام السابق موجود داخل اللحظة، محفوظاً كما هو وغير معاد تفسيره.')} />
            )}
            {detail.conclusion && (
              <p className={`m-0 text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('خلاصة المختص')} : {detail.conclusion}
              </p>
            )}

            {detail.status === 'DRAFT' && (
              <div className="w-full min-w-0 flex flex-col gap-2">
                <FormTextField
                  label="خلاصة المختص (مطلوبة للاعتماد)"
                  value={conclusion}
                  onChange={setConclusion}
                  multiline
                />
                <FormTextField
                  label="التوصيات (اختياري)"
                  value={recommendations}
                  onChange={setRecommendations}
                  multiline
                />
                <label className={`flex flex-row items-center gap-2 text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                  {t('أؤكد أن هذه الخلاصة قرار سريري من إعدتي (الاعتماد نهائي وغير قابل للتعديل).')}
                </label>
                <ActionButton
                  label={t('اعتماد التقرير نهائياً')}
                  icon="check-circle-outline"
                  disabled={busy || !confirmed || !conclusion.trim()}
                  onPress={onFinalize}
                />
              </div>
            )}
          </Surface>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}

function HistoryRow({
  row,
  onOpen,
  selected,
}: {
  row: ReportHistoryRowDto;
  onOpen: () => void;
  selected: boolean;
}) {
  const { t, dark } = useTranslation();
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full min-w-0 cursor-pointer rounded-[12px] border px-[10px] py-[8px] text-start transition-colors ${
        selected
          ? dark
            ? 'border-[#1D4ED8] bg-[#1B2A44]'
            : 'border-[#0037B0] bg-[#EEF3FB]'
          : dark
            ? 'border-[#334663] bg-[#172235]/60'
            : 'border-[#CBD5E1] bg-white/70'
      }`}
    >
      <span className={`text-[13px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {row.kind === 'UNIFIED' ? t('تقرير موحّد') : t('تقرير تاريخي (نظام سابق)')}
        {' · '}
        {t('الإصدار')} {row.version}
        {' · '}
        {row.status === 'FINALIZED' ? t('معتمد نهائياً') : t('مسودة')}
      </span>
      <span className={`block text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
        {new Date(row.generatedAt).toLocaleString()} — {row.assessmentId.slice(0, 8)}
      </span>
    </button>
  );
}
