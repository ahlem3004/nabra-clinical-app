import { describe, expect, it } from 'vitest';
import { analyzeSpeech, ALGORITHM_VERSION } from './dsp-engine.js';
import type { SpeechSampleType } from './dsp-engine.js';

const SR = 16000;

/** Renders a PCM float signal — the honest equivalent of a synthetic recording. */
function render(fn: (t: number) => number, durationSec: number): Float32Array {
  const n = Math.round(durationSec * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / SR);
  return out;
}

describe('analyzeSpeech — quality gate (no fabrication)', () => {
  it('marks pure silence as FAILED and returns NO measurements', () => {
    const silence = render(() => 0.0001 * Math.sin(2 * Math.PI * 100 * 1), 2);
    const r = analyzeSpeech(silence, SR, 'SUSTAINED_VOWEL');
    expect(r.quality.status).toBe('FAILED');
    expect(r.measurements).toHaveLength(0);
    expect(r.limitations.length).toBeGreaterThan(0);
  });

  it('marks a too-short signal as FAILED for the selected task', () => {
    const tone = render((t) => 0.3 * Math.sin(2 * Math.PI * 150 * t), 0.3);
    const r = analyzeSpeech(tone, SR, 'SUSTAINED_VOWEL');
    expect(r.quality.status).toBe('FAILED');
    expect(r.quality.issues.some((i) => i.includes('below the minimum'))).toBe(true);
    expect(r.measurements).toHaveLength(0);
  });

  it('flags clipping when the signal saturates', () => {
    // Flat-topped signal: a large sine hard-limited at ±0.995 — exactly what
    // an overdriven microphone produces.
    const clipped = render((t) => Math.max(-0.995, Math.min(0.995, 1.05 * Math.sin(2 * Math.PI * 120 * t))), 2);
    const r = analyzeSpeech(clipped, SR, 'SUSTAINED_VOWEL');
    expect(r.quality.clippingPct).toBeGreaterThan(2);
    expect(r.quality.issues.some((i) => i.includes('clipping'))).toBe(true);
    // Degraded but still analyzable → LOW_QUALITY, never silently OK.
    expect(r.quality.status).toBe('LOW_QUALITY');
  });

  it('returns QUALITY_OK for a clean tone', () => {
    const tone = render((t) => 0.5 * Math.sin(2 * Math.PI * 128 * t), 2);
    const r = analyzeSpeech(tone, SR, 'SUSTAINED_VOWEL');
    expect(r.quality.status).toBe('QUALITY_OK');
    expect(r.quality.issues).toHaveLength(0);
  });
});

describe('analyzeSpeech — pitch & voicing (synthetic sine)', () => {
  it('recovers F0 of a 150 Hz sustained vowel within 2 Hz', () => {
    const tone = render((t) => 0.5 * Math.sin(2 * Math.PI * 150 * t), 2);
    const r = analyzeSpeech(tone, SR, 'SUSTAINED_VOWEL');
    const f0 = r.measurements.find((m) => m.code === 'f0_mean');
    expect(f0).toBeDefined();
    expect(f0!.unit).toBe('Hz');
    expect(Math.abs(f0!.value - 150)).toBeLessThan(2);
    const voiced = r.measurements.find((m) => m.code === 'voiced_fraction');
    expect(voiced!.value).toBeGreaterThan(90);
  });

  it('reports jitter/shimmer/HNR with correct units on a clean tone', () => {
    const tone = render((t) => 0.5 * Math.sin(2 * Math.PI * 150 * t), 2);
    const r = analyzeSpeech(tone, SR, 'SUSTAINED_VOWEL');
    const jitter = r.measurements.find((m) => m.code === 'jitter_local');
    expect(jitter).toBeDefined();
    expect(jitter!.unit).toBe('%');
    // A mathematically perfect tone has (near-)zero jitter — no fabrication.
    expect(jitter!.value).toBeLessThan(2);
    const shimmer = r.measurements.find((m) => m.code === 'shimmer_local');
    expect(shimmer!.unit).toBe('dB');
    const hnr = r.measurements.find((m) => m.code === 'hnr_mean');
    expect(hnr!.unit).toBe('dB');
    expect(hnr!.value).toBeGreaterThan(15);
  });

  it('produces a spectrogram and waveform peaks for rendering', () => {
    const tone = render((t) => 0.5 * Math.sin(2 * Math.PI * 150 * t), 2);
    const r = analyzeSpeech(tone, SR, 'SUSTAINED_VOWEL');
    expect(r.spectrogram).not.toBeNull();
    expect(r.spectrogram!.frames.length).toBeGreaterThan(10);
    expect(r.waveformPeaks.length).toBeGreaterThan(100);
    expect(r.waveformPeaks.length % 2).toBe(0);
  });

  it('honestly OMITS formants for every task (LPC unreliable on synthetic signals)', () => {
    // The plan's honesty rule: formants are exposed only if synthetic-fixture
    // tests pass. They do NOT (LPC on periodic signals degenerates to a comb
    // fit), so F1/F2 must be absent with the limitation documented.
    const vowelish = render(
      (t) =>
        0.15 * Math.sin(2 * Math.PI * 150 * t) +
        0.3 * Math.sin(2 * Math.PI * 700 * t) +
        0.24 * Math.sin(2 * Math.PI * 1200 * t),
      2,
    );
    for (const task of ['SUSTAINED_VOWEL', 'AMR', 'READING'] as const) {
      const r = analyzeSpeech(vowelish, SR, task);
      expect(r.measurements.some((m) => m.code === 'f1_mean')).toBe(false);
      expect(r.measurements.some((m) => m.code === 'f2_mean')).toBe(false);
      if (task === 'SUSTAINED_VOWEL') {
        expect(r.limitations.some((l) => l.includes('Formant estimation'))).toBe(true);
      }
    }
  });
});

