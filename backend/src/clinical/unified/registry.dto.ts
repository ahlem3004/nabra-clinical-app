/**
 * NABRA — Unified clinical workflow DTOs (Phase 2.2-B).
 *
 * Validation only — no clinical interpretation. CLINICIAN_IMPORT origin is
 * deliberately NOT accepted (the historical import assistant — D-2 — is an
 * unresolved owner decision); FICHE_STAGE origin is reserved for the fiche
 * integration (Phase 2.2-C) and writes through the service, not this DTO.
 */
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ArrayMaxSize,
  ArrayMinSize,
  Matches,
  MaxLength as MaxLen,
} from 'class-validator';

const SIGN_CODE_PATTERN = /^(RESP|PHO|REZ|ART|PRO|NEU)\d{3}$/;

const STATUS_VALUES = ['PRESENT', 'ABSENT_AFTER_ASSESSMENT', 'NOT_EVALUATED', 'UNKNOWN'] as const;

const ORIGIN_VALUES = ['DIRECT_ENTRY', 'ASSESSMENT_TASK', 'ASSESSMENT_OBSERVATION'] as const;

export class ObserveSignDto {
  @IsString()
  @Matches(SIGN_CODE_PATTERN)
  signCode!: string;

  @IsIn(STATUS_VALUES as unknown as string[])
  status!: (typeof STATUS_VALUES)[number];

  /** Verbatim provenance references for THIS observation (frozen at write). */
  @IsOptional()
  @ArrayMaxSize(20)
  @ArrayMinSize(1)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  sourcesObservation?: string[];

  @IsIn(ORIGIN_VALUES as unknown as string[])
  originType!: (typeof ORIGIN_VALUES)[number];

  @IsOptional()
  @IsUUID()
  assessmentId?: string;

  @IsOptional()
  @IsUUID()
  taskId?: string;

  @IsOptional()
  @IsString()
  @MaxLen(1000)
  note?: string;
}

export class CorrectSignDto extends ObserveSignDto {
  @IsUUID()
  supersedesEventId!: string;
}

export class ConfirmSignDto {
  @IsUUID()
  confirmsEventId!: string;
}
