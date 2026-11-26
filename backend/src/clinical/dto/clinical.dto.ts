import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateComparisonDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  selectedProfile?: string;

  @IsOptional()
  @Type(() => Object)
  @ValidateNested()
  evidence?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  clinicianNotes?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  confirmed?: boolean;
}

export class UpdateSeverityDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  scaleCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  clinicianNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  intelligibilityNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  functionalImpact?: string;
}
