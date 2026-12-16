import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import {
  analyzeProfile,
  decideCorrespondence,
  decideProfilingResult,
  fetchCorrespondences,
  fetchDictionary,
  fetchPatientSignes,
  fetchProfilingResult,
  fetchProfilingResults,
  type AnalyzeResponse,
  type CorrespondenceDto,
  type DictionaryResponse,
  type ProfilingResultDetailDto,
  type ProfilingResultRowDto,
} from '../services/profilingApi';
import { listFicheEvaluations, type FicheEvaluationDto } from '../services/ficheApi';
import { APP_MODE } from '../state/appMode';
import {
  ANALYZE_BUTTON_LABEL_AR,
  ANALYZE_BUTTON_LABEL_FR,
  buildDecisionPayload,
  countValidatedPositiveEvidence,
  engineText,
  groupCorrespondencesByType,
  resultUndecided,
  sortProposalsForDisplay,
  statutProfilLabel,
} from '../state/v2Profiling';
import { ActionButton, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, WorkspaceShell } from '../components/WorkspaceShell';

const IS_API_MODE = APP_MODE === 'api';

function StatutBadge({ statut }: { statut: string }) {
  const label = statut === 'VALIDATED' ? 'مُنشَّط' : statut === 'REJECTED' ? 'مرفوض' : statut === 'PENDING_VALIDATION' ? 'في انتظار الاعتماد' : statut;
  const tone =
    statut === 'VALIDATED'
      ? 'bg-[#EAF7F3] border-[#0F766E] text-[#0F766E]'
      : statut === 'REJECTED'
        ? 'bg-[#FFF3F1] border-[#B42318] text-[#B42318]'
        : 'bg-[#FFF7E6] border-[#B45309] text-[#B45309]';
  return <span className={`inline-flex px-2 py-[3px] rounded-[8px] border text-[11px] ${tone}`}>{label}</span>;
}

