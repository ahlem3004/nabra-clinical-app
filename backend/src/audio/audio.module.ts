import { Module, type MiddlewareConsumer, type NestModule, RequestMethod } from '@nestjs/common';
import express from 'express';
import { AudioStoragePort, LocalAudioStorageAdapter } from './audio-storage.adapter.js';
import { AudioService } from './audio.service.js';
import { DspWorkerService } from './dsp-worker.service.js';
import {
  AudioAssessmentController,
  AudioRecordingsController,
} from './audio.controller.js';
import { AUDIO_MAX_UPLOAD_BYTES } from './audio-limits.js';
import { AUDIO_STORAGE } from './audio-tokens.js';

@Module({
  controllers: [AudioAssessmentController, AudioRecordingsController],
  providers: [
    AudioService,
    DspWorkerService,
    {
      provide: AUDIO_STORAGE,
      useFactory: (): AudioStoragePort => new LocalAudioStorageAdapter(),
    },
  ],
  exports: [AudioService],
})
export class AudioModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Raw-body parsing ONLY for the binary upload route (octet-stream). The
    // JSON body parser ignores that content type, so without this the route
    // would receive an empty body. Limit sits just above the service-level
    // cap so the service's precise validation (not a parser 413) handles
    // oversize uploads.
    consumer
      .apply(
        express.raw({
          type: 'application/octet-stream',
          limit: AUDIO_MAX_UPLOAD_BYTES + 1024 * 1024,
        }),
      )
      .forRoutes({ path: 'api/recordings/:recordingId/binary', method: RequestMethod.POST });
  }
}
