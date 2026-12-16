import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  completeFicheEvaluation,
  createFicheEvaluation,
  fetchFicheContent,
  fetchFicheEvaluation,
  listFicheEvaluations,
  saveFicheStage,
  type FicheContentResponse,
  type FicheDetailDto,
  type FicheEvaluationDto,
  type FicheItemDto,
  type FicheStageDto,
  type FicheStageRowDto,
} from '../services/ficheApi';
import { APP_MODE } from '../state/appMode';
import {
  canCompleteFiche,
  completedStageCount,
  ficheStatutLabel,
  isFicheLocked,
  itemLabel,
  optionLabel,
  pendingItemsOf,
  sanitizeResponses,
  stageItems,
  stageRowsByNo,
} from '../state/v2Fiche';
import { ActionButton, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { Icon } from '../components/Icon';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, WorkspaceShell } from '../components/WorkspaceShell';

const IS_API_MODE = APP_MODE === 'api';

/** Bilingual option chip (single/multi). Native semantics: radio/checkbox via
 *  role + aria-checked so RTL layouts and screen readers both work. */
function OptionChip({
  label,
  selected,
  multi,
  disabled,
  onToggle,
}: {
  label: string;
  selected: boolean;
  multi: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { dark } = useTranslation();
  const base =
    'inline-flex items-center gap-2 px-[12px] py-[9px] rounded-[10px] border text-[13px] leading-[20px] text-start transition-colors';
  const tone = selected
    ? dark
      ? 'bg-[#1D3A6B] border-[#60A5FA] text-[#DBEAFE]'
      : 'bg-[#EAF0FB] border-[#0037B0] text-[#0B2F86]'
    : dark
      ? 'bg-[#172235]/70 border-[#35445A] text-[#C9D3E0] hover:border-[#60A5FA]'
      : 'bg-white/75 border-[rgba(116,118,134,0.35)] text-[#33415C] hover:border-[#0037B0]';
  return (
    <button
      type="button"
      role={multi ? 'checkbox' : 'radio'}
      aria-checked={selected}
      disabled={disabled}
      onClick={onToggle}
      className={`${base} ${tone} ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        aria-hidden
        className={`inline-block w-[9px] h-[9px] rounded-full ${multi && !selected ? 'rounded-[3px]' : ''} ${
          selected ? 'bg-current' : 'border border-current opacity-60'
        }`}
      />
      <span>{label}</span>
    </button>
  );
}

/** One original fiche item, rendered from the backend content verbatim. */
function FicheItemControl({
  item,
  value,
  locale,
  disabled,
  onChange,
}: {
  item: FicheItemDto;
  value: unknown;
  locale: 'ar' | 'fr' | 'en';
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const { t } = useTranslation();
  const label = itemLabel(item.labelFr, item.labelAr, locale);

  if (item.control.kind === 'pending-list' || item.control.kind === 'pending-image') {
    return (
      <div className="w-full min-w-0 flex flex-col gap-2">
        <span className={`font-semibold text-[13px] leading-[21px] text-start ${'text-[#0F172A]'}`}>{label}</span>
        <InlineNotice text={`${t('عنصر أصلي في انتظار الوثيقة المصدر من العميل — لا يُخترع أي محتوى.')}${item.control.noteFr ? ` — ${item.control.noteFr}` : ''}`} tone="warning" />
      </div>
    );
  }

  if (item.control.kind === 'recording') {
    return (
      <div className="w-full min-w-0 flex flex-col gap-2">
        <span className={`font-semibold text-[13px] leading-[21px] text-start ${'text-[#0F172A]'}`}>{label}</span>
        <p className={`text-[13px] leading-[21px] text-start m-0 ${'text-[#33415C]'}`} dir="auto">
          {item.control.instructionFr}
        </p>
        <InlineNotice
          text={t('تسجيل الصوت لهذه المهمة يمر عبر مسار التسجيل الحالي المرتبط بالتقييمات؛ ربط التسجيلات بورقة التقييم V2 يتطلب نقاط نهاية قيد الإنجاز — لا يوجد زر تسجيل وهمي هنا.')}
          tone="info"
        />
      </div>
    );
  }

  if (item.control.kind === 'single' || item.control.kind === 'multi') {
    const multi = item.control.kind === 'multi';
    const selected: string[] = multi
      ? Array.isArray(value)
        ? (value as string[])
        : []
      : typeof value === 'string'
        ? [value]
        : [];
    return (
      <div className="w-full min-w-0 flex flex-col gap-2">
        <span className={`font-semibold text-[13px] leading-[21px] text-start ${'text-[#0F172A]'}`}>{label}</span>
        <div className="flex flex-row flex-wrap gap-2" role="group" aria-label={label}>
          {item.control.options.map((opt) => (
            <OptionChip
              key={opt.value}
              label={optionLabel(opt, locale)}
              multi={multi}
              selected={selected.includes(opt.value)}
              disabled={disabled}
              onToggle={() => {
                if (multi) {
                  const next = selected.includes(opt.value)
                    ? selected.filter((v) => v !== opt.value)
                    : [...selected, opt.value];
                  onChange(next);
                } else {
                  onChange(selected[0] === opt.value ? '' : opt.value);
                }
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (item.control.kind === 'number') {
    return (
      <div className="w-full min-w-0">
        <FormTextField
          label={label}
          value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
          onChange={(v) => onChange(v)}
          inputType="number"
          editable={!disabled}
          helper={item.control.unit ? `${t('الوحدة')}: ${item.control.unit}` : undefined}
        />
      </div>
    );
  }

  // text
  return (
    <div className="w-full min-w-0">
      <FormTextField
        label={label}
        value={typeof value === 'string' ? value : ''}
        onChange={(v) => onChange(v)}
        multiline={item.control.multiline}
        editable={!disabled}
      />
    </div>
  );
}

/** V2 fiche list for one patient (Stage 1 — draft list, creation, resumption). */
export function FicheListScreen() {
  const { patientId = '' } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [rows, setRows] = useState<FicheEvaluationDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!IS_API_MODE || !patientId) {
      setRows([]);
      return;
    }
    let alive = true;
    listFicheEvaluations(patientId)
      .then((r) => alive && setRows(r))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [patientId]);

  const onCreate = useCallback(async () => {
    setError(null);
    setCreating(true);
    try {
      const created = await createFicheEvaluation(patientId);
      navigate(`/patients/${encodeURIComponent(patientId)}/fiche/${encodeURIComponent(created.id)}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreating(false);
    }
  }, [navigate, patientId]);

  return (
    <WorkspaceShell title="ورقة التقييم الأصلية (12 مرحلة)" activeKey="patients" backHref={`/patients/${encodeURIComponent(patientId)}`}>
      <PageSection title="أوراق التقييم" subtitle="البروتوكول الأصلي الكامل بترتيبه الأصلي — حفظ المسودات واستكمالها منفصل عن الاعتماد السريري.">
        {!IS_API_MODE && <InlineNotice text={t('وضع العرض التجريبي — لا توجد خدمة خلفية موصولة؛ لا تُعرض بيانات وهمية.')} tone="info" />}
        {error && <InlineNotice text={error} tone="warning" />}
        <div className="flex flex-row flex-wrap gap-2">
          <ActionButton
            label="بدء ورقة تقييم جديدة"
            icon="clipboard-text-outline"
            disabled={!IS_API_MODE || !patientId || creating}
            onPress={() => void onCreate()}
          />
        </div>
        {rows && rows.length === 0 && <InlineNotice text={t('لا توجد أوراق تقييم مسجلة لهذا الملف.')} tone="info" />}
        {rows && rows.length > 0 && (
          <div className="w-full min-w-0 flex flex-col gap-2">
            {rows.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => navigate(`/patients/${encodeURIComponent(patientId)}/fiche/${encodeURIComponent(r.id)}`)}
                className={`w-full min-w-0 flex flex-row items-center justify-between gap-3 px-4 py-3 rounded-[12px] border text-start ${
                  'bg-white/75 border-[rgba(116,118,134,0.35)] hover:border-[#0037B0]'
                }`}
              >
                <span className="font-medium text-[13px]">
                  {new Date(r.dateEvaluation).toLocaleDateString()} — {ficheStatutLabel(r.statut, t)}
                </span>
                <span className="flex flex-row items-center gap-1 text-[12px] opacity-80">
                  {isFicheLocked(r.statut) ? t('منتهية — للقراءة') : t('متابعة التحرير')}
                  <Icon name="chevron-left" size={15} />
                </span>
              </button>
            ))}
          </div>
        )}
      </PageSection>
    </WorkspaceShell>
  );
}

