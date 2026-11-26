import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';

export class UpdatePreferencesDto {
  @IsOptional()
  @IsIn(['ar', 'fr', 'en'])
  locale?: string;

  @IsOptional()
  @IsIn(['light', 'dark'])
  appearance?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  highContrast?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  microphoneConsentRequired?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  exportBackup?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  notifications?: boolean;
}
