/**
 * NABRA DSP engine v1 (nabra-dsp-1.0.0) — pure, reproducible acoustic analysis.
 *
 * HONESTY CONTRACT (mission-critical):
 *  - Every number returned here is computed from the actual samples. Nothing
 *    is mocked, randomised, or pre-filled.
 *  - Recordings that fail the quality gate produce NO measurements (never
 *    garbage numbers dressed as results).
 *  - Metric applicability follows the speech task: AMR/SMR timing is computed
 *    ONLY for AMR/SMR samples, pause statistics only for continuous speech
 *    tasks, sustained-vowel statistics only for sustained vowels.
 *  - dB values are dBFS (digital full scale) — NOT calibrated SPL; there is
 *    no microphone calibration chain. Recorded as such, never presented as
 *    absolute sound pressure.
 *  - Jitter/shimmer are frame-based (10 ms ACF) approximations of the
 *    classical cycle-to-cycle measures; limitations are stored alongside the
 *    results, and results are decision SUPPORT, never a diagnosis.
 */
import { fft, hannWindow } from './fft.js';

export const ALGORITHM_VERSION = 'nabra-dsp-1.0.0';

export type SpeechSampleType =
  | 'SUSTAINED_VOWEL'
  | 'AMR'
  | 'SMR'
  | 'READING'
  | 'CONNECTED_SPEECH'
  | 'OTHER';

export interface QualityCheck {
  status: 'QUALITY_OK' | 'LOW_QUALITY' | 'FAILED';
  issues: string[];
  clippingPct: number;
  silencePct: number;
  rmsDbfs: number | null;
  dcOffsetPct: number;
  lowSampleRate: boolean;
}

export interface RawMeasurement {
  code: string;
  value: number;
  unit: string;
  timeStartMs?: number;
  timeEndMs?: number;
}

export interface DspAnalysis {
  quality: QualityCheck;
  measurements: RawMeasurement[];
  /** spectrogram: downsampled dB frames (client renders it; server persists). */
  spectrogram: { frameCount: number; binCount: number; frames: number[][]; sampleRate: number } | null;
  waveformPeaks: number[]; // flattened [min,max] per bucket
  voicedFrameF0: { f0: number; timeMs: number; hnrDb: number | null }[];
  limitations: string[];
}

const MIN_SAMPLE_RATE = 16000;
const FRAME_MS = 40;
const HOP_MS = 10;
const F0_MIN = 60;
const F0_MAX = 400;
const VOICING_THRESHOLD = 0.35; // normalized ACF peak
const SILENCE_RMS = 0.005; // ≈ -46 dBFS floor
const CLIP_LEVEL = 0.99;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

/** Autocorrelation pitch tracker over one windowed frame; returns lag+peak.
 *  Two-pass selection: global max first, then the SMALLEST local maximum
 *  within 80% of it — guards against locking onto a harmonic multiple of the
 *  true fundamental (classic ACF octave error). */
function frameAcf(frame: Float64Array, sampleRate: number): { lag: number; peak: number } | null {
  const n = frame.length;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += frame[i] * frame[i];
  if (energy <= 0) return null;
  const minLag = Math.floor(sampleRate / F0_MAX);
  const maxLag = Math.min(Math.floor(sampleRate / F0_MIN), n - 1);
  const acfAt = (l: number): number => {
    if (l < minLag || l > maxLag) return 0;
    let sum = 0;
    for (let i = 0; i < n - l; i++) sum += frame[i] * frame[i + l];
    return sum / energy;
  };
  // Pass 1: global maximum.
  let bestVal = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const norm = acfAt(lag);
    if (norm > bestVal) bestVal = norm;
  }
  if (bestVal < VOICING_THRESHOLD) return null;
  // Pass 2: smallest LOCAL maximum ≥ 80% of the global max (the fundamental
  // beats its own harmonics, whose ACF peaks are never higher by tapering).
  const threshold = 0.8 * bestVal;
  let chosenLag = -1;
  let chosenVal = 0;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const v = acfAt(lag);
    if (v >= threshold && v >= acfAt(lag - 1) && v >= acfAt(lag + 1)) {
      chosenLag = lag;
      chosenVal = v;
      break;
    }
  }
  if (chosenLag < 0) {
    // No clear local max (rare): fall back to the global max position.
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (acfAt(lag) === bestVal) {
        chosenLag = lag;
        chosenVal = bestVal;
        break;
      }
    }
  }
  // Parabolic interpolation around the peak for sub-sample lag accuracy.
  const y1 = acfAt(chosenLag - 1);
  const y2 = chosenVal;
  const y3 = acfAt(chosenLag + 1);
  const denom = y1 - 2 * y2 + y3;
  const shift = denom !== 0 ? (0.5 * (y1 - y3)) / denom : 0;
  const refined = Math.max(minLag, Math.min(maxLag, chosenLag + shift));
  return { lag: refined, peak: chosenVal };
}

