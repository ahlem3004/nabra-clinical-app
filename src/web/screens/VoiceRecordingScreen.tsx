import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  canCancel,
  canPause,
  canResume,
  canStart,
  canStop,
  initialRecorderContext,
  isMicActive,
  transition,
  type RecorderContext,
  type RecorderEvent,
} from '../audio/recorderController';
import { audioBufferDurationMs, encodeWav } from '../audio/wavEncoder';
import {
  confirmRecording,
  deleteRecording,
  fetchDspResults,
  fetchRecordingBinary,
  requestUploadUrl,
  uploadRecordingBinary,
  type AudioRecordingDto,
  type DspResultDto,
  type DspResultsResponse,
  type SpeechSampleType,
} from '../services/voiceApi';
import { api } from '../services/api';
import { ActionButton, InlineNotice } from '../components/ClinicalControls';
import { Icon } from '../components/Icon';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface } from '../components/WorkspaceShell';

/** Audio capture constraints chosen for clinical signal quality (no DSP-side
 *  enhancement that would distort acoustic measures). */
const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    channelCount: 1,
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
};

const SAMPLE_TYPES: { value: SpeechSampleType; labelKey: string; instructionKey: string }[] = [
  { value: 'SUSTAINED_VOWEL', labelKey: 'صوت متواصل (حرف علة)', instructionKey: 'أبقِ الصوت ثابتاً على حرف «آ» بأقصى مدة ممكنة بنفس الشدة.' },
  { value: 'AMR', labelKey: 'تكرار متسارع (AMR)', instructionKey: 'كرر «بـ-أ» بأسرع ما يمكن وبشكل منتظم حتى ينتهي التنفس أو 10 ثوانٍ.' },
  { value: 'SMR', labelKey: 'تكرار متسارع متغاير (SMR)', instructionKey: 'كرر «بـ-أ-تـ-كـ-أ» بأسرع ما يمكن وبشكل منتظم حتى ينتهي التنفس أو 10 ثوانٍ.' },
  { value: 'READING', labelKey: 'قراءة نص', instructionKey: 'اقرأ النص المعياري بصوت عالٍ وبوتيرة طبيعية.' },
  { value: 'CONNECTED_SPEECH', labelKey: 'كلام متواصل', instructionKey: 'تحدث بحرية لمدة دقيقة إلى دقيقتين عن يومك أو موضوع مألوف.' },
  { value: 'OTHER', labelKey: 'مهمة أخرى يحددها المختص', instructionKey: 'نفّذ المهمة التي يحددها المختص ووصفها في الحقل النصي أدناه.' },
];

type UploadPhase = 'idle' | 'uploading' | 'verifying' | 'processing' | 'done' | 'failed';

/** Flattened [min,max] pairs → canvas waveform (real peaks from the DSP engine). */
function WaveformCanvas({ peaks, dark }: { peaks: number[]; dark: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || peaks.length < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width = canvas.clientWidth || 600;
    const h = canvas.height = 120;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = dark ? '#0F1A2A' : '#F6F7FB';
    ctx.fillRect(0, 0, w, h);
    const mid = h / 2;
    ctx.strokeStyle = dark ? '#4D7FC4' : '#2B5CA8';
    ctx.beginPath();
    const bucketW = w / (peaks.length / 2);
    for (let i = 0; i < peaks.length; i += 2) {
      const x = (i / 2) * bucketW;
      const min = Math.max(-1, Math.min(1, peaks[i]));
      const max = Math.max(-1, Math.min(1, peaks[i + 1]));
      ctx.moveTo(x, mid - max * (mid - 4));
      ctx.lineTo(x, mid - min * (mid - 4));
    }
    ctx.stroke();
  }, [peaks, dark]);
  return <canvas ref={ref} className="w-full" style={{ height: 120 }} />;
}

