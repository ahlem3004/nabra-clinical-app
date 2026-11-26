import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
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
