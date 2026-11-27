import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ClinicRole, MembershipStatus } from '../../generated/prisma/client.js';

export class UpdateClinicDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;
}

export class CreateInvitationDto {
  @IsString()
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsEnum(ClinicRole)
  role!: ClinicRole;
}

export class UpdateMembershipDto {
  // NOTE: an empty body (neither field present) is rejected by the service
  // (400) — class-validator's stacked @ValidateIf conditions do not compose
  // per-decorator (the last condition governs the whole property), so a
  // cross-field "at least one of" constraint is enforced where it is reliable.
  @IsOptional()
  @IsEnum(ClinicRole)
  role?: ClinicRole;

  @IsOptional()
  @IsEnum(MembershipStatus)
  status?: MembershipStatus;
}
