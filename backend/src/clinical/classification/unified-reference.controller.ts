import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { SessionGuard } from '../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../common/guards/clinic-role.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../../common/decorators/current-user.decorator.js';
import {
  UnifiedReferenceService,
  VALIDATION_STATUS_VALUES,
  type ValidationStatusValue,
} from './unified-reference.service.js';

export class UpdateValidationStatusDto {
  @IsEnum(VALIDATION_STATUS_VALUES)
  statutValidation!: ValidationStatusValue;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  justification?: string;
}

@Controller('api/clinical/reference')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class UnifiedReferenceController {
  constructor(private readonly reference: UnifiedReferenceService) {}

  @Get('catalogue')
  getCatalogue() {
    return this.reference.getCatalogue();
  }

  @Patch('correspondences/:id/validation')
  @Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')
  updateCorrespondenceValidation(
    @CurrentUser() session: SessionPayload,
    @Param('id') id: string,
    @Body() dto: UpdateValidationStatusDto,
  ) {
    return this.reference.updateCorrespondenceValidation(
      session,
      id,
      dto.statutValidation,
      dto.justification,
    );
  }

  @Patch('rules/:id/validation')
  @Roles('OWNER', 'ADMIN', 'ORTHOPHONIST')
  updateRuleValidation(
    @CurrentUser() session: SessionPayload,
    @Param('id') id: string,
    @Body() dto: UpdateValidationStatusDto,
  ) {
    return this.reference.updateRuleValidation(session, id, dto.statutValidation);
  }
}
