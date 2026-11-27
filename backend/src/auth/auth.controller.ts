import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterInitialOwnerDto } from './dto/register-initial-owner.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { SessionGuard } from '../common/guards/session.guard.js';
import {
  CurrentUser,
  SessionPayload,
} from '../common/decorators/current-user.decorator.js';

const COOKIE_NAME = 'sid';
const IS_PROD = process.env.NODE_ENV === 'production';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('status')
  status() {
    return this.auth.bootstrapStatus();
  }

  @Post('bootstrap-owner')
  async bootstrapOwner(
    @Body() dto: RegisterInitialOwnerDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.bootstrapOwner(dto);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip = req.ip;
    const ua = req.headers['user-agent'];
    const { rawToken, expiresAt, user } = await this.auth.login(dto, ip, ua);

    res.cookie(COOKIE_NAME, rawToken, {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: IS_PROD ? 'strict' : 'lax',
      expires: expiresAt,
      path: '/',
    });

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    };
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  async logout(
    @CurrentUser() session: SessionPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(session.sessionId);
    res.clearCookie(COOKIE_NAME, { path: '/' });
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() session: SessionPayload) {
    return this.auth.me(session.userId, session.clinicId);
  }
}
