import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { AudioService } from './audio.service.js';
import { ConfirmRecordingDto, RequestUploadUrlDto } from './dto/audio.dto.js';

@Controller('api/assessments/:assessmentId')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class AudioAssessmentController {
  constructor(private readonly audio: AudioService) {}

  @Post('recordings/upload-url')
  requestUploadUrl(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
    @Body() dto: RequestUploadUrlDto,
  ) {
    return this.audio.requestUploadUrl(session, assessmentId, dto);
  }

  @Get('dsp-results')
  dspResults(
    @CurrentUser() session: SessionPayload,
    @Param('assessmentId') assessmentId: string,
  ) {
    return this.audio.dspResults(session, assessmentId);
  }
}

@Controller('api/recordings')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class AudioRecordingsController {
  constructor(private readonly audio: AudioService) {}

  /**
   * Binary upload for a previously-created recording (octet-stream body,
   * parsed by the raw-body middleware registered in AudioModule).
   */
  @Post(':recordingId/binary')
  uploadBinary(
    @CurrentUser() session: SessionPayload,
    @Param('recordingId') recordingId: string,
    @Req() req: Request,
  ) {
    const bytes = req.body as Buffer;
    return this.audio.storeBinary(session, recordingId, bytes);
  }

  /** Authorized audio download (clinician playback / waveform rendering). */
  @Get(':recordingId/binary')
  async downloadBinary(
    @CurrentUser() session: SessionPayload,
    @Param('recordingId') recordingId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    return await this.audio.getBinary(session, recordingId, res);
  }

  @Post(':recordingId/confirm')
  confirm(
    @CurrentUser() session: SessionPayload,
    @Param('recordingId') recordingId: string,
    @Body() dto: ConfirmRecordingDto,
  ) {
    return this.audio.confirm(session, recordingId, dto);
  }

  @Delete(':recordingId')
  delete(
    @CurrentUser() session: SessionPayload,
    @Param('recordingId') recordingId: string,
  ) {
    return this.audio.deleteRecording(session, recordingId);
  }
}
