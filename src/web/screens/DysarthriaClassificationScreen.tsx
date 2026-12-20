import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../services/api';
import {
  classificationApi,
  ClassificationApiError,
  type ClassificationStateDto,
  type DecisionKind,
  type EngineSuggestionDto,
  type FindingsEntryDto,
  type SignStatusValue,
} from '../services/classificationApi';
import {
  ASSESSMENT_DOMAINS,
  CATEGORY_LABELS,
  CLASSIFICATION_TYPES,
  REFERENCE_LABELS,
  SIGN_CATALOGUE,
  TYPE_DISPLAY_NAMES,
  buildSignsFromBackend,
  displayTypeLabel,
  signByCode,
  type SignDef,
  type UnifiedDomainCode,
} from '../state/dysarthriaCatalogue';
import { APP_MODE } from '../state/appMode';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { ActionButton, InlineNotice } from '../components/ClinicalControls';
import { Icon } from '../components/Icon';
import { useTranslation } from '../components/LocaleHelpers';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';

const IS_API_MODE = APP_MODE === 'api';

/** Per-sign recorded finding (status + optional note), keyed by sign code. */
export interface FindingEntry {
  status: SignStatusValue;
  notes: string;
}

export type FindingsMap = Record<string, FindingEntry>;

const STATUSES: SignStatusValue[] = ['OBSERVED', 'ABSENT_AFTER_ASSESSMENT', 'NOT_EVALUATED', 'UNKNOWN'];

export const STATUS_LABEL_KEYS: Record<SignStatusValue, string> = {
  OBSERVED: 'مُلاحَظة',
  ABSENT_AFTER_ASSESSMENT: 'غائبة بعد الفحص',
  NOT_EVALUATED: 'لم تُقيَّم',
  UNKNOWN: 'غير معروف',
};

const DOMAIN_LABEL_KEYS: Record<string, string> = {
  respiration: 'التنفس',
  phonation: 'الصوت والحنجرة',
  articulation: 'النطق',
  resonance: 'الرنين',
  prosody: 'التنغيم والسرعة',
  'oral-motor': 'الفحص الفمي الحركي',
};

export const COMPATIBILITY_LABEL_KEYS: Record<string, string> = {
  STRONG: 'توافق قوي',
  MODERATE: 'توافق متوسط',
  WEAK: 'توافق ضعيف',
  INSUFFICIENT: 'أدلة غير كافية',
};

export const DECISION_KIND_LABEL_KEYS: Record<string, string> = {
  ENGINE_CONFIRMED: 'اعتماد اقتراح المحرك',
  SPECIFIC: 'تصنيف محدد بديل (قرار الأخصائي)',
  MIXED: 'نمط مختلط (قرار الأخصائي)',
  UNDETERMINED: 'غير محدد — أدلة غير كافية (قرار الأخصائي)',
  REJECTED: 'مرفوض — دون تسجيل تصنيف',
};

/** All catalogue signs start NOT_EVALUATED with an empty note. */
export function initialFindings(signs: readonly SignDef[] = SIGN_CATALOGUE): FindingsMap {
  const map: FindingsMap = {};
  for (const sign of signs) {
    map[sign.code] = { status: 'NOT_EVALUATED', notes: '' };
  }
  return map;
}

/** Prefill from stored ClinicalSign rows (catalogue codes + legacy read-only rows preserved). */
export function findingsFromRows(
  rows: { domainCode: string; signCode: string; status: string; notes: string | null }[],
  signs: readonly SignDef[] = SIGN_CATALOGUE,
): FindingsMap {
  const map = initialFindings(signs);
  for (const row of rows) {
    const known = map[row.signCode];
    if (!known) continue;
    if ((STATUSES as string[]).includes(row.status)) {
      known.status = row.status as SignStatusValue;
    }
    known.notes = row.notes ?? '';
  }
  return map;
}

/** Batch payload: only notes that carry content (backend stores '' verbatim). */
export function findingsPayload(
  findings: FindingsMap,
  signs: readonly SignDef[] = SIGN_CATALOGUE,
): FindingsEntryDto[] {
  const payload: FindingsEntryDto[] = [];
  for (const sign of signs) {
    const entry = findings[sign.code];
    if (!entry) continue;
    const notes = entry.notes.trim();
    payload.push({
      domainCode: sign.domainCode,
      signCode: sign.code,
      status: entry.status,
      ...(notes ? { notes } : {}),
    });
  }
  return payload;
}

/** Extract historical legacy ClinicalSign rows not present in the unified 65-sign catalogue (read-only display). */
export interface LegacySignRow {
  domainCode: string;
  signCode: string;
  status: string;
  notes: string | null;
}

export function extractLegacySigns(
  rows: readonly LegacySignRow[],
  unifiedSigns: readonly SignDef[] = SIGN_CATALOGUE,
): LegacySignRow[] {
  const unifiedCodes = new Set(unifiedSigns.map((s) => s.code));
  return rows.filter((r) => !unifiedCodes.has(r.signCode));
}

/** Signs actually assessed (OBSERVED or ABSENT_AFTER_ASSESSMENT). */
export function assessedCount(findings: FindingsMap): number {
  return Object.values(findings).filter(
    (e) => e.status === 'OBSERVED' || e.status === 'ABSENT_AFTER_ASSESSMENT',
  ).length;
}

const STATUS_COLORS: Record<SignStatusValue, string> = {
  OBSERVED: '#0F766E',
  ABSENT_AFTER_ASSESSMENT: '#B45309',
  NOT_EVALUATED: '#64748B',
  UNKNOWN: '#475569',
};

// --------------------------------------------------------------------------------
// Demo fixture (demo mode only, never sent anywhere). Static, honestly labelled
// example of the decision-support output shape — NOT a live analysis.
// --------------------------------------------------------------------------------
const DEMO_SUGGESTION: EngineSuggestionDto = {
  algorithmVersion: 'nabra-classification-2.0.0',
  validationBlocked: true,
  pendingValidationCount: 77,
  primary: { kind: 'UNDETERMINED' },
  headline: {
    ar: 'غير محدد — بيانات عرض تجريبية',
    fr: 'Indéterminé — données de démonstration',
    en: 'Undetermined — demo data',
  },
  candidates: [],
  primarySupporting: [],
  primaryContra: [],
  missingInformation: [],
  conflictingFindings: [],
  summary: {
    ar: 'بيانات عرض تجريبية ثابتة — لا يُستدعى المحرك في وضع العرض.',
    fr: 'Données de démonstration statiques — le moteur n’est pas appelé en mode démo.',
    en: 'Static demo data — the engine is not called in demo mode.',
  },
  severity: { recorded: null, source: 'assessment-protocol' },
  acousticObservations: [],
  disclaimer: {
    ar: 'أداة دعم قرار وليست تشخيصاً — القرار النهائي للأخصائي.',
    fr: 'Outil d’aide à la décision, pas un diagnostic — la décision finale appartient à l’orthophoniste.',
    en: 'A decision-support tool, not a diagnosis — the final decision belongs to the clinician.',
  },
  requiresClinicalReview: true,
};

