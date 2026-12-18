import { Module } from '@nestjs/common';
import { ClinicalController } from './clinical.controller.js';
import { ClinicalService } from './clinical.service.js';
import { ClassificationController } from './classification/classification.controller.js';
import { ClassificationService } from './classification/classification.service.js';

@Module({
  controllers: [ClinicalController, ClassificationController],
  providers: [ClinicalService, ClassificationService],
  exports: [ClinicalService, ClassificationService],
})
export class ClinicalModule {}
