import { ArrayMaxSize, ArrayUnique, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class SigneDecisionDto {
  @IsIn(['VALIDATED', 'REJECTED'])
  decision!: 'VALIDATED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  commentaire?: string;
}

export class UpsertPatientSigneDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  signId!: string;

  @IsIn(['PRESENT', 'ABSENT', 'A_CONFIRMER', 'NON_EVALUATED'])
  statutClinique!: 'PRESENT' | 'ABSENT' | 'A_CONFIRMER' | 'NON_EVALUATED';

  @IsOptional()
  @IsString()
  @MaxLength(400)
  localisation?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  lateralite?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  temporalite?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  contexte?: string;

  /** Observation sources preserved verbatim (stage references, exam, DSP…). */
  @IsOptional()
  @ArrayMaxSize(32)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  sourcesObservation?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  commentaire?: string;
}

export class AnalyzeDto {
  @IsOptional()
  @IsUUID()
  ficheEvaluationId?: string;
}

export class DecideResultDto {
  @IsIn(['VALIDATE', 'MODIFY', 'REFUSE'])
  action!: 'VALIDATE' | 'MODIFY' | 'REFUSE';

  /** Required for VALIDATE / MODIFY. D07 (mixte) and D01–D06 are the only
   *  allowed values; the service verifies against the dictionary. */
  @IsOptional()
  @IsString()
  @MaxLength(8)
  typeFinal?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  commentaire?: string;
}
