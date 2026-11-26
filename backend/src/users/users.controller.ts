import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../common/guards/session.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { UsersService } from './users.service.js';
import { UpdatePreferencesDto } from './dto/update-preferences.dto.js';

@Controller('api/users')
@UseGuards(SessionGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() session: SessionPayload) {
    return this.users.getMe(session);
  }

  @Patch('me/preferences')
  updatePreferences(
    @CurrentUser() session: SessionPayload,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.users.updatePreferences(session, dto);
  }
}
