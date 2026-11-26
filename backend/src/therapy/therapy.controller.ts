import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { TherapyService } from './therapy.service.js';
import { CreateTherapySessionDto } from './dto/therapy.dto.js';

@Controller('api/patients/:patientId/therapy-sessions')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class TherapyController {
  constructor(private readonly therapy: TherapyService) {}

  @Get()
  list(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
  ) {
    return this.therapy.list(session, patientId);
  }

  @Post()
  create(
    @CurrentUser() session: SessionPayload,
    @Param('patientId') patientId: string,
    @Body() dto: CreateTherapySessionDto,
  ) {
    return this.therapy.create(session, patientId, dto);
  }
}
