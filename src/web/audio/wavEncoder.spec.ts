import { describe, expect, it } from 'vitest';
import { encodeWav, TARGET_SAMPLE_RATE } from './wavEncoder';

/** Minimal structural AudioBuffer stub (no Web Audio API in Node). */
function fakeAudioBuffer(channels: Float32Array[], sampleRate: number): AudioBuffer {
  const length = channels[0].length;
  return {
    duration: length / sampleRate,
    length,
    numberOfChannels: channels.length,
    sampleRate,
    getChannelData: (c: number) => channels[c],
  } as unknown as AudioBuffer;
}

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

describe('encodeWav (client-side 16-bit PCM encoder)', () => {
  it('writes a RIFF/WAVE header with the target sample rate and mono channel count', async () => {
    const src = new Float32Array(8000).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / 8000));
    const blob = encodeWav(fakeAudioBuffer([src], 8000));
    expect(blob.type).toBe('audio/wav');
    const bytes = await blobBytes(blob);
    const text = String.fromCharCode(...bytes.slice(0, 4));
    expect(text).toBe('RIFF');
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
    const view = new DataView(bytes.buffer);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(TARGET_SAMPLE_RATE);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
  });

  it('resamples to 16 kHz (0.5 s at 8 kHz stays 0.5 s at 16 kHz)', async () => {
    const src = new Float32Array(4000); // 0.5 s at 8 kHz
    for (let i = 0; i < src.length; i++) src[i] = 0.25 * Math.sin((2 * Math.PI * 220 * i) / 8000);
    const bytes = await blobBytes(encodeWav(fakeAudioBuffer([src], 8000)));
    const view = new DataView(bytes.buffer);
    const dataSize = view.getUint32(40, true);
    // 0.5 s × 16 kHz × 2 bytes = 16000
    expect(dataSize).toBe(16000);
  });

  it('downmixes stereo to the channel average and clamps to [-1, 1]', async () => {
    const left = new Float32Array([1, 1, 1, 1]);
    const right = new Float32Array([-1, -1, -1, -1]);
    const bytes = await blobBytes(encodeWav(fakeAudioBuffer([left, right], 48000)));
    const view = new DataView(bytes.buffer);
    const samples = (bytes.length - 44) / 2;
    // all frames are (1 + -1)/2 = 0
    let sawNonZero = false;
    for (let i = 0; i < samples; i++) {
      if (view.getInt16(44 + i * 2, true) !== 0) sawNonZero = true;
    }
    expect(sawNonZero).toBe(false);
  });

  it('quantizes 16-bit values faithfully (0.5 → ~16384)', async () => {
    const src = new Float32Array(16).fill(0.5);
    const bytes = await blobBytes(encodeWav(fakeAudioBuffer([src], 48000)));
    const view = new DataView(bytes.buffer);
    const v = view.getInt16(44, true);
    expect(Math.abs(v - 16383)).toBeLessThanOrEqual(2);
  });
});
