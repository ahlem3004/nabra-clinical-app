import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Nightly cleanup of unusable sessions.
 *
 * Policy:
 *   - a session is deleted when `expiresAt < now` (the SessionGuard already
 *     rejects any session whose expiry has passed — common/guards/session.guard.ts:28),
 *     or when `revokedAt < now - RETENTION_DAYS` (long-revoked sessions are
 *     kept for forensic history before being removed);
 *   - ACTIVE sessions (revokedAt IS NULL and expiresAt in the future) can
 *     never match: SQL NULL comparisons (`NULL < cutoff`) are not true, and
 *     `expiresAt < now` excludes unexpired rows. The deleteMany evaluates its
 *     WHERE atomically, so a session revoked mid-run is either correctly
 *     included (it is revoked) or left for the next run.
 *
 * Retention reality check: sessions are always created with a fixed 7-day
 * expiry (SESSION_TTL_MS in auth.service.ts) and no code path ever extends
 * `expiresAt`, so the `expiresAt` branch deletes every row ~7 days after its
 * creation — the table holds at most ~7 days of logins. The 30-day
 * revoked-session condition is therefore currently REDUNDANT
 * defense-in-depth: it can only fire if session refresh or expiry extension
 * is ever introduced (revisit this assumption if that happens). Index note:
 * the `expiresAt` branch uses the existing UserSession_expiresAt_idx; the
 * `revokedAt` branch CANNOT seek the composite (userId, revokedAt) index —
 * userId is its leading column — so it is applied as a filter. Performance
 * has NOT been verified against production-scale data; if it ever matters,
 * a dedicated revokedAt index requires a migration (out of scope).
 */

const REVOKED_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Delay before the first post-startup cleanup run. */
const STARTUP_CLEANUP_DELAY_MS = 15_000;

@Injectable()
export class SessionCleanupService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SessionCleanupService.name);
  private startupTimer: NodeJS.Timeout | undefined;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * The retention cutoff for a given point in time. Exposed for tests:
   * sessions revoked exactly AT the cutoff are retained (strict less-than).
   */
  revokedCutoff(now: Date = new Date()): Date {
    return new Date(now.getTime() - REVOKED_RETENTION_DAYS * DAY_MS);
  }

  /** Deletes expired and long-revoked sessions. Returns the number deleted. */
  async runCleanup(now: Date = new Date()): Promise<number> {
    const result = await this.prisma.userSession.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: this.revokedCutoff(now) } }],
      },
    });
    this.logger.log(
      `Session cleanup removed ${result.count} expired/revoked session(s) (retention: ${REVOKED_RETENTION_DAYS} days)`,
    );
    return result.count;
  }

  /**
   * Scheduled daily run at 03:00 (server-local time). Never throws: a failing
   * cleanup must not crash the application.
   */
  @Cron('0 3 * * *')
  async cleanup(): Promise<void> {
    try {
      await this.runCleanup();
    } catch (error) {
      this.logger.error(
        'Scheduled session cleanup failed',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /**
   * One delayed run shortly after startup so short-lived instances still
   * clean up eventually. Failures are logged, never fatal. The timer is
   * unref'd so it cannot keep a process alive.
   */
  onApplicationBootstrap(): void {
    this.startupTimer = setTimeout(() => {
      // cleanup() handles its own failures (never rejects), so `void` is safe.
      void this.cleanup();
    }, STARTUP_CLEANUP_DELAY_MS);
    this.startupTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = undefined;
    }
  }
}
