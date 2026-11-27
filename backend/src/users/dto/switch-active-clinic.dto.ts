import { IsUUID } from 'class-validator';

export class SwitchActiveClinicDto {
  @IsUUID('all')
  targetClinicId!: string;
}
