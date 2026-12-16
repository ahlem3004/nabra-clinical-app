import { Module } from '@nestjs/common';
import { ProfilingController } from './profiling.controller.js';
import { FicheController } from './fiche.controller.js';
import { ProfilingService } from './profiling.service.js';
import { FicheService } from './fiche.service.js';

@Module({
  controllers: [ProfilingController, FicheController],
  providers: [ProfilingService, FicheService],
  exports: [ProfilingService, FicheService],
})
export class ProfilingModule {}
