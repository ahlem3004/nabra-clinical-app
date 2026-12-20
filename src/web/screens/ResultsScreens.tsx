import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DEMO_ASSESSMENT_ID, routePaths } from '../../navigation/routes';
import { ActionButton, CheckField, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { Icon, type IconName } from '../components/Icon';
import { useTranslation, useWindowWidth } from '../components/LocaleHelpers';
import { DemoNotice, PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { api } from '../services/api';
import {
  fetchDspResults,
  VoiceApiError,
  type DspJobDto,
  type DspMeasurementDto,
  type DspResultDto,
  type DspResultsResponse,
  type PraatMetadataDto,
} from '../services/voiceApi';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';
import { APP_MODE } from '../state/appMode';

const IS_API_MODE = APP_MODE === 'api';
import {
  REPORT_FINALIZE_VALIDATION,
  ReportFinalizeController,
  type ReportFinalizeSnapshot,
} from '../state/reportFinalize';
import {
  browserDraftStorage,
  clearStoredDraft,
  loadStoredDraft,
  storeDraft,
} from '../state/reportDraftRecovery';
import { MODULES } from './AssessmentScreens';

const PROFILE_NAMES = [
  'Flasque — النمط الرخو',
  'Spastique — النمط التشنجي',
  'Ataxique — النمط الرنحي',
  'Hypokinétique — النمط ناقص الحراك',
  'Hyperkinétique — النمط مفرط الحراك',
  'Unilatérale UMN — النمط العصبوني العلوي أحادي الجانب',
  'Mixte — النمط المختلط',
  'Indéterminé — غير محدد',
];

const SCALE_OPTIONS = [
  'لم يتم اختيار مقياس معتمد بعد',
  'BECD — Batterie d’Évaluation Clinique de la Dysarthrie',
  'FDA-2 — Frenchay Dysarthria Assessment',
];

/** Structured severity choices (minimal typing): stored verbatim on the
 *  backend via scaleCode/intelligibilityNote/functionalImpact. */
export const INTELLIGIBILITY_OPTIONS = [
  'غير مقيَّم بعد',
  'واضح في كل السياقات',
  'واضح جزئياً — يحتاج تكراراً أحياناً',
  'مفهوم جزء محدود من الكلام',
  'غير مفهوم دون سياق',
];

export const FUNCTIONAL_IMPACT_OPTIONS = [
  'غير مقيَّم بعد',
  'أثر محدود على التواصل اليومي',
  'أثر واضح على التواصل اليومي',
  'اعتماد كبير على وسائل داعمة',
];

type ResultTab = 'dsp' | 'profiles' | 'severity';

// G5 mode signal — same expression as App.tsx's useApi flag. API mode only:
// in demo mode the draft/finalize section below is NOT rendered at all, so
// demo behavior stays exactly as before (standing requirement).


// ---------------------------------------------------------------------------
// Phase-UX: REAL DSP pipeline for the results screen (API mode).
//
// The screen previously rendered static "no recordings / no measurements"
// placeholders without ever calling GET /assessments/:id/dsp-results — the
// endpoint (and the Phase-1 voice screen that feeds it) already existed, so
// real results were simply never fetched. The panel below loads the backend
// response and maps it to truthful, distinct states (pure helper, unit-tested):
//   loading → no-recordings → processing → failed → results (+ fetch error).
// Nothing is fabricated: every number shown comes from the backend DSP run.
// ---------------------------------------------------------------------------

export type DspPanelState = 'loading' | 'error' | 'no-recordings' | 'processing' | 'failed' | 'results';

/** Metric codes (nabra-dsp-1.0.0) → readable Arabic labels. */
export const DSP_METRIC_LABELS: Record<string, string> = {
  f0_mean: 'متوسط تردد الصوت (F0)',
  f0_median: 'وسيط تردد الصوت (F0)',
  f0_min: 'أدنى تردد (F0)',
  f0_max: 'أقصى تردد (F0)',
  f0_range: 'مدى التردد',
  f0_std: 'تقلب التردد (انحراف معياري)',
  f0_sdtone: 'تقلب التردد (صوت متواصل)',
  hnr_mean: 'نسبة الصوت إلى الضجيج (HNR)',
  cpp_mean: 'CPP — فحص الصوتية الدوري',
  jitter_local: 'الرجفان (Jitter)',
  jitter_local_abs: 'الرجفان (قيمة مطلقة)',
  shimmer_local: 'التلاشن (Shimmer)',
  intensity_mean: 'متوسط الشدة',
  intensity_min: 'أدنى شدة',
  intensity_max: 'أقصى شدة',
  voiced_fraction: 'نسبة الزمن المصوت',
  voiced_duration: 'زمن التصويت',
  total_duration: 'المدة الكلية',
  pause_count: 'عدد الوقفات',
  pause_total: 'زمن الوقفات الكلي',
  amr_rate: 'معدل AMR (تكرارات/ثانية)',
  amr_mean_period: 'متوسط زمن التكرار AMR',
  amr_period_cv: 'تقلب دورة AMR',
  amr_rep_count: 'عدد تكرارات AMR',
  // ---- Praat/Parselmouth sidecar metrics (praat_ prefix; separate engine) ----
  praat_duration_ms: 'المدة الكلية (Praat)',
  praat_f0_mean_hz: 'متوسط التردد الأساسي F0 (Praat)',
  praat_f0_min_hz: 'أدنى تردد أساسي (Praat)',
  praat_f0_max_hz: 'أقصى تردد أساسي (Praat)',
  praat_f0_std_hz: 'انحراف التردد الأساسي (Praat)',
  praat_f0_voiced_fraction_pct: 'نسبة الزمن المصوت (Praat)',
  praat_intensity_mean_db: 'متوسط الشدة (Praat)',
  praat_intensity_min_db: 'أدنى شدة (Praat)',
  praat_intensity_max_db: 'أقصى شدة (Praat)',
  praat_jitter_local_pct: 'الرجفان المحلي Jitter (Praat)',
  praat_jitter_local_absolute_us: 'الرجفان المحلي المطلق (Praat)',
  praat_shimmer_local_pct: 'التلاشن المحلي Shimmer (Praat)',
  praat_shimmer_local_db: 'التلاشن المحلي بالديسيبل (Praat)',
  praat_shimmer_apq3_pct: 'التلاشن APQ3 (Praat)',
  praat_shimmer_apq5_pct: 'التلاشن APQ5 (Praat)',
  praat_shimmer_apq11_pct: 'التلاشن APQ11 (Praat)',
  praat_shimmer_dda_pct: 'التلاشن DDA (Praat)',
  praat_hnr_mean_db: 'نسبة الصوت إلى الضجيج HNR (Praat)',
  praat_pulse_count: 'عدد النبضات الدورية (Praat)',
  praat_mean_period_ms: 'متوسط زمن الدورة (Praat)',
  praat_stdev_period_ms: 'انحراف زمن الدورة (Praat)',
  praat_formant_f1_hz: 'الفورمانت F1 (Praat)',
  praat_formant_f2_hz: 'الفورمانت F2 (Praat)',
  praat_formant_f3_hz: 'الفورمانت F3 (Praat)',
  praat_formant_f4_hz: 'الفورمانت F4 (Praat)',
};

const SAMPLE_TYPE_LABELS: Record<string, string> = {
  SUSTAINED_VOWEL: 'صوت متواصل',
  AMR: 'تكرار متسارع (AMR)',
  SMR: 'تكرار متسارع متغاير (SMR)',
  READING: 'قراءة نص',
  CONNECTED_SPEECH: 'كلام متواصل',
  OTHER: 'مهمة أخرى',
};

// ---------------------------------------------------------------------------
// Praat/Parselmouth results (M3) — pure helpers, unit-tested. The UI must
// treat an absent/null praat block as "no Praat analysis", NEVER as zero
// values, and must keep Praat measurements visually separate from the
// NABRA DSP engine's own measurements.
// ---------------------------------------------------------------------------

export type PraatDisplayStatus = 'absent' | 'ok' | 'unavailable' | 'skipped';

/** Maps the backend Praat metadata block to the UI display status. */
export function derivePraatDisplayStatus(praat: PraatMetadataDto | null | undefined): PraatDisplayStatus {
  if (!praat) return 'absent';
  if (praat.status === 'OK') return 'ok';
  if (praat.status === 'UNAVAILABLE') return 'unavailable';
  if (praat.status === 'SKIPPED_QUALITY_FAILED') return 'skipped';
  return 'absent';
}

/** Splits the flat measurement list by engine of origin — the `praat_`
 *  prefix is the provenance contract from the backend mapper. */
export function splitPraatMeasurements(measurements: DspMeasurementDto[]): {
  engine: DspMeasurementDto[];
  praat: DspMeasurementDto[];
} {
  return {
    engine: measurements.filter((m) => !m.metricCode.startsWith('praat_')),
    praat: measurements.filter((m) => m.metricCode.startsWith('praat_')),
  };
}

export const PRAAT_FORMANT_CODES = [
  'praat_formant_f1_hz',
  'praat_formant_f2_hz',
  'praat_formant_f3_hz',
  'praat_formant_f4_hz',
] as const;

export interface PraatFormantRow {
  formant: 'F1' | 'F2' | 'F3' | 'F4';
  /** null = Praat reported this formant undefined — NEVER rendered as 0. */
  value: number | null;
  unit: string;
  note: string | null;
}

/** F1–F4 table rows: values from measurement rows; unavailable formants from
 *  the metadata block's `unavailable` list (honest null + note). */
export function formantRows(
  praatMeasurements: DspMeasurementDto[],
  praat: PraatMetadataDto | null,
): PraatFormantRow[] {
  const names = ['F1', 'F2', 'F3', 'F4'] as const;
  return PRAAT_FORMANT_CODES.map((code, index) => {
    const row = praatMeasurements.find((m) => m.metricCode === code);
    if (row) return { formant: names[index], value: row.value, unit: row.unit, note: null };
    const unavailable = praat?.unavailable?.find((u) => u.code === code);
    return { formant: names[index], value: null, unit: 'Hz', note: unavailable?.note ?? null };
  });
}

export interface PitchContourSeriesPoint {
  tMs: number;
  /** null = unvoiced instant (gap in the rendering — never interpolated). */
  f0Hz: number | null;
}

/** Pitch contour for rendering: triples → points, evenly decimated to
 *  `maxPoints` (endpoints kept), nulls preserved. */
export function pitchContourSeries(praat: PraatMetadataDto | null, maxPoints = 800): PitchContourSeriesPoint[] {
  const raw = praat?.pitchContour?.points ?? [];
  if (raw.length === 0) return [];
  const selected =
    raw.length <= maxPoints
      ? raw
      : Array.from({ length: maxPoints }, (_, i) => raw[Math.round((i * (raw.length - 1)) / (maxPoints - 1))]);
  return selected.map(([tMs, f0Hz]) => ({ tMs, f0Hz }));
}

/**
 * Maps the backend dsp-results payload to the panel state (pure, tested).
 * Processing = recordings/jobs exist but no completed result yet.
 * Failed = every job FAILED (or the recordings all FAILED).
 */
export function deriveDspPanelState(
  recordings: { id: string; status: string }[],
  jobs: Pick<DspJobDto, 'status'>[],
  results: Pick<DspResultDto, 'qualityStatus'>[],
): DspPanelState {
  if (recordings.length === 0) return 'no-recordings';
  if (results.some((r) => r.qualityStatus === 'QUALITY_OK' || r.qualityStatus === 'LOW_QUALITY')) return 'results';
  if (jobs.length > 0 && jobs.every((j) => j.status === 'FAILED')) return 'failed';
  if (jobs.length > 0 && jobs.every((j) => j.status === 'CANCELLED')) return 'failed';
  return 'processing';
}

/** Praat pitch contour (real backend data) → line canvas. Unvoiced instants
 *  (null f0) break the line — gaps are honest, never interpolated. */
function PitchContourCanvas({ series, dark }: { series: PitchContourSeriesPoint[]; dark: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = (canvas.width = canvas.clientWidth || 600);
    const h = (canvas.height = 110);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = dark ? '#0F1A2A' : '#F6F7FB';
    ctx.fillRect(0, 0, w, h);
    const voiced = series.filter((p): p is { tMs: number; f0Hz: number } => p.f0Hz !== null);
    if (voiced.length < 2) return;
    const tMin = series[0].tMs;
    const tMax = series[series.length - 1].tMs || 1;
    const fMin = Math.min(...voiced.map((p) => p.f0Hz));
    const fMax = Math.max(...voiced.map((p) => p.f0Hz));
    const pad = Math.max(5, (fMax - fMin) * 0.15);
    const yFor = (f0: number) => h - 8 - ((f0 - (fMin - pad)) / Math.max(1e-6, fMax + pad - (fMin - pad))) * (h - 16);
    const xFor = (tMs: number) => (tMax === tMin ? 0 : ((tMs - tMin) / (tMax - tMin)) * (w - 8) + 4);
    // subtle reference gridlines at min/mid/max of the voiced range
    ctx.strokeStyle = dark ? '#24334D' : '#DFE7F2';
    ctx.lineWidth = 1;
    for (const f of [fMin, (fMin + fMax) / 2, fMax]) {
      ctx.beginPath();
      ctx.moveTo(0, yFor(f));
      ctx.lineTo(w, yFor(f));
      ctx.stroke();
    }
    ctx.strokeStyle = dark ? '#4D7FC4' : '#2B5CA8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let penDown = false;
    for (const point of series) {
      if (point.f0Hz === null) {
        penDown = false;
        continue;
      }
      const x = xFor(point.tMs);
      const y = yFor(point.f0Hz);
      if (!penDown) {
        ctx.moveTo(x, y);
        penDown = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }, [series, dark]);
  return <canvas ref={ref} className="w-full" style={{ height: 110 }} />;
}

function DspAnalysisPanel({ assessmentId, patientHref }: { assessmentId: string; patientHref: string | null }) {
  const { t, dark } = useTranslation();
  const [state, setState] = useState<DspPanelState>('loading');
  const [data, setData] = useState<DspResultsResponse | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setState('loading');
    fetchDspResults(assessmentId)
      .then((response) => {
        if (!active) return;
        setData(response);
        setState(deriveDspPanelState(response.recordings, response.jobs, response.results));
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorStatus(err instanceof VoiceApiError ? err.status : null);
        setState('error');
      });
    return () => {
      active = false;
    };
  }, [assessmentId]);

  if (state === 'loading') {
    return (
      <PageSection title="التسجيلات والقياسات الصوتية">
        <Surface contentClassName="flex flex-col items-center gap-2 !p-[18px]">
          <Icon name="progress-clock" size={22} color={dark ? '#60A5FA' : '#0037B0'} />
          <span className="text-[12px]">{t('جارٍ تحميل التسجيلات والقياسات من الخادم...')}</span>
        </Surface>
      </PageSection>
    );
  }

  if (state === 'error') {
    return (
      <PageSection title="التسجيلات والقياسات الصوتية">
        <Surface contentClassName="flex flex-col gap-2 !p-[18px]">
          <InlineNotice
            tone="warning"
            text={
              errorStatus === 404
                ? t('خدمة التحليل الصوتي غير متوفرة على الخادم. تحقق من تشغيل نسخة حديثة من الخادم ثم أعد المحاولة.')
                : t('تعذر تحميل التسجيلات والقياسات. تحقق من الاتصال ثم أعد تحميل الصفحة — لا توجد بيانات بديلة معروضة.')
            }
          />
          <ActionButton
            label={t('إعادة المحاولة')}
            icon="refresh"
            variant="secondary"
            onPress={() => {
              setState('loading');
              fetchDspResults(assessmentId)
                .then((response) => {
                  setData(response);
                  setState(deriveDspPanelState(response.recordings, response.jobs, response.results));
                })
                .catch((err: unknown) => {
                  setErrorStatus(err instanceof VoiceApiError ? err.status : null);
                  setState('error');
                });
            }}
          />
        </Surface>
      </PageSection>
    );
  }

  if (state === 'no-recordings') {
    return (
      <PageSection title="التسجيلات الصوتية" subtitle="لا يوجد تسجيل لهذا التقييم بعد.">
        <Surface contentClassName="flex flex-col gap-2 !p-[18px]">
          <Icon name="microphone-off" size={24} color={dark ? '#60A5FA' : '#0037B0'} />
          <span className="text-[12px] leading-[20px]">
            {t('لا توجد تسجيلات مرتبطة بهذا التقييم. القياسات الصوتية تظهر فقط بعد تسجيل فعلي.') }
          </span>
          <span className="text-[11px] leading-[18px] opacity-80">
            {t('الخطوة التالية: تأكد من توثيق موافقة التسجيل في ملف المريض، ثم افتح شاشة التسجيل من مساحة عمل التقييم وسجّل العينة المناسبة.')}
          </span>
          {patientHref && (
            <ActionButton
              label={t('فتح ملف المريض لتوثيق الموافقة')}
              icon="shield-check-outline"
              variant="secondary"
              onPress={() => window.location.assign(patientHref)}
            />
          )}
        </Surface>
      </PageSection>
    );
  }

  if (state === 'processing') {
    return (
      <PageSection title="التحليل الصوتي (DSP)">
        <Surface contentClassName="flex flex-col items-center gap-2 !p-[18px]">
          <Icon name="progress-clock" size={24} color={dark ? '#60A5FA' : '#0037B0'} />
          <span className="text-[12px]">{t('التسجيل مرفوع والتحليل جارٍ أو في الانتظار على الخادم.')}</span>
          <span className="text-[11px] opacity-80">{t('أعد تحميل الصفحة بعد قليل لعرض القياسات عند اكتمال المعالجة.')}</span>
        </Surface>
      </PageSection>
    );
  }

  if (state === 'failed') {
    return (
      <PageSection title="التحليل الصوتي (DSP)">
        <Surface contentClassName="flex flex-col gap-2 !p-[18px]">
          <InlineNotice tone="warning" text={t('فشل التحليل الصوتي لهذا التسجيل. سجّل العينة من جديد من شاشة التسجيل ثم أعد المحاولة — لا توجد قياسات لعرضها.')} />
          <ActionButton
            label={t('فتح شاشة التسجيل')}
            icon="microphone-outline"
            onPress={() => window.history.back()}
          />
        </Surface>
      </PageSection>
    );
  }

  // state === 'results' — REAL backend measurements only.
  const results = (data?.results ?? []).filter((r) => r.qualityStatus === 'QUALITY_OK' || r.qualityStatus === 'LOW_QUALITY');
  return (
    <>
      <PageSection title="التسجيلات الصوتية" subtitle={t('تسجيلات فعلية مرتبطة بهذا التقييم')}>
        <Surface contentClassName="flex flex-col gap-2 !p-[18px]">
          {(data?.recordings ?? []).map((recording) => (
            <div key={recording.id} className="flex flex-row items-center justify-between gap-2 flex-wrap">
              <span className="text-[12px] font-semibold">
                {SAMPLE_TYPE_LABELS[recording.speechSampleType ?? 'OTHER'] ?? t('مهمة أخرى')}
              </span>
              <span className="text-[10px] opacity-70" dir="ltr">
                {recording.durationMs != null ? `${Math.round(recording.durationMs / 1000)} s` : '—'} · {recording.status}
              </span>
            </div>
          ))}
        </Surface>
      </PageSection>
      <PageSection title="القياسات الصوتية المستخرجة (DSP)" subtitle={t('قياسات من إنتاج المعالجة الفعلية على الخادم — دعم قرار وليست تشخيصاً')}>
        {results.map((result) => {
          const { engine: engineMeasurements, praat: praatMeasurements } = splitPraatMeasurements(result.measurements);
          const praatStatus = derivePraatDisplayStatus(result.praat);
          const contour = pitchContourSeries(result.praat ?? null);
          return (
          <Surface key={result.dspResultId} contentClassName="flex flex-col gap-3 !p-[18px]">
            <div className="flex flex-row items-center gap-2 flex-wrap">
              <span
                className="px-[9px] py-[3px] rounded-full border text-[10px] font-semibold"
                style={{
                  borderColor: result.qualityStatus === 'QUALITY_OK' ? (dark ? '#2DD4BF55' : '#0F766E55') : dark ? '#FBBF2455' : '#B4530955',
                  color: result.qualityStatus === 'QUALITY_OK' ? (dark ? '#2DD4BF' : '#0F766E') : dark ? '#FBBF24' : '#B45309',
                }}
              >
                {result.qualityStatus === 'QUALITY_OK' ? t('جودة صوتية مقبولة') : t('جودة منخفضة — تُقرأ بحذر')}
              </span>
              <span dir="ltr" className="text-[10px] opacity-60 font-mono-code">{result.algorithmVersion ?? ''}</span>
            </div>
            <p className="text-[11px] font-semibold leading-[16px]">{t('محرك NABRA DSP')}</p>
            <div className="w-full min-w-0 grid grid-cols-2 md:grid-cols-3 gap-2">
              {engineMeasurements.map((m) => (
                <div key={m.metricCode} className="px-3 py-[8px] rounded-[10px] border" style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}>
                  <p className="text-[11px] font-semibold leading-[16px]">{DSP_METRIC_LABELS[m.metricCode] ?? m.metricCode}</p>
                  <p className="text-[13px] font-bold" dir="ltr">{m.value} <span className="text-[10px] font-medium opacity-70">{m.unit}</span></p>
                </div>
              ))}
            </div>
            {result.praat && (
              <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: dark ? '#35445A' : '#E8EDF4' }}>
                <div className="flex flex-row items-center gap-2 flex-wrap">
                  <span
                    className="px-[9px] py-[3px] rounded-full border text-[10px] font-semibold"
                    style={{
                      borderColor:
                        praatStatus === 'ok'
                          ? dark ? '#2DD4BF55' : '#0F766E55'
                          : praatStatus === 'unavailable'
                            ? dark ? '#FBBF2455' : '#B4530955'
                            : dark ? '#94A3B855' : '#64748B55',
                      color:
                        praatStatus === 'ok'
                          ? dark ? '#2DD4BF' : '#0F766E'
                          : praatStatus === 'unavailable'
                            ? dark ? '#FBBF24' : '#B45309'
                            : dark ? '#CBD5E1' : '#64748B',
                    }}
                  >
                    {praatStatus === 'ok'
                      ? t('تحليل Praat مكتمل')
                      : praatStatus === 'unavailable'
                        ? t('تحليل Praat غير متوفر')
                        : t('تم تخطي تحليل Praat — جودة التسجيل غير كافية')}
                  </span>
                  {result.praat.versions && (
                    <span dir="ltr" className="text-[10px] opacity-60 font-mono-code">
                      Praat {result.praat.versions.praat} · Parselmouth {result.praat.versions.parselmouth}
                    </span>
                  )}
                  {result.praat.engineId && (
                    <span dir="ltr" className="text-[10px] opacity-60 font-mono-code">{result.praat.engineId}</span>
                  )}
                </div>

                {praatStatus !== 'ok' && result.praat.note && (
                  <span className="text-[11px] leading-[17px] opacity-80">{result.praat.note}</span>
                )}

                {praatStatus === 'ok' && (
                  <>
                    <p className="text-[11px] font-semibold leading-[16px]">
                      {t('قياسات Praat — منفصلة تماماً عن قياسات محرك NABRA DSP')}
                    </p>
                    <div className="w-full min-w-0 grid grid-cols-2 md:grid-cols-3 gap-2">
                      {praatMeasurements
                        .filter((m) => !(PRAAT_FORMANT_CODES as readonly string[]).includes(m.metricCode))
                        .map((m) => (
                          <div key={m.metricCode} className="px-3 py-[8px] rounded-[10px] border" style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}>
                            <p className="text-[11px] font-semibold leading-[16px]">{DSP_METRIC_LABELS[m.metricCode] ?? m.metricCode}</p>
                            <p className="text-[13px] font-bold" dir="ltr">{m.value} <span className="text-[10px] font-medium opacity-70">{m.unit}</span></p>
                          </div>
                        ))}
                    </div>

                    {contour.length >= 2 && (
                      <div className="flex flex-col gap-1">
                        <p className="text-[11px] font-semibold">{t('منحنى التردد الأساسي F0 عبر الزمن (الفترات غير المصوّتة تظهر فراغات)')}</p>
                        <PitchContourCanvas series={contour} dark={dark} />
                      </div>
                    )}

                    <div className="flex flex-col gap-1">
                      <p className="text-[11px] font-semibold">{t('الفورمانت F1–F4 (وسيط القياسات)')}</p>
                      <div className="w-full grid grid-cols-2 md:grid-cols-4 gap-2">
                        {formantRows(praatMeasurements, result.praat).map((row) => (
                          <div key={row.formant} className="px-3 py-[8px] rounded-[10px] border" style={{ borderColor: dark ? '#35445A' : '#E2E8F0' }}>
                            <p className="text-[11px] font-semibold" dir="ltr">{row.formant}</p>
                            {row.value !== null ? (
                              <p className="text-[13px] font-bold" dir="ltr">
                                {row.value} <span className="text-[10px] font-medium opacity-70">{row.unit}</span>
                              </p>
                            ) : (
                              <p className="text-[13px] font-bold opacity-50" dir="ltr" title={row.note ?? ''}>—</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-row flex-wrap items-center gap-x-3 gap-y-1 text-[10px] opacity-70">
                      <span>{t('معاملات التحليل المرسلة')}:</span>
                      <span dir="ltr" className="font-mono-code">
                        {Object.entries(result.praat.params ?? {})
                          .map(([key, value]) => `${key}=${value}`)
                          .join(' · ')}
                      </span>
                      {result.praat.formantCeilingHz != null && (
                        <span>
                          {t('حد التردد للفورمانت')}: <span dir="ltr">{result.praat.formantCeilingHz} Hz</span>
                        </span>
                      )}
                      {result.praat.processedAt && (
                        <span dir="ltr" className="font-mono-code">{result.praat.processedAt}</span>
                      )}
                    </div>

                    {(result.praat.unavailable?.length ?? 0) > 0 && (
                      <div className="flex flex-col gap-1">
                        <p className="text-[11px] font-semibold">{t('قياسات Praat غير المتوفرة (لم يحسبها Praat — لا قيم مُختلقة)')}</p>
                        {result.praat.unavailable!.map((item) => (
                          <div key={item.code} className="flex flex-col gap-0.5">
                            <span className="text-[11px] font-medium">{DSP_METRIC_LABELS[item.code] ?? item.code}</span>
                            <span className="text-[10px] leading-[15px] opacity-70" dir="ltr">{item.note}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {(result.praat.notes?.length ?? 0) > 0 && (
                      <div className="flex flex-col gap-1">
                        <p className="text-[11px] font-semibold">{t('ملاحظات محرك Praat')}</p>
                        {result.praat.notes!.map((note) => (
                          <span key={note} className="text-[10px] leading-[16px] opacity-75" dir="ltr" style={{ textAlign: 'start' }}>· {note}</span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            {result.limitations.length > 0 && (
              <div className="flex flex-col gap-1 pt-2 border-t" style={{ borderColor: dark ? '#35445A' : '#E8EDF4' }}>
                {result.limitations.map((limitation) => (
                  <span key={limitation} className="text-[10px] leading-[16px] opacity-75">⚠ {limitation}</span>
                ))}
              </div>
            )}
          </Surface>
          );
        })}
      </PageSection>
    </>
  );
}

export function ResultsAnalysisScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const width = useWindowWidth();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();
  const { patients, assessments, professionalNotes, setProfessionalNote, questionnaireAnswers } = useDemoClinicalStore();
  const [tab, setTab] = useState<ResultTab>('dsp');
  const [message, setMessage] = useState('');

  // API-mode unknown-assessment guard (same semantics as the report screen):
  // a deep link to an unknown id renders an honest not-found state instead of
  // content under the wrong assessment. Demo keeps its legacy fallback.
  const assessment =
    assessments.find((item) => item.id === assessmentId) ??
    (IS_API_MODE ? undefined : assessments[0]);
  const patient = assessment
    ? patients.find((item) => item.id === assessment.patientId) ?? null
    : null;

  const tabs: { id: ResultTab; title: string; icon: IconName }[] = [
    { id: 'dsp', title: '1. Analyse vocale — DSP', icon: 'waveform' },
    { id: 'severity', title: '2. تقييم الشدة', icon: 'tune-variant' },
  ];

  const currentQ = questionnaireAnswers[`${assessmentId}:q3`] ?? '';
  const desktop = width >= 1200;
  const save = () => setMessage('حُفظت قراءة المختص في ذاكرة الجلسة فقط.');

  if (IS_API_MODE && !assessment) {
    return (
      <WorkspaceShell
        title="تحليل النتائج"
        subtitle={assessmentId}
        activeKey="voice"
        backHref={routePaths.assessmentsList}
      >
        <InlineNotice
          tone="warning"
          text="التقييم المطلوب غير موجود في هذه العيادة. اختر تقييماً من القائمة."
        />
        <div className="flex flex-row flex-wrap gap-2">
          <ActionButton label="عرض قائمة التقييمات" icon="clipboard-text-outline" variant="secondary" onPress={() => navigate(routePaths.assessmentsList)} />
        </div>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title="تحليل النتائج"
      subtitle={`تحليل وصفي ومراجعة مهنية · ${assessmentId}`}
      activeKey="voice"
      backHref={routePaths.assessment(assessmentId)}
    >
      {!IS_API_MODE && (
        <DemoNotice>لا توجد تسجيلات صوتية أو قياسات DSP فعلية. لا يُصدر التطبيق تشخيصاً أو شدة تلقائية.</DemoNotice>
      )}

      <div className="w-full min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`max-w-full min-w-0 shrink flex flex-row flex-wrap items-center gap-2 px-[13px] py-[11px] rounded-[11px] border cursor-pointer ${
                active
                  ? dark
                    ? 'bg-[#2563EB] border-[#3B82F6]'
                    : 'bg-[#0037B0] border-[#0037B0]'
                  : dark
                    ? 'bg-[#202D42] border-[#35445A]'
                    : 'bg-[rgba(238,244,253,0.8)] border-[rgba(196,197,215,0.4)]'
              }`}
            >
              <Icon name={item.icon} size={17} color={active ? '#FFFFFF' : dark ? '#60A5FA' : '#0037B0'} />
              <span
                className={`flex-1 min-w-0 font-medium text-[11px] leading-[18px] text-start ${
                  active ? 'text-white' : dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'
                }`}
              >
                {t(item.title)}
              </span>
            </button>
          );
        })}
      </div>

      {tab === 'dsp' && !IS_API_MODE && (
        <>
          <PageSection title="التسجيلات الصوتية الموافق عليها">
            <Surface contentClassName="w-full min-w-0 flex flex-col items-center gap-[10px] !p-[18px]">
              <Icon name="microphone-off" size={24} color={dark ? '#60A5FA' : '#0037B0'} />
              <span className={`max-w-full min-w-0 text-[12px] leading-[21px] text-center ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                {t('وضع العرض التجريبي: لا يوجد تسجيل صوتي فعلي. تسجيل العينة يتم من شاشة التسجيل في وضع الاتصال بالخادم.')}
              </span>
            </Surface>
          </PageSection>
        </>
      )}

      {tab === 'dsp' && IS_API_MODE && (
        <DspAnalysisPanel
          assessmentId={assessmentId}
          patientHref={patient ? routePaths.patient(patient.id) : null}
        />
      )}

      {tab === 'dsp' && (
          <PageSection title="ملخص التوثيق الوصفي">
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-[10px] !p-4">
              <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('إجابة جودة الصوت')}
              </span>
              <span className={`max-w-full min-w-0 text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                {currentQ ? t(currentQ) : t('لم تتم الإجابة')}
              </span>
              <span className={`max-w-full min-w-0 text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('هذه إجابة مقابلة منفصلة عن القياس الصوتي؛ راجعها المختص مع بقية الملاحظات.')}
              </span>
              <ActionButton
                label="التصنيف السريري (D01–D07)"
                icon="waves"
                variant="secondary"
                onPress={() => navigate(routePaths.dysarthriaClassification(assessmentId))}
              />
            </Surface>
          </PageSection>
      )}

      {tab === 'severity' && <SeverityAssessmentContent assessmentId={assessmentId} compact={!desktop} />}

      <PageSection title="استنتاج وقراءة المختص (Orthophoniste)" subtitle="تفسير مهني مستقل بعد مراجعة الملف كاملاً.">
        <FormTextField
          label="التفسير السريري النهائي للمختص"
          value={professionalNotes[assessmentId] ?? ''}
          onChange={(value) => setProfessionalNote(assessmentId, value)}
          multiline
          placeholder="دوّن قراءة المختص ومسوغاتها، دون استنتاج آلي..."
        />
        <ActionButton label="حفظ قراءة المختص" icon="content-save-outline" onPress={save} />
      </PageSection>

      {message ? <InlineNotice tone="success" text={message} /> : null}

      <div className="flex flex-row flex-wrap gap-[9px]">
        <ActionButton label="حفظ التقدم" icon="content-save-outline" variant="secondary" onPress={save} />
        <ActionButton
          label="معاينة التقرير السريري"
          icon="file-document-outline"
          onPress={() => navigate(routePaths.report(assessmentId))}
        />
      </div>
    </WorkspaceShell>
  );
}

/**
 * Phase 3: explicit persistence badge (API mode only — demo mode always has
 * an empty persistState, so this renders nothing there). States come from
 * the API-backed store; 'error' asks the clinician to retry the change.
 */
function PersistBadge({ state, dark }: { state: string | undefined; dark: boolean }) {
  if (!state || state === 'local') return null;
  const label =
    state === 'saving'
      ? 'جارٍ الحفظ على الخادم...'
      : state === 'saved'
        ? 'محفوظ على الخادم ✓'
        : 'فشل الحفظ — أعد إدخال التغيير';
  const color = state === 'error' ? '#B91C1C' : state === 'saving' ? '#687488' : '#15803D';
  return (
    <span role="status" className="text-[10px]" style={{ color }}>
      {label}
    </span>
  );
}

function ClinicalProfileComparisonContent({ assessmentId, compact }: { assessmentId: string; compact: boolean }) {
  const { severityForms, setSeverityValue, persistState } = useDemoClinicalStore();
  const { t, dark } = useTranslation();
  const [openProfile, setOpenProfile] = useState(0);
  const [confirmed, setConfirmed] = useState(false);

  const selected = severityForms[assessmentId]?.profile ?? '';
  const savedNote = severityForms[assessmentId]?.comparisonNote ?? '';
  const set = (key: string, value: string) => setSeverityValue(assessmentId, key, value);

  const documentedCount = useMemo(
    () => Object.keys(severityForms[assessmentId] ?? {}).filter((key) => key.startsWith('profileEvidence:')).length,
    [assessmentId, severityForms],
  );
  const choices = [...PROFILE_NAMES.slice(0, 7), PROFILE_NAMES[7]];
  const evidenceFor = (profile: string, kind: string) => severityForms[assessmentId]?.[`profileEvidence:${profile}:${kind}`] ?? '';
  const updateEvidence = (profile: string, kind: string, value: string) => set(`profileEvidence:${profile}:${kind}`, value);

  const profileChoice = (
    <ChoiceField
      label={compact ? 'قراءة المختص (يشمل Mixte / Indéterminé)' : 'التفسير السريري المعتمد'}
      value={selected}
      options={choices}
      onChange={(value) => {
        set('profile', value);
        set('profileConfirmed', 'false');
      }}
      helper="اختيار يدوي فقط؛ لا توجد توصية تشخيصية أو معايير آلية."
    />
  );

  return (
    <PageSection title="مقارنة الأنماط السريرية" subtitle="لا تُطبّق الشاشة معايير سريرية أو قواعد تصنيف. يسجل المختص قراءته ومصادرها.">
      <PersistBadge state={persistState[`comparison:${assessmentId}`]} dark={dark} />
      {compact ? (
        <Surface contentClassName="flex flex-col gap-[13px] !p-[15px]">
          {profileChoice}
          {selected ? (
            <ProfileEvidenceEditor
              profile={selected}
              values={{
                supporting: evidenceFor(selected, 'supporting'),
                conflicting: evidenceFor(selected, 'conflicting'),
                missing: evidenceFor(selected, 'missing'),
                source: evidenceFor(selected, 'source'),
              }}
              onChange={updateEvidence}
            />
          ) : (
            <InlineNotice text="اختر قراءة مهنية يدوية لعرض خانات توثيق الأدلة." />
          )}
          <FormTextField
            label="ملاحظات المختص القابلة للتعديل"
            value={savedNote}
            onChange={(value) => set('comparisonNote', value)}
            multiline
            placeholder="سجّل قراءة المختص ومبرراتها..."
          />
          <CheckField
            label="تأكيد أن القراءة صادرة عن الأخصائي بعد مراجعة المعطيات"
            value={confirmed || severityForms[assessmentId]?.profileConfirmed === 'true'}
            onChange={(value) => {
              setConfirmed(value);
              set('profileConfirmed', String(value));
            }}
          />
        </Surface>
      ) : (
        <div className="w-full min-w-0 flex flex-row items-start gap-[15px]">
          <div className="flex-1 min-w-0 flex flex-col gap-[10px]">
            {PROFILE_NAMES.map((name, index) => {
              const hasNotes = Object.keys(severityForms[assessmentId] ?? {}).some((key) => key.startsWith(`profileEvidence:${name}:`));
              return (
                <Surface key={name} contentClassName="w-full min-w-0 !p-[14px] flex flex-col gap-[13px]">
                  <button
                    type="button"
                    onClick={() => setOpenProfile(openProfile === index ? -1 : index)}
                    className="w-full min-w-0 flex flex-row items-start justify-between gap-[9px] cursor-pointer text-start"
                  >
                    <div className="flex-1 min-w-0 flex flex-col gap-[6px]">
                      <span className={`w-full font-semibold text-[13px] leading-[20px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                        {t(name)}
                      </span>
                      <span
                        className={`self-start font-medium text-[10px] leading-[16px] px-2 py-1 rounded-full ${
                          dark ? 'bg-[#263449] text-[#CBD5E1]' : 'bg-[#E2E8F0] text-[#475569]'
                        }`}
                      >
                        {t('مراجعة يدوية')} · {t(hasNotes ? 'توجد ملاحظات' : 'لا توجد أدلة مسجلة')}
                      </span>
                    </div>
                    <Icon name={openProfile === index ? 'chevron-up' : 'chevron-down'} size={20} color={dark ? '#60A5FA' : '#0037B0'} />
                  </button>
                  {openProfile === index && (
                    <ProfileEvidenceEditor
                      profile={name}
                      values={{
                        supporting: evidenceFor(name, 'supporting'),
                        conflicting: evidenceFor(name, 'conflicting'),
                        missing: evidenceFor(name, 'missing'),
                        source: evidenceFor(name, 'source'),
                      }}
                      onChange={updateEvidence}
                    />
                  )}
                </Surface>
              );
            })}
          </div>

          <Surface className="flex-1 min-w-0" contentClassName="w-full min-w-0 flex flex-col gap-[14px] !p-4">
            <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
              {t('المراجعة النهائية للمختص (Orthophoniste)')}
            </span>
            {profileChoice}
            <span className={`max-w-full min-w-0 text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
              {t(`توجد ${documentedCount} خانة أدلة يدوية محفوظة عبر الأنماط؛ لا تُجمع إلى درجة أو توصية.`)}
            </span>
            <FormTextField
              label="ملاحظات المختص القابلة للتعديل"
              value={savedNote}
              onChange={(value) => set('comparisonNote', value)}
              multiline
              placeholder="سجّل قراءة المختص ومبرراتها..."
            />
            <CheckField
              label="تأكيد أن القراءة صادرة عن الأخصائي بعد مراجعة المعطيات"
              value={confirmed || severityForms[assessmentId]?.profileConfirmed === 'true'}
              onChange={(value) => {
                setConfirmed(value);
                set('profileConfirmed', String(value));
              }}
            />
            <InlineNotice text="الحالة محفوظة في ذاكرة العرض؛ لا تمثل نظام مقارنة سريري معتمداً." />
          </Surface>
        </div>
      )}
    </PageSection>
  );
}

function ProfileEvidenceEditor({
  profile,
  values,
  onChange,
}: {
  profile: string;
  values: Record<'supporting' | 'conflicting' | 'missing' | 'source', string>;
  onChange: (profile: string, kind: string, value: string) => void;
}) {
  const { t, dark } = useTranslation();
  return (
    <div className={`flex flex-col gap-3 pt-3 border-t ${dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.25)]'}`}>
      <span className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
        {t('توثيق المختص لهذه القراءة فقط')}
      </span>
      <FormTextField
        label="ملاحظات داعمة (اختياري — ليست معايير نظامية)"
        value={values.supporting}
        onChange={(value) => onChange(profile, 'supporting', value)}
        multiline
        placeholder="أدخل المشاهدات التي اختار المختص توثيقها ومصدرها..."
      />
      <FormTextField
        label="ملاحظات متعارضة أو بديلة (اختياري)"
        value={values.conflicting}
        onChange={(value) => onChange(profile, 'conflicting', value)}
        multiline
        placeholder="دوّن الملاحظات المتعارضة أو البدائل التي يجب مراجعتها..."
      />
      <FormTextField
        label="معلومات ناقصة / تحتاج استكمالاً (اختياري)"
        value={values.missing}
        onChange={(value) => onChange(profile, 'missing', value)}
        multiline
        placeholder="ما البيانات أو الفحوص التي لم تتوفر بعد؟"
      />
      <FormTextField
        label="مصدر الملاحظات (اختياري)"
        value={values.source}
        onChange={(value) => onChange(profile, 'source', value)}
        placeholder="رقم التقييم أو المهمة أو الملاحظة المصدر..."
      />
    </div>
  );
}

export function SeverityAssessmentScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const width = useWindowWidth();
  const compact = width < 1200;
  return (
    <WorkspaceShell
      title="تقييم شدة اضطراب النطق"
      subtitle={`تقييم يدوي وفق مقياس يحدده الأخصائي · ${assessmentId}`}
      activeKey="voice"
      backHref={routePaths.results(assessmentId)}
    >
      <DemoNotice>لا توجد عتبات أو درجات آلية. أدخل فقط الدرجة التي سجلها المختص وفق المقياس المحدد.</DemoNotice>
      <SeverityAssessmentContent assessmentId={assessmentId} compact={compact} />
    </WorkspaceShell>
  );
}

function SeverityAssessmentContent({ assessmentId, compact }: { assessmentId: string; compact: boolean }) {
  const { severityForms, setSeverityValue, persistState } = useDemoClinicalStore();
  const { dark } = useTranslation();
  const [message, setMessage] = useState('');
  const values = severityForms[assessmentId] ?? {};
  const set = (key: string, value: string) => setSeverityValue(assessmentId, key, value);

  const save = () => {
    if (!values.scale || values.scale === SCALE_OPTIONS[0]) {
      setMessage('لم يتم اختيار مقياس سريري بعد — اختر مقياساً من القائمة أولاً.');
    }
  };

  return (
    <>
      <PersistBadge state={persistState[`severity:${assessmentId}`]} dark={dark} />
      <div className="w-full min-w-0 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="flex-1 min-w-0">
          <PageSection title={compact ? 'المقياس السريري المُعتمد' : 'حالة التقييم'}>
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
              {!compact && (
                <ChoiceField
                  label="حالة التقييم"
                  value={values.status ?? 'Not assessed — لم يتم التقييم'}
                  options={[
                    'Not assessed — لم يتم التقييم',
                    'In progress — قيد الإنجاز',
                    'Incomplete — غير مكتمل',
                    'Completed — مكتمل',
                  ]}
                  onChange={(value) => set('status', value)}
                />
              )}
              <ChoiceField
                label={compact ? 'المقياس المُعتمد' : 'المقياس السريري أو البروتوكول المختار'}
                value={values.scale ?? SCALE_OPTIONS[0]}
                options={SCALE_OPTIONS}
                onChange={(value) => set('scale', value)}
                helper="اختر مقياساً مناسباً؛ لا يتم احتساب الدرجات في NABRA."
              />
              <FormTextField
                label="الدرجة المسجلة وفق المقياس المختار (اختياري)"
                value={values.scaleNote ?? ''}
                onChange={(value) => set('scaleNote', value)}
                placeholder="مثال: المستوى 3 من 5 — دون استنتاج آلي..."
                helper="قيمة قصيرة يدوّنها المختص؛ لا تُحتسب أي عتبة تلقائياً."
              />
            </Surface>
          </PageSection>
        </div>

        <div className="flex-1 min-w-0">
          <PageSection title={compact ? 'وضوح الكلام والأثر الوظيفي وملاحظات المختص' : 'المراجعة الوظيفية والملاحظات'}>
            <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
              <ChoiceField
                label="وضوح الكلام (Intelligibilité)"
                value={values.intelligibility ?? INTELLIGIBILITY_OPTIONS[0]}
                options={INTELLIGIBILITY_OPTIONS}
                onChange={(value) => set('intelligibility', value)}
                helper="اختيار من قائمة — يُحفظ على الخادم تلقائياً."
              />
              <ChoiceField
                label="الأثر على التواصل اليومي"
                value={values.functionalImpact ?? FUNCTIONAL_IMPACT_OPTIONS[0]}
                options={FUNCTIONAL_IMPACT_OPTIONS}
                onChange={(value) => set('functionalImpact', value)}
                helper="اختيار من قائمة — يُحفظ على الخادم تلقائياً."
              />
              <FormTextField
                label="ملاحظات المختص (اختياري)"
                value={values.notes ?? ''}
                onChange={(value) => set('notes', value)}
                multiline
                placeholder="خلاصة قصيرة إن لزم — تبقى في هذه الجلسة فقط..."
              />
            </Surface>
          </PageSection>
        </div>
      </div>

      {message ? <InlineNotice text={message} tone="warning" /> : null}
    </>
  );
}

export function ClinicalReportScreen() {
  const { assessmentId = DEMO_ASSESSMENT_ID } = useParams<{ assessmentId: string }>();
  const {
    patients,
    assessments,
    observations,
    professionalNotes,
    setProfessionalNote,
    severityForms,
    reportReview,
    reportConfirmed,
    setReportReviewed,
    setReportConfirmed,
  } = useDemoClinicalStore();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();

  // Frontend-audit fix (API mode): same unknown/missing-assessment handling
  // as the clinical workspace — no crash on the empty list, no silent
  // substitution of another assessment's data under the requested URL.
  // Demo mode keeps the legacy fallback untouched.
  const IS_RESULTS_API_MODE = APP_MODE === 'api';
  const assessment =
    assessments.find((item) => item.id === assessmentId) ??
    (IS_RESULTS_API_MODE ? undefined : assessments[0]);
  const [message, setMessage] = useState('');
  const [printMode, setPrintMode] = useState(false);
  const [reportLocked, setReportLocked] = useState(false);

  useEffect(() => {
    if (!IS_RESULTS_API_MODE || !assessmentId) return;
    let cancelled = false;
    void api
      .get<{ questionId: string; answerValue: string | null }[]>(
        `/assessments/${encodeURIComponent(assessmentId)}/questionnaire/responses`,
      )
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return;
        const saved = rows.find((r) => r.questionId === 'report:conclusion');
        if (saved?.answerValue) {
          setProfessionalNote(assessmentId, saved.answerValue);
        }
      })
      .catch(() => {
        // Non-fatal: clinician can still author or edit the conclusion.
      });
    return () => {
      cancelled = true;
    };
  }, [IS_RESULTS_API_MODE, assessmentId, setProfessionalNote]);

  const captured = Object.entries(observations).filter(
    ([key, value]) => key.startsWith(`${assessmentId}:`) && value && value !== 'false',
  );
  const reviewed = reportReview[assessmentId] ?? false;
  const confirmed = reportConfirmed[assessmentId] ?? false;
  const statuses = MODULES.map((module) => ({
    module,
    hasNotes: captured.some(([key]) => key.startsWith(`${assessmentId}:${module.id}:`)),
  }));

  const tryPrint = () => {
    setPrintMode(true);
    setTimeout(() => {
      window.print();
      setPrintMode(false);
      setMessage('أُرسل أمر الطباعة للمتصفح. لم يُنشأ ملف PDF داخل التطبيق.');
    }, 180);
  };

  const confirm = () => {
    if (!reviewed) {
      setMessage('يرجى تأكيد مراجعة المختص أولاً.');
      return;
    }
    setReportConfirmed(assessmentId, true);
    setMessage('تم تسجيل تأكيد المراجعة في ذاكرة الجلسة؛ لا يوجد اعتماد سريري حقيقي.');
  };

  // Data-elimination fix: the API-mode guards MUST run BEFORE any
  // patient/assessment cross-reference — the previous order evaluated
  // `(undefined).patientId` inside patients.find(...) and crashed whenever the
  // store held at least one assessment but the requested id was unknown. No
  // patients[0] substitution in API mode.
  if (IS_RESULTS_API_MODE && !assessment) {
    return (
      <WorkspaceShell
        title="التقرير السريري"
        subtitle={assessmentId}
        activeKey="reports"
        backHref={routePaths.results(assessmentId)}
        contentClassName="w-full min-w-0 pb-[50px]"
      >
        <InlineNotice
          tone="warning"
          text="جارٍ تحميل التقييمات أو التقييم المطلوب غير موجود. عد إلى مساحة العمل واختر تقييماً من القائمة."
        />
        <div className="flex flex-row flex-wrap gap-2">
          <ActionButton label="عرض قائمة التقييمات" icon="clipboard-text-outline" variant="secondary" onPress={() => navigate(routePaths.assessmentsList)} />
        </div>
      </WorkspaceShell>
    );
  }

  if (IS_RESULTS_API_MODE && !patients.find((item) => item.id === (assessment as { patientId: string }).patientId)) {
    // Honest state: the assessment exists but its patient record is not (yet)
    // available — never substitute another patient's data.
    return (
      <WorkspaceShell
        title="التقرير السريري"
        subtitle={assessmentId}
        activeKey="reports"
        backHref={routePaths.results(assessmentId)}
        contentClassName="w-full min-w-0 pb-[50px]"
      >
        <InlineNotice
          tone="warning"
          text="جارٍ تحميل بيانات المريض أو ملف المريض غير متاح حالياً."
        />
      </WorkspaceShell>
    );
  }

  // After the guards: assessment + its real patient record are available
  // (demo mode keeps the legacy fallbacks untouched).
  const patient = patients.find(
    (item) => item.id === (assessment as { patientId: string }).patientId,
  ) ?? patients[0];

  return (
    <WorkspaceShell
      title="معاينة التقرير السريري"
      subtitle={
        IS_RESULTS_API_MODE
          ? 'Aperçu du rapport clinique · تقرير محفوظ على الخادم للمراجعة'
          : 'Aperçu du rapport clinique · تقرير تجريبي للمراجعة فقط'
      }
      activeKey="reports"
      backHref={routePaths.reportsList}
      contentClassName="w-full min-w-0 pb-[50px]"
      printMode={printMode}
    >
      {!printMode && !IS_RESULTS_API_MODE && (
        <DemoNotice>هذه معاينة تقرير تجريبية وليست وثيقة طبية معتمدة.</DemoNotice>
      )}
      {!printMode && (
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          <ActionButton
            label="حفظ مسودة"
            icon="content-save-outline"
            variant="secondary"
            onPress={() => {
              setReportConfirmed(assessmentId, false);
              setMessage('حُفظت حالة المسودة في ذاكرة الجلسة فقط.');
            }}
          />
          <ActionButton
            label="مراجعة التقرير"
            icon="clipboard-check-outline"
            variant="secondary"
            onPress={() => setMessage('راجع الأقسام أدناه قبل التأكيد.')}
          />
          <ActionButton
            label={confirmed ? 'تم التأكيد محلياً' : 'تأكيد التقرير'}
            icon="check-circle-outline"
            onPress={confirm}
          />
          <ActionButton label="طباعة المعاينة" icon="printer-outline" variant="secondary" onPress={tryPrint} />
        </div>
      )}

      <div
        className={`w-full min-w-0 flex flex-col gap-[18px] ${
          printMode
            ? 'border-0 rounded-none p-0 bg-white'
            : `p-[18px] rounded-[16px] border ${
                dark ? 'bg-[#172235]/90 border-[#35445A]' : 'bg-white/90 border-[rgba(196,197,215,0.35)]'
              }`
        }`}
      >
        <div
          className={`flex flex-col items-center gap-[6px] pb-[14px] border-b ${
            dark && !printMode ? 'border-[#35445A]' : 'border-[rgba(196,197,215,0.35)]'
          }`}
        >
          <span className={`font-bold text-[16px] ${dark && !printMode ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>{t('نَبْرَة · NABRA')}</span>
          <span className={`font-bold text-[20px] text-center ${dark && !printMode ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('التقرير السريري — معاينة تجريبية')}
          </span>
          <span className={`text-[11px] ${dark && !printMode ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
            {t('مخصص للمراجعة المهنية · غير معتمد')}
          </span>
        </div>

        <PageSection title="1. بيانات المريض والتقييم">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[9px] !p-[14px]">
            <ReportData label="المريض" value={patient.displayName} />
            <ReportData label="رمز الملف" value={patient.id} code />
            <ReportData label="معرف التقييم" value={assessmentId} code />
            <ReportData label="التاريخ" value={(assessment as { date: string }).date} code />
            <ReportData
              label="الحالة"
              value={(assessment as { status: string }).status === 'completed' ? 'مكتمل — عرض تجريبي' : 'قيد المراجعة — عرض تجريبي'}
            />
          </Surface>
        </PageSection>

        <PageSection title="2. ملخص إنجاز المجالات السريرية الثمانية">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[6px] !p-[13px]">
            {statuses.map(({ module, hasNotes }) => (
              <div
                key={module.id}
                className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-2 border-b last:border-b-0 py-[7px] ${
                  dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.2)]'
                }`}
              >
                <span className={`flex-1 min-w-[125px] text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                  {module.number} · {t(module.title)}
                </span>
                <span className={`grow shrink basis-[40%] min-w-[110px] text-[10px] leading-[17px] text-end ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
                  {t(hasNotes ? 'توجد مدخلات محلية' : 'لا توجد مدخلات')}
                </span>
              </div>
            ))}
          </Surface>
        </PageSection>

        <PageSection title="3. العلامات السريرية المسجلة حسب المجال">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-[6px] !p-[13px]">
            {captured.length ? (
              captured.map(([key, value]) => (
                <div
                  key={key}
                  className={`w-full min-w-0 flex flex-row flex-wrap justify-between items-start gap-2 border-b last:border-b-0 py-[7px] ${
                    dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.2)]'
                  }`}
                >
                  <span className={`flex-1 min-w-[125px] text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                    {reportFieldLabel(key)}
                  </span>
                  <span className={`grow shrink basis-[40%] min-w-[110px] text-[10px] leading-[17px] text-end ${dark ? 'text-[#CBD5E1]' : 'text-[#667287]'}`}>
                    {t(value)}
                  </span>
                </div>
              ))
            ) : (
              <span className={`text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                {t('لا توجد ملاحظات مسجلة لهذا العرض.')}
              </span>
            )}
          </Surface>
        </PageSection>

        <PageSection title="4. التحليل الصوتي (DSP)">
          <InlineNotice text="لا توجد قياسات DSP فعلية أو تسجيل صوتي في هذا التقرير." />
        </PageSection>

        <PageSection title="5. مقارنة الأنماط السريرية (دون تشخيص آلي)">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
            <span className={`text-[12px] leading-[21px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
              {severityForms[assessmentId]?.profile ? t(severityForms[assessmentId].profile) : t('لم يسجل المختص قراءة بعد.')}
            </span>
            <span className={`text-[11px] leading-[19px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
              {t('لا تُنتج المقارنة الآلية تشخيصاً أو احتمالاً.')}
            </span>
          </Surface>
        </PageSection>

        <PageSection title="6. تقييم الشدة (Severity)">
          <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
            <ReportData label="المقياس المختار" value={severityForms[assessmentId]?.scale ?? 'لم يتم اختيار مقياس'} />
            <ReportData
              label="ملاحظات المختص"
              value={severityForms[assessmentId]?.scaleNote ?? severityForms[assessmentId]?.notes ?? 'لم يتم تسجيل تقييم يدوي.'}
            />
          </Surface>
        </PageSection>

        <PageSection title="7. استنتاج المختص (Orthophoniste Conclusion)">
          <FormTextField
            label="النص التحريري لاستنتاج المختص"
            value={professionalNotes[assessmentId] ?? ''}
            onChange={(value) => setProfessionalNote(assessmentId, value)}
            editable={!reportLocked}
            multiline
            placeholder="اكتب الاستنتاج السريري للمختص بالعربية أو الفرنسية أو الإنجليزية..."
          />
        </PageSection>

        <CheckField
          label="أؤكد أنني راجعت جميع المعطيات والقيود السريرية أعلاه قبل اعتماد التقرير."
          value={reviewed}
          onChange={(value) => {
            setReportReviewed(assessmentId, value);
            if (!value) setReportConfirmed(assessmentId, false);
            setMessage(value ? 'تم تحديد المراجعة المهنية في بيانات الجلسة.' : 'أُلغي تحديد المراجعة.');
          }}
        />
        {!printMode && message ? <InlineNotice tone={message.startsWith('يرجى') ? 'warning' : 'info'} text={message} /> : null}
        {!printMode && IS_API_MODE ? (
          <ReportFinalizeSection
            key={assessmentId}
            assessmentId={assessmentId}
            prefillConclusion={
              professionalNotes[assessmentId] ??
              severityForms[assessmentId]?.scaleNote ??
              severityForms[assessmentId]?.notes ??
              ''
            }
            prefillIsSessionOnly={!professionalNotes[assessmentId] && !severityForms[assessmentId]?.scaleNote && !!severityForms[assessmentId]?.notes}
            onConclusionChange={(value) => setProfessionalNote(assessmentId, value)}
            onFinalized={() => setReportLocked(true)}
          />
        ) : null}
      </div>

      {!printMode && (
        <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
          <ActionButton
            label="العودة إلى الملفات والتقارير"
            icon="folder-multiple-outline"
            variant="secondary"
            onPress={() => navigate(routePaths.reportsList)}
          />
          <ActionButton
            label="العودة إلى مساحة العمل"
            icon="arrow-right"
            variant="secondary"
            onPress={() => navigate(routePaths.assessment(assessmentId))}
          />
          <div className="flex-1" />
          <ActionButton label={confirmed ? 'تم التأكيد محلياً' : 'تأكيد التقرير'} icon="check-circle-outline" onPress={confirm} />
        </div>
      )}
    </WorkspaceShell>
  );
}

const REPORT_FINALIZE_IDLE: ReportFinalizeSnapshot = {
  state: 'idle',
  reportId: null,
  version: null,
  errorMessage: null,
  validationError: null,
  finalizedAt: null,
};

/**
 * G5 (approved with strict scope): the explicit "Create draft & finalize"
 * report action — API mode ONLY (see IS_API_MODE). Implementation follows
 * docs/g5-report-finalize-proposal.md:
 *  - distinct draft creation, then finalization behind an explicit,
 *    irreversible-acknowledgement checkbox (the checkbox IS the backend
 *    `confirmed` flag);
 *  - required conclusion validated before submission and gated in the UI
 *    (backend validation remains authoritative and is surfaced verbatim);
 *  - draft-OK/finalize-failed preserves the real draft id + version and retry
 *    calls finalize ONLY (never a second draft);
 *  - duplicate submissions prevented by the controller's in-flight guard and
 *    disabled controls;
 *  - success is shown ONLY after the backend confirms finalization;
 *  - known limitation (documented in the proposal §7): after a full reload an
 *    orphaned DRAFT from a previous session is not discoverable (no
 *    list-reports-by-assessment endpoint) — creating a new draft then yields
 *    version N+1, which is safe by design.
 */
function ReportFinalizeSection({
  assessmentId,
  prefillConclusion,
  prefillIsSessionOnly,
  onConclusionChange,
  onFinalized,
}: {
  assessmentId: string;
  prefillConclusion: string;
  prefillIsSessionOnly: boolean;
  onConclusionChange?: (value: string) => void;
  onFinalized?: () => void;
}) {
  const [snapshot, setSnapshot] = useState<ReportFinalizeSnapshot>(REPORT_FINALIZE_IDLE);
  const [conclusion, setConclusion] = useState(prefillConclusion);
  const [recommendations, setRecommendations] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftNotice, setDraftNotice] = useState<{ tone: 'info' | 'warning' | 'success'; text: string } | null>(null);
  const controllerRef = useRef<ReportFinalizeController | null>(null);

  useEffect(() => {
    if (snapshot.state !== 'finalized' && prefillConclusion !== conclusion) {
      setConclusion(prefillConclusion);
    }
    // Sync when Section 7 or loaded response updates prefillConclusion
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillConclusion]);
  if (!controllerRef.current) {
    controllerRef.current = new ReportFinalizeController(
      {
        createDraft: (id) =>
          api.post<{ id: string; version: number }>(`/assessments/${id}/reports/draft`, {}),
        finalize: (reportId, payload) =>
          api.post<{ finalizedAt?: string }>(`/reports/${reportId}/finalize`, payload),
      },
      assessmentId,
      (next) => setSnapshot({ ...next }),
    );
  }
  const controller = controllerRef.current;
  const { dark } = useTranslation();

  // Report-draft recovery (existing GET /api/reports/:id endpoint only): a
  // draft created in a PREVIOUS session is re-discovered from the local ref,
  // validated against the backend, and rehydrated as finalize-only — never
  // re-created (re-creating would mint version N+1 duplicates). Stale refs
  // are discarded; failures stay silent (recovery is best-effort).
  const draftStorage = useMemo(() => browserDraftStorage(), []);
  useEffect(() => {
    const stored = loadStoredDraft(draftStorage, assessmentId);
    if (!stored) return;
    let cancelled = false;
    void api
      .get<{ id: string; version: number; status: string; finalizedAt?: string | null }>(
        `/reports/${stored.reportId}`,
      )
      .then((report) => {
        if (cancelled) return;
        if (report.id !== stored.reportId) return;
        controller.rehydrate(report);
        if (report.status !== 'DRAFT' && report.status !== 'FINALIZED') {
          clearStoredDraft(draftStorage, assessmentId);
        }
      })
      .catch(() => {
        if (!cancelled) clearStoredDraft(draftStorage, assessmentId);
      });
    return () => {
      cancelled = true;
    };
    // Runs once per mounted assessment panel (key={assessmentId} remounts).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessmentId, controller, draftStorage]);

  // Persist the server-confirmed draft ref while the draft exists; clear it
  // once finalization is confirmed by the backend.
  useEffect(() => {
    if (snapshot.reportId && (snapshot.state === 'finalizing' || snapshot.state === 'draftExistsFinalizeFailed')) {
      storeDraft(draftStorage, assessmentId, {
        reportId: snapshot.reportId,
        version: snapshot.version ?? 0,
      });
    }
    if (snapshot.state === 'finalized') {
      clearStoredDraft(draftStorage, assessmentId);
      onFinalized?.();
    }
  }, [snapshot.state, snapshot.reportId, snapshot.version, assessmentId, draftStorage, onFinalized]);

  const conclusionReady = conclusion.trim().length > 0;
  const inFlight = draftSaving || snapshot.state === 'creatingDraft' || snapshot.state === 'finalizing';
  const fieldsLocked = inFlight || snapshot.state === 'finalized';
  const helperColor = dark ? 'text-[#C0CAD8]' : 'text-[#687488]';

  const saveDraftOnly = async () => {
    if (!conclusionReady || inFlight || snapshot.state === 'finalized') {
      setDraftNotice({
        tone: 'warning',
        text: 'أضف استنتاج المختص أولاً قبل حفظ المسودة.',
      });
      return;
    }
    setDraftSaving(true);
    setDraftNotice(null);
    try {
      await api.put(`/assessments/${encodeURIComponent(assessmentId)}/questionnaire/responses`, {
        questionId: 'report:conclusion',
        answerValue: conclusion.trim(),
        responseState: 'ANSWERED',
      });
      let reportId = snapshot.reportId;
      let version = snapshot.version ?? 1;
      if (!reportId) {
        const draft = await api.post<{ id: string; version: number }>(
          `/assessments/${encodeURIComponent(assessmentId)}/reports/draft`,
          {},
        );
        reportId = draft.id;
        version = draft.version;
        storeDraft(draftStorage, assessmentId, { reportId, version });
        controller.rehydrate({ id: reportId, version, status: 'DRAFT', finalizedAt: null });
      }
      setDraftNotice({
        tone: 'success',
        text: `تم حفظ مسودة التقرير (الإصدار ${version}) واستنتاج المختص على الخادم دون اعتماد نهائي.`,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذر حفظ المسودة';
      setDraftNotice({ tone: 'warning', text: `تعذر حفظ المسودة: ${msg}` });
    } finally {
      setDraftSaving(false);
    }
  };

  return (
    <PageSection title="إنشاء مسودة واعتماد التقرير (على الخادم)">
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-4">
        <span className={`text-[11px] leading-[19px] text-start ${helperColor}`}>
          يمكنك حفظ مسودة واستكمال تعديلها لاحقاً، أو المتابعة للاعتماد النهائي بعد مراجعة التقرير.
        </span>

        {draftNotice ? <InlineNotice tone={draftNotice.tone} text={draftNotice.text} /> : null}

        {snapshot.state === 'idle' ? (
          <>
            <div className="flex flex-row flex-wrap gap-2">
              <ActionButton
                label={draftSaving ? 'جارٍ حفظ المسودة...' : 'حفظ مسودة (بدون اعتماد)'}
                icon="content-save-outline"
                variant="secondary"
                onPress={() => void saveDraftOnly()}
                disabled={!conclusionReady || inFlight}
              />
              <ActionButton
                label="إنشاء مسودة واعتماد التقرير"
                icon="file-document-outline"
                onPress={() => controller.begin()}
                disabled={!conclusionReady || inFlight}
              />
            </div>
            {!conclusionReady ? (
              <InlineNotice tone="warning" text="أضف أولاً استنتاج المختص في القسم 7 أعلاه قبل حفظ المسودة أو الاعتماد." />
            ) : null}
          </>
        ) : null}

        {snapshot.state === 'draftRecovered' ? (
          <div className="flex flex-row flex-wrap gap-2">
            <ActionButton
              label={draftSaving ? 'جارٍ تحديث المسودة...' : 'حفظ تعديلات المسودة'}
              icon="content-save-outline"
              variant="secondary"
              onPress={() => void saveDraftOnly()}
              disabled={!conclusionReady || inFlight}
            />
          </div>
        ) : null}

        {snapshot.state === 'creatingDraft' ? (
          <InlineNotice tone="info" text="جارٍ إنشاء المسودة على الخادم…" />
        ) : null}
        {snapshot.state === 'finalizing' ? (
          <InlineNotice tone="info" text="جارٍ اعتماد التقرير…" />
        ) : null}

        {snapshot.state === 'draftFailed' ? (
          <>
            <InlineNotice tone="warning" text={`تعذر إنشاء المسودة: ${snapshot.errorMessage ?? 'خطأ غير معروف'} — لم يُحفظ أي شيء على الخادم.`} />
            <ActionButton label="إعادة المحاولة" icon="file-document-outline" onPress={() => controller.begin()} disabled={inFlight} />
          </>
        ) : null}

        {snapshot.state === 'draftExistsFinalizeFailed' ? (
          <InlineNotice
            tone="warning"
            text={`تم إنشاء المسودة (الإصدار ${snapshot.version ?? '?'}) بنجاح لكن فشل الاعتماد: ${snapshot.errorMessage ?? 'خطأ غير معروف'} — إعادة المحاولة ستعتمد المسودة نفسها ولن تنشئ مسودة جديدة.`}
          />
        ) : null}

        {snapshot.state === 'finalized' ? (
          <>
            <InlineNotice
              tone="success"
              text={`تم اعتماد التقرير — الإصدار ${snapshot.version ?? '?'} بتاريخ ${snapshot.finalizedAt ?? 'غير متوفر'}.`}
            />
            <span className={`text-[11px] leading-[19px] text-start ${helperColor}`}>
              التقرير معتمد نهائياً؛ لا يمكن إنشاء مسودة أخرى من هذا الإجراء.
            </span>
          </>
        ) : null}

        {snapshot.state === 'draftRecovered' ? (
          <InlineNotice
            tone="info"
            text={`تم استعادة مسودة سابقة (الإصدار ${snapshot.version ?? '?'}): تم التحقق منها على الخادم عبر رقمها المرجعي المحفوظ محلياً. يمكنك اعتمادها الآن — الاعتماد سيشمل هذه المسودة نفسها ولن ينشئ مسودة جديدة.`}
          />
        ) : null}

        {/* Confirmation panel — visible in confirmStep and while a preserved
            draft (failed finalize or recovered) awaits a finalize-only submit. */}
        {snapshot.state === 'confirmStep' ||
        snapshot.state === 'draftExistsFinalizeFailed' ||
        snapshot.state === 'draftRecovered' ? (
          <>
            <FormTextField
              label="خلاصة المختص (إلزامية — تُحفظ في التقرير عند الاعتماد)"
              value={conclusion}
              onChange={(value) => {
                setConclusion(value);
                onConclusionChange?.(value);
              }}
              multiline
              editable={!fieldsLocked}
              placeholder="اكتب الخلاصة السريرية الصادرة عنك كما هي — لا استنتاج آلي..."
              helper={
                prefillIsSessionOnly
                  ? 'الملء الابتدائي مأخوذ من ملاحظات الجلسة المحلية فقط؛ المحتوى المحفوظ عند الاعتماد هو النص الموجود هنا.'
                  : 'الملء الابتدائي مأخوذ من ملاحظة تقييم الشدة المحفوظة؛ يمكنك تعديله قبل الاعتماد.'
              }
            />
            <FormTextField
              label="التوصيات (اختيارية)"
              value={recommendations}
              onChange={setRecommendations}
              multiline
              editable={!fieldsLocked}
              placeholder="توصيات المختص إن وجدت..."
            />
            <CheckField
              label="أقرّ بأن هذه الخلاصة من إعدادي وأن التقرير سيُعتمد نهائياً دون إمكانية التراجع."
              value={confirmed}
              onChange={setConfirmed}
            />
            {snapshot.validationError ? <InlineNotice tone="warning" text={snapshot.validationError} /> : null}
            <div className="w-full min-w-0 flex flex-row flex-wrap gap-2">
              <ActionButton
                label={snapshot.state === 'draftExistsFinalizeFailed' ? 'إعادة محاولة الاعتماد (المسودة نفسها)' : 'اعتماد التقرير نهائياً'}
                icon="clipboard-check-outline"
                onPress={() => controller.submit({ conclusion, recommendations, confirmed })}
                disabled={!conclusionReady || !confirmed || inFlight}
              />
              {snapshot.state === 'confirmStep' ? (
                <ActionButton label="إلغاء" icon="close" variant="secondary" onPress={() => controller.cancel()} disabled={inFlight} />
              ) : null}
            </div>
          </>
        ) : null}
      </Surface>
    </PageSection>
  );
}

function ReportData({ label, value, code = false }: { label: string; value: string; code?: boolean }) {
  const { t, dark } = useTranslation();
  return (
    <div
      className={`w-full min-w-0 flex flex-row flex-wrap items-start justify-between gap-[9px] py-[6px] border-b last:border-b-0 ${
        dark ? 'border-[#35445A]/50' : 'border-[rgba(196,197,215,0.2)]'
      }`}
    >
      <span className={`grow shrink basis-[36%] min-w-[85px] text-[11px] leading-[18px] text-start ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
        {t(label)}
      </span>
      <span
        dir={code ? 'ltr' : undefined}
        className={`grow shrink basis-[56%] min-w-[120px] text-[11px] leading-[18px] ${
          code ? `${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'} font-mono-code text-left` : `font-medium text-end ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`
        }`}
      >
        {code ? value : t(value)}
      </span>
    </div>
  );
}

function reportFieldLabel(key: string) {
  const parts = key.split(':');
  return `${parts[1]} · ${parts.slice(2).join(' / ')}`;
}
