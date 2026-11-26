import {
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  AssessmentStatus,
  ResponseState,
  TaskStatus,
} from '../../generated/prisma/client.js';

export class CreateAssessmentDto {
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  templateVersionId?: string;
}

export class UpdateDomainDto {
  @IsOptional()
  @IsEnum(AssessmentStatus)
  status?: AssessmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}

export class UpdateTaskDto {
  @IsEnum(TaskStatus)
  status!: TaskStatus;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;

  @IsOptional()
  @IsObject()
  measurements?: Record<string, unknown>;
}

export class CompleteAssessmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  conclusion?: string;
}

export class SaveQuestionnaireResponseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  questionId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  answerValue?: string;

  @IsEnum(ResponseState)
  responseState!: ResponseState;
}
