import { Module } from '@nestjs/common';
import {
  AudioAssessmentController,
  AudioRecordingsController,
} from './audio.controller.js';
import { AudioService } from './audio.service.js';

@Module({
  controllers: [AudioAssessmentController, AudioRecordingsController],
  providers: [AudioService],
  exports: [AudioService],
})
export class AudioModule {}
