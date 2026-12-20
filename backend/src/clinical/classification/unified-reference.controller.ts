import { Controller, Get, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../../common/guards/clinic-role.guard.js';
import { UnifiedReferenceService } from './unified-reference.service.js';

@Controller('api/clinical/reference')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class UnifiedReferenceController {
  constructor(private readonly reference: UnifiedReferenceService) {}

  @Get('catalogue')
  getCatalogue() {
    return this.reference.getCatalogue();
  }
}
