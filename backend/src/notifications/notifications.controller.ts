import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { ClinicRoleGuard } from '../common/guards/clinic-role.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import {
  MarkAllNotificationsReadDto,
  MarkNotificationReadDto,
} from './dto/notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

@Controller('api/notifications')
@UseGuards(SessionGuard, ClinicRoleGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() session: SessionPayload) {
    return this.notifications.list(session);
  }

  @Post('read')
  markRead(
    @CurrentUser() session: SessionPayload,
    @Body() dto: MarkNotificationReadDto,
  ) {
    return this.notifications.markRead(session, dto.notificationKey);
  }

  @Post('read-all')
  markAllRead(
    @CurrentUser() session: SessionPayload,
    @Body() dto: MarkAllNotificationsReadDto,
  ) {
    return this.notifications.markAllRead(session, dto.notificationKeys);
  }

  @Post('dismiss')
  dismiss(
    @CurrentUser() session: SessionPayload,
    @Body() dto: MarkNotificationReadDto,
  ) {
    return this.notifications.dismiss(session, dto.notificationKey);
  }

  @Post('dismiss-all')
  dismissAll(
    @CurrentUser() session: SessionPayload,
    @Body() dto: MarkAllNotificationsReadDto,
  ) {
    return this.notifications.dismissAll(session, dto.notificationKeys);
  }
}
