import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterInitialOwnerDto } from './dto/register-initial-owner.dto.js';
import { RegisterOwnerDto } from './dto/register-owner.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { AuthenticatedUserGuard } from '../common/guards/authenticated-user.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import {
  BOOTSTRAP_TOKEN_HEADER,
  bootstrapRejectedReason,
  verifyBootstrapToken,
} from './bootstrap-token.js';
import {
  AUTH_ACCOUNT_LIMIT,
  AUTH_ACCOUNT_TTL_MS,
  AUTH_IP_BOOTSTRAP_LIMIT,
  AUTH_IP_BOOTSTRAP_TTL_MS,
  AUTH_IP_LOGIN_LIMIT,
  AUTH_IP_LOGIN_TTL_MS,
  AUTH_IP_REGISTER_LIMIT,
  AUTH_IP_REGISTER_TTL_MS,
} from './throttle.helpers.js';

const COOKIE_NAME = 'sid';
const IS_PROD = process.env.NODE_ENV === 'production';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('status')
  status() {
    return this.auth.bootstrapStatus();
  }

  /**
   * One-time initial owner registration, gated by the deployment-time
   * BOOTSTRAP_TOKEN (X-Bootstrap-Token header, constant-time digest
   * comparison). A missing/empty token DISABLES the endpoint entirely. Every
   * rejection uses the same generic 403 — the response never reveals whether
   * a token is configured, missing, or wrong, and the token is never logged.
   * The service additionally refuses (409) once an owner exists, so even a
   * valid token cannot re-open bootstrap.
   */
  @Post('bootstrap-owner')
  @Throttle({ 'auth-ip': { ttl: AUTH_IP_BOOTSTRAP_TTL_MS, limit: AUTH_IP_BOOTSTRAP_LIMIT } })
  async bootstrapOwner(
    @Body() dto: RegisterInitialOwnerDto,
    @Headers(BOOTSTRAP_TOKEN_HEADER) headerToken?: string,
  ) {
    const expected = process.env.BOOTSTRAP_TOKEN?.trim() ?? '';
    if (!verifyBootstrapToken(headerToken ?? '', expected)) {
      throw new ForbiddenException(bootstrapRejectedReason());
    }
    return this.auth.bootstrapOwner(dto);
  }

  /**
   * PUBLIC owner self-registration — no token, no guard, no clinic context.
   * Creates an independent User + Clinic + OWNER membership (service-side,
   * always OWNER) and logs the new owner in by setting the SAME session
   * cookie as login. Rate-limited at 3/hour/IP (bootstrap tier strictness).
   * Distinct from bootstrap-owner, which stays one-time and token-gated.
   */
  @Post('register-owner')
  @Throttle({ 'auth-ip': { ttl: AUTH_IP_REGISTER_TTL_MS, limit: AUTH_IP_REGISTER_LIMIT } })
  async registerOwner(
    @Body() dto: RegisterOwnerDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { rawToken, expiresAt, user } = await this.auth.registerOwner(dto);

    res.cookie(COOKIE_NAME, rawToken, {
      httpOnly: true,
      secure: IS_PROD,
      // SameSite must match the login cookie: the production frontend
      // (vercel.app) and API (onrender.com) are DIFFERENT sites, so a Strict
      // cookie is stored but withheld on every cross-site request — the
      // post-registration session probe (GET /api/users/me) would 401 and the
      // fresh owner stays stuck on the registration screen. SameSite=None
      // requires Secure (set above in production).
      sameSite: IS_PROD ? 'none' : 'lax',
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

  @Post('login')
  @HttpCode(200)
  @Throttle({
    'auth-ip': { ttl: AUTH_IP_LOGIN_TTL_MS, limit: AUTH_IP_LOGIN_LIMIT },
    'auth-account': { ttl: AUTH_ACCOUNT_TTL_MS, limit: AUTH_ACCOUNT_LIMIT },
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { rawToken, expiresAt, user } = await this.auth.login(dto);

    res.cookie(COOKIE_NAME, rawToken, {
      httpOnly: true,
      secure: IS_PROD,
      sameSite: IS_PROD ? 'none' : 'lax',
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

  // P2b: authentication-only routes (no clinic context required). A user
  // whose session has no valid active clinic context can still log out and
  // read their profile (incl. eligible clinics for switching).
  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthenticatedUserGuard)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(user.sessionId);
    res.clearCookie(COOKIE_NAME, { path: '/' });
  }

  @Get('me')
  @UseGuards(AuthenticatedUserGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.userId);
  }
}
