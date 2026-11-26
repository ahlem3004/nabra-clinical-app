import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTherapySessionDto {
  @IsDateString()
  sessionDate!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  durationMinutes?: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  goals!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  exercise?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  repetitions?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  notes?: string;

  @IsOptional()
  @IsDateString()
  followUpDate?: string;

  @IsOptional()
  @Type(() => Boolean)
  recordingConsent?: boolean;
}
