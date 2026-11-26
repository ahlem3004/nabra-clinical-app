import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit.service.js';
import { assessmentAccessWhere, assessmentWriteWhere } from '../common/access.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { ConfirmRecordingDto, RequestUploadUrlDto } from './dto/audio.dto.js';

export interface AudioRecordingRow {
  id: string;
  clinicId: string;
  assessmentId: string;
  taskId: string | null;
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

    const storageKey = `nabra/${assessment.clinicId}/${assessment.id}/${randomUUID()}.webm`;

    const row = await this.prisma.$queryRaw<AudioRecordingRow[]>(
      Prisma.sql`
        INSERT INTO "AudioRecording"
          ("clinicId", "assessmentId", "taskId", "consentId", "storageKey",
           "mimeType", "fileSizeBytes", "status")
        VALUES (${assessment.clinicId}, ${assessment.id}, ${dto.taskId ?? null},
                ${consent.id}, ${storageKey}, ${dto.mimeType}, ${BigInt(dto.fileSizeBytes)},
                'UPLOADING')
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
      uploadUrl: null,
      storageProvider: 'none',
      caveat:
        'Object storage is not provisioned. No audio binary is stored by this build; uploadUrl is null.',
    };
  }

  async confirm(session: SessionPayload, recordingId: string, dto: ConfirmRecordingDto) {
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

    const job = await this.prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        INSERT INTO "DspJob"
          ("clinicId", "audioRecordingId", "status", "algorithmVersion")
        VALUES (${session.clinicId}, ${recording.id}, 'PENDING', NULL)
        RETURNING "id"
      `,
    );

    await this.audit.recordFor(
      session,
      'AUDIO_RECORDING_CONFIRM',
      'AudioRecording',
      recording.id,
      { dspJobId: job[0].id },
    );

    return { recordingId: recording.id, dspJobId: job[0].id };
  }

  async deleteRecording(session: SessionPayload, recordingId: string) {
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

    const caveat =
      'No DSP worker is provisioned in this build, so jobs remain PENDING and no measurements are produced. A standard microphone cannot measure airflow or nasalance without a validated measurement system.';

    return { recordings, jobs, caveat };
  }
}
