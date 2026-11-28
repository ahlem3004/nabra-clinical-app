import { Inject, Injectable, OnModuleDestroy, OnModuleInit, type LoggerService } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AudioStoragePort } from './audio-storage.adapter.js';
import { ALGORITHM_VERSION, analyzeSpeech, type SpeechSampleType } from './dsp/dsp-engine.js';
import { parseWav } from './wav.js';
import { AUDIO_STORAGE } from './audio-tokens.js';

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

  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIO_STORAGE) private readonly storage: AudioStoragePort,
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
      { id: string; storageKey: string; speechSampleType: string | null; durationMs: number | null }[]
    >`SELECT "storageKey", "speechSampleType", "durationMs" FROM "AudioRecording"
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

    const resultId = randomUUID();
    const metadata = {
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
}
