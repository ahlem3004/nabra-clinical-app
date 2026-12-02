import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
  StreamableFile,
  UnprocessableEntityException,
  Inject,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { ConfirmRecordingDto, RequestUploadUrlDto } from './dto/audio.dto.js';
import { AUDIO_STORAGE } from './audio-tokens.js';
import { AUDIO_MAX_UPLOAD_BYTES } from './audio-limits.js';
import type { AudioStoragePort } from './audio-storage.adapter.js';
import { buildStorageKey } from './audio-storage.adapter.js';
import { AUDIO_MAX_DURATION_MS, AUDIO_MIN_DURATION_MS } from './audio-limits.js';
import { DspWorkerService } from './dsp-worker.service.js';
import { parseWav, WavParseError } from './wav.js';

export interface AudioRecordingRow {
  id: string;
  clinicId: string;
  assessmentId: string;
  taskId: string | null;
  speechSampleType: string | null;
  consentId: string;
  storageKey: string;
  mimeType: string;
  fileSizeBytes: string;
  durationMs: number | null;
  status: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class AudioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(AUDIO_STORAGE) private readonly storage: AudioStoragePort,
    // Optional: unit tests construct the service without the worker.
    @Optional() private readonly dspWorker?: DspWorkerService,
  ) {}

  async requestUploadUrl(
    session: SessionPayload,
    assessmentId: string,
    dto: RequestUploadUrlDto,
  ) {
    // Consent gate: an active AUDIO_RECORDING consent is mandatory.
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentWriteWhere(session, assessmentId),
      select: { id: true, clinicId: true, patientId: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    const consent = await this.prisma.consent.findFirst({
      where: {
        clinicId: session.clinicId,
        patientId: assessment.patientId,
        consentType: 'AUDIO_RECORDING',
        status: 'GRANTED',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { id: true },
    });
    if (!consent) {
      throw new ForbiddenException('AUDIO_RECORDING consent required');
    }

    // Upload contract validation (fail fast, before creating any rows).
    if (!dto.mimeType.startsWith('audio/')) {
      throw new BadRequestException(`Unsupported media type "${dto.mimeType}"; expected an audio/* recording`);
    }
    if (dto.fileSizeBytes > AUDIO_MAX_UPLOAD_BYTES) {
      throw new PayloadTooLargeException(
        `Recording exceeds the ${Math.round(AUDIO_MAX_UPLOAD_BYTES / (1024 * 1024))} MiB upload limit`,
      );
    }
    // Path-traversal-proof key: UUID-validated segments, .wav extension (the
    // client uploads 16 kHz mono WAV after browser-side encoding).
    const storageKey = buildStorageKey(assessment.clinicId, assessment.id);

    // id uses @default(uuid()) and updatedAt uses @updatedAt — both are
    // Prisma-client-only defaults with NO database default, so raw INSERTs
    // must supply them explicitly (otherwise NOT NULL violations).
    const recordingId = randomUUID();
    const row = await this.prisma.$queryRaw<AudioRecordingRow[]>(
      Prisma.sql`
        INSERT INTO "AudioRecording"
          ("id", "clinicId", "assessmentId", "taskId", "speechSampleType", "consentId",
           "storageKey", "mimeType", "fileSizeBytes", "status", "updatedAt")
        VALUES (${recordingId}, ${assessment.clinicId}, ${assessment.id}, ${dto.taskId ?? null},
                ${dto.speechSampleType ?? null}, ${consent.id}, ${storageKey}, ${dto.mimeType},
                ${BigInt(dto.fileSizeBytes)}, 'UPLOADING', NOW())
        RETURNING *
      `,
    );
    const recording = row[0];

    await this.audit.recordFor(
      session,
      'AUDIO_RECORDING_REQUEST',
      'AudioRecording',
      recording.id,
      { assessmentId: assessment.id },
    );

    return {
      recordingId: recording.id,
      // Real, authorized upload endpoint (SessionGuard + clinic isolation).
      // Relative path: the web client resolves it against its API base, which
      // stays correct behind dev proxies and preview hosts.
      uploadUrl: `/api/recordings/${recording.id}/binary`,
      storageProvider: 'local-dev-filesystem',
      limits: {
        maxUploadBytes: AUDIO_MAX_UPLOAD_BYTES,
        acceptedMimeTypes: ['audio/wav', 'audio/x-wav'],
        // Client-side contract: 16-bit PCM WAV (see src/web/audio/wavEncoder.ts).
        requiredEncoding: 'RIFF/WAVE 16-bit PCM',
      },
    };
  }

  async confirm(session: SessionPayload, recordingId: string, dto: ConfirmRecordingDto) {
    // Enforce assessment write access (clinic isolation + assignment), not
    // just clinicId, so a clinical role cannot touch another clinician's
    // recording.
    await this.assertRecordingAccess(session, recordingId, true);
    const rows = await this.prisma.$queryRaw<AudioRecordingRow[]>(
      Prisma.sql`
        UPDATE "AudioRecording"
        SET "status" = 'READY', "durationMs" = ${dto.durationMs ?? null}
        WHERE "id" = ${recordingId} AND "clinicId" = ${session.clinicId}
          AND "deletedAt" IS NULL
        RETURNING *
      `,
    );
    const recording = rows[0];
    if (!recording) throw new NotFoundException('Recording not found');

    // Integrity gate: a recording may NEVER reach READY (or enqueue DSP)
    // unless its bytes exist and parse as a valid WAV. This is what makes
    // "uploaded" a truthful claim.
    let serverDurationMs: number | null = null;
    try {
      const bytes = await this.storage.read(recording.storageKey);
      const wav = parseWav(bytes);
      if (wav.durationMs < AUDIO_MIN_DURATION_MS || wav.durationMs > AUDIO_MAX_DURATION_MS) {
        throw new UnprocessableEntityException(
          `Recording duration ${wav.durationMs} ms is outside the accepted range`,
        );
      }
      serverDurationMs = wav.durationMs;
    } catch (error) {
      // Roll the status back: the recording stays UPLOADING, honestly.
      await this.prisma.$executeRaw(
        Prisma.sql`UPDATE "AudioRecording" SET "status" = 'UPLOADING'
                   WHERE "id" = ${recordingId}`,
      );
      if (error instanceof UnprocessableEntityException) throw error;
      if (error instanceof WavParseError) {
        throw new UnprocessableEntityException(`Recording failed integrity check: ${error.message}`);
      }
      throw new UnprocessableEntityException(
        'Recording file not found in storage — upload was not completed. Retry the upload.',
      );
    }
    // Prefer the server-measured duration over any client-asserted value.
    if (serverDurationMs !== null && serverDurationMs !== dto.durationMs) {
      await this.prisma.$executeRaw(
        Prisma.sql`UPDATE "AudioRecording" SET "durationMs" = ${serverDurationMs}
                   WHERE "id" = ${recordingId}`,
      );
      recording.durationMs = serverDurationMs;
    }

    const jobId = randomUUID();
    const job = await this.prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        INSERT INTO "DspJob"
          ("id", "clinicId", "audioRecordingId", "status", "algorithmVersion")
        VALUES (${jobId}, ${session.clinicId}, ${recording.id}, 'PENDING', NULL)
        RETURNING "id"
      `,
    );

    await this.audit.recordFor(
      session,
      'AUDIO_RECORDING_CONFIRM',
      'AudioRecording',
      recording.id,
      { dspJobId: job[0].id, durationMs: recording.durationMs },
    );

    // Kick the in-process worker immediately (it also polls as a fallback).
    this.dspWorker?.enqueue(job[0].id);

    return { recordingId: recording.id, dspJobId: job[0].id, durationMs: recording.durationMs };
  }

  /**
   * Stores the uploaded audio bytes for a recording created via
   * requestUploadUrl. Enforces: write access, UPLOADING state, size cap,
   * RIFF/WAVE magic + parse integrity, plausible duration. The recording is
   * never claimed "uploaded" unless the bytes are actually persisted.
   */
  async storeBinary(
    session: SessionPayload,
    recordingId: string,
    bytes: Buffer,
  ): Promise<{ ok: true; sizeBytes: number; durationMs: number }> {
    await this.assertRecordingAccess(session, recordingId, true);
    const rows = await this.prisma.$queryRaw<AudioRecordingRow[]>(
      Prisma.sql`
        SELECT * FROM "AudioRecording"
        WHERE "id" = ${recordingId} AND "clinicId" = ${session.clinicId}
          AND "deletedAt" IS NULL
      `,
    );
    const recording = rows[0];
    if (!recording) throw new NotFoundException('Recording not found');
    if (recording.status !== 'UPLOADING') {
      throw new ConflictException(
        `Recording is ${recording.status}; binary upload is only allowed while UPLOADING`,
      );
    }
    if (bytes.length === 0) {
      throw new UnprocessableEntityException('Empty upload — no audio bytes received');
    }
    if (bytes.length > AUDIO_MAX_UPLOAD_BYTES) {
      throw new PayloadTooLargeException(
        `Recording exceeds the ${Math.round(AUDIO_MAX_UPLOAD_BYTES / (1024 * 1024))} MiB upload limit`,
      );
    }
    // Magic-number check first (cheap), full parse second (precise error).
    const isRiff =
      bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
      bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45; // WAVE
    if (!isRiff) {
      throw new UnprocessableEntityException('Invalid audio file: expected RIFF/WAVE 16-bit PCM');
    }
    let wav;
    try {
      wav = parseWav(bytes);
    } catch (error) {
      if (error instanceof WavParseError) {
        throw new UnprocessableEntityException(`Invalid audio file: ${error.message}`);
      }
      throw error;
    }
    if (wav.durationMs < AUDIO_MIN_DURATION_MS || wav.durationMs > AUDIO_MAX_DURATION_MS) {
      throw new UnprocessableEntityException(
        `Recording duration ${wav.durationMs} ms is outside the accepted range (${AUDIO_MIN_DURATION_MS}–${AUDIO_MAX_DURATION_MS} ms)`,
      );
    }

    await this.storage.save(recording.storageKey, bytes);
    await this.prisma.$executeRaw(
      Prisma.sql`
        UPDATE "AudioRecording"
        SET "fileSizeBytes" = ${BigInt(bytes.length)}, "updatedAt" = NOW()
        WHERE "id" = ${recordingId} AND "clinicId" = ${session.clinicId}
      `,
    );
    await this.audit.recordFor(session, 'AUDIO_RECORDING_UPLOAD', 'AudioRecording', recordingId, {
      sizeBytes: bytes.length,
      durationMs: wav.durationMs,
    });
    return { ok: true, sizeBytes: bytes.length, durationMs: wav.durationMs };
  }

  /**
   * Authorized binary download for clinician review (playback, waveform).
   * Read access (not write) is required; every download is audited. The
   * stream is served inline with a strict audio content type — there is no
   * unauthenticated or cross-clinic path to these bytes.
   */
  async getBinary(
    session: SessionPayload,
    recordingId: string,
    res: { setHeader: (name: string, value: string) => void },
  ): Promise<StreamableFile> {
    await this.assertRecordingAccess(session, recordingId, false);
    const rows = await this.prisma.$queryRaw<AudioRecordingRow[]>(
      Prisma.sql`
        SELECT * FROM "AudioRecording"
        WHERE "id" = ${recordingId} AND "clinicId" = ${session.clinicId}
          AND "deletedAt" IS NULL
      `,
    );
    const recording = rows[0];
    if (!recording) throw new NotFoundException('Recording not found');
    if (recording.status === 'UPLOADING') {
      throw new ConflictException('Recording has not been uploaded/confirmed yet');
    }
    if (!(await this.storage.exists(recording.storageKey))) {
      throw new NotFoundException('Recording file missing from storage');
    }
    await this.audit.recordFor(session, 'AUDIO_RECORDING_DOWNLOAD', 'AudioRecording', recordingId);
    res.setHeader('Content-Type', recording.mimeType || 'audio/wav');
    res.setHeader('Content-Disposition', `inline; filename="recording-${recording.id}.wav"`);
    const size = await this.storage.size(recording.storageKey);
    res.setHeader('Content-Length', String(size));
    return new StreamableFile(this.storage.stream(recording.storageKey));
  }

  async deleteRecording(session: SessionPayload, recordingId: string) {
    await this.assertRecordingAccess(session, recordingId, true);
    await this.prisma.$executeRaw(
      Prisma.sql`
        UPDATE "AudioRecording"
        SET "status" = 'DELETED', "deletedAt" = NOW()
        WHERE "id" = ${recordingId} AND "clinicId" = ${session.clinicId}
          AND "deletedAt" IS NULL
      `,
    );
    await this.prisma.$executeRaw(
      Prisma.sql`
        UPDATE "DspJob" SET "status" = 'CANCELLED'
        WHERE "audioRecordingId" = ${recordingId}
          AND "clinicId" = ${session.clinicId}
          AND "status" = 'PENDING'
      `,
    );
    await this.audit.recordFor(
      session,
      'AUDIO_RECORDING_DELETE',
      'AudioRecording',
      recordingId,
    );
    return { ok: true };
  }

  async dspResults(session: SessionPayload, assessmentId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: assessmentAccessWhere(session, assessmentId),
      select: { id: true, clinicId: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');

    const recordings = await this.prisma.$queryRaw<AudioRecordingRow[]>(
      Prisma.sql`
        SELECT * FROM "AudioRecording"
        WHERE "clinicId" = ${assessment.clinicId}
          AND "assessmentId" = ${assessment.id}
          AND "deletedAt" IS NULL
        ORDER BY "createdAt" DESC
      `,
    );

    const recordingIds = recordings.map((r) => r.id);
    const allJobs = await this.prisma.$queryRaw<
      {
        id: string;
        audioRecordingId: string;
        status: string;
        algorithmVersion: string | null;
        requestedAt: Date;
        completedAt: Date | null;
      }[]
    >(
      Prisma.sql`
        SELECT "id", "audioRecordingId", "status", "algorithmVersion",
               "requestedAt", "completedAt"
        FROM "DspJob"
        WHERE "clinicId" = ${assessment.clinicId}
        ORDER BY "requestedAt" DESC
      `,
    );
    const jobs = recordingIds.length
      ? allJobs.filter((j) => recordingIds.includes(j.audioRecordingId))
      : [];

    // Real DSP results: one block per completed analysis, each carrying its
    // own algorithm version, quality verdict, limitations, and measurements
    // with units. No values are fabricated here — a FAILED/LOW_QUALITY result
    // surfaces its issues verbatim.
    const results: {
      dspResultId: string;
      audioRecordingId: string;
      qualityStatus: string;
      algorithmVersion: string | null;
      limitations: string[];
      quality: unknown;
      spectrogram: unknown;
      waveformPeaks: number[];
      praat: unknown;
      measurements: { metricCode: string; value: number; unit: string; timeStartMs: number | null; timeEndMs: number | null }[];
    }[] = [];
    if (recordingIds.length > 0) {
      const resultRows = await this.prisma.$queryRaw<
        {
          id: string;
          dspJobId: string;
          qualityStatus: string;
          resultMetadata: {
            algorithmVersion?: string;
            limitations?: string[];
            quality?: unknown;
            spectrogram?: unknown;
            waveformPeaks?: number[];
            praat?: unknown;
          } | null;
        }[]>(
          Prisma.sql`
            SELECT "id", "dspJobId", "qualityStatus", "resultMetadata"
            FROM "DspResult"
            WHERE "dspJobId" IN (
              SELECT "id" FROM "DspJob"
              WHERE "clinicId" = ${assessment.clinicId}
                AND "audioRecordingId" IN (${Prisma.join(recordingIds)})
            )
            ORDER BY "createdAt" ASC
          `,
        );
      const jobIdToRecording = new Map(jobs.map((j) => [j.id, j.audioRecordingId]));
      for (const r of resultRows) {
        const audioRecordingId = jobIdToRecording.get(r.dspJobId);
        if (!audioRecordingId) continue;
        const meta = r.resultMetadata ?? {};
        const measurements = await this.prisma.$queryRaw<
          { metricCode: string; value: number; unit: string; timeStartMs: number | null; timeEndMs: number | null }[]>(
            Prisma.sql`
              SELECT "metricCode", "value", "unit", "timeStartMs", "timeEndMs"
              FROM "DspMeasurement"
              WHERE "dspResultId" = ${r.id}
              ORDER BY "metricCode" ASC
            `,
          );
        results.push({
          dspResultId: r.id,
          audioRecordingId,
          qualityStatus: r.qualityStatus,
          algorithmVersion: meta.algorithmVersion ?? null,
          limitations: meta.limitations ?? [],
          quality: meta.quality ?? null,
          spectrogram: meta.spectrogram ?? null,
          waveformPeaks: meta.waveformPeaks ?? [],
          // M2: Praat/Parselmouth provenance block (versions, params,
          // contours, unavailable-metric notes). Absent when the sidecar
          // integration is disabled (default) or the job predates it.
          praat: meta.praat ?? null,
          measurements,
        });
      }
    }

    const caveat =
      'Measurements are acoustic (dBFS, uncalibrated) and decision-support only — they are not a diagnosis. A standard microphone cannot measure airflow or nasalance without a validated measurement system.';

    const serializableRecordings = recordings.map((recording) => ({
      ...recording,
      fileSizeBytes: String(recording.fileSizeBytes),
    }));

    return { recordings: serializableRecordings, jobs, results, caveat };
  }

  private async assertRecordingAccess(
    session: SessionPayload,
    recordingId: string,
    write: boolean,
  ) {
    const rows = await this.prisma.$queryRaw<{ assessmentId: string }[]>(
      Prisma.sql`
        SELECT "assessmentId" FROM "AudioRecording"
        WHERE "id" = ${recordingId} AND "clinicId" = ${session.clinicId}
          AND "deletedAt" IS NULL
      `,
    );
    const recording = rows[0];
    if (!recording) throw new NotFoundException('Recording not found');
    const where = write
      ? assessmentWriteWhere(session, recording.assessmentId)
      : assessmentAccessWhere(session, recording.assessmentId);
    const assessment = await this.prisma.assessment.findFirst({
      where,
      select: { id: true },
    });
    if (!assessment) throw new NotFoundException('Recording not found');
  }
}
