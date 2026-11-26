import { Module } from '@nestjs/common';
import { AssessmentsController } from './assessments.controller.js';
import { AssessmentsService } from './assessments.service.js';
import { QuestionnaireService } from './questionnaire.service.js';

@Module({
  controllers: [AssessmentsController],
  providers: [AssessmentsService, QuestionnaireService],
  exports: [AssessmentsService, QuestionnaireService],
})
export class AssessmentsModule {}
