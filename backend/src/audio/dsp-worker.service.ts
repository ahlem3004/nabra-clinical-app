import { Inject, Injectable, OnModuleDestroy, OnModuleInit, Optional, type LoggerService } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AudioStoragePort } from './audio-storage.adapter.js';
import { ALGORITHM_VERSION, analyzeSpeech, type SpeechSampleType } from './dsp/dsp-engine.js';
import { parseWav } from './wav.js';
import { AUDIO_STORAGE } from './audio-tokens.js';
import { PRAAT_ANALYSIS_CLIENT } from './praat/praat-tokens.js';
import type { PraatAnalysisClient } from './praat/praat-analysis.client.js';
import { PraatAnalysisError } from './praat/praat-analysis.client.js';
import { mapPraatResult, PRAAT_UNAVAILABLE_LIMITATION } from './praat/praat-metrics.js';

/**
 * Real DSP worker (Phase 1). Claims PENDING DspJobs (FOR UPDATE SKIP LOCKED —
 * safe if several instances ever run), parses the stored WAV, runs the engine,
 * and persists genuine results:
 *   - DspResult: qualityStatus + resultMetadata (limitations, spectrogram,
 *     waveform peaks, quality details, sample rate, duration).
 *   - DspMeasurement rows: one per computed metric (code/value/unit/window).
 *   - DspJob: COMPLETED + algorithmVersion — or FAILED with the error recorded
 *     in metadata. Jobs are NEVER marked COMPLETED without real processing.
 * In-process for local development (single instance); the claim/update SQL is
 * queue-shaped so an external worker can adopt the same protocol later.
 */
