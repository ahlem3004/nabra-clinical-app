import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class RequestUploadUrlDto {
  @IsOptional()
  @IsString()
  taskId?: string;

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
