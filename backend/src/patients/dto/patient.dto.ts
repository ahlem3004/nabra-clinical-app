import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { SexType } from '../../generated/prisma/client.js';
import {
  CONSULTATION_REASON_CODES,
  filterKnownCodes,
  IMAGING_MODALITY_CODES,
  MEDICAL_CONDITION_CODES,
} from '../patient-intake-options.js';

const INTAKE_FIELD_MAX_LENGTHS = { medicalEvaluation: 2000, medicalExams: 2000, imagingReport: 2000 };

/**
 * Structured intake selections (sections 2-4 of the original intake document).
 * Serialized as `string[]` on the wire, persisted as JSON arrays of known
 * codes; unknown codes are silently dropped server-side (filterKnownCodes)
 * so no invented clinical category can ever be stored. Free-text fields
 * ("Autre(s)", exam details, imaging report) keep the existing column
 * conventions — the existing free-text columns are never overwritten here.
 */
export class PatientIntakeFieldsDto {
  /** Section 2 — selected motif codes ('AUTRE' + consultReason for free text). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  consultReasonOptions?: unknown[];

  /** Section 3 — selected antecedent codes ('AUTRES' + medicalHistory for free text). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  medicalConditions?: unknown[];

  /** Section 4 — symptom onset date (nullable when unknown; never guessed). */
  @IsOptional()
  @IsDateString()
  symptomOnsetDate?: string | null;

  /** Section 4 — Évaluation médicale (free text, max 2000). */
  @IsOptional()
  @IsString()
  @MaxLength(INTAKE_FIELD_MAX_LENGTHS.medicalEvaluation)
  medicalEvaluation?: string;

  /** Section 4 — Examens médicaux (free text, max 2000). */
  @IsOptional()
  @IsString()
  @MaxLength(INTAKE_FIELD_MAX_LENGTHS.medicalExams)
  medicalExams?: string;

  /** Section 4 — imaging MODALITY selected (SCANNER | IRM), never the result. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  imagingModalities?: unknown[];

  /** Section 4 — imaging RESULT/report as documented by the clinician. */
  @IsOptional()
  @IsString()
  @MaxLength(INTAKE_FIELD_MAX_LENGTHS.imagingReport)
  imagingReport?: string;
}

// NOTE: the intake fields are INHERITED (extends), never redeclared here —
// the global ValidationPipe (whitelist + forbidNonWhitelisted) builds its
// property metadata from class-validator decorators, which do not survive a
// bare redeclaration.
export class CreatePatientDto extends PatientIntakeFieldsDto {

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

// Same inheritance rule as CreatePatientDto (see note above).
export class UpdatePatientDto extends PatientIntakeFieldsDto {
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
