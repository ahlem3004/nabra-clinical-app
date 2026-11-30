/**
 * Maps the validated Praat-analysis sidecar payload to the persistence
 * shapes of the existing DSP pipeline:
 *   - `DspMeasurement` rows — every code carries the `praat_` prefix, the
 *     unit is preserved verbatim, and UNAVAILABLE metrics produce NO row
 *     (their notes are preserved in the metadata block instead). A Praat
 *     value is never fabricated, defaulted, or merged into an existing
 *     nabra-dsp code.
 *   - `resultMetadata.praat` — engine provenance, the exact request params,
 *     the pitch and formant contours (SIZE-BOUNDED by even decimation),
 *     the list of unavailable metrics with their notes, and the sidecar
 *     notes (uncalibrated-dB disclaimer, low-confidence flags, omissions).
 */
import type { PraatAnalysisResult, PraatContourPointJson, PraatMetricJson } from './praat-types.js';

/** Hard cap for contour points persisted in resultMetadata (JSONB). The
 *  sidecar is asked for ≤600 points; this bound guards against oversized
 *  responses regardless of what the sidecar returns. */
export const PRAAT_CONTOUR_MAX_PERSISTED_POINTS = 800;

export interface PraatMeasurementRow {
  code: string;
  value: number;
  unit: string;
  timeStartMs: null;
  timeEndMs: null;
}

export interface PraatUnavailableMetric {
  code: string;
  note: string;
}

export interface PraatMetadataBlock {
  status: 'OK';
  engineId: string;
  versions: { parselmouth: string; praat: string };
  params: Record<string, number>;
  processedAt: string;
  pitchContour: {
    sampleRateHz: number;
    pointCount: number;
    /** Compact [tMs, f0Hz|null, strength|null] triples (bounded). */
    points: [number, number | null, number | null][];
  };
  formantContoursHz: {
    sampleRateHz: number;
    pointCount: number;
    f1: (number | null)[];
    f2: (number | null)[];
    f3: (number | null)[];
    f4: (number | null)[];
  } | null;
  unavailable: PraatUnavailableMetric[];
  notes: string[];
}

const round4 = (value: number): number => Math.round(value * 10000) / 10000;

interface MetricSpec {
  key: string;
  code: string;
  unit: string;
}

/** One table, one place: sidecar key → DspMeasurement code + unit. */
const METRIC_TABLE: Record<string, MetricSpec[]> = {
  f0: [
    { key: 'meanHz', code: 'praat_f0_mean_hz', unit: 'Hz' },
    { key: 'minHz', code: 'praat_f0_min_hz', unit: 'Hz' },
    { key: 'maxHz', code: 'praat_f0_max_hz', unit: 'Hz' },
    { key: 'stdHz', code: 'praat_f0_std_hz', unit: 'Hz' },
    { key: 'voicedFractionPct', code: 'praat_f0_voiced_fraction_pct', unit: '%' },
  ],
  intensity: [
    { key: 'meanDb', code: 'praat_intensity_mean_db', unit: 'dB' },
    { key: 'minDb', code: 'praat_intensity_min_db', unit: 'dB' },
    { key: 'maxDb', code: 'praat_intensity_max_db', unit: 'dB' },
  ],
  jitter: [
    { key: 'localPct', code: 'praat_jitter_local_pct', unit: '%' },
    { key: 'localAbsoluteUs', code: 'praat_jitter_local_absolute_us', unit: 'µs' },
  ],
  shimmer: [
    { key: 'localPct', code: 'praat_shimmer_local_pct', unit: '%' },
    { key: 'localDb', code: 'praat_shimmer_local_db', unit: 'dB' },
    { key: 'apq3Pct', code: 'praat_shimmer_apq3_pct', unit: '%' },
    { key: 'apq5Pct', code: 'praat_shimmer_apq5_pct', unit: '%' },
    { key: 'apq11Pct', code: 'praat_shimmer_apq11_pct', unit: '%' },
    { key: 'ddaPct', code: 'praat_shimmer_dda_pct', unit: '%' },
  ],
  hnr: [{ key: 'meanDb', code: 'praat_hnr_mean_db', unit: 'dB' }],
  timing: [
    { key: 'pulseCount', code: 'praat_pulse_count', unit: 'count' },
    { key: 'meanPeriodMs', code: 'praat_mean_period_ms', unit: 'ms' },
    { key: 'stdevPeriodMs', code: 'praat_stdev_period_ms', unit: 'ms' },
  ],
  formants: [
    { key: 'f1Hz', code: 'praat_formant_f1_hz', unit: 'Hz' },
    { key: 'f2Hz', code: 'praat_formant_f2_hz', unit: 'Hz' },
    { key: 'f3Hz', code: 'praat_formant_f3_hz', unit: 'Hz' },
    { key: 'f4Hz', code: 'praat_formant_f4_hz', unit: 'Hz' },
  ],
};

/** Even decimation that keeps the first and last point (pure thinning —
 *  never fabricates values, only drops redundant ones). */
function decimate<T>(items: T[], maxPoints: number): T[] {
  if (items.length <= maxPoints) return items;
  const out: T[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(items[Math.round((i * (items.length - 1)) / (maxPoints - 1))]);
  }
  return out;
}

