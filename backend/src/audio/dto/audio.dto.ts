import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export const SPEECH_SAMPLE_TYPES = [
  'SUSTAINED_VOWEL',
  'AMR',
  'SMR',
  'READING',
  'CONNECTED_SPEECH',
  'OTHER',
] as const;

export type SpeechSampleTypeValue = (typeof SPEECH_SAMPLE_TYPES)[number];

export class RequestUploadUrlDto {
  @IsOptional()
  @IsString()
  taskId?: string;

  /** Clinician-selected speech sample type — persisted with the recording and
   *  used by the DSP engine to apply task-appropriate analysis. */
  @IsOptional()
  @IsIn(SPEECH_SAMPLE_TYPES as unknown as string[])
  speechSampleType?: SpeechSampleTypeValue;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  mimeType!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  fileSizeBytes!: number;
}

export class ConfirmRecordingDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  durationMs?: number;
}
