import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { SexType } from '../../generated/prisma/client.js';

export class CreatePatientDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  patientCode?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName!: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsEnum(SexType)
  sex?: SexType;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  consultReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  referralReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  medicalHistory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  priorConditions?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  medications?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  neurologicalHistory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  knownDiagnosis?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  knownLesionLocation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  knownCause?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  specialistNotes?: string;
}

export class UpdatePatientDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  patientCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsEnum(SexType)
  sex?: SexType;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  consultReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  referralReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  medicalHistory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  priorConditions?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  medications?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  neurologicalHistory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  knownDiagnosis?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  knownLesionLocation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  knownCause?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  specialistNotes?: string;

  @IsOptional()
  @IsEnum(['ACTIVE', 'ARCHIVED'])
  status?: 'ACTIVE' | 'ARCHIVED';
}

export class CreateContactDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  contactName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  relationship?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;
}

export class CreateAssignmentDto {
  @IsString()
  @IsNotEmpty()
  assigneeMembershipId!: string;
}

export class CreateConsentDto {
  @IsEnum(['DATA_PROCESSING', 'AUDIO_RECORDING'])
  consentType!: 'DATA_PROCESSING' | 'AUDIO_RECORDING';

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class WithdrawConsentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