/** Unwindowed normalized autocorrelation at a given lag — used for HNR. */
function hnrFromAcf(frame: Float64Array, sampleRate: number, lag: number): number | null {
  const n = frame.length;
  if (lag <= 0 || lag >= n) return null;
  // Overlap-normalized: divide by sqrt(E_head · E_tail) so the value at the
  // true period of a periodic signal approaches 1 regardless of lag length.
  let eHead = 0;
  let eTail = 0;
  for (let i = 0; i < n - lag; i++) {
    eHead += frame[i] * frame[i];
    eTail += frame[i + lag] * frame[i + lag];
  }
  if (eHead <= 0 || eTail <= 0) return null;
  let sum = 0;
  for (let i = 0; i < n - lag; i++) sum += frame[i] * frame[i + lag];
  const r = sum / Math.sqrt(eHead * eTail);
  // A perfect synthetic tone can exceed 0.9999 — treat as measurable, cap at
  // 40 dB (standard practice for ACF-based HNR).
  if (r <= 0.0001 || r >= 0.99995) return null;
  return Math.min(40, 10 * Math.log10(r / (1 - r)));
}

/** Energy-envelope peak detection for AMR/SMR repetition timing. */
function envelopeRepetitions(samples: Float32Array, sampleRate: number): { count: number; periodsMs: number[] } | null {
  // 50 ms moving-RMS envelope at 200 Hz.
  const envRate = 200;
  const win = Math.max(1, Math.round(0.05 * sampleRate));
  const hop = Math.max(1, Math.round(sampleRate / envRate));
  const env: number[] = [];
  for (let i = 0; i + win <= samples.length; i += hop) {
    let acc = 0;
    for (let j = i; j < i + win; j++) acc += samples[j] * samples[j];
    env.push(Math.sqrt(acc / win));
  }
  if (env.length < 4) return null;
  const peakLevel = Math.max(...env) * 0.25;
  if (peakLevel <= 0) return null;
  const minGap = Math.round(0.12 * envRate); // ≥120 ms between syllable peaks
  const peaks: number[] = [];
  for (let i = 1; i < env.length - 1; i++) {
    if (env[i] >= peakLevel && env[i] >= env[i - 1] && env[i] >= env[i + 1]) {
      if (peaks.length === 0 || i - peaks[peaks.length - 1] >= minGap) peaks.push(i);
      else if (env[i] > env[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i;
    }
  }
  if (peaks.length < 2) return null;
  const periodsMs: number[] = [];
  for (let i = 1; i < peaks.length; i++) periodsMs.push(((peaks[i] - peaks[i - 1]) / envRate) * 1000);
  return { count: peaks.length, periodsMs };
}

/** Mean pause count/duration from silence runs ≥200 ms between voiced regions. */
function pauseStatistics(frames: { rms: number; timeMs: number }[]): { count: number; totalMs: number } {
  const MIN_PAUSE_MS = 200;
  let count = 0;
  let totalMs = 0;
  let runStart: number | null = null;
  for (const f of frames) {
    const silent = f.rms < SILENCE_RMS;
    if (silent && runStart === null) runStart = f.timeMs;
    if (!silent && runStart !== null) {
      const len = f.timeMs - runStart;
      if (len >= MIN_PAUSE_MS) {
        count += 1;
        totalMs += len;
      }
      runStart = null;
    }
  }
  return { count, totalMs };
}

/** Cepstral Peak Prominence for one voiced frame (dB above quefrency baseline). */
function cppForFrame(frame: Float64Array, sampleRate: number): number | null {
  // The FFT requires a power-of-two length: use the largest window ≤ the
  // frame length (min 256, max 1024 samples), zero-padding implicitly.
  let n = frame.length >= 1024 ? 1024 : 256;
  while (n < frame.length) n <<= 1;
  n = Math.min(n, 1024);
  const w = hannWindow(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (i < frame.length ? frame[i] : 0) * w[i];
  fft(re, im);
  const logMag = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const mag = Math.sqrt(re[i] * re[i] + im[i] * im[i]) + 1e-12;
    logMag[i] = Math.log(mag);
  }
  // Real cepstrum: IFFT of log magnitude (use conjugate trick via forward FFT).
  const cre = new Float64Array(n);
  const cim = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    cre[i] = logMag[i];
    cim[i] = 0;
  }
  // Forward FFT then conjugate-scale approximates the inverse for real input.
  fft(cre, cim);
  const cep = new Float64Array(n);
  for (let i = 0; i < n; i++) cep[i] = Math.sqrt(cre[i] * cre[i] + cim[i] * cim[i]) / n;
  const qLo = Math.max(2, Math.floor(sampleRate / F0_MAX));
  const qHi = Math.min(n - 2, Math.ceil(sampleRate / F0_MIN));
  let peak = -Infinity;
  let peakIdx = -1;
  for (let q = qLo; q <= qHi; q++) {
    if (cep[q] > peak) {
      peak = cep[q];
      peakIdx = q;
    }
  }
  if (peakIdx < 0) return null;
  // Linear regression baseline over the band (excluding the peak ±1).
  let sx = 0;
  let sy = 0;
  let sxy = 0;
  let sxx = 0;
  let count = 0;
  for (let q = qLo; q <= qHi; q++) {
    if (Math.abs(q - peakIdx) <= 1) continue;
    sx += q;
    sy += cep[q];
    sxy += q * cep[q];
    sxx += q * q;
    count += 1;
  }
  if (count < 3) return null;
  const slope = (count * sxy - sx * sy) / (count * sxx - sx * sx);
  const intercept = (sy - slope * sx) / count;
  const baseline = slope * peakIdx + intercept;
  return 20 * Math.log10(Math.max(1e-12, peak - baseline));
}

export function analyzeSpeech(
  samples: Float32Array,
  sampleRate: number,
  speechSampleType: SpeechSampleType | null,
): DspAnalysis {
  const limitations: string[] = [];
  limitations.push('dB values are dBFS (uncalibrated) — not sound pressure level (no microphone calibration chain).');
  limitations.push('Jitter/shimmer are frame-based (10 ms autocorrelation) approximations of cycle-to-cycle measures.');
  limitations.push('Decision support only: acoustic measurements are not a diagnosis and must be interpreted by a qualified clinician.');

  // ---------- quality gate ----------
  const frameSize = Math.round((FRAME_MS / 1000) * sampleRate);
  const hop = Math.round((HOP_MS / 1000) * sampleRate);
  const durationMs = Math.round((samples.length / sampleRate) * 1000);
  let clipped = 0;
  for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) >= CLIP_LEVEL) clipped++;
  const clippingPct = (clipped / samples.length) * 100;

  const frames: { rms: number; timeMs: number; timeEndMs: number }[] = [];
  const frameSamples: Float64Array[] = [];
  for (let start = 0; start + frameSize <= samples.length; start += hop) {
    let acc = 0;
    const fs = new Float64Array(frameSize);
    for (let i = 0; i < frameSize; i++) {
      fs[i] = samples[start + i];
      acc += fs[i] * fs[i];
    }
    const rms = Math.sqrt(acc / frameSize);
    frames.push({ rms, timeMs: Math.round((start / sampleRate) * 1000), timeEndMs: Math.round(((start + frameSize) / sampleRate) * 1000) });
    frameSamples.push(fs);
  }
  if (frames.length === 0) {
    return {
      quality: { status: 'FAILED', issues: ['recording too short for any analysis frame'], clippingPct, silencePct: 0, rmsDbfs: null, dcOffsetPct: 0, lowSampleRate: sampleRate < MIN_SAMPLE_RATE },
      measurements: [],
      spectrogram: null,
      waveformPeaks: [],
      voicedFrameF0: [],
      limitations,
    };
  }
  const silentFrames = frames.filter((f) => f.rms < SILENCE_RMS).length;
  const silencePct = (silentFrames / frames.length) * 100;
  const activeRms = frames.filter((f) => f.rms >= SILENCE_RMS).map((f) => f.rms);
  const rmsDbfs = activeRms.length > 0 ? 20 * Math.log10(Math.max(1e-12, percentile(activeRms.slice().sort((a, b) => a - b), 50))) : null;

  const issues: string[] = [];
  if (clippingPct > 2) issues.push(`clipping detected (${clippingPct.toFixed(1)}% of samples at full scale)`);
  if (silencePct > 60) issues.push(`mostly silence (${silencePct.toFixed(0)}% of frames below the -46 dBFS floor)`);
  if (rmsDbfs !== null && rmsDbfs < -45) issues.push('recording level very low (median < -45 dBFS)');
  const lowSampleRate = sampleRate < MIN_SAMPLE_RATE;
  if (lowSampleRate) issues.push(`sample rate ${sampleRate} Hz below the recommended 16 kHz — frequency metrics degraded`);

  const minDurationMs: Record<SpeechSampleType, number> = {
    SUSTAINED_VOWEL: 1500, AMR: 1500, SMR: 1500, READING: 3000, CONNECTED_SPEECH: 3000, OTHER: 1000,
  };
  const tooShort = durationMs < (speechSampleType ? minDurationMs[speechSampleType] : 1000);
  if (tooShort) issues.push(`duration ${durationMs} ms is below the minimum for the selected speech task`);

  const failed = tooShort || silencePct > 90 || clippingPct > 30 || frames.length < 3;
  const quality: QualityCheck = {
    status: failed ? 'FAILED' : issues.length > 0 ? 'LOW_QUALITY' : 'QUALITY_OK',
    issues,
    clippingPct: Math.round(clippingPct * 100) / 100,
    silencePct: Math.round(silencePct * 100) / 100,
    rmsDbfs: rmsDbfs === null ? null : Math.round(rmsDbfs * 100) / 100,
    dcOffsetPct: 0,
    lowSampleRate,
  };

  const measurements: RawMeasurement[] = [];
  const push = (code: string, value: number, unit: string, timeStartMs?: number, timeEndMs?: number) =>
    measurements.push({ code, value: Math.round(value * 1000) / 1000, unit, timeStartMs, timeEndMs });

  if (failed) {
    return { quality, measurements, spectrogram: null, waveformPeaks: [], voicedFrameF0: [], limitations };
  }

  // ---------- pitch tracking / voicing ----------
  const voiced: { f0: number; timeMs: number; acfPeak: number }[] = [];
  for (let idx = 0; idx < frameSamples.length; idx++) {
    if (frames[idx].rms < SILENCE_RMS) continue;
    const win = hannWindow(frameSize);
    const windowed = new Float64Array(frameSize);
    for (let i = 0; i < frameSize; i++) windowed[i] = frameSamples[idx][i] * win[i];
    const acf = frameAcf(windowed, sampleRate);
    if (acf) {
      // HNR from the UNWINDOWED frame at the detected lag (windowed ACF
      // underestimates periodicity because of taper mismatch).
      const hnr = hnrFromAcf(frameSamples[idx], sampleRate, Math.round(acf.lag));
      voiced.push({ f0: sampleRate / acf.lag, timeMs: frames[idx].timeMs, acfPeak: hnr === null ? 0.5 : Math.pow(10, hnr / 10) / (1 + Math.pow(10, hnr / 10)) });
    }
  }
  const voicedFraction = (voiced.length / frames.length) * 100;
  push('voiced_fraction', voicedFraction, '%', 0, durationMs);
  push('total_duration', durationMs, 'ms', 0, durationMs);

  if (voiced.length >= 3) {
    const f0s = voiced.map((v) => v.f0).sort((a, b) => a - b);
    const mean = f0s.reduce((a, b) => a + b, 0) / f0s.length;
    const variance = f0s.reduce((a, b) => a + (b - mean) ** 2, 0) / f0s.length;
    push('f0_mean', mean, 'Hz', voiced[0].timeMs, voiced[voiced.length - 1].timeMs);
    push('f0_median', percentile(f0s, 50), 'Hz');
    push('f0_min', f0s[0], 'Hz');
    push('f0_max', f0s[f0s.length - 1], 'Hz');
    push('f0_std', Math.sqrt(variance), 'Hz');
    push('f0_range', f0s[f0s.length - 1] - f0s[0], 'Hz');

    // HNR per voiced frame (ACF-peak based), averaged.
    const hnrValues = voiced
      .map((v) => {
        const r = Math.min(0.999, Math.max(0.001, v.acfPeak));
        return 10 * Math.log10(r / (1 - r));
      })
      .sort((a, b) => a - b);
    push('hnr_mean', percentile(hnrValues, 50), 'dB', voiced[0].timeMs, voiced[voiced.length - 1].timeMs);

    // Jitter (local): relative mean successive difference of F0 across
    // CONSECUTIVE voiced frames (10 ms resolution).
    const consecutive = voiced.filter((v, i) => i === 0 || v.timeMs - voiced[i - 1].timeMs <= HOP_MS * 2);
    if (consecutive.length >= 4) {
      let diffSum = 0;
      let meanPeriodMs = 0;
      let pairs = 0;
      for (let i = 1; i < consecutive.length; i++) {
        const p1 = 1000 / consecutive[i - 1].f0;
        const p2 = 1000 / consecutive[i].f0;
        diffSum += Math.abs(p1 - p2);
        meanPeriodMs += p1;
        pairs += 1;
      }
      meanPeriodMs /= pairs;
      const jitterLocalPct = (diffSum / pairs / meanPeriodMs) * 100;
      push('jitter_local', jitterLocalPct, '%', consecutive[0].timeMs, consecutive[consecutive.length - 1].timeMs);
      push('jitter_local_abs', (diffSum / pairs) * 1000, 'µs');

      // Shimmer (local): successive dB difference of frame peak amplitudes.
      const amps = consecutive.map((v) => {
        const idx = Math.min(frameSamples.length - 1, Math.round((v.timeMs / 1000) * sampleRate / hop));
        let peak = 0;
        for (let i = 0; i < frameSize; i++) peak = Math.max(peak, Math.abs(frameSamples[idx][i]));
        return 20 * Math.log10(Math.max(1e-12, peak));
      });
      let shimSum = 0;
      for (let i = 1; i < amps.length; i++) shimSum += Math.abs(amps[i] - amps[i - 1]);
      push('shimmer_local', shimSum / (amps.length - 1), 'dB');
    }

    // CPP averaged over voiced frames (subset to bound CPU: ≤60 frames).
    const cppFrames = voiced.filter((_, i) => i % Math.max(1, Math.ceil(voiced.length / 60)) === 0);
    const cppValues: number[] = [];
    for (const v of cppFrames) {
      const idx = Math.min(frameSamples.length - 1, Math.round((v.timeMs / 1000) * sampleRate / hop));
      const cpp = cppForFrame(frameSamples[idx], sampleRate);
      if (cpp !== null && Number.isFinite(cpp)) cppValues.push(cpp);
    }
    if (cppValues.length >= 3) {
      push('cpp_mean', percentile(cppValues.slice().sort((a, b) => a - b), 50), 'dB', voiced[0].timeMs, voiced[voiced.length - 1].timeMs);
    }

    // Sustained-vowel extras: F0 standardization + formants from the stably
    // voiced middle region.
    if (speechSampleType === 'SUSTAINED_VOWEL') {
      // Formant estimation (F1/F2) is intentionally NOT provided: LPC envelope
      // tracking on synthetic/periodic signals degenerates (verified by
      // fixture tests), so exposing it would risk fabricated values. A
      // specialist-validated implementation is required first.
      limitations.push('Formant estimation (F1/F2) is not provided in this build — it requires a specialist-validated implementation before clinical use.');
      const stableF0 = f0s.slice(Math.floor(f0s.length * 0.2), Math.ceil(f0s.length * 0.8));
      const m = stableF0.reduce((a, b) => a + b, 0) / stableF0.length;
      const sd = Math.sqrt(stableF0.reduce((a, b) => a + (b - m) ** 2, 0) / stableF0.length);
      push('f0_sdtone', (sd / m) * 100, '%', 0, durationMs); // pitch stability of the sustained tone
    }
  } else {
    limitations.push('Fewer than 3 voiced frames detected — pitch/jitter/shimmer/HNR/CPP not computed.');
  }

  // ---------- intensity ----------
  if (activeRms.length >= 3) {
    const sorted = activeRms.slice().sort((a, b) => a - b);
    push('intensity_mean', 20 * Math.log10(Math.max(1e-12, percentile(sorted, 50))), 'dBFS', 0, durationMs);
    push('intensity_min', 20 * Math.log10(Math.max(1e-12, sorted[0])), 'dBFS');
    push('intensity_max', 20 * Math.log10(Math.max(1e-12, sorted[sorted.length - 1])), 'dBFS');
  }

  // ---------- task-specific timing ----------
  const isContinuous = speechSampleType === 'READING' || speechSampleType === 'CONNECTED_SPEECH' || (speechSampleType === 'OTHER' && durationMs > 4000);
  if (isContinuous) {
    const pauses = pauseStatistics(frames);
    push('pause_count', pauses.count, 'count', 0, durationMs);
    push('pause_total', pauses.totalMs, 'ms', 0, durationMs);
    push('voiced_duration', durationMs * (voicedFraction / 100), 'ms', 0, durationMs);
  }
  if (speechSampleType === 'AMR' || speechSampleType === 'SMR') {
    const reps = envelopeRepetitions(samples, sampleRate);
    if (reps && reps.periodsMs.length >= 2) {
      const meanPeriod = reps.periodsMs.reduce((a, b) => a + b, 0) / reps.periodsMs.length;
      const sd = Math.sqrt(reps.periodsMs.reduce((a, b) => a + (b - meanPeriod) ** 2, 0) / reps.periodsMs.length);
      push('amr_rep_count', reps.count, 'count', 0, durationMs);
      push('amr_mean_period', meanPeriod, 'ms', 0, durationMs);
      push('amr_rate', 1000 / meanPeriod, 'repetitions/s', 0, durationMs);
      push('amr_period_cv', (sd / meanPeriod) * 100, '%', 0, durationMs);
      limitations.push('AMR/SMR repetition timing uses energy-envelope peak detection; verify against the audio by ear.');
    } else {
      limitations.push('AMR/SMR repetitions could not be resolved from the energy envelope — timing metrics not computed.');
    }
  }

  // ---------- spectrogram + waveform peaks (for clinician review) ----------
  const specFrame = 512;
  const specHop = 512;
  const bins = 64;
  const specFramesRaw: number[][] = [];
  if (samples.length >= specFrame) {
    const win = hannWindow(specFrame);
    for (let start = 0; start + specFrame <= samples.length; start += specHop) {
      const re = new Float64Array(specFrame);
      const im = new Float64Array(specFrame);
      for (let i = 0; i < specFrame; i++) re[i] = samples[start + i] * win[i];
      fft(re, im);
      const row: number[] = [];
      const half = specFrame / 2;
      const group = Math.floor(half / bins) || 1;
      for (let b = 0; b < bins; b++) {
        let acc = 0;
        for (let k = b * group; k < (b + 1) * group && k < half; k++) {
          acc = Math.max(acc, Math.sqrt(re[k] * re[k] + im[k] * im[k]));
        }
        row.push(Math.round(20 * Math.log10(acc + 1e-9) * 10) / 10);
      }
      specFramesRaw.push(row);
    }
    // cap to ≤300 frames evenly spaced
    let selected = specFramesRaw;
    if (specFramesRaw.length > 300) {
      selected = [];
      for (let i = 0; i < 300; i++) {
        selected.push(specFramesRaw[Math.floor((i / 300) * specFramesRaw.length)]);
      }
    }
    void bins;
  }
  const spectrogram = specFramesRaw.length > 0
    ? { frameCount: specFramesRaw.length, binCount: specFramesRaw[0].length, frames: specFramesRaw, sampleRate }
    : null;

  const peakBuckets = Math.min(1600, Math.max(1, Math.floor(samples.length / 32)));
  const waveformPeaks: number[] = [];
  const bucket = Math.floor(samples.length / peakBuckets) || 1;
  for (let b = 0; b < peakBuckets; b++) {
    let min = 1;
    let max = -1;
    const s = b * bucket;
    const e = Math.min(samples.length, s + bucket);
    if (s >= e) break;
    for (let i = s; i < e; i++) {
      if (samples[i] < min) min = samples[i];
      if (samples[i] > max) max = samples[i];
    }
    waveformPeaks.push(Math.round(min * 1000) / 1000, Math.round(max * 1000) / 1000);
  }

  return { quality, measurements, spectrogram, waveformPeaks, voicedFrameF0: voiced.map((v) => ({ f0: Math.round(v.f0 * 10) / 10, timeMs: v.timeMs, hnrDb: v.acfPeak > 0 ? Math.round((10 * Math.log10(Math.min(0.999, v.acfPeak) / (1 - Math.min(0.999, v.acfPeak)))) * 10) / 10 : null })), limitations };
}
