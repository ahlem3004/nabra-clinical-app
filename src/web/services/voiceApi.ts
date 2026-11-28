/**
 * Voice-recording API client (Phase 1): real upload with progress, real DSP
 * results, authorized binary download. Every request goes through the shared
 * API base + `credentials: 'include'` session cookie.
 */
const API_BASE = (import.meta.env?.VITE_API_BASE ?? '/api').replace(/\/$/, '');

export type SpeechSampleType =
  | 'SUSTAINED_VOWEL'
  | 'AMR'
  | 'SMR'
  | 'READING'
  | 'CONNECTED_SPEECH'
  | 'OTHER';

export interface UploadUrlResponse {
  recordingId: string;
  uploadUrl: string;
  storageProvider: string;
  limits: {
    maxUploadBytes: number;
    acceptedMimeTypes: string[];
    requiredEncoding: string;
  };
}

export interface ConfirmResponse {
  recordingId: string;
  dspJobId: string;
  durationMs: number | null;
}

export interface DspMeasurementDto {
  metricCode: string;
  value: number;
  unit: string;
  timeStartMs: number | null;
  timeEndMs: number | null;
}

export interface DspResultDto {
  dspResultId: string;
  audioRecordingId: string;
  qualityStatus: string;
  algorithmVersion: string | null;
  limitations: string[];
  quality: {
    status: string;
    issues: string[];
    clippingPct: number;
    silencePct: number;
    rmsDbfs: number | null;
  } | null;
  spectrogram: { frameCount: number; binCount: number; frames: number[][] } | null;
  waveformPeaks: number[];
  measurements: DspMeasurementDto[];
}

export interface DspJobDto {
  id: string;
  audioRecordingId: string;
  status: string;
  algorithmVersion: string | null;
  requestedAt: string;
  completedAt: string | null;
}

export interface AudioRecordingDto {
  id: string;
  assessmentId: string;
  speechSampleType: string | null;
  mimeType: string;
  fileSizeBytes: string;
  durationMs: number | null;
  status: string;
  createdAt: string;
}

export interface DspResultsResponse {
  recordings: AudioRecordingDto[];
  jobs: DspJobDto[];
  results: DspResultDto[];
  caveat: string;
}

export class VoiceApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message);
    this.name = 'VoiceApiError';
  }
}

async function jsonRequest<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await response.text();
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!response.ok) {
    const message =
      typeof body.message === 'string' ? body.message : `Request failed with ${response.status}`;
    throw new VoiceApiError(message, response.status, typeof body.error === 'string' ? body.error : 'request_failed');
  }
  return body as T;
}

/** Requests an upload slot (consent- and access-gated on the backend). */
export function requestUploadUrl(
  assessmentId: string,
  payload: { mimeType: string; fileSizeBytes: number; speechSampleType?: SpeechSampleType },
): Promise<UploadUrlResponse> {
  return jsonRequest<UploadUrlResponse>(`/assessments/${assessmentId}/recordings/upload-url`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Uploads the WAV bytes with real progress reporting (XMLHttpRequest — fetch
 * has no upload progress). Rejects with VoiceApiError on non-2xx.
 */
export function uploadRecordingBinary(
  recordingId: string,
  bytes: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/recordings/${recordingId}/binary`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(1, event.loaded / event.total));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        let message = `Upload failed with ${xhr.status}`;
        try {
          const body = JSON.parse(xhr.responseText) as Record<string, unknown>;
          if (typeof body.message === 'string') message = body.message;
        } catch {
          /* non-JSON error body */
        }
        reject(new VoiceApiError(message, xhr.status, 'upload_failed'));
      }
    };
    xhr.onerror = () => reject(new VoiceApiError('Network error during upload', 0, 'network_error'));
    xhr.onabort = () => reject(new VoiceApiError('Upload cancelled', 0, 'aborted'));
    if (signal) {
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(bytes);
  });
}

/** Confirms the recording (backend verifies stored-file integrity first). */
export function confirmRecording(
  recordingId: string,
  payload: { durationMs: number },
): Promise<ConfirmResponse> {
  return jsonRequest<ConfirmResponse>(`/recordings/${recordingId}/confirm`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Fetches DSP results for the assessment (recordings + jobs + results). */
export async function fetchDspResults(assessmentId: string): Promise<DspResultsResponse> {
  const response = await fetch(`${API_BASE}/assessments/${assessmentId}/dsp-results`, {
    credentials: 'include',
  });
  const text = await response.text();
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!response.ok) {
    const message =
      typeof body.message === 'string' ? body.message : `Request failed with ${response.status}`;
    throw new VoiceApiError(message, response.status, 'dsp_results_failed');
  }
  return body as unknown as DspResultsResponse;
}

export function deleteRecording(recordingId: string): Promise<void> {
  return jsonRequest<{ ok: boolean }>(`/recordings/${recordingId}`, { method: 'DELETE' }).then(
    () => undefined,
  );
}

/**
 * Fetches the audio binary through the AUTHORIZED endpoint (SessionGuard).
 * Returns an object URL for <audio> playback; the caller must revoke it.
 */
export async function fetchRecordingBinary(recordingId: string): Promise<string> {
  const response = await fetch(`${API_BASE}/recordings/${recordingId}/binary`, {
    credentials: 'include',
  });
  if (!response.ok) {
    let message = `Download failed with ${response.status}`;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      if (typeof body.message === 'string') message = body.message;
    } catch {
      /* ignore */
    }
    throw new VoiceApiError(message, response.status, 'download_failed');
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}
