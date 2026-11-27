import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { TemplatesService } from './templates.service.js';
import { CreateTemplateDto, CreateTemplateVersionDto } from './dto/template.dto.js';

/**
 * P2b: every route here requires a valid authenticated session WITH an
 * active clinic context (SessionGuard now enforces activeClinicId + ACTIVE
 * membership + ACTIVE clinic).
 *
 * DEFERRED ISOLATION LIMITATION (approved decision A): AssessmentTemplate
 * and AssessmentTemplateVersion remain a GLOBAL SHARED LIBRARY by design —
 * the schema has no clinic ownership columns, so templates created in one
 * clinic are visible to every clinic and `code` uniqueness is global.
 * Clinic-level template isolation requires a separately designed and
 * approved schema migration; it is NOT implemented here.
 */
@Controller('api/templates')
@UseGuards(SessionGuard)
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Post()
  create(@CurrentUser() session: SessionPayload, @Body() dto: CreateTemplateDto) {
    return this.templates.createTemplate(session, dto);
  }

  @Get()
  list() {
    return this.templates.listTemplates();
  }

  @Post(':templateId/versions')
  createVersion(
    @CurrentUser() session: SessionPayload,
    @Param('templateId') templateId: string,
    @Body() dto: CreateTemplateVersionDto,
  ) {
    return this.templates.createVersion(session, templateId, dto);
  }

  @Get(':templateId/versions')
  listVersions(@Param('templateId') templateId: string) {
    return this.templates.listVersions(templateId);
  }
}
