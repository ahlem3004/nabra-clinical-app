import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { AssessmentsService } from './assessments.service.js';
import { QuestionnaireService } from './questionnaire.service.js';
import {
  CompleteAssessmentDto,
  CreateAssessmentDto,
  SaveQuestionnaireResponseDto,
  UpdateDomainDto,
  UpdateTaskDto,
} from './dto/assessment.dto.js';

@Controller('api/assessments')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class AssessmentsController {
  constructor(
    private readonly assessments: AssessmentsService,
    private readonly questionnaire: QuestionnaireService,
  ) {}

  @Get()
  list(
    @CurrentUser() session: SessionPayload,
    @Query('patientId') patientId?: string,
    @Query('status') status?: string,
  ) {
    return this.assessments.list(session, patientId, status);
  }

  @Post()
  create(@CurrentUser() session: SessionPayload, @Body() dto: CreateAssessmentDto) {
    return this.assessments.create(session, dto);
  }

  @Get(':assessmentId')
  get(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.assessments.get(session, assessmentId);
  }

  @Patch(':assessmentId/domains/:domainCode')
  updateDomain(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('domainCode') domainCode: string,
    @Body() dto: UpdateDomainDto,
  ) {
    return this.assessments.updateDomain(session, assessmentId, domainCode, dto);
  }

  @Patch(':assessmentId/tasks/:taskId')
  updateTask(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Param('taskId') taskId: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.assessments.updateTask(session, assessmentId, taskId, dto);
  }

  @Post(':assessmentId/complete')
  complete(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: CompleteAssessmentDto,
  ) {
    return this.assessments.complete(session, assessmentId, dto);
  }

  @Get(':assessmentId/questionnaire/next')
  questionnaireNext(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.questionnaire.next(session, assessmentId);
  }

  @Get(':assessmentId/questionnaire/responses')
  questionnaireResponses(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.questionnaire.listResponses(session, assessmentId);
  }

  @Put(':assessmentId/questionnaire/responses')
  saveQuestionnaireResponse(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: SaveQuestionnaireResponseDto,
  ) {
    return this.questionnaire.saveResponse(session, assessmentId, dto);
  }
}
