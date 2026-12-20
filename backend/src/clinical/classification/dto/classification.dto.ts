import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { SignStatus } from '../../../generated/prisma/client.js';

/** One clinical sign in a batch findings save. */
export class ClassificationSignEntryDto {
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
  @MaxLength(4000)
  notes?: string;
}

/**
 * Batch save of the signs selected during the classification stepper.
 * Only signs from the dysarthria sign catalogue are accepted; rows recorded
 * outside the catalogue (e.g. via the general findings panel) are never
 * touched by this endpoint.
 */
export class SaveFindingsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ClassificationSignEntryDto)
  signs!: ClassificationSignEntryDto[];
}

/**
 * The orthophoniste's final decision about the engine's decision-support
 * suggestion. The engine never writes this record; only this endpoint sets
 * decisionStatus = CONFIRMED (with the confirming membership recorded).
 *
 * kind:
 *  - ENGINE_CONFIRMED: clinician accepts the engine suggestion as recorded.
 *  - ALTERNATE: clinician records a different type (1 subtype) or mixed
 *    combination (2+ subtypes) with justification.
 *  - UNDETERMINED: clinician judges the evidence insufficient or conflicting.
 *  - REJECTED: no classification is recorded; justification required.
 */
export class RecordDecisionDto {
  @IsEnum(['ENGINE_CONFIRMED', 'ALTERNATE', 'UNDETERMINED', 'REJECTED'])
  kind!: 'ENGINE_CONFIRMED' | 'ALTERNATE' | 'UNDETERMINED' | 'REJECTED';

  // Required (and validated) ONLY for ALTERNATE. ValidateIf skips the whole
  // chain — including requiredness — for every other decision kind, so
  // confirming the engine suggestion never needs a subtypes array.
  @ValidateIf((o: RecordDecisionDto) => o.kind === 'ALTERNATE')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  subtypes?: string[];

  // Optional at the DTO level (validated when present); the service REQUIRES
  // a non-empty justification for every kind except ENGINE_CONFIRMED, so the
  // business rule cannot be bypassed by omitting the field.
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  justification?: string;
}

/**
 * Reopens a CONFIRMED classification for clinical correction while preserving
 * the previous confirmed decision as an immutable historical revision.
 */
export class ReopenClassificationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reason!: string;
}