@Injectable()
export class DspWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger: LoggerService = console;
  private running = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private draining = false;

  /**
   * `praatClient` is injected ONLY when PRAAT_ANALYSIS_ENABLED=true with a
   * complete fail-closed configuration (AudioModule factory returns null —
   * i.e. this stays undefined — otherwise). With no client the pipeline is
   * byte-for-byte the pre-Praat pipeline: no extra queries, no metadata key,
   * no extra rows.
   */
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIO_STORAGE) private readonly storage: AudioStoragePort,
    @Optional() @Inject(PRAAT_ANALYSIS_CLIENT) private readonly praatClient?: PraatAnalysisClient,
  ) {}

  onModuleInit(): void {
    this.running = true;
    // Boot rescan: jobs left PENDING by a restart are re-processed.
    void this.drain();
    this.timer = setInterval(() => void this.drain(), 3000);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  onModuleDestroy(): void {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
  }

  /** Fire-and-forget enqueue attempt (called when a job is created). */
  enqueue(_dspJobId: string): void {
    void this.drain();
  }

  private async claimNext(): Promise<{ id: string } | null> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "DspJob"
      SET "status" = 'PROCESSING', "startedAt" = NOW(), "algorithmVersion" = ${ALGORITHM_VERSION}
      WHERE "id" = (
        SELECT "id" FROM "DspJob"
        WHERE "status" = 'PENDING'
        ORDER BY "requestedAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING "id"
    `;
    return rows[0] ?? null;
  }

  private async drain(): Promise<void> {
    if (!this.running || this.draining) return;
    this.draining = true;
    try {
      for (;;) {
        if (!this.running) return;
        const job = await this.claimNext();
        if (!job) return;
        try {
          await this.process(job.id);
        } catch (error) {
          await this.failJob(job.id, error);
        }
      }
    } finally {
      this.draining = false;
    }
  }

  private async failJob(jobId: string, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error?.(`DSP job ${jobId} failed: ${message}`);
    await this.prisma.$executeRaw`
      UPDATE "DspJob" SET "status" = 'FAILED', "completedAt" = NOW(), "algorithmVersion" = ${ALGORITHM_VERSION}
      WHERE "id" = ${jobId}
    `;
    await this.prisma.$executeRaw`
      INSERT INTO "DspResult" ("id", "dspJobId", "qualityStatus", "resultMetadata", "createdAt")
      VALUES (${randomUUID()}, ${jobId}, 'FAILED',
              ${JSON.stringify({ error: message, algorithmVersion: ALGORITHM_VERSION })}::jsonb, NOW())
    `;
  }

  private async process(jobId: string): Promise<void> {
    const jobRows = await this.prisma.$queryRaw<
      { id: string; audioRecordingId: string; clinicId: string }[]
    >`SELECT "id", "audioRecordingId", "clinicId" FROM "DspJob" WHERE "id" = ${jobId}`;
    const job = jobRows[0];
    if (!job) return;

    const recRows = await this.prisma.$queryRaw<
      { id: string; assessmentId: string; storageKey: string; speechSampleType: string | null; durationMs: number | null }[]
    >`SELECT "id", "assessmentId", "storageKey", "speechSampleType", "durationMs" FROM "AudioRecording"
      WHERE "id" = ${job.audioRecordingId} AND "deletedAt" IS NULL`;
    const recording = recRows[0];
    if (!recording) throw new Error('Recording not found for DSP job');

    const bytes = await this.storage.read(recording.storageKey);
    const wav = parseWav(bytes);
    const analysis = analyzeSpeech(
      wav.samples,
      wav.sampleRate,
      (recording.speechSampleType as SpeechSampleType | null) ?? null,
    );

    // ---------------- Praat/Parselmouth pass (M2) ----------------
    // Rules (approved architecture):
    //   * the existing NABRA DSP engine ALWAYS runs first and its results are
    //     preserved verbatim — Praat never replaces or overwrites them;
    //   * quality FAILED ⇒ Praat is NOT called (no garbage in, none out) and
    //     the skip is recorded honestly;
    //   * sidecar down/timeout/invalid ⇒ the job still COMPLETES with the
    //     NABRA measurements and an explicit UNAVAILABLE record — never a
    //     fabricated Praat value, never a silently missing one;
    //   * when the feature is disabled there is NO praat metadata at all
    //     (results identical to the pre-Praat pipeline).
    const praatMetadata: Record<string, unknown> | null = !this.praatClient
      ? null
      : analysis.quality.status === 'FAILED'
        ? {
            // Honest skip record: the NABRA quality gate rejected the signal,
            // so no Praat call is made (no garbage in, none out).
            status: 'SKIPPED_QUALITY_FAILED',
            note: 'The NABRA DSP quality gate FAILED for this recording; the Praat analysis service was intentionally not called.',
          }
        : await this.runPraatPass(job, recording, bytes);
    const praatMeasurements = praatMetadata && praatMetadata.status === 'OK'
      ? (praatMetadata.measurements as { code: string; value: number; unit: string }[])
      : [];
    if (praatMetadata) {
      delete (praatMetadata as Record<string, unknown>).measurements;
    }

    const resultId = randomUUID();
    const metadata: Record<string, unknown> = {
      algorithmVersion: ALGORITHM_VERSION,
      sampleRate: wav.sampleRate,
      channels: wav.channels,
      durationMs: wav.durationMs,
      declaredDurationMs: recording.durationMs,
      speechSampleType: recording.speechSampleType,
      quality: analysis.quality,
      limitations: analysis.limitations,
      spectrogram: analysis.spectrogram,
      waveformPeaks: analysis.waveformPeaks,
      processedAt: new Date().toISOString(),
    };
    if (praatMetadata) {
      metadata.praat = praatMetadata;
      if (praatMetadata.status === 'UNAVAILABLE') {
        metadata.limitations = [...analysis.limitations, PRAAT_UNAVAILABLE_LIMITATION];
      }
    }

    await this.prisma.$executeRaw`
      INSERT INTO "DspResult" ("id", "dspJobId", "qualityStatus", "resultMetadata", "createdAt")
      VALUES (${resultId}, ${jobId}, ${analysis.quality.status}::"DspQualityStatus",
              ${JSON.stringify(metadata)}::jsonb, NOW())
    `;
    for (const m of analysis.measurements) {
      await this.prisma.$executeRaw`
        INSERT INTO "DspMeasurement"
          ("id", "dspResultId", "metricCode", "value", "unit", "timeStartMs", "timeEndMs", "createdAt")
        VALUES (${randomUUID()}, ${resultId}, ${m.code}, ${m.value}, ${m.unit},
                ${m.timeStartMs ?? null}, ${m.timeEndMs ?? null}, NOW())
      `;
    }
    // Praat metrics persist as ADDITIONAL rows with the praat_ prefix — the
    // nabra-dsp rows above are untouched (provenance stays unambiguous).
    for (const m of praatMeasurements) {
      await this.prisma.$executeRaw`
        INSERT INTO "DspMeasurement"
          ("id", "dspResultId", "metricCode", "value", "unit", "timeStartMs", "timeEndMs", "createdAt")
        VALUES (${randomUUID()}, ${resultId}, ${m.code}, ${m.value}, ${m.unit},
                NULL, NULL, NOW())
      `;
    }
    await this.prisma.$executeRaw`
      UPDATE "DspJob" SET "status" = 'COMPLETED', "completedAt" = NOW(), "algorithmVersion" = ${ALGORITHM_VERSION}
      WHERE "id" = ${jobId}
    `;
    await this.prisma.$executeRaw`
      UPDATE "AudioRecording" SET "status" = ${analysis.quality.status === 'FAILED' ? 'FAILED' : 'COMPLETED'}::"AudioStatus",
        "updatedAt" = NOW()
      WHERE "id" = ${job.audioRecordingId}
    `;
  }

  /**
   * One Praat-sidecar pass for a processed job. Returns the metadata block to
   * store under resultMetadata.praat, or null when the feature is disabled
   * (no client — zero change to the persisted result). The block carries the
   * mapped measurement rows under a transient `measurements` key that the
   * caller strips before JSON persistence.
   *
   * The patient-sex lookup (formant ceiling preset 5000 Hz male / 5500 Hz
   * female-or-unspecified) happens HERE so the sidecar never receives a
   * patient attribute — only numeric analysis parameters.
   */
  private async runPraatPass(
    job: { id: string; audioRecordingId: string; clinicId: string },
    recording: { id: string; assessmentId: string; storageKey: string; speechSampleType: string | null; durationMs: number | null },
    wavBytes: Buffer,
  ): Promise<Record<string, unknown> | null> {
    const client = this.praatClient;
    if (!client) return null;

    if (!wavBytes) {
      return { status: 'UNAVAILABLE', reason: 'no_audio_bytes', note: 'Audio bytes were not available for the Praat pass.' };
    }

    const sexRows = await this.prisma.$queryRaw<{ sex: string }[]>`
      SELECT p."sex"::text AS "sex"
      FROM "Assessment" a
      JOIN "Patient" p ON p."id" = a."patientId" AND p."clinicId" = a."clinicId"
      WHERE a."id" = ${recording.assessmentId} AND a."clinicId" = ${job.clinicId}
      LIMIT 1
    `;
    const formantCeilingHz = sexRows[0]?.sex === 'MALE' ? 5000 : 5500;

    try {
      const praatResult = await client.analyzeWav(wavBytes, {
        pitchFloorHz: 75,
        pitchCeilingHz: 500,
        pointProcessCeilingHz: 600,
        intensityMinimumPitchHz: 100,
        formantCeilingHz,
        contourSampleHz: 100,
        contourMaxPoints: 600,
      });
      const mapped = mapPraatResult(praatResult);
      return {
        formantCeilingHz,
        ...mapped.praatMetadata,
        measurements: mapped.measurements,
      };
    } catch (error) {
      const reason = error instanceof PraatAnalysisError ? error.code : 'unexpected_error';
      this.logger.error?.(`Praat analysis unavailable for job ${job.id}: ${reason} (no audio content logged)`);
      return {
        status: 'UNAVAILABLE',
        reason,
        note: 'The Praat analysis service could not be reached or returned an invalid response; Praat-based metrics are absent from this result. NABRA DSP measurements are unaffected.',
      };
    }
  }
}
