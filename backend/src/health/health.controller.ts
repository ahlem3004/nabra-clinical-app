import {
  Controller,
  Get,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * How long the database probe may take before the instance reports degraded.
 * Kept short so orchestrators get a fast, reliable signal.
 */
const DATABASE_CHECK_TIMEOUT_MS = 2_000;

type OverallStatus = 'ok' | 'degraded';
type DatabaseStatus = 'up' | 'down';

export interface HealthResponse {
  status: OverallStatus;
  uptimeSeconds: number;
  timestamp: string;
  checks: { database: DatabaseStatus };
}

/**
 * Public liveness/readiness endpoint: GET /api/health.
 *
 * Intentionally unauthenticated (load balancers and orchestrators call it)
 * and intentionally uninformative on failure: the response carries only
 * uptime, a timestamp and per-check statuses. Database error details are
 * NEVER included — driver error messages can embed connection settings.
 */
@Controller('api/health')
@SkipThrottle()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const databaseUp = await this.checkDatabase();

    const response: HealthResponse = {
      status: databaseUp ? 'ok' : 'degraded',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: { database: databaseUp ? 'up' : 'down' },
    };

    if (!databaseUp) {
      // 503 so load balancers / orchestrators can take this instance out of
      // rotation while the database is unreachable.
      throw new ServiceUnavailableException(response);
    }

    return response;
  }

  private async checkDatabase(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('database check timed out')),
            DATABASE_CHECK_TIMEOUT_MS,
          );
        }),
      ]);
      return true;
    } catch {
      // Any failure (connection error, timeout) counts as "down". The error
      // itself is deliberately discarded so nothing sensitive can leak into
      // the response.
      return false;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
