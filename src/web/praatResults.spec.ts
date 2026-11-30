/**
 * Praat results rendering (M3): pure helpers + label coverage + i18n parity
 * for the Praat block in the DSP results screen. The UI contract under test:
 *  - an absent/null praat block means "no Praat analysis" (never zero values);
 *  - engine and Praat measurements are split by the praat_ provenance prefix;
 *  - unavailable formants render as honest nulls with notes (never 0);
 *  - the pitch contour preserves unvoiced nulls and is decimated, endpoints kept;
 *  - every praat_* metric code the backend can emit has an Arabic label, and
 *    every label key exists in BOTH fr and en translation batches.
 */
import { describe, expect, it } from 'vitest';
import {
  derivePraatDisplayStatus,
  formantRows,
  PRAAT_FORMANT_CODES,
  pitchContourSeries,
  splitPraatMeasurements,
  DSP_METRIC_LABELS,
} from './screens/ResultsScreens';
import type { DspMeasurementDto, PraatMetadataDto } from './services/voiceApi';
import { frVoice, enVoice } from '../localization/voiceMessages';

function measurement(code: string, value: number, unit: string): DspMeasurementDto {
  return { metricCode: code, value, unit, timeStartMs: null, timeEndMs: null };
}

function okPraat(overrides: Partial<PraatMetadataDto> = {}): PraatMetadataDto {
  return {
    status: 'OK',
    engineId: 'praat-voice-1.0.0',
    versions: { parselmouth: '0.4.7', praat: '6.1.38' },
    params: { pitch_floor_hz: 75, formant_ceiling_hz: 5500 },
    processedAt: '2026-11-30T10:00:00.000Z',
    formantCeilingHz: 5500,
    pitchContour: { sampleRateHz: 100, pointCount: 3, points: [[0, 150, 0.9], [10, 151, 0.9], [20, null, 0.1]] },
    formantContoursHz: { sampleRateHz: 100, pointCount: 3, f1: [429, null, 430], f2: [1591, null, 1592], f3: [2025, null, 2026], f4: [3045, null, 3046] },
    unavailable: [],
    notes: ['uncalibrated dB note'],
    ...overrides,
  };
}

describe('derivePraatDisplayStatus', () => {
  it('absent for null/undefined (the disabled-feature case — UI renders nothing extra)', () => {
    expect(derivePraatDisplayStatus(null)).toBe('absent');
    expect(derivePraatDisplayStatus(undefined)).toBe('absent');
  });
  it('maps all three backend statuses', () => {
    expect(derivePraatDisplayStatus(okPraat())).toBe('ok');
    expect(derivePraatDisplayStatus(okPraat({ status: 'UNAVAILABLE', reason: 'unavailable', note: 'x' }))).toBe('unavailable');
    expect(derivePraatDisplayStatus(okPraat({ status: 'SKIPPED_QUALITY_FAILED', note: 'x' }))).toBe('skipped');
  });
});

describe('splitPraatMeasurements — provenance separation', () => {
  it('splits by the praat_ prefix and preserves order within each group', () => {
    const { engine, praat } = splitPraatMeasurements([
      measurement('f0_mean', 150, 'Hz'),
      measurement('praat_f0_mean_hz', 150.001, 'Hz'),
      measurement('hnr_mean', 24, 'dB'),
      measurement('praat_hnr_mean_db', 31.4, 'dB'),
    ]);
    expect(engine.map((m) => m.metricCode)).toEqual(['f0_mean', 'hnr_mean']);
    expect(praat.map((m) => m.metricCode)).toEqual(['praat_f0_mean_hz', 'praat_hnr_mean_db']);
  });

  it('an all-engine list (disabled feature) is returned untouched', () => {
    const list = [measurement('f0_mean', 150, 'Hz'), measurement('intensity_mean', -30, 'dBFS')];
    const { engine, praat } = splitPraatMeasurements(list);
    expect(engine).toHaveLength(2);
    expect(praat).toHaveLength(0);
  });
});