function collectFromBlock(
  block: Record<string, unknown> | undefined,
  specs: MetricSpec[],
  measurements: PraatMeasurementRow[],
  unavailable: PraatUnavailableMetric[],
  notes: string[],
): void {
  if (!block) return;
  for (const spec of specs) {
    const metric = block[spec.key] as PraatMetricJson | undefined;
    if (!metric) continue;
    if (metric.available && typeof metric.value === 'number' && Number.isFinite(metric.value)) {
      measurements.push({
        code: spec.code,
        value: round4(metric.value),
        unit: spec.unit,
        timeStartMs: null,
        timeEndMs: null,
      });
      // Notes attached to AVAILABLE metrics (e.g. the intensity minimum's
      // silence floor) are preserved too — with the metric code as prefix.
      if (metric.note) notes.push(`${spec.code}: ${metric.note}`);
    } else if (!metric.available) {
      unavailable.push({ code: spec.code, note: metric.note ?? 'unavailable (no reason given)' });
    } else {
      // available=true with a non-finite value would be an invalid response
      // (the client validates this) — treated defensively as unavailable.
      unavailable.push({ code: spec.code, note: 'unavailable (invalid value in sidecar response)' });
    }
  }
}

/** `duration` is a bare metric envelope (not a container of metrics). */
function collectDuration(
  duration: PraatMetricJson | undefined,
  measurements: PraatMeasurementRow[],
  unavailable: PraatUnavailableMetric[],
  notes: string[],
): void {
  if (!duration) return;
  if (duration.available && typeof duration.value === 'number' && Number.isFinite(duration.value)) {
    measurements.push({ code: 'praat_duration_ms', value: round4(duration.value), unit: 'ms', timeStartMs: null, timeEndMs: null });
    if (duration.note) notes.push(`praat_duration_ms: ${duration.note}`);
  } else {
    unavailable.push({ code: 'praat_duration_ms', note: duration.note ?? 'unavailable (no reason given)' });
  }
}

function collectBlockNotes(prefix: string, block: { note?: string | null } | undefined, notes: string[]): void {
  if (block?.note) notes.push(`${prefix}: ${block.note}`);
}

function contourToTriples(points: PraatContourPointJson[]): [number, number | null, number | null][] {
  return decimate(points, PRAAT_CONTOUR_MAX_PERSISTED_POINTS).map((p) => [
    p.tMs,
    p.f0Hz,
    p.strength,
  ]);
}

function boundedSeries(series: (number | null)[] | undefined): (number | null)[] | null {
  if (!series) return null;
  return decimate(series, PRAAT_CONTOUR_MAX_PERSISTED_POINTS);
}

export interface MappedPraatResult {
  measurements: PraatMeasurementRow[];
  praatMetadata: PraatMetadataBlock;
}

export function mapPraatResult(result: PraatAnalysisResult, processedAt = new Date()): MappedPraatResult {
  const measurements: PraatMeasurementRow[] = [];
  const unavailable: PraatUnavailableMetric[] = [];
  const notes: string[] = [...result.notes];

  collectDuration(result.duration, measurements, unavailable, notes);
  const blocks = result as unknown as Record<string, Record<string, unknown> | undefined>;
  for (const [blockName, specs] of Object.entries(METRIC_TABLE)) {
    collectFromBlock(blocks[blockName], specs, measurements, unavailable, notes);
  }
  // Per-block notes (e.g. "only N pulses detected — cycle-to-cycle measures
  // unreliable") are preserved verbatim with their block prefix.
  collectBlockNotes('pitch', result.f0 as { note?: string | null }, notes);
  collectBlockNotes('intensity', result.intensity, notes);
  collectBlockNotes('jitter', result.jitter, notes);
  collectBlockNotes('shimmer', result.shimmer, notes);
  collectBlockNotes('hnr', result.hnr, notes);
  collectBlockNotes('timing', result.timing, notes);
  collectBlockNotes('formants', result.formants, notes);

  const formantContours = result.formants.contoursHz
    ? {
        sampleRateHz: result.formants.contoursHz.sampleRateHz,
        pointCount: decimate(result.formants.contoursHz.f1 ?? [], PRAAT_CONTOUR_MAX_PERSISTED_POINTS).length,
        f1: boundedSeries(result.formants.contoursHz.f1) ?? [],
        f2: boundedSeries(result.formants.contoursHz.f2) ?? [],
        f3: boundedSeries(result.formants.contoursHz.f3) ?? [],
        f4: boundedSeries(result.formants.contoursHz.f4) ?? [],
      }
    : null;

  const praatMetadata: PraatMetadataBlock = {
    status: 'OK',
    engineId: result.algorithmId,
    versions: { parselmouth: result.engine.parselmouth, praat: result.engine.praat },
    params: result.params,
    processedAt: processedAt.toISOString(),
    pitchContour: {
      sampleRateHz: result.pitchContour.sampleRateHz,
      pointCount: decimate(result.pitchContour.points ?? [], PRAAT_CONTOUR_MAX_PERSISTED_POINTS).length,
      points: contourToTriples(result.pitchContour.points ?? []),
    },
    formantContoursHz: formantContours,
    unavailable,
    notes,
  };

  return { measurements, praatMetadata };
}

/** Limitation string recorded when the sidecar could not be reached — the
 *  result stays truthful: NABRA DSP measurements are present, Praat ones are
 *  explicitly absent, nothing is invented. */
export const PRAAT_UNAVAILABLE_LIMITATION =
  'Praat-based acoustic measurements (F0 cycle statistics, jitter/shimmer APQ variants, formants) are UNAVAILABLE for this recording — the Praat analysis service could not be reached. The NABRA DSP measurements in this result are unaffected.';