/** DSP spectrogram frames (dB, 64 bins) → grayscale canvas. */
function SpectrogramCanvas({ frames, dark }: { frames: number[][]; dark: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || frames.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const bins = frames[0].length;
    const w = canvas.width = frames.length;
    const h = canvas.height = bins;
    ctx.clearRect(0, 0, w, h);
    let min = Infinity;
    let max = -Infinity;
    for (const row of frames) for (const v of row) { min = Math.min(min, v); max = Math.max(max, v); }
    const range = Math.max(1e-6, max - min);
    for (let x = 0; x < frames.length; x++) {
      for (let y = 0; y < bins; y++) {
        const norm = (frames[x][y] - min) / range; // 0..1
        const intensity = Math.round(255 * norm);
        ctx.fillStyle = dark
          ? `rgb(${intensity},${Math.round(intensity * 0.7)},${Math.round(intensity * 0.4)})`
          : `rgb(${255 - intensity},${255 - intensity},${255 - Math.round(intensity * 0.6)})`;
        ctx.fillRect(x, bins - 1 - y, 1, 1);
      }
    }
  }, [frames, dark]);
  return (
    <canvas
      ref={ref}
      className="w-full rounded"
      style={{ height: 160, imageRendering: 'pixelated' }}
    />
  );
}

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function VoiceRecordingScreen() {
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const { t, dark } = useTranslation();
  const id = assessmentId ?? '';

  // --- consent gate (backend is the source of truth; the UI surfaces it) ---
  const [consentState, setConsentState] = useState<'checking' | 'granted' | 'missing'>('checking');

  // --- recorder FSM + media refs ---
  const [ctx, dispatch] = useReducer(
    (state: RecorderContext, event: RecorderEvent) => transition(state, event),
    undefined,
    initialRecorderContext,
  );
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // --- task selection ---
  const [sampleType, setSampleType] = useState<SpeechSampleType>('SUSTAINED_VOWEL');
  const [taskDescription, setTaskDescription] = useState('');

  // --- captured take (before upload) ---
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const wavBlobRef = useRef<Blob | null>(null);
  const wavDurationMsRef = useRef<number>(0);

  // --- upload pipeline ---
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // --- results ---
  const [dsp, setDsp] = useState<DspResultsResponse | null>(null);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollCountRef = useRef(0);

  const releaseAudio = useCallback(() => {
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  /** Stops every media track — the ONLY place mic state is torn down. */
  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      // Mic must never stay active after leaving the screen.
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (tickRef.current) clearInterval(tickRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setLocalBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    },
    [],
  );

  // --- consent check on mount ---
  useEffect(() => {
    let cancelled = false;
    setConsentState('checking');
    (async () => {
      try {
        const assessment = await api.get<{ patientId: string }>(`/assessments/${id}`);
        const consents = await api.get<{ consentType: string; status: string; expiresAt: string | null }[]>(
          `/patients/${assessment.patientId}/consents`,
        );
        const now = Date.now();
        const active = consents.some(
          (c) =>
            c.consentType === 'AUDIO_RECORDING' &&
            c.status === 'GRANTED' &&
            (!c.expiresAt || new Date(c.expiresAt).getTime() > now),
        );
        if (!cancelled) setConsentState(active ? 'granted' : 'missing');
      } catch {
        if (!cancelled) setConsentState('missing');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const refreshResults = useCallback(async () => {
    if (!id) return;
    setResultsLoading(true);
    try {
      const data = await fetchDspResults(id);
      setDsp(data);
      if (data.recordings.length > 0 && !selectedRecordingId) {
        setSelectedRecordingId(data.recordings[0].id);
      }
    } catch {
      // Non-fatal: the review panel keeps the previous data.
    } finally {
      setResultsLoading(false);
    }
  }, [id, selectedRecordingId]);

  useEffect(() => {
    void refreshResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // --- recording handlers ---
  const startRecording = async () => {
    if (!canStart(ctx.state) || consentState !== 'granted') return;
    dispatch({ type: 'START_REQUESTED' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      streamRef.current = stream;
      dispatch({ type: 'PERMISSION_GRANTED' });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        // Real capture → decode → 16 kHz mono 16-bit PCM WAV.
        try {
          const raw = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          const AudioCtx: typeof AudioContext =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const decodeCtx = new AudioCtx();
          const buffer = await decodeCtx.decodeAudioData(await raw.arrayBuffer());
          void decodeCtx.close();
          const wav = encodeWav(buffer);
          wavBlobRef.current = wav;
          wavDurationMsRef.current = audioBufferDurationMs(buffer);
          setLocalBlobUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(wav);
          });
          dispatch({ type: 'RECORDING_READY' });
        } catch (error) {
          stopTracks();
          dispatch({
            type: 'ERROR',
            message: error instanceof Error ? error.message : 'decoding failed',
          });
        }
      };
      recorder.start(1000); // 1 s chunks for robust stop handling
      dispatch({ type: 'RECORDING_STARTED' });
      setPhase('idle');
      setErrorMessage('');
      setStatusMessage('');
      tickRef.current = setInterval(() => dispatch({ type: 'TICK', deltaMs: 250 }), 250);
    } catch (error) {
      stopTracks();
      const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      dispatch({
        type: denied ? 'PERMISSION_DENIED' : 'ERROR',
        message: denied
          ? 'رفض الإذن. فعّل الميكروفون من إعدادات المتصفح ثم أعد المحاولة.'
          : error instanceof Error
            ? error.message
            : 'تعذر الوصول إلى الميكروفون',
      });
    }
  };

  const pauseRecording = () => {
    if (!canPause(ctx.state)) return;
    recorderRef.current?.pause();
    dispatch({ type: 'PAUSE' });
  };
  const resumeRecording = () => {
    if (!canResume(ctx.state)) return;
    recorderRef.current?.resume();
    dispatch({ type: 'RESUME' });
  };
  const stopRecording = () => {
    if (!canStop(ctx.state)) return;
    dispatch({ type: 'STOP_REQUESTED' });
    recorderRef.current?.stop(); // onstop completes the FSM
    stopTracks();
  };
  const cancelRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    stopTracks();
    wavBlobRef.current = null;
    setLocalBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    dispatch({ type: 'CANCEL' });
    setPhase('idle');
    setStatusMessage('');
  };

  // --- upload pipeline ---
  const uploadAndAnalyze = async () => {
    const blob = wavBlobRef.current;
    if (!blob || !id || consentState !== 'granted') return;
    setErrorMessage('');
    setPhase('uploading');
    setProgress(0);
    setStatusMessage('جارٍ رفع التسجيل...');
    try {
      const slot = await requestUploadUrl(id, {
        mimeType: 'audio/wav',
        fileSizeBytes: blob.size,
        speechSampleType: sampleType,
      });
      await uploadRecordingBinary(slot.recordingId, blob, (fraction) => setProgress(fraction));
      setPhase('verifying');
      setStatusMessage('تم الرفع. جارٍ التحقق من سلامة الملف...');
      const confirmed = await confirmRecording(slot.recordingId, {
        durationMs: wavDurationMsRef.current,
      });
      setPhase('processing');
      setStatusMessage('تم التحقق وجدولة التحليل الصوتي');
      // Poll for DSP completion (honest: only COMPLETED/FAILED end the wait).
      if (pollRef.current) clearInterval(pollRef.current);
      pollCountRef.current = 0;
      pollRef.current = setInterval(() => {
        pollCountRef.current += 1;
        if (pollCountRef.current > 40) {
          if (pollRef.current) clearInterval(pollRef.current);
          pollRef.current = null;
          setPhase('failed');
          setErrorMessage('انتهت مهلة انتظار التحليل. حدّث القائمة يدوياً لاحقاً.');
          return;
        }
        void (async () => {
          try {
            const data = await fetchDspResults(id);
            setDsp(data);
            const job = data.jobs.find((j) => j.id === confirmed.dspJobId);
            if (job && (job.status === 'COMPLETED' || job.status === 'FAILED')) {
              if (pollRef.current) clearInterval(pollRef.current);
              pollRef.current = null;
              setSelectedRecordingId(slot.recordingId);
              setPhase('done');
              setStatusMessage('');
            }
          } catch {
            /* transient poll errors retry on the next tick */
          }
        })();
      }, 3000);
      // Clear the local take: the recording now lives server-side.
      wavBlobRef.current = null;
      setLocalBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      await refreshResults();
    } catch (error) {
      setPhase('failed');
      setErrorMessage(
        error instanceof Error && error.message.includes('consent')
          ? 'لا توجد موافقة AUDIO_RECORDING نشطة. وثّق الموافقة أولاً من ملف المريض — لا يمكن البدء دونها.'
          : error instanceof Error
            ? error.message
            : 'تعذّر رفع التسجيل. حاول مجدداً.',
      );
    }
  };

  const removeRecording = async (recordingId: string) => {
    try {
      await deleteRecording(recordingId);
      if (selectedRecordingId === recordingId) {
        releaseAudio();
        setSelectedRecordingId(null);
      }
      await refreshResults();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'حدث خطأ. حاول مجدداً.');
    }
  };

  const listenTo = async (recordingId: string) => {
    releaseAudio();
    try {
      const url = await fetchRecordingBinary(recordingId);
      setAudioUrl(url);
    } catch {
      setErrorMessage('تعذّر تحميل الصوت للاستماع.');
    }
  };

  const selected = useMemo(() => {
    if (!dsp || !selectedRecordingId) return null;
    const recording: AudioRecordingDto | undefined = dsp.recordings.find((r) => r.id === selectedRecordingId);
    const result: DspResultDto | undefined = dsp.results.find((r) => r.audioRecordingId === selectedRecordingId);
    const job = dsp.jobs.find((j) => j.audioRecordingId === selectedRecordingId);
    return { recording, result, job };
  }, [dsp, selectedRecordingId]);

  const statusBadge = (status: string) => {
    const map: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'quiet' }> = {
      UPLOADING: { label: 'مسودة — غير مرفوع بعد', tone: 'warning' },
      READY: { label: 'بانتظار المعالجة', tone: 'warning' },
      PROCESSING: { label: 'جارٍ التحليل', tone: 'warning' },
      COMPLETED: { label: 'اكتمل التحليل', tone: 'success' },
      FAILED: { label: 'فشل التحليل', tone: 'danger' },
      DELETED: { label: 'إلغاء', tone: 'quiet' },
    };
    const item = map[status] ?? { label: status, tone: 'quiet' as const };
    return item;
  };

  const instruction = SAMPLE_TYPES.find((s) => s.value === sampleType)?.instructionKey ?? '';

  return (
    <div className="w-full min-w-0 flex flex-col gap-4 p-4 md:p-6" dir="auto">
      <div className="flex flex-row items-center justify-between gap-3 flex-wrap">
        <h1 className="text-xl md:text-2xl font-semibold flex items-center gap-2">
          <Icon name="microphone-outline" />
          {t('التسجيل الصوتي والتحليل الصوتي')}
        </h1>
        {id ? (
          <Link to={`/assessments/${id}`} className="text-sm underline">
            {t('العودة إلى مساحة العمل')}
          </Link>
        ) : null}
      </div>

      {/* Consent gate */}
      {consentState === 'checking' && (
        <InlineNotice tone="info" text={t('التحقق من الموافقة...')} />
      )}
      {consentState === 'missing' && (
        <InlineNotice
          tone="warning"
          text={t('لا توجد موافقة AUDIO_RECORDING نشطة. وثّق الموافقة أولاً من ملف المريض — لا يمكن البدء دونها.')}
        />
      )}
      {consentState === 'granted' && (
        <InlineNotice tone="success" text={t('الموافقة الموثقة على التسجيل الصوتي موجودة')} />
      )}

      {/* Task selection */}
      <PageSection
        title={t('مهام الكلام المعيارية')}
        subtitle={t('نوع العينة يحدد التحليل المطبق. لكل مهمة تسجيل منفصل — لا يغطي تسجيل واحد كل المهام.')}
      >
        <div className="flex flex-row flex-wrap gap-2">
          {SAMPLE_TYPES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setSampleType(s.value)}
              className={`px-3 py-2 rounded-lg text-sm border transition ${
                sampleType === s.value
                  ? dark
                    ? 'bg-[#2B5CA8] border-[#4D7FC4] text-white'
                    : 'bg-[#2B5CA8] border-[#2B5CA8] text-white'
                  : dark
                    ? 'border-[#35445A] text-[#C9D4E5] hover:border-[#4D7FC4]'
                    : 'border-[rgba(196,197,215,0.6)] text-[#26313F] hover:border-[#2B5CA8]'
              }`}
            >
              {t(s.labelKey)}
            </button>
          ))}
        </div>
        <Surface>
          <div className="flex flex-col gap-2 text-sm">
            <div className="font-medium">{t('تعليمات المهمة')}</div>
            <div>{t(instruction)}</div>
            {sampleType === 'OTHER' && (
              <input
                className="px-3 py-2 rounded border text-sm"
                placeholder={t('وصف المهمة الذي حدده المختص')}
                value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)}
              />
            )}
          </div>
        </Surface>
      </PageSection>

      {/* Recorder */}
      <PageSection
        title={t('التسجيل الصوتي الحقيقي')}
        subtitle={t('الإذن مطلوب فقط عند الضغط على زر التسجيل.')}
      >
        {ctx.state === 'error' && ctx.errorMessage ? (
          <InlineNotice tone="warning" text={t(ctx.errorMessage)} />
        ) : null}
        {errorMessage ? <InlineNotice tone="warning" text={errorMessage} /> : null}
        <div className="flex flex-row items-center gap-3 flex-wrap">
          <span
            className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full ${
              isMicActive(ctx.state)
                ? 'bg-red-600 text-white'
                : dark
                  ? 'bg-[#233047] text-[#9FB0C8]'
                  : 'bg-[#E7EAF2] text-[#5A6B85]'
            }`}
          >
            <Icon name={isMicActive(ctx.state) ? 'microphone-outline' : 'microphone-off'} />
            {isMicActive(ctx.state)
              ? ctx.state === 'paused'
                ? t('الميكروفون في وضع الإيقاف المؤقت')
                : t('الميكروفون نشط الآن — يسجل')
              : t('الميكروفون غير نشط الآن')}
          </span>
          <span className="font-mono text-lg" aria-label={t('المدة')}>
            {formatMs(ctx.elapsedMs)}
          </span>
        </div>
        <div className="flex flex-row flex-wrap gap-2">
          {ctx.state === 'idle' && !ctx.hasRecording && (
            <ActionButton
              label={t('بدء الطلب من الميكروفون')}
              icon="microphone-outline"
              onPress={() => void startRecording()}
              disabled={consentState !== 'granted'}
            />
          )}
          {ctx.state === 'ready' && !ctx.hasRecording && (
            <ActionButton
              label={t('بدء التسجيل')}
              icon="record-circle-outline"
              onPress={() => void startRecording()}
            />
          )}
          {ctx.state === 'requesting-permission' && (
            <InlineNotice tone="info" text={t('جارٍ طلب إذن الميكروفون...')} />
          )}
          {canPause(ctx.state) && (
            <ActionButton label={t('إيقاف مؤقت')} icon="pause-circle-outline" variant="secondary" onPress={pauseRecording} />
          )}
          {canResume(ctx.state) && (
            <ActionButton label={t('استئناف')} icon="play-circle-outline" variant="secondary" onPress={resumeRecording} />
          )}
          {canStop(ctx.state) && (
            <ActionButton label={t('إيقاف وحفظ')} icon="stop-circle-outline" onPress={stopRecording} />
          )}
          {canCancel(ctx.state) && (
            <ActionButton label={t('إلغاء')} icon="close-circle" variant="quiet" onPress={cancelRecording} />
          )}
        </div>

        {/* Captured take: playback BEFORE submit (never auto-uploaded). */}
        {localBlobUrl ? (
          <Surface>
            <div className="flex flex-col gap-2 text-sm">
              <div className="font-medium">{t('الاستماع')}</div>
              <audio controls src={localBlobUrl} className="w-full" />
              <div className="flex flex-row flex-wrap gap-2">
                <ActionButton
                  label={t('إيقاف وحفظ')}
                  icon="cloud-upload-outline"
                  onPress={() => void uploadAndAnalyze()}
                  disabled={phase !== 'idle'}
                />
                <ActionButton
                  label={t('إعادة التسجيل (سيحذف التسجيل الحالي)')}
                  icon="refresh"
                  variant="secondary"
                  onPress={cancelRecording}
                  disabled={phase !== 'idle'}
                />
              </div>
            </div>
          </Surface>
        ) : null}

        {phase !== 'idle' && (
          <Surface>
            <div className="flex flex-col gap-2 text-sm">
              <div className="font-medium">
                {phase === 'uploading'
                  ? t('جارٍ رفع التسجيل...')
                  : phase === 'verifying'
                    ? t('تم الرفع. جارٍ التحقق من سلامة الملف...')
                    : phase === 'processing'
                      ? t('تم التحقق وجدولة التحليل الصوتي')
                      : ''}
              </div>
              {phase === 'uploading' && (
                <div
                  className="w-full h-2 rounded overflow-hidden"
                  role="progressbar"
                  aria-label={t('شريط التقدم')}
                  aria-valuenow={Math.round(progress * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{ background: dark ? '#233047' : '#E7EAF2' }}
                >
                  <div
                    className="h-full bg-[#2B5CA8] transition-all"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>
              )}
              {phase === 'failed' ? <InlineNotice tone="warning" text={t('تعذّر رفع التسجيل. حاول مجدداً.')} /> : null}
            </div>
          </Surface>
        )}
      </PageSection>

      {/* Results */}
      <PageSection title={t('التسجيلات')} subtitle={t('لا توجد تسجيلات بعد لهذه الجلسة.')}>
        <div className="flex flex-row items-center gap-2 flex-wrap">
          <ActionButton
            label={t('تحديث')}
            icon="refresh"
            variant="secondary"
            onPress={() => void refreshResults()}
            disabled={resultsLoading}
          />
          {resultsLoading ? <span className="text-sm">{t('جارٍ التحديث...')}</span> : null}
        </div>
        {dsp && dsp.recordings.length > 0 ? (
          <div className="flex flex-col gap-2">
            {dsp.recordings.map((r) => {
              const badge = statusBadge(r.status);
              const sampleLabel = SAMPLE_TYPES.find((s) => s.value === r.speechSampleType)?.labelKey;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRecordingId(r.id)}
                  className={`text-start px-3 py-2 rounded-lg border text-sm flex flex-row items-center gap-2 flex-wrap ${
                    selectedRecordingId === r.id
                      ? dark
                        ? 'border-[#4D7FC4] bg-[#17263C]'
                        : 'border-[#2B5CA8] bg-[#EEF2FA]'
                      : dark
                        ? 'border-[#35445A]'
                        : 'border-[rgba(196,197,215,0.6)]'
                  }`}
                >
                  <span className="font-medium">{sampleLabel ? t(sampleLabel) : r.speechSampleType ?? '—'}</span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${
                      badge.tone === 'success'
                        ? 'bg-emerald-600 text-white'
                        : badge.tone === 'danger'
                          ? 'bg-red-600 text-white'
                          : badge.tone === 'warning'
                            ? 'bg-amber-500 text-white'
                            : dark
                              ? 'bg-[#233047] text-[#9FB0C8]'
                              : 'bg-[#E7EAF2] text-[#5A6B85]'
                    }`}
                  >
                    {t(badge.label)}
                  </span>
                  {r.durationMs ? <span className="font-mono">{formatMs(r.durationMs)}</span> : null}
                </button>
              );
            })}
          </div>
        ) : (
          <InlineNotice tone="info" text={t('لا توجد تسجيلات بعد لهذه الجلسة.')} />
        )}

        {selected?.recording ? (
          <Surface>
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex flex-row items-center justify-between gap-2 flex-wrap">
                <div className="font-medium">{t('الاستماع')}</div>
                <div className="flex flex-row gap-2 flex-wrap">
                  <ActionButton
                    label={t('الاستماع')}
                    icon="volume-high"
                    variant="secondary"
                    onPress={() => void listenTo(selected.recording!.id)}
                    disabled={selected.recording!.status === 'UPLOADING'}
                  />
                  <ActionButton
                    label={t('حذف التسجيل')}
                    icon="delete-outline"
                    variant="quiet"
                    onPress={() => void removeRecording(selected.recording!.id)}
                  />
                </div>
              </div>
              {audioUrl ? <audio controls src={audioUrl} className="w-full" /> : null}

              {selected.result ? (
                <>
                  <div className="flex flex-row items-center gap-2 flex-wrap">
                    <span className="font-medium">{t('جودة التسجيل')}:</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        selected.result.qualityStatus === 'QUALITY_OK'
                          ? 'bg-emerald-600 text-white'
                          : selected.result.qualityStatus === 'LOW_QUALITY'
                            ? 'bg-amber-500 text-white'
                            : 'bg-red-600 text-white'
                      }`}
                    >
                      {selected.result.qualityStatus === 'QUALITY_OK'
                        ? t('جودة مقبولة')
                        : selected.result.qualityStatus === 'LOW_QUALITY'
                          ? t('جودة منخفضة')
                          : t('فشل التحقق')}
                    </span>
                    <span className="text-xs opacity-70">
                      {t('نسخة الخوارزمية')}: {selected.result.algorithmVersion ?? '—'}
                    </span>
                  </div>
                  {selected.result.quality?.issues?.length ? (
                    <InlineNotice tone="warning" text={selected.result.quality.issues.join(' • ')} />
                  ) : null}

                  {selected.result.waveformPeaks.length > 1 ? (
                    <div>
                      <div className="font-medium mb-1">{t('الخط الزمني (الموجة الصوتية)')}</div>
                      <WaveformCanvas peaks={selected.result.waveformPeaks} dark={dark} />
                    </div>
                  ) : null}
                  {selected.result.spectrogram && selected.result.spectrogram.frames.length > 0 ? (
                    <div>
                      <div className="font-medium mb-1">{t('المخطط الطيفي')}</div>
                      <SpectrogramCanvas frames={selected.result.spectrogram.frames} dark={dark} />
                    </div>
                  ) : null}

                  {selected.result.measurements.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm border-collapse">
                        <thead>
                          <tr className={dark ? 'text-[#9FB0C8]' : 'text-[#5A6B85]'}>
                            <th className="text-start py-1 px-2 border-b">{t('المقياس')}</th>
                            <th className="text-start py-1 px-2 border-b">{t('القيمة')}</th>
                            <th className="text-start py-1 px-2 border-b">{t('الوحدة')}</th>
                            <th className="text-start py-1 px-2 border-b">{t('النافذة الزمنية')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selected.result.measurements.map((m) => (
                            <tr key={m.metricCode}>
                              <td className="py-1 px-2 border-b font-mono">{m.metricCode}</td>
                              <td className="py-1 px-2 border-b font-mono">{m.value}</td>
                              <td className="py-1 px-2 border-b">{m.unit}</td>
                              <td className="py-1 px-2 border-b font-mono">
                                {m.timeStartMs !== null && m.timeEndMs !== null
                                  ? `${m.timeStartMs}–${m.timeEndMs} ms`
                                  : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <InlineNotice
                      tone="warning"
                      text={t('لا توجد قياسات متاحة بعد — في انتظار التحليل أو فشل التحليل.')}
                    />
                  )}

                  {selected.result.limitations.length > 0 ? (
                    <div>
                      <div className="font-medium mb-1">{t('حدود وقيود التحليل')}</div>
                      <ul className="list-disc ps-5 flex flex-col gap-1">
                        {selected.result.limitations.map((l) => (
                          <li key={l}>{l}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              ) : selected.job ? (
                <InlineNotice
                  tone={selected.job.status === 'FAILED' ? 'warning' : 'info'}
                  text={
                    selected.job.status === 'FAILED'
                      ? t('فشل التحليل')
                      : t('لا توجد قياسات متاحة بعد — في انتظار التحليل أو فشل التحليل.')
                  }
                />
              ) : null}
            </div>
          </Surface>
        ) : null}
      </PageSection>

      {/* Honest clinical-safety footer */}
      <InlineNotice tone="info" text={t('هذه قياسات دعم قرار فقط وليست تشخيصاً.')} />
      <InlineNotice
        tone="info"
        text={t('قيم dBFS غير معايرة (بدون معايرة الميكروفون) — ليست ضغطاً صوتياً مطلقاً.')}
      />
    </div>
  );
}
