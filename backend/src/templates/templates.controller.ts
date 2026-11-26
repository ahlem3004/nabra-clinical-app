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
