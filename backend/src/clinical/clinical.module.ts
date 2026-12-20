import { Module } from '@nestjs/common';
import { ClinicalController } from './clinical.controller.js';
import { ClinicalService } from './clinical.service.js';
import { ClassificationController } from './classification/classification.controller.js';
import { ClassificationService } from './classification/classification.service.js';
import { UnifiedReferenceController } from './classification/unified-reference.controller.js';
import { UnifiedReferenceService } from './classification/unified-reference.service.js';

@Module({
  controllers: [ClinicalController, ClassificationController, UnifiedReferenceController],
  providers: [ClinicalService, ClassificationService, UnifiedReferenceService],
  exports: [ClinicalService, ClassificationService, UnifiedReferenceService],
})
export class ClinicalModule {}
