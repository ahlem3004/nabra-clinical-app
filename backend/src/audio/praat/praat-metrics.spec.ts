/**
 * Unit tests for the Praat → DspMeasurement/resultMetadata mapping:
 * codes/units, unavailable-metric preservation, contour bounding, notes,
 * and provenance. The sidecar payload here mirrors the validated response
 * shape (services/praat-analysis schemas.py) with values that came from the
 * live M1 verification run.
 */
import { describe, expect, it } from 'vitest';
import {
  mapPraatResult,
  PRAAT_CONTOUR_MAX_PERSISTED_POINTS,
  PRAAT_UNAVAILABLE_LIMITATION,
} from './praat-metrics.js';
import type { PraatAnalysisResult } from './praat-types.js';

function makeResult(overrides: Partial<PraatAnalysisResult> = {}): PraatAnalysisResult {
  const metric = (value: number, note: string | null = null) => ({ available: true, value, note });
  const unavailable = (note: string) => ({ available: false, value: null, note });
  return {
    engine: { parselmouth: '0.4.7', praat: '6.1.38', algorithmId: 'praat-voice-1.0.0' },
    algorithmId: 'praat-voice-1.0.0',
    params: { pitch_floor_hz: 75, pitch_ceiling_hz: 500, formant_ceiling_hz: 5500, contour_max_points: 600 },
    notes: ['Intensity/HNR values are uncalibrated dB (no microphone calibration chain) — not sound pressure level.'],
    duration: metric(2000.0),
    f0: {
      available: true,
      meanHz: metric(150.00135),
      minHz: unavailable('undefined by Praat (no voiced frames)'),
      maxHz: metric(220.4),
      stdHz: metric(2.5),
      voicedFractionPct: metric(97.5),
    },
    pitchContour: {
      available: true,
      sampleRateHz: 100,
      pointCount: 200,
      points: Array.from({ length: 200 }, (_, i) => ({ tMs: i * 10, f0Hz: 150 + i * 0.01, strength: 0.9 })),
      note: null,
    },
    intensity: { available: true, meanDb: metric(70.2), minDb: metric(12.1, 'minimum includes silence intervals (Praat reports their floor)'), maxDb: metric(82.6) },
    jitter: { available: true, localPct: metric(0.0160705), localAbsoluteUs: metric(129.927), note: 'only 7 pulses detected — cycle-to-cycle measures unreliable' },
    shimmer: {
      available: true,
      localPct: metric(4.21),
      localDb: metric(0.365),
      apq3Pct: metric(2.9),
      apq5Pct: metric(3.4),
      apq11Pct: unavailable('not enough pulses for APQ11'),
      ddaPct: metric(5.1),
    },
    hnr: { available: true, meanDb: metric(31.4) },
    timing: { available: true, pulseCount: metric(296), meanPeriodMs: metric(6.667), stdevPeriodMs: metric(0.02) },
    formants: {
      available: true,
      f1Hz: metric(429.4),
      f2Hz: metric(1591.8),
      f3Hz: metric(2025.6),
      f4Hz: metric(3045.0),
      contoursHz: { sampleRateHz: 100, pointCount: 200, f1: [429.4, null, 430.1], f2: [1591.8, null, 1592.0], f3: [2025.6, null, 2026.0], f4: [3045.0, null, 3046.0] },
    },
    ...overrides,
  } as PraatAnalysisResult;
}

