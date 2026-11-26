import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class FinalizeReportDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  conclusion!: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  recommendations?: string;

  @Type(() => Boolean)
  @IsBoolean()
  confirmed!: boolean;
}
