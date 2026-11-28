import { describe, expect, it } from 'vitest';
import { parseWav, WavParseError } from './wav.js';

/** Builds a 16-bit PCM RIFF/WAVE buffer from raw float samples. */
function makeWav(samples: Float32Array, sampleRate: number, channels = 1): Buffer {
  const frames = Math.floor(samples.length / channels);
  const dataSize = frames * channels * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * 2, 28); // byte rate
  buf.writeUInt16LE(channels * 2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < frames * channels; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

describe('parseWav', () => {
  it('parses a mono 16-bit PCM buffer and removes DC offset', () => {
    const n = 16000; // 1 s at 16 kHz
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) raw[i] = 0.5 * Math.sin((2 * Math.PI * 200 * i) / 16000) + 0.1;
    const wav = parseWav(makeWav(raw, 16000));
    expect(wav.sampleRate).toBe(16000);
    expect(wav.channels).toBe(1);
    expect(wav.durationMs).toBe(1000);
    // DC removal: mean of parsed samples is ~0
    let mean = 0;
    for (const v of wav.samples) mean += v;
    mean /= wav.samples.length;
    expect(Math.abs(mean)).toBeLessThan(0.001);
    // amplitude survived quantization
    let peak = 0;
    for (const v of wav.samples) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeGreaterThan(0.4);
  });

  it('downmixes stereo to mono (average of channels)', () => {
    const raw = new Float32Array(3200 * 2);
    for (let i = 0; i < 3200; i++) {
      raw[i * 2] = 1.0; // left
      raw[i * 2 + 1] = -1.0; // right
    }
    const wav = parseWav(makeWav(raw, 8000, 2));
    expect(wav.channels).toBe(2);
    for (let i = 0; i < wav.samples.length; i++) {
      expect(Math.abs(wav.samples[i])).toBeLessThan(1e-6);
    }
  });

  it('rejects a truncated buffer', () => {
    expect(() => parseWav(Buffer.alloc(20))).toThrow(WavParseError);
  });

  it('rejects a non-RIFF file', () => {
    const buf = Buffer.alloc(100, 0);
    buf.write('JUNK', 0);
    buf.write('JUNK', 8);
    expect(() => parseWav(buf)).toThrow(WavParseError);
  });

  it('rejects non-PCM encodings', () => {
    const buf = makeWav(new Float32Array(1600), 16000);
    buf.writeUInt16LE(85, 20); // MPEG-Layer-3 format code
    expect(() => parseWav(buf)).toThrow(WavParseError);
  });

  it('rejects 8-bit depth', () => {
    const buf = makeWav(new Float32Array(1600), 16000);
    buf.writeUInt16LE(8, 34);
    expect(() => parseWav(buf)).toThrow(WavParseError);
  });
});
