import { IsBoolean, IsObject, IsOptional, IsUUID } from 'class-validator';

export class CreateFicheDto {
  @IsUUID()
  patientId!: string;
}

export class SaveStageDto {
  @IsObject()
  @IsOptional()
  responses?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  completed?: boolean;
}
