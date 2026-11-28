/**
 * WAV encoding for real microphone recordings (Phase 1).
 *
 * The browser records via MediaRecorder (usually webm/opus). Before upload,
 * the raw blob is decoded with AudioContext.decodeAudioData, downmixed to
 * mono, resampled to 16 kHz and encoded as 16-bit PCM RIFF/WAVE — the exact
 * contract the backend DSP parser enforces. No data is invented: every sample
 * written here comes from the actual captured audio.
 */

export const TARGET_SAMPLE_RATE = 16000;

/** Resamples to TARGET_SAMPLE_RATE mono and encodes 16-bit PCM WAV. */
export function encodeWav(input: AudioBuffer): Blob {
  // --- downmix + resample ---
  const lengthSeconds = input.duration;
  const outLength = Math.max(1, Math.round(lengthSeconds * TARGET_SAMPLE_RATE));
  const mono = new Float32Array(outLength);
  const channels = Math.min(input.numberOfChannels, 8);
  const ratio = input.sampleRate / TARGET_SAMPLE_RATE;
  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) channelData.push(input.getChannelData(c));
  for (let i = 0; i < outLength; i++) {
    // linear interpolation resample
    const srcPos = Math.min(input.length - 1, i * ratio);
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    let acc = 0;
    for (let c = 0; c < channels; c++) {
      const s0 = channelData[c][idx];
      const s1 = idx + 1 < input.length ? channelData[c][idx + 1] : s0;
      acc += s0 + (s1 - s0) * frac;
    }
    mono[i] = acc / channels;
  }

  // --- 16-bit PCM WAV encoding ---
  const dataSize = outLength * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < outLength; i++) {
    const v = Math.max(-1, Math.min(1, mono[i]));
    view.setInt16(offset, Math.round(v * 32767), true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/** Duration (ms) of an AudioBuffer, rounded. */
export function audioBufferDurationMs(buffer: AudioBuffer): number {
  return Math.round(buffer.duration * 1000);
}