/** V2 fiche runner (Stage 1 — the 12 original stages, draft/resume/complete). */
export function FicheRunnerScreen() {
  const { patientId = '', ficheId = '' } = useParams<{ patientId: string; ficheId: string }>();
  const { t, locale } = useTranslation();
  const [content, setContent] = useState<FicheContentResponse | null>(null);
  const [detail, setDetail] = useState<FicheDetailDto | null>(null);
  const [rows, setRows] = useState<FicheStageRowDto[]>([]);
  const [currentStageNo, setCurrentStageNo] = useState<number>(1);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [completeConfirm, setCompleteConfirm] = useState(false);
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    if (!IS_API_MODE || !ficheId) return;
    let alive = true;
    Promise.all([fetchFicheContent(), fetchFicheEvaluation(ficheId)])
      .then(([c, d]) => {
        if (!alive) return;
        setContent(c);
        setDetail(d);
        setRows(d.stages);
        const firstIncomplete = c.stages.find((s) => !d.stages.find((r) => r.stageNo === s.stageNo && r.completed));
        setCurrentStageNo(firstIncomplete?.stageNo ?? 1);
      })
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [ficheId]);

  const stage: FicheStageDto | undefined = content?.stages.find((s) => s.stageNo === currentStageNo);
  const savedRow = stageRowsByNo(rows).get(currentStageNo);

  // Seed the local draft from the saved row when entering a stage.
  useEffect(() => {
    setDraft({ ...(savedRow?.responses ?? {}) });
    setSaveState('idle');
    setSaveError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStageNo, savedRow?.updatedAt]);

  const locked = detail ? isFicheLocked(detail.statut) : false;

  const persist = useCallback(
    async (completed: boolean) => {
      if (!stage) return;
      const sanitized = sanitizeResponses(stage, draft);
      setSaveState('saving');
      setSaveError(null);
      try {
        await saveFicheStage(ficheId, stage.stageNo, sanitized, completed);
        setRows((prev) => {
          const others = prev.filter((r) => r.stageNo !== stage.stageNo);
          return [...others, { stageNo: stage.stageNo, stageKey: stage.key, responses: sanitized, completed, updatedAt: new Date().toISOString() }];
        });
        setSaveState('saved');
      } catch (e) {
        setSaveState('error');
        setSaveError((e as Error).message);
      }
    },
    [draft, ficheId, stage],
  );

  const onCompleteFiche = useCallback(async () => {
    setCompleting(true);
    try {
      const updated = await completeFicheEvaluation(ficheId);
      setDetail((prev) => (prev ? { ...prev, statut: updated.statut, completedAt: updated.completedAt } : prev));
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setCompleting(false);
    }
  }, [ficheId]);

  const chrome = (children: ReactNode) => (
    <WorkspaceShell title="ورقة التقييم الأصلية (12 مرحلة)" activeKey="patients" backHref={`/patients/${encodeURIComponent(patientId)}/fiche`}>
      {children}
    </WorkspaceShell>
  );
  if (!IS_API_MODE) {
    return chrome(<InlineNotice text={t('وضع العرض التجريبي — ورقة التقييم V2 تعمل مع الخادم فقط؛ لا تُعرض بيانات وهمية.')} tone="info" />);
  }
  if (loadError) return chrome(<InlineNotice text={loadError} tone="warning" />);
  if (!content || !detail) return chrome(<InlineNotice text={t('جارٍ التحميل...')} tone="info" />);

  const pendingCount = pendingItemsOf(content).length;
  const completedCount = completedStageCount(rows);
  const stageCompleted = savedRow?.completed ?? false;

  return chrome(
    <div className="w-full min-w-0 flex flex-col gap-4">
      <PageSection
        title={itemLabel(
          content.stages.find((s) => s.stageNo === currentStageNo)?.titleFr ?? '',
          content.stages.find((s) => s.stageNo === currentStageNo)?.titleAr,
          locale,
        )}
        subtitle={`${t('المرحلة')} ${currentStageNo} / 12 — ${t('مراحل مكتملة')}: ${completedCount}/12`}
      >
        {locked && <InlineNotice text={t('ورقة التقييم منتهية — للقراءة فقط. ابدأ ورقة جديدة لإعادة التقييم. الاكتمال ليس اعتماداً سريرياً.')} tone="info" />}
        {pendingCount > 0 && (
          <InlineNotice
            text={`${t('عناصر في انتظار الوثيقة المصدر من العميل (قوائم الصفحات غير المتوفرة، الصور الأصلية)')}: ${pendingCount} — ${t('لا يُخترع أي محتوى.')}`}
            tone="warning"
          />
        )}
        {/* Stage stepper — original order, honest completion state */}
        <div className="flex flex-row flex-wrap gap-2">
          {content.stages.map((s) => {
            const done = stageRowsByNo(rows).get(s.stageNo)?.completed ?? false;
            const active = s.stageNo === currentStageNo;
            return (
              <button
                key={s.stageNo}
                type="button"
                disabled={locked}
                onClick={() => setCurrentStageNo(s.stageNo)}
                className={`inline-flex items-center gap-1 px-[10px] py-[7px] rounded-[10px] border text-[12px] ${
                  active
                    ? 'bg-[#0037B0] border-[#0037B0] text-white'
                    : done
                      ? 'bg-[#EAF7F3] border-[#0F766E] text-[#0F766E]'
                      : 'bg-white/75 border-[rgba(116,118,134,0.35)] text-[#33415C]'
                } ${locked && !active ? 'opacity-60' : ''}`}
                aria-current={active ? 'step' : undefined}
              >
                {done && <Icon name="check" size={13} />}
                {s.stageNo}
              </button>
            );
          })}
        </div>
      </PageSection>

      {stage && (
        <PageSection title={t('عناصر المرحلة')} subtitle={t('الصياغة الأصلية للفورم محفوظة كما هي (فرنسي/عربي).')}>
          <div className="w-full min-w-0 flex flex-col gap-5">
            {stage.sections.map((section) => (
              <div key={section.id} className="w-full min-w-0 flex flex-col gap-3">
                {(section.titleFr || section.titleAr) && (
                  <h3 className={`m-0 font-semibold text-[14px] leading-[22px] text-start ${'text-[#0B2F86]'}`}>
                    {itemLabel(section.titleFr ?? '', section.titleAr, locale)}
                  </h3>
                )}
                {stageItems({ ...stage, sections: [section] }).map((item) => (
                  <FicheItemControl
                    key={item.id}
                    item={item}
                    value={draft[item.id]}
                    locale={locale}
                    disabled={locked}
                    onChange={(v) => setDraft((prev) => ({ ...prev, [item.id]: v }))}
                  />
                ))}
              </div>
            ))}
          </div>
        </PageSection>
      )}

      <PageSection title={t('الحفظ والاستكمال')} subtitle={t('حفظ المسودة يختلف عن الاعتماد السريري — كل مرحلة تُحفظ وتُستأنف بشكل مستقل.')}>
        {saveError && <InlineNotice text={saveError} tone="warning" />}
        {saveState === 'saved' && <InlineNotice text={t('حُفظت المسودة على الخادم.')} tone="success" />}
        <div className="flex flex-row flex-wrap gap-2">
          <ActionButton
            label={t('حفظ التقدم')}
            icon="content-save-outline"
            disabled={locked || saveState === 'saving'}
            onPress={() => void persist(stageCompleted)}
          />
          <ActionButton
            label={stageCompleted ? t('إلغاء اكتمال المرحلة') : t('تحديد المرحلة كمكتملة')}
            icon="check-circle-outline"
            variant="secondary"
            disabled={locked || saveState === 'saving'}
            onPress={() => void persist(!stageCompleted)}
          />
          <ActionButton
            label={t('المرحلة السابقة')}
            icon="chevron-right"
            variant="quiet"
            disabled={locked || currentStageNo <= 1}
            onPress={() => setCurrentStageNo((n) => Math.max(1, n - 1))}
          />
          <ActionButton
            label={t('المرحلة التالية')}
            icon="chevron-left"
            variant="quiet"
            disabled={locked || currentStageNo >= 12}
            onPress={() => setCurrentStageNo((n) => Math.min(12, n + 1))}
          />
        </div>
        {!locked && (
          <div className="w-full min-w-0 flex flex-col gap-2">
            <label className="flex flex-row items-center gap-2 text-[13px] text-start">
              <input type="checkbox" checked={completeConfirm} onChange={(e) => setCompleteConfirm(e.target.checked)} />
              {t('أؤكد أن جميع المراحل الـ12 اكتملت وأن أرغب في إنهاء ورقة التقييم (للقراءة بعد الإنهاء).')}
            </label>
            <ActionButton
              label={t('إنهاء ورقة التقييم')}
              icon="clipboard-check-outline"
              disabled={!canCompleteFiche(content, rows) || !completeConfirm || completing}
              onPress={() => void onCompleteFiche()}
            />
            {!canCompleteFiche(content, rows) && (
              <span className="text-[12px] text-start opacity-80">
                {t('يتطلب الإنهاء تحديد جميع المراحل الـ12 كمكتملة')} — {completedCount}/12
              </span>
            )}
          </div>
        )}
      </PageSection>
    </div>
  );
}