function CompatibilityBadge({ compatibility }: { compatibility: 'STRONG' | 'MODERATE' }) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex px-2 py-[3px] rounded-[8px] border text-[11px] ${
        compatibility === 'STRONG' ? 'bg-[#EAF7F3] border-[#0F766E] text-[#0F766E]' : 'bg-[#EAF0FB] border-[#0037B0] text-[#0B2F86]'
      }`}
    >
      {compatibility === 'STRONG' ? t('توافق قوي') : t('توافق متوسط')}
    </span>
  );
}

/**
 * V2 profiling interface (Stage 3):
 *  - documented-correspondence activation workflow (engine-inactive mappings);
 *  - the exact mandated analyze button wired to the real backend engine;
 *  - full transparent proposal display (evidence, missing, contradictions);
 *  - orthophoniste validation (Valider / Modifier / Refuser + commentaire)
 *    stored SEPARATELY from the proposal, with the validation history.
 */
export function ProfilingScreen() {
  const { patientId = '' } = useParams<{ patientId: string }>();
  const { t, locale } = useTranslation();
  const [dictionary, setDictionary] = useState<DictionaryResponse | null>(null);
  const [correspondences, setCorrespondences] = useState<CorrespondenceDto[] | null>(null);
  const [signesCount, setSignesCount] = useState<number | null>(null);
  const [fiches, setFiches] = useState<FicheEvaluationDto[]>([]);
  const [results, setResults] = useState<ProfilingResultRowDto[]>([]);
  const [selectedFicheId, setSelectedFicheId] = useState<string>('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [detail, setDetail] = useState<ProfilingResultDetailDto | null>(null);
  const [typeFinal, setTypeFinal] = useState<string>('');
  const [commentaire, setCommentaire] = useState<string>('');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [corrError, setCorrError] = useState<string | null>(null);
  const [showCorrespondences, setShowCorrespondences] = useState(false);

  const reloadResults = useCallback(async () => {
    const [r, s] = await Promise.all([fetchProfilingResults(patientId), fetchPatientSignes(patientId)]);
    setResults(r);
    setSignesCount(countValidatedPositiveEvidence(s));
  }, [patientId]);

  useEffect(() => {
    if (!IS_API_MODE || !patientId) return;
    let alive = true;
    Promise.all([fetchDictionary(), fetchCorrespondences(), reloadResults(), listFicheEvaluations(patientId)])
      .then(([d, c, , f]) => {
        if (!alive) return;
        setDictionary(d);
        setCorrespondences(c.correspondences);
        setFiches(f);
      })
      .catch((e: Error) => alive && setAnalyzeError(e.message));
    return () => {
      alive = false;
    };
  }, [patientId, reloadResults]);

  const corrGroups = useMemo(() => groupCorrespondencesByType(correspondences ?? []), [correspondences]);
  const pendingCorrCount = (correspondences ?? []).filter((c) => c.statutValidation === 'PENDING_VALIDATION').length;

  const runAnalysis = useCallback(async () => {
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const response = await analyzeProfile(patientId, selectedFicheId || undefined);
      setAnalysis(response);
      const d = await fetchProfilingResult(response.resultId);
      setDetail(d);
      await reloadResults();
    } catch (e) {
      setAnalyzeError((e as Error).message);
    } finally {
      setAnalyzing(false);
    }
  }, [patientId, reloadResults, selectedFicheId]);

  const decideCorr = useCallback(async (id: string, decision: 'VALIDATED' | 'REJECTED') => {
    setCorrError(null);
    try {
      await decideCorrespondence(id, decision);
      const c = await fetchCorrespondences();
      setCorrespondences(c.correspondences);
    } catch (e) {
      setCorrError((e as Error).message);
    }
  }, []);

  const submitDecision = useCallback(
    async (action: 'VALIDATE' | 'MODIFY' | 'REFUSE') => {
      if (!analysis) return;
      const built = buildDecisionPayload(action, typeFinal || null, commentaire);
      if (!built.ok) {
        setDecisionError(built.error);
        return;
      }
      setDeciding(true);
      setDecisionError(null);
      try {
        await decideProfilingResult(analysis.resultId, built.payload);
        const d = await fetchProfilingResult(analysis.resultId);
        setDetail(d);
        await reloadResults();
      } catch (e) {
        setDecisionError((e as Error).message);
      } finally {
        setDeciding(false);
      }
    },
    [analysis, commentaire, reloadResults, typeFinal],
  );

  const chrome = (children: ReactNode) => (
    <WorkspaceShell title="التنميط السريري V2" activeKey="patients" backHref={`/patients/${encodeURIComponent(patientId)}`}>
      {children}
    </WorkspaceShell>
  );
  if (!IS_API_MODE) {
    return chrome(<InlineNotice text={t('وضع العرض التجريبي — محرك التنميط يعمل مع الخادم فقط؛ لا تُعرض نتائج وهمية.')} tone="info" />);
  }
  if (!dictionary || correspondences === null) {
    return chrome(<InlineNotice text={analyzeError ?? t('جارٍ التحميل...')} tone={analyzeError ? 'warning' : 'info'} />);
  }

  const suggestion = analysis?.suggestion ?? null;
  const undecided = detail ? resultUndecided(detail.statutProfil) : false;

  return chrome(
    <div className="w-full min-w-0 flex flex-col gap-4">
      <PageSection title="التحليل والنتائج" subtitle="قاموس موحد + مراسيم موثقة + محرك قواعد شفاف — دعم قرار وليس تشخيصاً؛ القرار النهائي للمختص.">
        <InlineNotice
          text={`${t('علامات مُتحقق منها كدليل إيجابي')}: ${signesCount ?? '…'} — ${t('المراسيم غير المُنشَّطة تبقى غير مفعّلة للاستخدام السريري')}: ${pendingCorrCount}`}
          tone="info"
        />
        <div className="w-full min-w-0 flex flex-col gap-2">
          <div className="flex flex-row flex-wrap items-end gap-2">
            <div className="min-w-[240px]">
              <label className={`font-semibold text-[13px] ${'text-[#0F172A]'}`}>{t('ربط بورقة تقييم (اختياري — لسياق AMR/SMR)')}</label>
              <select
                aria-label={t('ربط بورقة تقييم')}
                value={selectedFicheId}
                onChange={(e) => setSelectedFicheId(e.target.value)}
                className={`w-full mt-1 px-[10px] py-[8px] rounded-[10px] border text-[13px] ${'bg-white/85 text-[#161C22] border-[rgba(116,118,134,0.35)]'}`}
              >
                <option value="">{t('بدون ربط')}</option>
                {fiches.map((f) => (
                  <option key={f.id} value={f.id}>
                    {new Date(f.dateEvaluation).toLocaleDateString()} — {f.statut}
                  </option>
                ))}
              </select>
            </div>
            {/* The EXACT mandated button label (spec Phase 10 B) — the French
                label stays verbatim in every locale, beside the Arabic label. */}
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void runAnalysis()}
              className={`inline-flex flex-col items-start px-4 py-[10px] rounded-[12px] text-white bg-[#0037B0] hover:bg-[#0B2F86] disabled:opacity-60`}
            >
              <span className="font-semibold text-[14px] leading-[22px]">{ANALYZE_BUTTON_LABEL_AR}</span>
              <span className="text-[12px] leading-[18px] opacity-90" dir="ltr">
                {ANALYZE_BUTTON_LABEL_FR}
              </span>
            </button>
          </div>
          {analyzeError && <InlineNotice text={analyzeError} tone="warning" />}
        </div>
      </PageSection>

      {suggestion && (
        <PageSection title={t('نتيجة التحليل')} subtitle={engineText(suggestion.summary, locale)}>
          {suggestion.indeterminate && suggestion.indeterminateLabel && (
            <InlineNotice text={suggestion.indeterminateLabel} tone="warning" />
          )}
          {suggestion.proposals.length > 0 && (
            <div className="w-full min-w-0 flex flex-col gap-3">
              {sortProposalsForDisplay(suggestion.proposals).map((p) => (
                <div key={p.typeId} className="w-full min-w-0 flex flex-col gap-2 px-4 py-3 rounded-[12px] border bg-white/80 border-[rgba(116,118,134,0.35)]">
                  <div className="flex flex-row flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[14px] text-start" dir="auto">
                      {p.typeId} — {locale === 'ar' ? p.nomAr : p.nomFr}
                    </span>
                    <CompatibilityBadge compatibility={p.compatibility} />
                  </div>
                  <p className="m-0 text-[12px] leading-[20px] text-start opacity-90">
                    {t('الفئات')}: {p.categoriesSpannues.join(', ')} · {t('قاعدة')}: v{p.ruleVersion} · {p.referenceKey}
                  </p>
                  <div className="text-[13px] text-start">
                    <strong>{t('العلامات الداعمة (مُتحقق منها)')}:</strong>
                    <ul className="m-0 pe-5 list-disc">
                      {p.signesSoutenant.map((s) => (
                        <li key={s.signId}>
                          {s.signId} — {s.nomFr}
                          {s.sourcesObservation.length > 0 && <span className="opacity-75"> ({s.sourcesObservation.join(', ')})</span>}
                          {s.sharedWith.length > 0 && (
                            <span className="opacity-75"> · {t('مشترك مع')}: {s.sharedWith.join(', ')}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {p.signesAbsents.length > 0 && (
                    <p className="m-0 text-[13px] text-start">
                      <strong>{t('علامات موثقة ظاهرة الغياب')}:</strong> {p.signesAbsents.map((s) => `${s.signId} — ${s.nomFr}`).join('؛ ')}
                    </p>
                  )}
                  {p.signesNonEvalues.length > 0 && (
                    <p className="m-0 text-[13px] text-start">
                      <strong>{t('غير مُقيَّم أو بانتظار التأكيد')}:</strong> {p.signesNonEvalues.map((s) => `${s.signId} — ${s.nomFr}`).join('؛ ')}
                    </p>
                  )}
                  {p.conditionsCliniques.amrSmr && (
                    <p className="m-0 text-[13px] text-start">
                      <strong>{t('شرط AMR/SMR الموثق')}:</strong> {p.conditionsCliniques.amrSmr}
                    </p>
                  )}
                  <p className="m-0 text-[12px] leading-[20px] text-start opacity-90" dir="auto">
                    {engineText(p.justification, locale)}
                  </p>
                </div>
              ))}
            </div>
          )}
          {suggestion.mixedPossibility && (
            <InlineNotice text={engineText(suggestion.mixedPossibility.note, locale)} tone="info" />
          )}
          {suggestion.insuffisants.length > 0 && (
            <div className="text-[13px] text-start">
              <strong>{t('أنماط بدليل غير كافٍ')}:</strong>
              <ul className="m-0 pe-5 list-disc">
                {suggestion.insuffisants.map((i) => (
                  <li key={i.typeId}>
                    {i.typeId} — {i.nomFr}: {i.raison}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {suggestion.elementsAConfirmer.length > 0 && (
            <div className="text-[13px] text-start">
              <strong>{t('عناصر بانتظار التأكيد (ليست دليلاً)')}:</strong>{' '}
              {suggestion.elementsAConfirmer.map((e) => `${e.signId} — ${e.nomFr}`).join('؛ ')}
            </div>
          )}
          {suggestion.donneesManquantes.length > 0 && (
            <div className="text-[13px] text-start">
              <strong>{t('معلومات ناقصة')}:</strong>{' '}
              {suggestion.donneesManquantes.map((d) => `${d.signId} — ${d.nomFr} (${d.typeIds.join(', ')})`).join('؛ ')}
            </div>
          )}
          {suggestion.signesHorsCorrespondances.length > 0 && (
            <div className="text-[13px] text-start">
              <strong>{t('علامات خارج المراسيم المُنشَّطة')}:</strong>{' '}
              {suggestion.signesHorsCorrespondances.map((s) => `${s.signId} — ${s.nomFr}`).join('؛ ')}
            </div>
          )}
          {suggestion.amrSmrContext && (
            <p className="m-0 text-[12px] text-start opacity-90">
              {t('سياق AMR/SMR (لا يؤثر على الاقتراح)')}: {JSON.stringify(suggestion.amrSmrContext)}
            </p>
          )}
          <p className="m-0 text-[12px] leading-[20px] text-start opacity-90" dir="auto">
            {engineText(suggestion.disclaimer, locale)}
          </p>
        </PageSection>
      )}

      {detail && (
        <PageSection title={t('الاعتماد المهني للنتيجة')} subtitle={t('الاقتراح وقرار المختص يُخزنان بشكل منفصل؛ كل انتقال موثق في السجل.')}>
          <div className="flex flex-row flex-wrap items-center gap-2 text-[13px]">
            <span className="font-semibold">{t('الحالة')}:</span>
            <span>{statutProfilLabel(detail.statutProfil)}</span>
            {detail.typeFinal && <span>· {t('النوع النهائي')}: {detail.typeFinal}</span>}
            {detail.commentaire && <span>· {detail.commentaire}</span>}
          </div>
          {undecided && (
            <div className="w-full min-w-0 flex flex-col gap-2">
              <div className="min-w-[240px]">
                <label className={`font-semibold text-[13px] ${'text-[#0F172A]'}`}>{t('النوع النهائي (للاعتماد أو التعديل)')}</label>
                <select
                  aria-label={t('النوع النهائي')}
                  value={typeFinal}
                  onChange={(e) => setTypeFinal(e.target.value)}
                  className={`w-full mt-1 px-[10px] py-[8px] rounded-[10px] border text-[13px] ${'bg-white/85 text-[#161C22] border-[rgba(116,118,134,0.35)]'}`}
                >
                  <option value="">{t('اختر النوع…')}</option>
                  {dictionary.types.map((ty) => (
                    <option key={ty.typeId} value={ty.typeId}>
                      {ty.typeId} — {locale === 'ar' ? ty.nomAr : ty.nomFr}
                    </option>
                  ))}
                </select>
              </div>
              <FormTextField label={t('تعليق المختص')} value={commentaire} onChange={setCommentaire} multiline editable={!deciding} />
              {decisionError && <InlineNotice text={decisionError} tone="warning" />}
              <div className="flex flex-row flex-wrap gap-2">
                <ActionButton label={t('اعتماد النمط')} icon="shield-check-outline" disabled={deciding} onPress={() => void submitDecision('VALIDATE')} />
                <ActionButton label={t('تعديل النمط')} icon="pencil-outline" variant="secondary" disabled={deciding} onPress={() => void submitDecision('MODIFY')} />
                <ActionButton label={t('رفض الاقتراح')} icon="close-circle" variant="danger" disabled={deciding} onPress={() => void submitDecision('REFUSE')} />
              </div>
            </div>
          )}
          <div className="text-[13px] text-start">
            <strong>{t('سجل التحقق')}:</strong>
            <ul className="m-0 pe-5 list-disc">
              {detail.history.map((h, idx) => (
                <li key={`${h.action}-${idx}`}>
                  {h.action} {h.fromStatut ? `(${h.fromStatut} → ${h.toStatut ?? ''})` : ''} — {new Date(h.createdAt).toLocaleString()}
                  {h.commentaire ? ` — ${h.commentaire}` : ''}
                </li>
              ))}
              {detail.signHistory.slice(0, 12).map((h, idx) => (
                <li key={`sign-${idx}`}>
                  {h.action} · {h.signId} {h.fromStatut ? `(${h.fromStatut} → ${h.toStatut ?? ''})` : ''} — {new Date(h.createdAt).toLocaleString()}
                </li>
              ))}
            </ul>
          </div>
        </PageSection>
      )}

      <PageSection
        title={t('سجل النتائج السابقة')}
        subtitle={t('كل تحليل يُحفظ مع تفسيره الكامل؛ الاقتراح لا يُستبدل بقرار المختص.')}
      >
        {results.length === 0 && <InlineNotice text={t('لا توجد نتائج تحليل محفوظة بعد.')} tone="info" />}
        <div className="w-full min-w-0 flex flex-col gap-2">
          {results.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                fetchProfilingResult(r.id)
                  .then((d) => {
                    setDetail(d);
                    setAnalysis({ resultId: r.id, statutProfil: d.statutProfil, suggestion: d.justification });
                  })
                  .catch((e: Error) => setDecisionError(e.message));
              }}
              className="w-full min-w-0 flex flex-row items-center justify-between gap-3 px-4 py-3 rounded-[12px] border bg-white/75 border-[rgba(116,118,134,0.35)] hover:border-[#0037B0] text-start"
            >
              <span className="text-[13px]">
                {new Date(r.dateProfilage).toLocaleString()} — {statutProfilLabel(r.statutProfil)}
                {r.typePropose ? ` · ${t('مقترح')}: ${r.typePropose}` : ''}
                {r.typeFinal ? ` · ${t('نهائي')}: ${r.typeFinal}` : ''}
              </span>
              <span className="text-[12px] opacity-80">{t('عرض التفسير الكامل')}</span>
            </button>
          ))}
        </div>
      </PageSection>

      <PageSection
        title={t('المراسيم الموثقة (سير العمل: تفعيل مسؤول)')}
        subtitle={t('كل مراسيم تبقى غير مفعّلة للاستخدام السريري حتى يعتمدها المختص المسؤول — لا تُعرض الأنماط في واجهة اختيار العلامات، فقط هنا.')}
      >
        <ActionButton
          label={showCorrespondences ? t('إخفاء المراسيم') : t('عرض المراسيم الموثقة (إدارة التفعيل)')}
          icon="source-branch"
          variant="secondary"
          onPress={() => setShowCorrespondences((v) => !v)}
        />
        {corrError && <InlineNotice text={corrError} tone="warning" />}
        {showCorrespondences &&
          corrGroups.map((g) => (
            <div key={g.typeId} className="w-full min-w-0 flex flex-col gap-2">
              <h3 className="m-0 font-semibold text-[13px] text-start">
                {g.typeId} — {locale === 'ar' ? g.typeNomAr : g.typeNomFr} <span className="opacity-75">({g.rows.length})</span>
              </h3>
              {g.rows.map((c) => (
                <div key={c.id} className="flex flex-row flex-wrap items-center justify-between gap-2 text-[13px] px-3 py-2 rounded-[10px] border bg-white/70 border-[rgba(116,118,134,0.35)]">
                  <span dir="auto">
                    {c.signId} — {c.nomFr} <span className="opacity-70">({c.categorie})</span>
                  </span>
                  <span className="flex flex-row items-center gap-2">
                    <StatutBadge statut={c.statutValidation} />
                    {c.statutValidation === 'PENDING_VALIDATION' && (
                      <>
                        <ActionButton label={t('تفعيل')} icon="check" variant="secondary" onPress={() => void decideCorr(c.id, 'VALIDATED')} />
                        <ActionButton label={t('رفض')} icon="close" variant="danger" onPress={() => void decideCorr(c.id, 'REJECTED')} />
                      </>
                    )}
                  </span>
                </div>
              ))}
            </div>
          ))}
      </PageSection>
    </div>,
  );
}