// --------------------------------------------------------------------------------


/**
 * Status-aware, truthful analyze-failure messaging (pure, unit-tested).
 * The findings live in component state and are NEVER cleared on failure, so
 * the orthophoniste can simply retry after fixing the cause.
 */
export function analyzeErrorMessage(
  status: number | null,
  translate: (text: string) => string,
): string {
  if (status === 400) {
    return translate('تعذر توليد التحليل: التقييم مقفول بعد تسجيل القرار أو البيانات غير صالحة.');
  }
  if (status === 404) {
    return translate('خدمة التصنيف غير متاحة على الخادم (قد تكون النسخة قديمة). حدّث الخادم ثم أعد المحاولة — ملاحظاتك محفوظة في هذه الشاشة.');
  }
  if (status != null && status >= 500) {
    return translate('خطأ في الخادم أثناء توليد التحليل. لم تُفقد ملاحظاتك — تحقق من إعداد الخادم (ترحيل قاعدة البيانات) ثم أعد المحاولة.');
  }
  return translate('تعذر توليد التحليل. تحقق من الاتصال وأعد المحاولة — ملاحظاتك محفوظة في هذه الشاشة.');
}

export function DysarthriaClassificationScreen() {
  const { assessmentId = '' } = useParams<{ assessmentId: string }>();
  const navigate = useNavigate();
  const { t, locale, dark } = useTranslation();
  const { patients, assessments } = useDemoClinicalStore();

  const assessment = assessments.find((item) => item.id === assessmentId);
  const patient = assessment
    ? patients.find((item) => item.id === assessment.patientId)
    : undefined;

  const [step, setStep] = useState<'intro' | 'domains' | 'review' | 'analysis' | 'locked'>('intro');
  const [activeSigns, setActiveSigns] = useState<SignDef[]>(IS_API_MODE ? [] : SIGN_CATALOGUE);
  const [catalogueStatus, setCatalogueStatus] = useState<'loading' | 'ready' | 'error'>(
    IS_API_MODE ? 'loading' : 'ready',
  );
  const [legacySigns, setLegacySigns] = useState<LegacySignRow[]>([]);
  const [findings, setFindings] = useState<FindingsMap>(() =>
    IS_API_MODE ? {} : initialFindings(SIGN_CATALOGUE),
  );
  const [activeDomain, setActiveDomain] = useState<string>('RESP');
  const [noteOpenFor, setNoteOpenFor] = useState<string | null>(null);
  const [state, setState] = useState<ClassificationStateDto | null>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState<'save' | 'analyze' | 'decision' | 'reopen' | null>(null);

  // Decision form state
  const [decisionMode, setDecisionMode] = useState<'idle' | 'ALTERNATE' | 'UNDETERMINED' | 'REJECTED'>('idle');
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [justification, setJustification] = useState('');
  const [reopenMode, setReopenMode] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  const assessed = useMemo(() => assessedCount(findings), [findings]);
  const suggestion = state?.engineSuggestion ?? (IS_API_MODE ? null : DEMO_SUGGESTION);

  // Load unified 65-sign catalogue + existing state + stored signs (API mode).
  const load = useCallback(async () => {
    if (!IS_API_MODE || !assessmentId) return;
    setCatalogueStatus('loading');
    setNotice(null);
    try {
      const [catalogue, classificationState, signRows] = await Promise.all([
        classificationApi.getReferenceCatalogue(),
        classificationApi.getState(assessmentId),
        api.get<LegacySignRow[]>(
          `/assessments/${encodeURIComponent(assessmentId)}/signs`,
        ),
      ]);
      const backendSigns = buildSignsFromBackend(catalogue);
      setActiveSigns(backendSigns);
      setFindings(findingsFromRows(signRows, backendSigns));
      setLegacySigns(extractLegacySigns(signRows, backendSigns));
      setState(classificationState);
      setCatalogueStatus('ready');
      if (classificationState.decisionStatus === 'CONFIRMED') setStep('locked');
      else if (classificationState.engineSuggestion) setStep('analysis');
    } catch {
      setCatalogueStatus('error');
      setNotice({ tone: 'warning', text: t('تعذر تحميل المرجع السريري الموحّد أو حالة التصنيف من الخادم. تحقق من الاتصال وأعد المحاولة.') });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const setFindingStatus = (code: string, status: SignStatusValue) => {
    setFindings((prev) => ({ ...prev, [code]: { ...prev[code], status } }));
  };
  const setFindingNotes = (code: string, notes: string) => {
    setFindings((prev) => ({ ...prev, [code]: { ...prev[code], notes } }));
  };

  const runAnalysis = async () => {
    setBusy('analyze');
    setNotice(null);
    if (!IS_API_MODE) {
      // Demo mode: show the static fixture without touching any server.
      setBusy(null);
      setState({
        assessmentId,
        exists: true,
        findings: null,
        engineSuggestion: DEMO_SUGGESTION,
        engineAlgorithmVersion: DEMO_SUGGESTION.algorithmVersion,
        clinicianDecision: null,
        decisionStatus: 'DRAFT',
        confirmedByMembershipId: null,
        confirmedAt: null,
        updatedAt: null,
      });
      setStep('analysis');
      return;
    }
    try {
      await classificationApi.saveFindings(assessmentId, findingsPayload(findings, activeSigns));
    } catch (error) {
      setNotice({
        tone: 'warning',
        text: analyzeErrorMessage(
          error instanceof ClassificationApiError ? error.status : null,
          t,
        ),
      });
      setBusy(null);
      return;
    }
    try {
      const analyzed = await classificationApi.analyze(assessmentId);
      setState(analyzed);
      setStep('analysis');
      setNotice({ tone: 'info', text: t('ولّد المحرك اقتراحاً داعماً للقرار. راجع الأدلة ثم سجّل قرارك النهائي.') });
    } catch (error) {
      setNotice({
        tone: 'warning',
        text: analyzeErrorMessage(
          error instanceof ClassificationApiError ? error.status : null,
          t,
        ),
      });
    } finally {
      setBusy(null);
    }
  };

  const submitDecision = async (kind: DecisionKind) => {
    if (!IS_API_MODE) {
      setNotice({ tone: 'info', text: t('وضع العرض التجريبي: القرار يُسجل محلياً فقط ولا يُرسل لأي خادم.') });
      return;
    }
    if (kind !== 'ENGINE_CONFIRMED' && !justification.trim()) {
      setNotice({ tone: 'warning', text: t('التبرير مطلوب لأي قرار لا يعتمد اقتراح المحرك.') });
      return;
    }
    if (kind === 'ALTERNATE' && selectedTypes.length === 0) {
      setNotice({ tone: 'warning', text: t('اختر نوعاً واحداً على الأقل (نوعان أو أكثر = نمط مختلط).') });
      return;
    }
    setBusy('decision');
    setNotice(null);
    try {
      const decided = await classificationApi.recordDecision(assessmentId, {
        kind,
        ...(kind === 'ALTERNATE' ? { subtypes: selectedTypes } : {}),
        ...(kind !== 'ENGINE_CONFIRMED' ? { justification: justification.trim() } : {}),
      });
      setState(decided);
      setStep('locked');
      setNotice({ tone: 'success', text: t('سُجل قرارك النهائي وأُرشف على الخادم. التصنيف الآن مقفول.') });
    } catch {
      setNotice({ tone: 'warning', text: t('تعذر تسجيل القرار. تحقق من الاتصال وأعد المحاولة.') });
    } finally {
      setBusy(null);
    }
  };

  const reopenForCorrection = async () => {
    if (!IS_API_MODE) {
      setNotice({ tone: 'info', text: t('وضع العرض التجريبي: إعادة الفتح متاحة عند الاتصال بالخادم فقط.') });
      return;
    }
    const reason = reopenReason.trim();
    if (!reason) {
      setNotice({ tone: 'warning', text: t('يرجى إدخال سبب التصحيح قبل إعادة فتح التقييم.') });
      return;
    }
    setBusy('reopen');
    setNotice(null);
    try {
      const reopened = await classificationApi.reopen(assessmentId, reason);
      setState(reopened);
      setReopenMode(false);
      setReopenReason('');
      setDecisionMode('idle');
      setStep('domains');
      setNotice({
        tone: 'info',
        text: t('تمت إعادة فتح التقييم للتصحيح مع حفظ القرار السابق في سجل المراجعات. يمكنك تعديل العلامات وإعادة التحليل ثم اعتماد القرار الجديد.'),
      });
    } catch (error) {
      const status = error instanceof ClassificationApiError ? error.status : null;
      setNotice({
        tone: 'warning',
        text:
          status === 403
            ? t('ليست لديك صلاحية إعادة فتح التقييم للتصحيح.')
            : t('تعذر إعادة فتح التقييم للتصحيح. تحقق من السبب والصلاحيات وأعد المحاولة.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const tril = (value: { ar: string; fr: string; en: string }) =>
    locale === 'fr' ? value.fr : locale === 'en' ? value.en : value.ar;

  const domainSigns = activeSigns.filter((s) => s.domainCode === activeDomain);
  const domainIdx = ASSESSMENT_DOMAINS.indexOf(activeDomain as (typeof ASSESSMENT_DOMAINS)[number]);
  const categoryLabel = (domainCode: string) => {
    const cat = CATEGORY_LABELS[domainCode as UnifiedDomainCode];
    return cat ? tril(cat) : t(DOMAIN_LABEL_KEYS[domainCode] ?? domainCode);
  };

  const shellTitle = t('تحليل عسر النطق');

  return (
    <WorkspaceShell
      title={shellTitle}
      subtitle={`${patient?.displayName ?? assessmentId} · ${assessmentId}`}
      activeKey="assessments"
      backHref={routePaths.assessment(assessmentId)}
    >
      {!IS_API_MODE && <DemoNotice>{t('وضع العرض التجريبي: لا يتم استدعاء الخادم؛ النتائج ثابتة للعرض فقط.')}</DemoNotice>}
      {IS_API_MODE && (
        <InlineNotice
          tone="info"
          text={t('هذه أداة دعم قرار وفق قواعد معلنة — ليست تشخيصاً ولا نسباً رقمية. القرار النهائي دائماً للأخصائي.')}
        />
      )}
      {notice && <InlineNotice tone={notice.tone} text={notice.text} />}
      {state?.isStale && (
        <div className="w-full min-w-0 flex flex-col gap-2">
          <InlineNotice
            tone="warning"
            text={t('تغيّرت الملاحظات السريرية منذ آخر تحليل — النتائج المعروضة قديمة وتحتاج إلى إعادة التحليل.')}
          />
          <div className="flex flex-row flex-wrap gap-2">
            <ActionButton
              label={busy === 'analyze' ? t('جارٍ توليد التحليل...') : t('إعادة التحليل الآن')}
              icon="refresh"
              disabled={busy !== null}
              onPress={() => void runAnalysis()}
            />
          </div>
        </div>
      )}
      {IS_API_MODE && catalogueStatus === 'loading' && (
        <InlineNotice tone="info" text={t('جارٍ تحميل المرجع السريري الموحّد (65 علامة / D01–D07) من الخادم...')} />
      )}
      {IS_API_MODE && catalogueStatus === 'error' && (
        <div className="flex flex-row flex-wrap gap-2">
          <ActionButton label={t('إعادة تحميل المرجع')} icon="refresh" variant="secondary" onPress={() => void load()} />
        </div>
      )}
      {legacySigns.length > 0 && (
        <Surface className="p-3 flex flex-col gap-1.5">
          <p className="text-[12px] font-semibold">
            {t('العلامات السريرية التاريخية المحفوظة (للقراءة فقط)')} ({legacySigns.length})
          </p>
          <div className="flex flex-row flex-wrap gap-1.5">
            {legacySigns.map((ls) => (
              <span
                key={`${ls.domainCode}:${ls.signCode}`}
                className="px-2 py-0.5 rounded-full border text-[10px]"
                style={{ borderColor: dark ? '#35445A' : '#CBD5E1' }}
              >
                {ls.signCode} · {t(STATUS_LABEL_KEYS[ls.status as SignStatusValue] ?? ls.status)}
              </span>
            ))}
          </div>
        </Surface>
      )}

      {/* Workflow steps indicator (9-step clinical workflow condensed to 5 stages) */}
      {(() => {
        const isLocked = state?.decisionStatus === 'CONFIRMED';
        return (
          <div className="w-full min-w-0 flex flex-row flex-wrap items-center gap-[6px]" role="navigation" aria-label={t('مراحل التصنيف السريري')}>
            {([
              ['intro', 'البداية'],
              ['domains', 'توثيق الملاحظات'],
              ['review', 'مراجعة النتائج'],
              ['analysis', 'التحليل'],
              ['locked', 'القرار النهائي'],
            ] as const).map(([key, label], idx) => {
              const active = step === key;
              const canNavigate =
                key === 'intro' ||
                key === 'domains' ||
                key === 'review' ||
                (key === 'analysis' && Boolean(suggestion)) ||
                (key === 'locked' && isLocked);
              const reached =
                isLocked ||
                Boolean(suggestion && idx <= 3) ||
                step === 'locked' ||
                (step === 'analysis' && idx <= 3) ||
                (step === 'review' && idx <= 2) ||
                (step === 'domains' && idx <= 1) ||
                key === 'intro';
              return (
                <button
                  key={key}
                  type="button"
                  disabled={!canNavigate}
                  aria-current={active ? 'step' : undefined}
                  onClick={() => {
                    if (canNavigate) setStep(key);
                  }}
                  className={`px-[9px] py-[4px] rounded-full border text-[10px] font-semibold transition-opacity ${
                    canNavigate ? 'cursor-pointer hover:opacity-90' : 'cursor-not-allowed'
                  }`}
                  style={{
                    borderColor: active ? (dark ? '#60A5FA' : '#0037B0') : dark ? '#35445A' : '#E2E8F0',
                    color: active ? (dark ? '#93C5FD' : '#0037B0') : dark ? '#94A3B8' : '#64748B',
                    backgroundColor: active ? (dark ? '#1D2D45' : '#0037B014') : 'transparent',
                    opacity: reached || canNavigate ? 1 : 0.45,
                  }}
                >
                  {idx + 1}. {t(label)}
                </button>
              );
            })}
          </div>
        );
      })()}

      {state?.decisionStatus === 'CONFIRMED' && step !== 'locked' && (
        <InlineNotice
          tone="info"
          text={t('وضع القراءة فقط: القرار النهائي معتمد ومقفول، يمكنك تصفح المراحل السابقة دون تعديل.')}
        />
      )}

      {/* ------------------------------- INTRO ------------------------------- */}
      {step === 'intro' && (
        <PageSection
          title={t('مسار تصنيف عسر النطق')}
          subtitle={t('وثّق الملاحظات لكل مجال، ثم ولّد تحليلاً داعماً للقرار وفق قواعد معلنة، ثم سجّل قرارك النهائي.')}
        >
          <Surface className="p-4 flex flex-col gap-2">
            <div className="flex items-start gap-2">
              <Icon name="clipboard-text-outline" size={16} color={dark ? '#60A5FA' : '#0037B0'} />
              <p className="text-[12px] leading-[20px] font-medium">
                {t('خطوات العمل: راجع مجالات التقييم الستة، حدد حالة كل علامة (مُلاحَظة / غائبة بعد الفحص / لم تُقيَّم / غير معروف)، أضف ملاحظاتك، راجع النتائج، ولّد التحليل، راجع الأنواع والأدلة، ثم اعتمد أو عدّل أو ارفض الاقتراح.')}
              </p>
            </div>
            <p className="text-[11px] leading-[18px] opacity-80">
              {t('لا يفرض النظام نوعاً: عند كفاية الأدلة يظهر «التصنيف الأكثر توافقاً» مع أدلته، وعند التضارب يظهر نمط مختلط بمكوناته، وإلا يبقى غير محدد مع ما يلزم لاستكمال التقييم.')}
            </p>
            <ActionButton
              label={t('بدء توثيق الملاحظات')}
              icon="arrow-left"
              onPress={() => setStep('domains')}
            />
          </Surface>
        </PageSection>
      )}

      {/* ------------------------------ DOMAINS ------------------------------ */}
      {step === 'domains' && (
        <PageSection
          title={t('توثيق الملاحظات حسب المجال')}
          subtitle={t('اختر حالة كل علامة. «غائبة بعد الفحص» تعني أنك فحصت العلامة ولم تجدها — وهذه معلومة تُحسب في التقييم.')}
        >
          <div className="w-full min-w-0 flex flex-row flex-wrap gap-[6px]">
            {ASSESSMENT_DOMAINS.map((domain) => {
              const domainSignsAll = activeSigns.filter((s) => s.domainCode === domain);
              const done = domainSignsAll.filter(
                (s) => findings[s.code]?.status === 'OBSERVED' || findings[s.code]?.status === 'ABSENT_AFTER_ASSESSMENT',
              ).length;
              const active = activeDomain === domain;
              return (
                <button
                  key={domain}
                  type="button"
                  onClick={() => setActiveDomain(domain)}
                  className="px-[10px] py-[6px] rounded-[10px] border text-[11px] font-semibold cursor-pointer"
                  style={{
                    borderColor: active ? (dark ? '#60A5FA' : '#0037B0') : dark ? '#35445A' : '#E2E8F0',
                    backgroundColor: active ? (dark ? '#1D2D45' : '#0037B014') : 'transparent',
                    color: active ? (dark ? '#93C5FD' : '#0037B0') : dark ? '#CBD5E1' : '#334155',
                  }}
                >
                  {categoryLabel(domain)} ({domain}) · {done}/{domainSignsAll.length}
                </button>
              );
            })}
          </div>

          <div className="w-full min-w-0 flex flex-col gap-2">
            {domainSigns.map((sign) => {
              const entry = findings[sign.code] ?? { status: 'NOT_EVALUATED' as SignStatusValue, notes: '' };
              return (
                <Surface key={sign.code} className="p-3 flex flex-col gap-[6px]">
                  <div className="flex flex-row items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold leading-[18px]">{tril(sign.labels)}</p>
                      <p className="text-[10px] opacity-70 leading-[15px]">{sign.description}</p>
                    </div>
                    <div className="flex flex-row flex-wrap gap-[4px]">
                      {STATUSES.map((status) => {
                        const selected = entry.status === status;
                        return (
                          <button
                            key={status}
                            type="button"
                            disabled={state?.decisionStatus === 'CONFIRMED'}
                            onClick={() => setFindingStatus(sign.code, status)}
                            className={`px-[8px] py-[3px] rounded-full border text-[10px] font-semibold ${
                              state?.decisionStatus === 'CONFIRMED' ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                            }`}
                            style={{
                              borderColor: selected ? STATUS_COLORS[status] : dark ? '#35445A' : '#E2E8F0',
                              backgroundColor: selected ? `${STATUS_COLORS[status]}18` : 'transparent',
                              color: selected ? STATUS_COLORS[status] : dark ? '#94A3B8' : '#64748B',
                            }}
                          >
                            {t(STATUS_LABEL_KEYS[status])}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {noteOpenFor === sign.code || entry.notes ? (
                    <textarea
                      value={entry.notes}
                      maxLength={4000}
                      readOnly={state?.decisionStatus === 'CONFIRMED'}
                      onChange={(event) => setFindingNotes(sign.code, event.target.value)}
                      placeholder={t('ملاحظة (اختياري) — وصف سياق الملاحظة أو شدتها')}
                      className="w-full min-w-0 p-2 rounded-[8px] border text-[11px] leading-[17px] bg-transparent"
                      style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}
                      rows={2}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setNoteOpenFor(sign.code)}
                      className="self-start text-[10px] font-semibold opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      + {t('أضف ملاحظة')}
                    </button>
                  )}
                </Surface>
              );
            })}
          </div>

          <div className="flex flex-row flex-wrap gap-2 items-center">
            <ActionButton
              label={t('المجال السابق')}
              icon="chevron-right"
              variant="secondary"
              disabled={domainIdx <= 0}
              onPress={() => setActiveDomain(ASSESSMENT_DOMAINS[Math.max(0, domainIdx - 1)])}
            />
            {domainIdx < ASSESSMENT_DOMAINS.length - 1 ? (
              <ActionButton
                label={t('المجال التالي')}
                icon="chevron-left"
                onPress={() => setActiveDomain(ASSESSMENT_DOMAINS[Math.min(ASSESSMENT_DOMAINS.length - 1, domainIdx + 1)])}
              />
            ) : (
              <ActionButton label={t('مراجعة النتائج')} icon="clipboard-check-outline" onPress={() => setStep('review')} />
            )}
            <span className="text-[11px] font-semibold opacity-80">
              {t('تم تقييم')} {assessed} / {activeSigns.length}
            </span>
          </div>
        </PageSection>
      )}

      {/* ------------------------------- REVIEW ------------------------------ */}
      {step === 'review' && (
        <PageSection
          title={t('مراجعة النتائج الموثقة')}
          subtitle={t('تحقق من الملاحظات قبل توليد التحليل. يمكنك العودة لتعديل أي مجال.')}
        >
          {assessed === 0 && (
            <InlineNotice tone="warning" text={t('لا توجد علامات مُلاحَظة أو غائبة بعد الفحص. وثّق الملاحظات أولاً — وإلا سيبقى التصنيف غير محدد.')} />
          )}
          <div className="w-full min-w-0 flex flex-col gap-[6px]">
            {activeSigns.filter((s) => findings[s.code]?.status !== 'NOT_EVALUATED').map((sign) => {
              const entry = findings[sign.code];
              return (
                <div
                  key={sign.code}
                  className="w-full min-w-0 flex flex-row items-start justify-between gap-2 px-3 py-[8px] rounded-[10px] border flex-wrap"
                  style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-semibold">{tril(sign.labels)}</p>
                    <p className="text-[10px] opacity-70">{categoryLabel(sign.domainCode)}</p>
                    {entry?.notes && <p className="text-[10px] opacity-80 mt-[2px]">📝 {entry.notes}</p>}
                  </div>
                  <span
                    className="px-[8px] py-[3px] rounded-full border text-[10px] font-semibold"
                    style={{
                      borderColor: STATUS_COLORS[entry?.status ?? 'NOT_EVALUATED'],
                      color: STATUS_COLORS[entry?.status ?? 'NOT_EVALUATED'],
                    }}
                  >
                    {t(STATUS_LABEL_KEYS[entry?.status ?? 'NOT_EVALUATED'])}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-row flex-wrap gap-2">
            <ActionButton label={t('العودة لتعديل الملاحظات')} icon="pencil-outline" variant="secondary" onPress={() => setStep('domains')} />
            {state?.decisionStatus === 'CONFIRMED' ? (
              <ActionButton label={t('العودة إلى القرار النهائي')} icon="check-circle-outline" onPress={() => setStep('locked')} />
            ) : (
              <ActionButton
                label={busy === 'analyze' ? t('جارٍ توليد التحليل...') : t('توليد التحليل')}
                icon="waves"
                disabled={busy !== null}
                onPress={() => void runAnalysis()}
              />
            )}
          </div>
        </PageSection>
      )}

      {/* ------------------------------ ANALYSIS ----------------------------- */}
      {step === 'analysis' && suggestion && (
        <>
          {/* HERO — the essential requirement: ONE most-compatible classification */}
          <PageSection title={t('نتيجة التحليل')} subtitle={`${t('نسخة الخوارزمية')}: ${suggestion.algorithmVersion}`}>
            <Surface className="p-5 flex flex-col gap-2 border-2" >
              <div className="w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">
                  {t('النمط المقترح الأساسي')}
                </p>
                <div className="flex flex-row flex-wrap items-center gap-1.5">
                  {suggestion.primary.kind === 'SPECIFIC' && (
                    <span
                      dir="ltr"
                      className="px-[8px] py-[3px] rounded-full border text-[10px] font-mono-code font-semibold"
                      style={{ borderColor: dark ? '#60A5FA66' : '#0037B044', color: dark ? '#93C5FD' : '#0037B0' }}
                    >
                      {suggestion.primary.type}
                    </span>
                  )}
                  {suggestion.primary.kind === 'MIXED' && (
                    <span
                      dir="ltr"
                      className="px-[8px] py-[3px] rounded-full border text-[10px] font-mono-code font-semibold"
                      style={{ borderColor: dark ? '#60A5FA66' : '#0037B044', color: dark ? '#93C5FD' : '#0037B0' }}
                    >
                      D07 · {suggestion.primary.types.join(' + ')}
                    </span>
                  )}
                  <span
                    className="px-[9px] py-[3px] rounded-full border text-[10px] font-semibold"
                    style={{
                      borderColor:
                        suggestion.isProvisional || suggestion.validationStatus === 'PROVISIONAL_PENDING_VALIDATION'
                          ? '#D9770688'
                          : '#0F766E88',
                      color:
                        suggestion.isProvisional || suggestion.validationStatus === 'PROVISIONAL_PENDING_VALIDATION'
                          ? '#B45309'
                          : '#0F766E',
                      backgroundColor:
                        suggestion.isProvisional || suggestion.validationStatus === 'PROVISIONAL_PENDING_VALIDATION'
                          ? '#FEF3C733'
                          : '#CCFBF133',
                    }}
                  >
                    {suggestion.isProvisional || suggestion.validationStatus === 'PROVISIONAL_PENDING_VALIDATION'
                      ? t('تحليل مؤقت (قواعد بانتظار المصادقة السريرية)')
                      : t('تحليل وفق قواعد مصادق عليها')}
                  </span>
                </div>
              </div>
              <p className="text-[22px] leading-[30px] font-bold" style={{ color: dark ? '#60A5FA' : '#0037B0' }}>
                {suggestion.primary.kind === 'SPECIFIC'
                  ? `${t('عسر النطق')} — ${tril(suggestion.headline)}`
                  : suggestion.primary.kind === 'MIXED'
                    ? `${tril(suggestion.headline)} — ${suggestion.primary.types.map((code) => tril(TYPE_DISPLAY_NAMES[code] ?? { ar: code, fr: code, en: code })).join(' + ')}`
                    : tril(suggestion.headline)}
              </p>
              {(() => {
                const primaryCand =
                  suggestion.primary.kind === 'SPECIFIC'
                    ? suggestion.candidates.find(
                        (c) => c.type === (suggestion.primary as { kind: 'SPECIFIC'; type: string }).type,
                      )
                    : undefined;
                if (!primaryCand?.hyperkineticSubtypeHint) return null;
                const hintKey =
                  primaryCand.hyperkineticSubtypeHint === 'dystonia'
                    ? 'مؤشر فرعي: فرط الحركة التوتري (Dystonie)'
                    : primaryCand.hyperkineticSubtypeHint === 'chorea'
                      ? 'مؤشر فرعي: فرط الحركة الرقصي (Chorée)'
                      : 'مؤشر فرعي: مزيج توتري ورقصي (Dystonie + Chorée)';
                return (
                  <span
                    className="self-start px-[9px] py-[3px] rounded-full border text-[11px] font-semibold"
                    style={{ borderColor: '#0284C766', color: '#0369A1' }}
                  >
                    {t(hintKey)}
                  </span>
                );
              })()}
              {suggestion.primary.kind === 'MIXED' && (
                <p className="text-[11px] leading-[17px] opacity-85">
                  {t('استوفت أنماط متعددة معايير التصنيف المستقلة في آن واحد — وفق القواعد المعتمدة يُسجل نمط مختلط بمكوناته المذكورة.')}
                </p>
              )}
              {suggestion.primary.kind === 'UNDETERMINED' && (
                <p className="text-[11px] leading-[17px] opacity-85">
                  {t('الأدلة الموثقة غير كافية أو متضاربة لتحديد نوع واحد — لا يفرض النظام نوعاً. راجع «المعلومات الناقصة» أدناه.')}
                </p>
              )}
              {suggestion.severity.recorded && (
                <span
                  className="self-start px-[9px] py-[3px] rounded-full border text-[11px] font-semibold"
                  style={{ borderColor: '#7C3AED55', color: '#7C3AED' }}
                >
                  {t('الشدة المسجلة من بروتوكول التقييم')}: {suggestion.severity.recorded}
                </span>
              )}
              <p className="text-[12px] leading-[20px] font-medium opacity-90">{tril(suggestion.summary)}</p>
              <p className="text-[10px] leading-[15px] opacity-70">{tril(suggestion.disclaimer)}</p>
              <div className="flex flex-row flex-wrap gap-2 pt-2">
                <ActionButton
                  label={t('معاينة التقرير')}
                  icon="file-document-outline"
                  variant="secondary"
                  onPress={() => navigate(routePaths.report(assessmentId))}
                />
                <ActionButton
                  label={t('طباعة / تصدير PDF')}
                  icon="printer-outline"
                  variant="quiet"
                  onPress={() => window.print()}
                />
              </div>
            </Surface>
          </PageSection>

          {suggestion.primarySupporting.length > 0 && (
            <PageSection
              title={t('الأدلة السريرية الداعمة للنمط الأساسي')}
              subtitle={t('العلامات المُلاحَظة التي تدعم النمط المقترح الأساسي')}
            >
              <EvidenceList items={suggestion.primarySupporting} tril={tril} t={t} dark={dark} />
            </PageSection>
          )}

          {(() => {
            const second = suggestion.secondPossibleCandidate ?? suggestion.alternativeCandidates?.[0] ?? null;
            if (!second || second.supporting.length === 0) return null;
            return (
              <PageSection
                title={t('النمط الثاني المحتمل')}
                subtitle={t('المرشح البديل المدعوم بالأدلة السريرية المسجلة')}
              >
                <Surface className="p-4 flex flex-col gap-2.5">
                  <div className="w-full min-w-0 flex flex-row items-center justify-between gap-2 flex-wrap">
                    <p className="text-[15px] font-bold" style={{ color: dark ? '#93C5FD' : '#0F172A' }}>
                      <span dir="ltr" className="font-mono-code opacity-80">{second.type}</span> · {tril(second.displayName)}
                    </p>
                    <span
                      className="px-[8px] py-[3px] rounded-full border text-[10px] font-semibold"
                      style={{
                        borderColor: second.qualifies ? '#0F766E' : dark ? '#35445A' : '#CBD5E1',
                        color: second.qualifies ? '#0F766E' : dark ? '#94A3B8' : '#64748B',
                      }}
                    >
                      {t(COMPATIBILITY_LABEL_KEYS[second.compatibility])}
                    </span>
                  </div>
                  {second.explanation && (
                    <p className="text-[12px] leading-[19px] opacity-90">{tril(second.explanation)}</p>
                  )}
                  <p className="text-[11px] font-semibold opacity-75">{t('العلامات السريرية الداعمة لهذا المرشح:')}</p>
                  <EvidenceList items={second.supporting} tril={tril} t={t} dark={dark} />
                  {second.contra.length > 0 && (
                    <>
                      <p className="text-[11px] font-semibold opacity-75 mt-1">{t('ملاحظات متعارضة مع هذا المرشح:')}</p>
                      <EvidenceList items={second.contra} tril={tril} t={t} dark={dark} tone="warning" />
                    </>
                  )}
                </Surface>
              </PageSection>
            );
          })()}

          {suggestion.conflictingFindings.length > 0 && (
            <PageSection title={t('النتائج المتضاربة')} subtitle={t('ملاحظات تتعارض مع النمط الأقرب — تُعرض بشفافية ولا تُخفى')}>
              <EvidenceList items={suggestion.conflictingFindings} tril={tril} t={t} dark={dark} tone="warning" />
            </PageSection>
          )}

          {suggestion.missingInformation.length > 0 && (
            <PageSection title={t('المعلومات الناقصة')} subtitle={t('ما يلزم استكماله في تقييمات قادمة قبل إعادة التحليل')}>
              <div className="w-full min-w-0 flex flex-col gap-[6px]">
                {suggestion.missingInformation.map((item) => (
                  <div
                    key={`${item.domainCode}:${item.signCode}`}
                    className="px-3 py-[8px] rounded-[10px] border text-[11px] leading-[17px]"
                    style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}
                  >
                    <span className="font-semibold">{tril(item.labels)}</span>
                    <span className="opacity-70"> · {t(DOMAIN_LABEL_KEYS[item.domainCode])}</span>
                  </div>
                ))}
              </div>
            </PageSection>
          )}

          {suggestion.acousticObservations.length > 0 && (
            <PageSection title={t('الملاحظات الصوتية (سياق)')} subtitle={t('قياسات DSP معروضة كسياق فقط — لا تُطبق عليها عتبات مخترعة')}>
              <div className="w-full min-w-0 grid grid-cols-2 md:grid-cols-3 gap-2">
                {suggestion.acousticObservations.map((obs) => (
                  <div
                    key={obs.code}
                    className="px-3 py-[8px] rounded-[10px] border text-[11px]"
                    style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}
                  >
                    <p className="font-semibold">{obs.label}</p>
                    <p className="opacity-80">{obs.value} {obs.unit}</p>
                  </div>
                ))}
              </div>
            </PageSection>
          )}

          {suggestion.alternativeCandidates && suggestion.alternativeCandidates.length > 0 && (
            <PageSection
              title={t('الأنماط المحتملة الأخرى')}
              subtitle={t('أنماط أخرى أظهرت علامات داعمة وتستحق مراجعة الأخصائي')}
            >
              <div className="w-full min-w-0 flex flex-col gap-[6px]">
                {suggestion.alternativeCandidates.map((alt) => (
                  <div
                    key={alt.type}
                    className="w-full min-w-0 flex flex-col gap-1 px-3 py-[8px] rounded-[10px] border"
                    style={{ borderColor: dark ? '#35445A' : '#CBD5E1' }}
                  >
                    <div className="w-full min-w-0 flex flex-row items-center justify-between gap-2 flex-wrap">
                      <span className="text-[12px] font-semibold">
                        <span dir="ltr" className="font-mono-code opacity-75">{alt.type}</span> · {tril(alt.displayName)}
                      </span>
                      <span className="text-[10px] font-semibold opacity-80">
                        {t(COMPATIBILITY_LABEL_KEYS[alt.compatibility])}
                      </span>
                    </div>
                    {alt.explanation && (
                      <p className="text-[11px] leading-[17px] opacity-85">{tril(alt.explanation)}</p>
                    )}
                  </div>
                ))}
              </div>
            </PageSection>
          )}

          <PageSection title={t('الأنواع المرشحة (مقارنة شفافة)')} subtitle={t('كل الأنواع الستة ودرجة توافقها — لا نسب رقمية، ترتيب ordinal فقط')}>
            <div className="w-full min-w-0 flex flex-col gap-[6px]">
              {suggestion.candidates.map((candidate) => (
                <div
                  key={candidate.type}
                  className="w-full min-w-0 flex flex-row items-center justify-between gap-2 px-3 py-[8px] rounded-[10px] border flex-wrap"
                  style={{
                    borderColor: candidate.qualifies ? '#0F766E66' : dark ? '#35445A' : '#E2E8F0',
                  }}
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold">{tril(candidate.displayName)}</p>
                    <p className="text-[10px] opacity-70">
                      {t('الأساسية المُلاحَظة')}: {candidate.counts.corePresent} · {t('المجالات')}: {candidate.counts.domainsSpanned} · {t('المعارضة')}: {candidate.counts.contraObserved} · {t('تم تقييم')} {candidate.counts.assessed}/{candidate.counts.totalCriteria}
                    </p>
                  </div>
                  <span
                    className="px-[8px] py-[3px] rounded-full border text-[10px] font-semibold"
                    style={{
                      borderColor: candidate.qualifies ? '#0F766E' : dark ? '#35445A' : '#CBD5E1',
                      color: candidate.qualifies ? '#0F766E' : dark ? '#94A3B8' : '#64748B',
                    }}
                  >
                    {t(COMPATIBILITY_LABEL_KEYS[candidate.compatibility])}
                  </span>
                </div>
              ))}
            </div>
          </PageSection>

          {/* ---------------------------- DECISION ---------------------------- */}
          {state?.decisionStatus === 'CONFIRMED' ? (
            <PageSection
              title={t('القرار النهائي معتمد')}
              subtitle={t('هذا التقييم مقفول بعد اعتماد القرار النهائي — يمكنك تصفح التحليل والمراحل السابقة للقراءة فقط.')}
            >
              <ActionButton label={t('العودة إلى القرار النهائي')} icon="check-circle-outline" onPress={() => setStep('locked')} />
            </PageSection>
          ) : (
          <PageSection
            title={t('قرارك النهائي مطلوب')}
            subtitle={t('القرار النهائي للأخصائي؛ الاقتراح آلي داعم للقرار فقط. بعد الاعتماد يُقفل التصنيف ويُؤرشف.')}
          >
            {decisionMode === 'idle' && (
              <div className="flex flex-row flex-wrap gap-2">
                <ActionButton
                  label={t('اعتماد التصنيف المقترح')}
                  icon="check-circle-outline"
                  disabled={busy !== null}
                  onPress={() => void submitDecision('ENGINE_CONFIRMED')}
                />
                <ActionButton label={t('اختيار تصنيف آخر')} icon="pencil-outline" variant="secondary" disabled={busy !== null} onPress={() => setDecisionMode('ALTERNATE')} />
                <ActionButton label={t('تسجيل: غير محدد')} icon="help-circle-outline" variant="secondary" disabled={busy !== null} onPress={() => setDecisionMode('UNDETERMINED')} />
                <ActionButton label={t('رفض التسجيل')} icon="close-circle" variant="danger" disabled={busy !== null} onPress={() => setDecisionMode('REJECTED')} />
                <ActionButton
                  label={t('إعادة التحليل بعد تعديل الملاحظات')}
                  icon="refresh"
                  variant="quiet"
                  disabled={busy !== null}
                  onPress={() => setStep('domains')}
                />
              </div>
            )}

            {decisionMode !== 'idle' && (
              <div className="flex flex-col gap-2">
                {decisionMode === 'ALTERNATE' && (
                  <div className="flex flex-col gap-[6px]">
                    <p className="text-[11px] font-semibold">{t('اختر النوع (نوعان أو أكثر = نمط مختلط):')}</p>
                    <div className="flex flex-row flex-wrap gap-[6px]">
                      {CLASSIFICATION_TYPES.filter((code) => code !== 'D07').map((code) => {
                        const selected = selectedTypes.includes(code);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() =>
                              setSelectedTypes((prev) =>
                                prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code],
                              )
                            }
                            className="px-[10px] py-[5px] rounded-full border text-[11px] font-semibold cursor-pointer"
                            style={{
                              borderColor: selected ? (dark ? '#60A5FA' : '#0037B0') : dark ? '#35445A' : '#E2E8F0',
                              backgroundColor: selected ? (dark ? '#1D2D45' : '#0037B014') : 'transparent',
                              color: selected ? (dark ? '#93C5FD' : '#0037B0') : dark ? '#CBD5E1' : '#334155',
                            }}
                          >
                            {tril(TYPE_DISPLAY_NAMES[code])}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <textarea
                  value={justification}
                  maxLength={4000}
                  onChange={(event) => setJustification(event.target.value)}
                  rows={3}
                  placeholder={t('التبرير السريري (إلزامي لأي قرار لا يعتمد اقتراح المحرك)...')}
                  className="w-full min-w-0 p-2 rounded-[8px] border text-[11px] leading-[17px] bg-transparent"
                  style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}
                />
                <div className="flex flex-row flex-wrap gap-2">
                  <ActionButton
                    label={busy === 'decision' ? t('جارٍ حفظ القرار...') : t('تأكيد القرار')}
                    icon="check-circle-outline"
                    disabled={busy !== null}
                    onPress={() => void submitDecision(decisionMode as DecisionKind)}
                  />
                  <ActionButton label={t('إلغاء')} variant="quiet" disabled={busy !== null} onPress={() => setDecisionMode('idle')} />
                </div>
              </div>
            )}
          </PageSection>
          )}
        </>
      )}

      {/* ------------------------------- LOCKED ------------------------------ */}
      {step === 'locked' && (
        <PageSection title={t('القرار النهائي مسجل')} subtitle={t('مقفول — بدء تقييم جديد لتغيير التصنيف.')}>
          {state?.clinicianDecision ? (
            <Surface className="p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <Icon name="check-circle-outline" size={16} color="#0F766E" />
                <p className="text-[13px] font-bold">
                  {t('القرار')}: {t(DECISION_KIND_LABEL_KEYS[state.clinicianDecision.kind] ?? state.clinicianDecision.kind)}
                </p>
              </div>
              {state.clinicianDecision.subtypes && state.clinicianDecision.subtypes.length > 0 && (
                <p className="text-[12px] font-semibold">
                  {state.clinicianDecision.subtypes
                    .map((code) => tril(displayTypeLabel(code)))
                    .join(' + ')}
                </p>
              )}
              {state.clinicianDecision.justification && (
                <p className="text-[11px] leading-[17px] opacity-85">📝 {state.clinicianDecision.justification}</p>
              )}
              {suggestion && (
                <p className="text-[11px] leading-[17px] opacity-80">
                  {t('اقتراح المحرك (غير متغير)')}: {tril(suggestion.headline)} · {suggestion.algorithmVersion}
                </p>
              )}
              {state.confirmedAt && (
                <p className="text-[10px] opacity-60">{t('تاريخ الاعتماد')}: {new Date(state.confirmedAt).toLocaleString()}</p>
              )}
              <p className="text-[10px] opacity-70">{t('التصنيف دعم قرار موثق بالأرشيف وليس تشخيصاً طبياً.')}</p>
            </Surface>
          ) : (
            <InlineNotice tone="info" text={t('سُجل قرارك النهائي وأُرشف على الخادم.')} />
          )}
          <div className="flex flex-row flex-wrap gap-2">
            <ActionButton
              label={t('إعادة فتح التقييم للتصحيح')}
              icon="pencil-outline"
              disabled={busy !== null}
              onPress={() => setReopenMode(true)}
            />
            <ActionButton label={t('العودة إلى مساحة العمل')} icon="arrow-right" variant="secondary" onPress={() => navigate(routePaths.assessment(assessmentId))} />
          </div>

          {reopenMode && (
            <Surface className="p-4 flex flex-col gap-2">
              <p className="text-[12px] font-semibold">
                {t('إعادة فتح التقييم للتصحيح (يحفظ القرار السابق في السجل التاريخي)')}
              </p>
              <textarea
                value={reopenReason}
                maxLength={2000}
                onChange={(event) => setReopenReason(event.target.value)}
                rows={3}
                placeholder={t('سبب التصحيح (إلزامي)...')}
                className="w-full min-w-0 p-2 rounded-[8px] border text-[11px] leading-[17px] bg-transparent"
                style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}
              />
              <div className="flex flex-row flex-wrap gap-2">
                <ActionButton
                  label={busy === 'reopen' ? t('جارٍ إعادة الفتح...') : t('تأكيد إعادة الفتح للتصحيح')}
                  icon="check-circle-outline"
                  disabled={busy !== null}
                  onPress={() => void reopenForCorrection()}
                />
                <ActionButton
                  label={t('إلغاء')}
                  variant="quiet"
                  disabled={busy !== null}
                  onPress={() => {
                    setReopenMode(false);
                    setReopenReason('');
                  }}
                />
              </div>
            </Surface>
          )}
        </PageSection>
      )}

      {state?.revisions && state.revisions.length > 0 && (
        <PageSection
          title={t('سجل المراجعات السابقة (محفوظ للرجوع والتدقيق)')}
          subtitle={t('القرارات المؤكدة السابقة تبقى محفوظة هنا بشكل دائم ومنفصل عن النتيجة المراجعة الحالية.')}
        >
          <div className="w-full min-w-0 flex flex-col gap-2">
            {state.revisions.map((rev) => (
              <Surface key={rev.id} className="p-3.5 flex flex-col gap-1">
                <div className="w-full min-w-0 flex flex-row items-center justify-between gap-2 flex-wrap">
                  <span className="text-[12px] font-bold">
                    {t('مراجعة')} #{rev.revisionNumber}
                  </span>
                  <span className="text-[10px] opacity-65">
                    {new Date(rev.reopenedAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-[11px] leading-[17px]">
                  <span className="font-semibold">{t('سبب إعادة الفتح')}:</span> {rev.reason}
                </p>
                {rev.previousClinicianDecision && (
                  <p className="text-[11px] leading-[17px] opacity-90">
                    <span className="font-semibold">{t('القرار المؤكد السابق')}:</span>{' '}
                    {t(DECISION_KIND_LABEL_KEYS[rev.previousClinicianDecision.kind] ?? rev.previousClinicianDecision.kind)}
                    {rev.previousClinicianDecision.subtypes?.length
                      ? ` (${rev.previousClinicianDecision.subtypes.join(' + ')})`
                      : ''}
                    {rev.previousClinicianDecision.justification
                      ? ` — ${rev.previousClinicianDecision.justification}`
                      : ''}
                  </p>
                )}
                {rev.previousEngineSuggestion && (
                  <p className="text-[10px] opacity-75">
                    {t('نتيجة المحرك السابقة')}: {tril(rev.previousEngineSuggestion.headline)} · {rev.previousEngineAlgorithmVersion ?? rev.previousEngineSuggestion.algorithmVersion}
                  </p>
                )}
              </Surface>
            ))}
          </div>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}

/** Shared evidence list rendering (rationale + reference citation). */
function EvidenceList({
  items,
  tril,
  t,
  dark,
  tone = 'info',
}: {
  items: { signCode: string; domainCode: string; status: string; rationale: string; reference: string }[];
  tril: (value: { ar: string; fr: string; en: string }) => string;
  t: (text: string) => string;
  dark: boolean;
  tone?: 'info' | 'warning';
}) {
  const color = tone === 'warning' ? '#B45309' : '#0F766E';
  return (
    <div className="w-full min-w-0 flex flex-col gap-[6px]">
      {items.map((item) => {
        const sign = signByCode(item.signCode);
        const ref = REFERENCE_LABELS[item.reference];
        return (
          <div
            key={`${item.signCode}:${item.rationale.slice(0, 24)}`}
            className="w-full min-w-0 px-3 py-[8px] rounded-[10px] border"
            style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}
          >
            <div className="flex flex-row items-center gap-[6px] flex-wrap">
              <Icon name={tone === 'warning' ? 'alert-outline' : 'check-circle-outline'} size={14} color={color} />
              <p className="text-[12px] font-semibold">{sign ? tril(sign.labels) : item.signCode}</p>
              {ref && (
                <span
                  className="px-[7px] py-[2px] rounded-full text-[9px] font-semibold border"
                  style={{ borderColor: `${color}55`, color }}
                >
                  {t('المرجع')}: {tril(ref)}
                </span>
              )}
            </div>
            <p className="text-[11px] leading-[17px] opacity-85 mt-[2px]">{item.rationale}</p>
          </div>
        );
      })}
    </div>
  );
}
