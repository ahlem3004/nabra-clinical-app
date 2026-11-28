/**
 * Audio upload limits (Phase 1). Centralised so the module middleware and the
 * service enforce the SAME cap.
 */
const DEFAULT_AUDIO_MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MiB
const MIN_AUDIO_MAX_UPLOAD_BYTES = 1024 * 1024; // 1 MiB floor
const MAX_AUDIO_MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MiB ceiling

export function readMaxUploadBytes(): number {
  const raw = process.env.AUDIO_MAX_UPLOAD_BYTES;
  if (raw === undefined || raw.trim() === '') return DEFAULT_AUDIO_MAX_UPLOAD_BYTES;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_AUDIO_MAX_UPLOAD_BYTES;
  return Math.min(MAX_AUDIO_MAX_UPLOAD_BYTES, Math.max(MIN_AUDIO_MAX_UPLOAD_BYTES, parsed));
}

/** Phase 1 upload cap (service + middleware enforce the SAME value). */
export const AUDIO_MAX_UPLOAD_BYTES = readMaxUploadBytes();

/** Minimum plausible recording (ms) — below this the file is rejected. */
export const AUDIO_MIN_DURATION_MS = 200;
/** Maximum plausible recording (ms) — above this the file is rejected. */
export const AUDIO_MAX_DURATION_MS = 300_000;