describe('mapPraatResult — measurement rows (praat_ prefix, units preserved)', () => {
  it('maps every available metric to a praat_-prefixed row with the right unit', () => {
    const { measurements } = mapPraatResult(makeResult());
    const byCode = new Map(measurements.map((m) => [m.code, m]));
    expect(measurements.every((m) => m.code.startsWith('praat_'))).toBe(true);

    const expected: [string, number, string][] = [
      ['praat_duration_ms', 2000, 'ms'],
      ['praat_f0_mean_hz', 150.0014, 'Hz'],
      ['praat_f0_max_hz', 220.4, 'Hz'],
      ['praat_f0_std_hz', 2.5, 'Hz'],
      ['praat_f0_voiced_fraction_pct', 97.5, '%'],
      ['praat_intensity_mean_db', 70.2, 'dB'],
      ['praat_intensity_min_db', 12.1, 'dB'],
      ['praat_intensity_max_db', 82.6, 'dB'],
      ['praat_jitter_local_pct', 0.0161, '%'],
      ['praat_jitter_local_absolute_us', 129.927, 'µs'],
      ['praat_shimmer_local_pct', 4.21, '%'],
      ['praat_shimmer_local_db', 0.365, 'dB'],
      ['praat_shimmer_apq3_pct', 2.9, '%'],
      ['praat_shimmer_apq5_pct', 3.4, '%'],
      ['praat_shimmer_dda_pct', 5.1, '%'],
      ['praat_hnr_mean_db', 31.4, 'dB'],
      ['praat_pulse_count', 296, 'count'],
      ['praat_mean_period_ms', 6.667, 'ms'],
      ['praat_stdev_period_ms', 0.02, 'ms'],
      ['praat_formant_f1_hz', 429.4, 'Hz'],
      ['praat_formant_f2_hz', 1591.8, 'Hz'],
      ['praat_formant_f3_hz', 2025.6, 'Hz'],
      ['praat_formant_f4_hz', 3045, 'Hz'],
    ];
    for (const [code, value, unit] of expected) {
      const row = byCode.get(code);
      expect(row, code).toBeDefined();
      expect(row!.value).toBe(value);
      expect(row!.unit).toBe(unit);
    }
    // UNAVAILABLE metrics produce NO row:
    expect(byCode.has('praat_f0_min_hz')).toBe(false);
    expect(byCode.has('praat_shimmer_apq11_pct')).toBe(false);
    expect(measurements.every((m) => m.timeStartMs === null && m.timeEndMs === null)).toBe(true);
  });

  it('records every unavailable metric with its note (never dropped silently)', () => {
    const { praatMetadata } = mapPraatResult(makeResult());
    const codes = praatMetadata.unavailable.map((u) => u.code);
    expect(codes).toContain('praat_f0_min_hz');
    expect(codes).toContain('praat_shimmer_apq11_pct');
    const f0min = praatMetadata.unavailable.find((u) => u.code === 'praat_f0_min_hz');
    expect(f0min!.note).toContain('undefined by Praat');
  });

  it('preserves block notes verbatim with their prefix, plus sidecar notes', () => {
    const { praatMetadata } = mapPraatResult(makeResult());
    expect(praatMetadata.notes.some((n) => n.startsWith('jitter:') && n.includes('cycle-to-cycle'))).toBe(true);
    expect(praatMetadata.notes.some((n) => n.includes('uncalibrated dB'))).toBe(true);
    // available-metric notes are preserved with their metric-code prefix:
    expect(praatMetadata.notes.some((n) => n.startsWith('praat_intensity_min_db:') && n.includes('silence'))).toBe(true);
  });

  it('carries engine provenance, params and a processedAt timestamp', () => {
    const at = new Date('2026-11-30T10:00:00.000Z');
    const { praatMetadata } = mapPraatResult(makeResult(), at);
    expect(praatMetadata.status).toBe('OK');
    expect(praatMetadata.engineId).toBe('praat-voice-1.0.0');
    expect(praatMetadata.versions).toEqual({ parselmouth: '0.4.7', praat: '6.1.38' });
    expect(praatMetadata.params['formant_ceiling_hz']).toBe(5500);
    expect(praatMetadata.processedAt).toBe(at.toISOString());
  });
});

describe('mapPraatResult — metadata size bounding', () => {
  it('decimates overlong contours to the hard cap, keeping endpoints', () => {
    const big = makeResult();
    big.pitchContour = {
      available: true,
      sampleRateHz: 100,
      pointCount: 2000,
      points: Array.from({ length: 2000 }, (_, i) => ({ tMs: i * 10, f0Hz: 150, strength: 0.9 })),
      note: null,
    };
    const { praatMetadata } = mapPraatResult(big);
    expect(praatMetadata.pitchContour.points.length).toBe(PRAAT_CONTOUR_MAX_PERSISTED_POINTS);
    expect(praatMetadata.pitchContour.pointCount).toBe(PRAAT_CONTOUR_MAX_PERSISTED_POINTS);
    expect(praatMetadata.pitchContour.points[0][0]).toBe(0); // first kept
    expect(praatMetadata.pitchContour.points.at(-1)![0]).toBe(19990); // last kept
  });

  it('serializes compactly (triples) and keeps the full metadata JSON modest in size', () => {
    const { praatMetadata } = mapPraatResult(makeResult());
    expect(praatMetadata.pitchContour.points[0]).toEqual([0, 150, 0.9]);
    const serialized = JSON.stringify(praatMetadata);
    expect(serialized.length).toBeLessThan(64 * 1024);
  });

  it('handles a missing formant contour block defensively', () => {
    const partial = makeResult();
    partial.formants = { available: true, f1Hz: { available: true, value: 429.4, note: null } };
    const { praatMetadata, measurements } = mapPraatResult(partial);
    expect(praatMetadata.formantContoursHz).toBeNull();
    expect(measurements.map((m) => m.code)).toContain('praat_formant_f1_hz');
  });
});

describe('mapPraatResult — defensive against invalid envelopes', () => {
  it('treats available=true with a non-finite value as unavailable (no fabrication)', () => {
    const bad = makeResult();
    (bad.jitter.localPct as { available: boolean; value: number | null; note: string | null }).value = Number.NaN;
    const { measurements, praatMetadata } = mapPraatResult(bad);
    expect(measurements.some((m) => m.code === 'praat_jitter_local_pct')).toBe(false);
    expect(praatMetadata.unavailable.some((u) => u.code === 'praat_jitter_local_pct' && u.note.includes('invalid value'))).toBe(true);
  });

  it('exports the UNAVAILABLE limitation string for the worker to attach', () => {
    expect(PRAAT_UNAVAILABLE_LIMITATION).toContain('UNAVAILABLE');
    expect(PRAAT_UNAVAILABLE_LIMITATION).toContain('are UNAVAILABLE');
    expect(PRAAT_UNAVAILABLE_LIMITATION).toContain('unaffected');
  });
});
