import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { SignStatus } from '../../generated/prisma/client.js';

export class CreateSignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(48)
  domainCode!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  signCode!: string;

  @IsEnum(SignStatus)
  status!: SignStatus;

  @IsOptional()
  @IsString()
  taskId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class UpdateSignDto {
  @IsOptional()
  @IsEnum(SignStatus)
  status?: SignStatus;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class CreateObservationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(48)
  domainCode!: string;

  @IsOptional()
  @IsString()
  taskId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  observation!: string;
}

export class UpdateObservationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  observation!: string;
}
