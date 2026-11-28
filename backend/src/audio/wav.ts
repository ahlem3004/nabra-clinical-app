/**
 * Minimal RIFF/WAVE parser for the NABRA DSP pipeline (Phase 1).
 *
 * The browser client records via MediaRecorder, decodes with
 * AudioContext.decodeAudioData, resamples to 16 kHz mono and uploads
 * **16-bit PCM WAV** (see src/web/audio/wavEncoder.ts). This parser accepts
 * exactly that contract: PCM (format 1) 16-bit, mono or multi-channel
 * (channels are averaged to mono). Anything else is rejected with a precise
 * error — corrupted/mismatched files must never enter DSP.
 */

export interface ParsedWav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationMs: number;
  /** Mono mixdown, DC-free, in [-1, 1]. */
  samples: Float32Array;
}

const RIFF_MAGIC = 0x52; // 'R'
function fourCC(b: Uint8Array, off: number): string {
  return String.fromCharCode(b[off], b[off + 1], b[off + 2], b[off + 3]);
}

export class WavParseError extends Error {}

export function parseWav(buffer: Buffer | Uint8Array): ParsedWav {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < 44) throw new WavParseError('File too small to be a WAV file');
  if (fourCC(bytes, 0) !== 'RIFF' || fourCC(bytes, 8) !== 'WAVE') {
    throw new WavParseError('Not a RIFF/WAVE file');
  }
  // Walk chunks.
  let fmt: { audioFormat: number; channels: number; sampleRate: number; bitsPerSample: number } | null = null;
  let dataOffset = -1;
  let dataLength = 0;
  let off = 12;
  while (off + 8 <= bytes.length) {
    const id = fourCC(bytes, off);
    const size = bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | ((bytes[off + 7] << 24) >>> 0);
    const body = off + 8;
    if (id === 'fmt ' && size >= 16) {
      fmt = {
        audioFormat: bytes[body] | (bytes[body + 1] << 8),
        channels: bytes[body + 2] | (bytes[body + 3] << 8),
        sampleRate: (bytes[body + 4] | (bytes[body + 5] << 8) | (bytes[body + 6] << 16) | ((bytes[body + 7] << 24) >>> 0)) >>> 0,
        bitsPerSample: bytes[body + 14] | (bytes[body + 15] << 8),
      };
    } else if (id === 'data') {
      dataOffset = body;
      dataLength = Math.min(size, bytes.length - body);
      break; // data is the last chunk we need
    }
    off = body + size + (size % 2); // chunks are word-aligned
  }
  if (!fmt) throw new WavParseError('Missing fmt chunk');
  if (dataOffset < 0 || dataLength === 0) throw new WavParseError('Missing or empty data chunk');
  if (fmt.audioFormat !== 1) throw new WavParseError(`Unsupported WAV encoding (format ${fmt.audioFormat}); expected 16-bit PCM`);
  if (fmt.bitsPerSample !== 16) throw new WavParseError(`Unsupported bit depth (${fmt.bitsPerSample}); expected 16-bit PCM`);
  if (fmt.channels < 1 || fmt.channels > 8) throw new WavParseError(`Invalid channel count ${fmt.channels}`);
  if (fmt.sampleRate < 8000 || fmt.sampleRate > 192000) throw new WavParseError(`Invalid sample rate ${fmt.sampleRate}`);

  const bytesPerSample = 2;
  const align = bytesPerSample * fmt.channels;
  const frameCount = Math.floor(dataLength / align);
  if (frameCount <= 0) throw new WavParseError('No audio frames in data chunk');

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let acc = 0;
    const base = dataOffset + i * align;
    for (let c = 0; c < fmt.channels; c++) {
      // signed little-endian 16-bit
      let v = view.getInt16(base + c * bytesPerSample, true);
      acc += v / 32768;
    }
    samples[i] = acc / fmt.channels;
  }

  // DC removal (recordings often carry a small offset; DSP assumes AC-coupled).
  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= samples.length;
  for (let i = 0; i < samples.length; i++) samples[i] -= mean;

  const durationMs = Math.round((frameCount / fmt.sampleRate) * 1000);
  return { sampleRate: fmt.sampleRate, channels: fmt.channels, bitsPerSample: fmt.bitsPerSample, durationMs, samples };
}
