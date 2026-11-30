import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * PUBLIC owner self-registration (POST /api/auth/register-owner).
 *
 * Deliberately contains ONLY the five fields a new visitor may supply. The
 * global ValidationPipe runs with whitelist + forbidNonWhitelisted, so any
 * attempt to smuggle clinicId / membershipId / role / ownerUserId (or any
 * other property) is rejected with 400 before the service is reached — the
 * role assigned is unconditionally OWNER, chosen by the service, never by
 * the request. This DTO is separate from RegisterInitialOwnerDto on purpose:
 * the one-time bootstrap endpoint and its BOOTSTRAP_TOKEN gate stay exactly
 * as they are.
 */
export class RegisterOwnerDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  firstName!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  lastName!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  clinicName!: string;
}