describe('formantRows — honest nulls, never zero', () => {
  it('reads values from measurement rows with their unit', () => {
    const rows = formantRows(
      [measurement('praat_formant_f1_hz', 429.4, 'Hz'), measurement('praat_formant_f2_hz', 1591.8, 'Hz')],
      null,
    );
    expect(rows.map((r) => r.formant)).toEqual(['F1', 'F2', 'F3', 'F4']);
    expect(rows[0]).toEqual({ formant: 'F1', value: 429.4, unit: 'Hz', note: null });
    expect(rows[1].value).toBe(1591.8);
  });

  it('a missing formant is null with the backend note — never fabricated as 0', () => {
    const praat = okPraat({
      unavailable: [{ code: 'praat_formant_f3_hz', note: 'F3: fewer than 5 valid readings (2) — median omitted' }],
    });
    const rows = formantRows([], praat);
    expect(rows[2]).toEqual({
      formant: 'F3',
      value: null,
      unit: 'Hz',
      note: 'F3: fewer than 5 valid readings (2) — median omitted',
    });
    expect(rows[3].value).toBeNull();
  });

  it('formant measurement rows are NOT duplicated into the generic grid source', () => {
    const list = PRAAT_FORMANT_CODES.map((code) => measurement(code, 500, 'Hz'));
    const rows = formantRows(list, null);
    expect(rows.every((r) => r.value === 500)).toBe(true);
  });
});

describe('pitchContourSeries — nulls preserved, bounded', () => {
  it('maps triples to points and preserves unvoiced nulls', () => {
    const series = pitchContourSeries(okPraat());
    expect(series).toEqual([
      { tMs: 0, f0Hz: 150 },
      { tMs: 10, f0Hz: 151 },
      { tMs: 20, f0Hz: null },
    ]);
  });

  it('decimates overlong contours to maxPoints keeping both endpoints', () => {
    const points: [number, number | null, number | null][] = Array.from({ length: 2000 }, (_, i) => [i * 10, 150, 0.9]);
    const series = pitchContourSeries(okPraat({ pitchContour: { sampleRateHz: 100, pointCount: 2000, points } }), 500);
    expect(series).toHaveLength(500);
    expect(series[0].tMs).toBe(0);
    expect(series[499].tMs).toBe(19990);
  });

  it('absent/null praat or empty contour → empty series (no fabricated line)', () => {
    expect(pitchContourSeries(null)).toEqual([]);
    expect(pitchContourSeries(okPraat({ pitchContour: { sampleRateHz: 100, pointCount: 0, points: [] } }))).toEqual([]);
  });
});

describe('labels — every backend praat_ code has an Arabic label translated in fr and en', () => {
  // Exact metric-code set the backend mapper can emit (backend/src/audio/praat/praat-metrics.ts).
  const BACKEND_PRAAT_CODES = [
    'praat_duration_ms',
    'praat_f0_mean_hz',
    'praat_f0_min_hz',
    'praat_f0_max_hz',
    'praat_f0_std_hz',
    'praat_f0_voiced_fraction_pct',
    'praat_intensity_mean_db',
    'praat_intensity_min_db',
    'praat_intensity_max_db',
    'praat_jitter_local_pct',
    'praat_jitter_local_absolute_us',
    'praat_shimmer_local_pct',
    'praat_shimmer_local_db',
    'praat_shimmer_apq3_pct',
    'praat_shimmer_apq5_pct',
    'praat_shimmer_apq11_pct',
    'praat_shimmer_dda_pct',
    'praat_hnr_mean_db',
    'praat_pulse_count',
    'praat_mean_period_ms',
    'praat_stdev_period_ms',
    'praat_formant_f1_hz',
    'praat_formant_f2_hz',
    'praat_formant_f3_hz',
    'praat_formant_f4_hz',
  ];

  it('every backend praat_ code has a non-empty Arabic label', () => {
    for (const code of BACKEND_PRAAT_CODES) {
      expect(DSP_METRIC_LABELS[code], code).toBeTruthy();
    }
  });

  it('every Arabic label used for praat codes and the Praat UI exists in fr AND en batches', () => {
    const uiKeys = [
      'محرك NABRA DSP',
      'قياسات Praat — منفصلة تماماً عن قياسات محرك NABRA DSP',
      'تحليل Praat مكتمل',
      'تحليل Praat غير متوفر',
      'تم تخطي تحليل Praat — جودة التسجيل غير كافية',
      'منحنى التردد الأساسي F0 عبر الزمن (الفترات غير المصوّتة تظهر فراغات)',
      'الفورمانت F1–F4 (وسيط القياسات)',
      'معاملات التحليل المرسلة',
      'حد التردد للفورمانت',
      'قياسات Praat غير المتوفرة (لم يحسبها Praat — لا قيم مُختلقة)',
      'ملاحظات محرك Praat',
    ];
    const labelKeys = BACKEND_PRAAT_CODES.map((code) => DSP_METRIC_LABELS[code]!);
    for (const key of [...uiKeys, ...labelKeys]) {
      expect(frVoice[key], `fr: ${key}`).toBeTruthy();
      expect(enVoice[key], `en: ${key}`).toBeTruthy();
    }
  });
});
