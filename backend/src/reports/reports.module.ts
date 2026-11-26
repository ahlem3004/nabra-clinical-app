import { Module } from '@nestjs/common';
import {
  ReportDraftController,
  ReportsController,
} from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  controllers: [ReportDraftController, ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
