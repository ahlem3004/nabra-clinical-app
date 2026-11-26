import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEnum,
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
  @MaxLength(254)
  email!: string;

  @IsEnum(ClinicRole)
  role!: ClinicRole;
}

export class UpdateMembershipDto {
  @IsOptional()
  @IsEnum(ClinicRole)
  role?: ClinicRole;

  @IsOptional()
  @IsEnum(MembershipStatus)
  status?: MembershipStatus;
}