describe('analyzeSpeech — AMR/SMR repetition timing', () => {
  it('measures repetition periods of an envelope-modulated signal', () => {
    // 5 "pa-ta-ka-ish" bursts at ~3 Hz (333 ms period): 150 ms of 140 Hz
    // carrier per burst, silence between bursts.
    const segments: Float32Array[] = [];
    const burst = render((t) => 0.5 * Math.sin(2 * Math.PI * 140 * t), 0.15);
    const gap = render(() => 0, 0.183);
    for (let i = 0; i < 5; i++) {
      segments.push(burst, gap);
    }
    const total = new Float32Array(segments.reduce((a, s) => a + s.length, 0));
    let off = 0;
    for (const s of segments) {
      total.set(s, off);
      off += s.length;
    }
    const r = analyzeSpeech(total, SR, 'AMR');
    const count = r.measurements.find((m) => m.code === 'amr_rep_count');
    expect(count).toBeDefined();
    expect(count!.value).toBeGreaterThanOrEqual(4);
    const period = r.measurements.find((m) => m.code === 'amr_mean_period');
    expect(period!.unit).toBe('ms');
    // true period ≈ 333 ms
    expect(period!.value).toBeGreaterThan(280);
    expect(period!.value).toBeLessThan(390);
    const rate = r.measurements.find((m) => m.code === 'amr_rate');
    expect(rate!.unit).toBe('repetitions/s');
    // AMR timing must NOT appear for non-AMR tasks.
    const reading = analyzeSpeech(total, SR, 'READING');
    expect(reading.measurements.some((m) => m.code.startsWith('amr_'))).toBe(false);
  });
});

describe('analyzeSpeech — continuous-speech pauses', () => {
  it('counts pauses ≥200 ms only for continuous tasks', () => {
    // speech(0.8 s) — pause(0.35 s) — speech(0.8 s) — pause(0.35 s) — speech(0.8 s)
    // (total 3.1 s, above the 3 s continuous-speech minimum)
    const speech = render((t) => 0.4 * Math.sin(2 * Math.PI * 170 * t) + 0.05 * Math.sin(2 * Math.PI * 900 * t), 0.8);
    const pause = render(() => 0, 0.35);
    const total = new Float32Array([...speech, ...pause, ...speech, ...pause, ...speech]);
    const r = analyzeSpeech(total, SR, 'CONNECTED_SPEECH');
    const pauses = r.measurements.find((m) => m.code === 'pause_count');
    expect(pauses).toBeDefined();
    expect(pauses!.value).toBe(2);
    const pauseTotal = r.measurements.find((m) => m.code === 'pause_total');
    expect(pauseTotal!.unit).toBe('ms');
    expect(pauseTotal!.value).toBeGreaterThan(600);
    // pause metrics must NOT be computed for a sustained vowel.
    const vowel = analyzeSpeech(total, SR, 'SUSTAINED_VOWEL');
    expect(vowel.measurements.some((m) => m.code === 'pause_count')).toBe(false);
  });
});

describe('analyzeSpeech — honesty contract', () => {
  it('labels dBFS as uncalibrated in limitations', () => {
    const tone = render((t) => 0.5 * Math.sin(2 * Math.PI * 150 * t), 1.6);
    const r = analyzeSpeech(tone, SR, 'SUSTAINED_VOWEL');
    expect(r.limitations.some((l) => l.includes('dBFS'))).toBe(true);
    const intensity = r.measurements.find((m) => m.code === 'intensity_mean');
    expect(intensity!.unit).toBe('dBFS');
  });

  it('every measurement carries a unit and finite value', () => {
    const tone = render((t) => 0.4 * Math.sin(2 * Math.PI * 160 * t), 2);
    const r = analyzeSpeech(tone, SR, 'SUSTAINED_VOWEL');
    expect(r.measurements.length).toBeGreaterThan(8);
    for (const m of r.measurements) {
      expect(m.unit.length).toBeGreaterThan(0);
      expect(Number.isFinite(m.value)).toBe(true);
    }
  });

  it('exposes the algorithm version constant', () => {
    expect(ALGORITHM_VERSION).toMatch(/^nabra-dsp-\d+\.\d+\.\d+$/);
  });

  it('treats null sample type conservatively (task-agnostic metrics only)', () => {
    const speech = render((t) => 0.4 * Math.sin(2 * Math.PI * 170 * t), 1);
    const pause = render(() => 0, 0.4);
    const r = analyzeSpeech(new Float32Array([...speech, ...pause, ...speech, ...pause]), SR, null);
    expect(r.measurements.some((m) => m.code === 'pause_count')).toBe(false);
    expect(r.measurements.some((m) => m.code === 'amr_rep_count')).toBe(false);
    expect(r.measurements.some((m) => m.code === 'f0_mean')).toBe(true);
  });
});
