import { Module } from '@nestjs/common';
import { ClinicalController } from './clinical.controller.js';
import { ClinicalService } from './clinical.service.js';
import { ClassificationController } from './classification/classification.controller.js';
import { ClassificationService } from './classification/classification.service.js';
import { ReferenceModule } from './reference/reference.module.js';

@Module({
  imports: [ReferenceModule],
  controllers: [ClinicalController, ClassificationController],
  providers: [ClinicalService, ClassificationService],
  exports: [ClinicalService, ClassificationService, ReferenceModule],
})
export class ClinicalModule {}
