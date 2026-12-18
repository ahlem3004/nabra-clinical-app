import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ActionButton, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';
import {
  canTerminateFiche,
  completedStageCount,
  itemLabel,
  pendingItemsOf,
  sanitizeResponses,
  sectionTitle,
  stageItems,
  stageRowsByNo,
} from '../state/unifiedFiche';
import {
  completeFicheStage,
  fetchFiche,
  fetchFicheContent,
  isFeatureUnavailable,
  reopenFiche,
  saveFicheStage,
  terminateFiche,
  type FicheContentResponse,
  type FicheItem,
  type FicheStateResponse,
} from '../services/unifiedApi';

/**
 * Unified clinical workflow — the ONE 12-stage clinical fiche of an
 * assessment (Phase 2.2-C). The fiche lives strictly inside the assessment
 * lifecycle; the clinical wording is the ORIGINAL source wording (Arabic/
 * French, never re-translated). PDF-only items are shown with an explicit
 * pending-source notice and are never invented. Termination is an honest
 * gate (every stage explicitly completed); reopening flips the SAME fiche
 * back to draft. When the deployment has not enabled the unified workflow,
 * the API answers 404 and this screen shows an honest "unavailable" notice —
 * no simulated fiche is ever rendered.
 */
export function UnifiedFicheScreen() {
  const { assessmentId = '' } = useParams();
  const navigate = useNavigate();
  const { t, dark, locale, isRtl } = useTranslation();

  const [content, setContent] = useState<FicheContentResponse | null>(null);
  const [fiche, setFiche] = useState<FicheStateResponse | null>(null);
  const [stageNo, setStageNo] = useState(1);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(false);
    try {
      const [contentRes, ficheRes] = await Promise.all([
        fetchFicheContent(assessmentId),
        fetchFiche(assessmentId),
      ]);
      setContent(contentRes);
      setFiche(ficheRes);
      const rows = stageRowsByNo(ficheRes.rows);
      const firstIncomplete = contentRes.stageNos.find((n) => !rows.get(n)?.completed);
      setStageNo(firstIncomplete ?? contentRes.stageNos[0] ?? 1);
      setDraft((rows.get(firstIncomplete ?? 1)?.responses as Record<string, unknown> | undefined) ?? {});
    } catch (err) {
      if (isFeatureUnavailable(err)) setUnavailable(true);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [assessmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const stage = useMemo(
    () => content?.stages.find((s) => s.stageNo === stageNo) ?? null,
    [content, stageNo],
  );
  const rowsByNo = useMemo(() => stageRowsByNo(fiche?.rows ?? []), [fiche]);
  const allCompleted = useMemo(
    () => canTerminateFiche(fiche?.rows ?? [], fiche?.stageNos ?? []),
    [fiche],
  );
  const pending = useMemo(() => (content ? pendingItemsOf(content) : []), [content]);
  const locked = fiche?.status === 'TERMINEE';

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onSaveDraft = () =>
    run(async () => {
      if (!stage) return;
      const sanitized = sanitizeResponses(stage, draft);
      await saveFicheStage(assessmentId, stage.stageNo, sanitized);
      const fresh = await fetchFiche(assessmentId);
      setFiche(fresh);
      setNotice(t('حُفظت مسودة المرحلة.'));
    });

  const onCompleteStage = () =>
    run(async () => {
      if (!stage) return;
      await saveFicheStage(assessmentId, stage.stageNo, sanitizeResponses(stage, draft));
      await completeFicheStage(assessmentId, stage.stageNo);
      const fresh = await fetchFiche(assessmentId);
      setFiche(fresh);
      const next = fresh.stageNos.find((n) => n > stage.stageNo);
      if (next) {
        setStageNo(next);
        setDraft((stageRowsByNo(fresh.rows).get(next)?.responses as Record<string, unknown> | undefined) ?? {});
      }
      setNotice(t('اكتملت المرحلة — راجع المراحل المتبقية ثم أنهِ الاستمارة.'));
    });

  const onTerminate = () =>
    run(async () => {
      await terminateFiche(assessmentId);
      const fresh = await fetchFiche(assessmentId);
      setFiche(fresh);
      setNotice(t('أُنهيت الاستمارة السريرية.'));
    });

  const onReopen = () =>
    run(async () => {
      await reopenFiche(assessmentId);
      const fresh = await fetchFiche(assessmentId);
      setFiche(fresh);
      setNotice(t('أُعيد فتح الاستمارة في وضع المسودة على نفس السجل.'));
    });

  const goStage = (n: number) => {
    setStageNo(n);
    setNotice(null);
    setDraft((rowsByNo.get(n)?.responses as Record<string, unknown> | undefined) ?? {});
  };

  if (loading) {
    return (
      <WorkspaceShell title="الاستمارة السريرية — 12 مرحلة" subtitle="جارٍ التحميل..." backHref={routePaths.assessment(assessmentId)}>
        <InlineNotice tone="info" text={t('جارٍ تحميل الاستمارة...')} />
      </WorkspaceShell>
    );
  }

  if (unavailable) {
    return (
      <WorkspaceShell title="الاستمارة السريرية — 12 مرحلة" backHref={routePaths.assessment(assessmentId)}>
        <InlineNotice
          tone="warning"
          text={t(
            'مسار الاستمارة الموحّدة غير مفعّل في هذا النشر. لا تُعرض استمارة محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.',
          )}
        />
        <ActionButton
          label={t('العودة إلى التقييم')}
          icon="arrow-right"
          variant="secondary"
          onPress={() => navigate(routePaths.assessment(assessmentId))}
        />
      </WorkspaceShell>
    );
  }

  if (!content || !fiche || !stage) {
    return (
      <WorkspaceShell title="الاستمارة السريرية — 12 مرحلة" backHref={routePaths.assessment(assessmentId)}>
        <InlineNotice
          tone="warning"
          text={error ?? t('تعذر تحميل الاستمارة من الخادم. تحقق من الاتصال ثم أعد المحاولة.')}
        />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title="الاستمارة السريرية — 12 مرحلة"
      subtitle="الاستمارة الأصلية مرتبطة بهذا التقييم حصراً: مسودة لكل مرحلة، إنهاء صادق يتطلب اكتمال كل المراحل، ولا يُستبدل أي محتوى مصدري بمحتوى مُخترع."
      backHref={routePaths.assessment(assessmentId)}
    >
      {notice && <InlineNotice tone="success" text={notice} />}
      {error && <InlineNotice tone="warning" text={error} />}
      {locked && (
        <InlineNotice tone="info" text={t('الاستمارة منهية — التعديل يتطلب إعادة فتح على نفس السجل.')} />
      )}

      <PageSection
        title="مراحل الاستمارة"
        subtitle={`${completedStageCount(fiche.rows)} / ${fiche.stageNos.length}`}
      >
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          {fiche.stageNos.map((n) => {
            const done = rowsByNo.get(n)?.completed === true;
            return (
              <button
                key={n}
                type="button"
                onClick={() => goStage(n)}
                className={`px-[10px] py-[6px] rounded-full cursor-pointer text-[12px] font-semibold transition-colors ${
                  n === stageNo
                    ? dark
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-[#0037B0] text-white'
                    : done
                      ? dark
                        ? 'bg-[#134E4A] text-[#2DD4BF]'
                        : 'bg-[#CCFBF1] text-[#0F766E]'
                      : dark
                        ? 'bg-[#1B2A44] text-[#9DB2CC]'
                        : 'bg-[#EEF3FB] text-[#31415C]'
                }`}
              >
                {n}
                {done ? ' ✓' : ''}
              </button>
            );
          })}
        </div>
      </PageSection>

      <PageSection
        title={`${stage.stageNo}. ${isRtl ? stage.titleAr : stage.titleFr}`}
        subtitle={t('المحتوى الأصلي للاستمارة — المصطلحات الأصلية فقط، والعناصر الناقصة من المصدر معلّمة كمعلّقة.')}
      >
        <Surface>
          {stage.sections.map((section) => (
            <div key={section.id} className="w-full min-w-0 flex flex-col gap-3">
              {(section.titleFr || section.titleAr) && (
                <h3
                  className={`m-0 text-[14px] font-semibold text-start ${
                    dark ? 'text-[#DBEAFE]' : 'text-[#1E3A8A]'
                  }`}
                >
                  {isRtl ? section.titleAr ?? section.titleFr : section.titleFr}
                </h3>
              )}
              {stageItems(stage)
                .filter((i) => section.items.includes(i))
                .map((item) => (
                  <FicheItemControl
                    key={item.id}
                    item={item}
                    value={draft[item.id]}
                    dark={dark}
                    locale={locale}
                    onChange={(value) => setDraft((prev) => ({ ...prev, [item.id]: value }))}
                  />
                ))}
            </div>
          ))}
        </Surface>
      </PageSection>

      <PageSection title="حالة الاستمارة" subtitle={t('الإنهاء الصادق يتطلب تعليم كل مرحلة مكتملة صراحةً.')}>
        <Surface>
          {pending.length > 0 && (
            <InlineNotice
              tone="warning"
              text={`${t('عناصر معلّقة بانتظار المصدر (لا يُخترع لها محتوى):')} ${pending.length}`}
            />
          )}
          <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
            <ActionButton
              label={t('حفظ المسودة')}
              icon="content-save-outline"
              variant="secondary"
              onPress={onSaveDraft}
              disabled={busy || locked}
            />
            <ActionButton
              label={t('تعليم المرحلة مكتملة')}
              icon="check-circle-outline"
              variant="secondary"
              onPress={onCompleteStage}
              disabled={busy || locked}
            />
            {!locked ? (
              <ActionButton
                label={t('إنهاء الاستمارة')}
                icon="shield-lock-outline"
                onPress={onTerminate}
                disabled={busy || !allCompleted}
              />
            ) : (
              <ActionButton
                label={t('إعادة فتح الاستمارة')}
                icon="clipboard-check-outline"
                variant="secondary"
                onPress={onReopen}
                disabled={busy}
              />
            )}
          </div>
          {!allCompleted && !locked && (
            <p className={`m-0 text-[12px] text-start ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
              {t('لا يُستنتج الاكتمال تلقائياً: كل مرحلة تُعلَّم مكتملة بقرار المختص.')}
            </p>
          )}
          {fiche.reopenCount > 0 && (
            <p className={`m-0 text-[12px] text-start ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
              {t('عدد مرات إعادة الفتح (نفس السجل):')} {fiche.reopenCount}
            </p>
          )}
        </Surface>
      </PageSection>
    </WorkspaceShell>
  );
}

function FicheItemControl({
  item,
  value,
  dark,
  locale,
  onChange,
}: {
  item: FicheItem;
  value: unknown;
  dark: boolean;
  locale: 'ar' | 'fr' | 'en';
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation();
  const label = itemLabel(item, locale);
  const labelClass = `w-full min-w-0 text-[13px] font-semibold text-start ${
    dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'
  }`;

  if (item.control.kind === 'pending-list' || item.control.kind === 'pending-image') {
    return (
      <div
        className={`w-full min-w-0 rounded-[12px] border p-[10px] ${
          dark ? 'border-[#B45309]/40 bg-[#3A2A12]/60' : 'border-[#F59E0B]/40 bg-[#FFFBEB]'
        }`}
      >
        <p className={`m-0 text-[12px] font-semibold text-start ${dark ? 'text-[#FBBF24]' : 'text-[#92400E]'}`}>
          {t('عنصر معلّق — بانتظار المستند المصدر (لا يُخترع محتوى)')}
        </p>
        <p className={`m-0 mt-1 text-[12px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
          {item.control.noteFr}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 flex flex-col gap-2">
      <label className={labelClass}>
        {label}
        {item.pendingSource ? ` — ${t('معلّق (تحقق من المصدر)')}` : ''}
      </label>

      {item.control.kind === 'single' && (
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          {item.control.options.map((opt) => {
            const active = value === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange(opt.value)}
                className={`px-[10px] py-[6px] rounded-[10px] cursor-pointer text-[12px] font-semibold transition-colors ${
                  active
                    ? dark
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-[#0037B0] text-white'
                    : dark
                      ? 'bg-[#1B2A44] text-[#9DB2CC]'
                      : 'bg-[#EEF3FB] text-[#31415C]'
                }`}
              >
                {locale === 'ar' ? opt.labelAr ?? opt.labelFr : opt.labelFr}
              </button>
            );
          })}
        </div>
      )}

      {item.control.kind === 'multi' && (
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          {item.control.options.map((opt) => {
            const arr = Array.isArray(value) ? (value as string[]) : [];
            const active = arr.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange(active ? arr.filter((v) => v !== opt.value) : [...arr, opt.value])}
                className={`px-[10px] py-[6px] rounded-[10px] cursor-pointer text-[12px] font-semibold transition-colors ${
                  active
                    ? dark
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-[#0037B0] text-white'
                    : dark
                      ? 'bg-[#1B2A44] text-[#9DB2CC]'
                      : 'bg-[#EEF3FB] text-[#31415C]'
                }`}
              >
                {locale === 'ar' ? opt.labelAr ?? opt.labelFr : opt.labelFr}
              </button>
            );
          })}
        </div>
      )}

      {item.control.kind === 'text' && (
        <textarea
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          rows={2}
          className={`w-full min-w-0 rounded-[10px] border px-[10px] py-[8px] text-[13px] ${
            dark ? 'border-[#334663] bg-[#172235] text-[#F1F5F9]' : 'border-[#CBD5E1] bg-white text-[#0F172A]'
          }`}
        />
      )}

      {item.control.kind === 'number' && (
        <input
          type="number"
          dir="ltr"
          value={typeof value === 'number' || typeof value === 'string' ? String(value) : ''}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          className={`w-full min-w-0 rounded-[10px] border px-[10px] py-[8px] text-[13px] ${
            dark ? 'border-[#334663] bg-[#172235] text-[#F1F5F9]' : 'border-[#CBD5E1] bg-white text-[#0F172A]'
          }`}
        />
      )}

      {item.control.kind === 'recording' && (
        <p className={`m-0 text-[12px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
          {item.control.instructionFr}
        </p>
      )}
    </div>
  );
}
