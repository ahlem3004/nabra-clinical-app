import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedUserGuard } from '../common/guards/authenticated-user.guard.js';
import { SessionGuard } from '../common/guards/session.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import type { SessionPayload } from '../common/decorators/current-user.decorator.js';
import { UsersService } from './users.service.js';
import { UpdatePreferencesDto } from './dto/update-preferences.dto.js';
import { SwitchActiveClinicDto } from './dto/switch-active-clinic.dto.js';

/**
 * P2b guard split for /api/users:
 *  - GET  /api/users/me               → authentication-only (works without
 *                                       a clinic context; lists ACTIVE
 *                                       memberships for switching);
 *  - POST /api/users/me/active-clinic → authentication-only (this route
 *                                       (re)establishes the context);
 *  - PATCH /api/users/me/preferences  → clinic-context guard: NOT in the
 *                                       approved authentication-only set,
 *                                       so it keeps full SessionGuard
 *                                       (active clinic required).
 */
@Controller('api/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @UseGuards(AuthenticatedUserGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.users.getMe(user);
  }

  @Post('me/active-clinic')
  @UseGuards(AuthenticatedUserGuard)
  switchActiveClinic(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SwitchActiveClinicDto,
  ) {
    return this.users.switchActiveClinic(user, dto);
  }

  @Patch('me/preferences')
  @UseGuards(SessionGuard)
  updatePreferences(
    @CurrentUser() session: SessionPayload,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.users.updatePreferences(session, dto);
  }
}
