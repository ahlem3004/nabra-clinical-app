import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionCleanupService } from './session-cleanup.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

function makeService(deleteImpl: (args: { where: unknown }) => Promise<{ count: number }>): {
  service: SessionCleanupService;
  deleteMany: ReturnType<typeof vi.fn>;
} {
  const deleteMany = vi.fn(deleteImpl);
  const prisma = {
    userSession: { deleteMany },
  } as unknown as PrismaService;
  return { service: new SessionCleanupService(prisma), deleteMany };
}

describe('SessionCleanupService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('issues a single atomic deleteMany with the two OR conditions', async () => {
    const { service, deleteMany } = makeService(async () => ({ count: 0 }));
    const before = new Date('2026-11-27T03:00:00.000Z');
    await service.runCleanup(before);

    expect(deleteMany).toHaveBeenCalledOnce();
    const args = deleteMany.mock.calls[0][0] as { where: { OR: unknown[] } };
    expect(Array.isArray(args.where.OR)).toBe(true);
    expect(args.where.OR).toHaveLength(2);
  });

  it('uses expiresAt < now for the expired branch', async () => {
    const { service, deleteMany } = makeService(async () => ({ count: 0 }));
    const now = new Date('2026-11-27T03:00:00.000Z');
    await service.runCleanup(now);

    const args = deleteMany.mock.calls[0][0] as {
      where: { OR: [{ expiresAt: { lt: Date } }, { revokedAt: { lt: Date } }] };
    };
    expect(args.where.OR[0].expiresAt.lt.getTime()).toBe(now.getTime());
  });

  it('uses revokedAt < now - 30 days for the revoked branch (30-day retention)', async () => {
    const { service, deleteMany } = makeService(async () => ({ count: 0 }));
    const now = new Date('2026-11-27T03:00:00.000Z');
    await service.runCleanup(now);

    const args = deleteMany.mock.calls[0][0] as {
      where: { OR: [{ expiresAt: { lt: Date } }, { revokedAt: { lt: Date } }] };
    };
    const expectedCutoff = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    expect(args.where.OR[1].revokedAt.lt.getTime()).toBe(expectedCutoff);
    // Cutoff is strictly in the past and exactly 30 days back.
    expect(service.revokedCutoff(now).getTime()).toBe(expectedCutoff);
  });

  it('uses a strict less-than cutoff (sessions revoked exactly at cutoff are retained)', async () => {
    const { service, deleteMany } = makeService(async () => ({ count: 0 }));
    const now = new Date('2026-11-27T03:00:00.000Z');
    await service.runCleanup(now);

    // `lt` (not `lte`): a session revoked exactly at the cutoff does NOT match
    // the predicate, so it is retained.
    const args = deleteMany.mock.calls[0][0] as {
      where: { OR: [unknown, { revokedAt: { lt: Date } }] };
    };
    expect(args.where.OR[1].revokedAt.lt.getTime()).toBeLessThan(now.getTime());
  });

  it('reports the deleted count and logs it', async () => {
    const logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { service } = makeService(async () => ({ count: 7 }));

    const count = await service.runCleanup(new Date('2026-11-27T03:00:00.000Z'));

    expect(count).toBe(7);
    expect(logSpy).toHaveBeenCalledTimes(1);
    const message = String(logSpy.mock.calls[0][0]);
    expect(message).toContain('7');
    // Operational log only — no tokens or secrets.
    expect(message).not.toMatch(/token|password|hash/i);
  });

  it('never throws from the scheduled cleanup when the database fails', async () => {
    const errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { service } = makeService(async () => {
      throw new Error('Connection terminated');
    });

    // cleanup() is the @Cron entry point: it must swallow the failure.
    await expect(service.cleanup()).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledOnce();

    // runCleanup (raw) still surfaces the error to direct callers.
    await expect(service.runCleanup()).rejects.toThrow('Connection terminated');
  });

  it('startup hook schedules a delayed run and module destroy clears it', async () => {
    vi.useFakeTimers();
    try {
      const { service, deleteMany } = makeService(async () => ({ count: 0 }));

      service.onApplicationBootstrap();
      expect(vi.getTimerCount()).toBe(1);

      // Advancing past the startup delay fires exactly one cleanup run.
      await vi.advanceTimersByTimeAsync(15_000);
      expect(deleteMany).toHaveBeenCalledOnce();

      service.onModuleDestroy();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('documents (via query shape) that NULL revokedAt can never match the revoked branch', async () => {
    // The revoked predicate compiles to SQL `revokedAt < cutoff`; SQL NULL
    // comparison yields NULL (not true), so active sessions (revokedAt IS
    // NULL) are excluded by the predicate itself. The full row-level proof
    // runs in test/auth-security.e2e-spec.ts against a real PostgreSQL.
    const { service, deleteMany } = makeService(async () => ({ count: 0 }));
    await service.runCleanup();
    const args = deleteMany.mock.calls[0][0] as { where: { OR: unknown[] } };
    // No branch sets a bare revokedAt equality/absence filter that could
    // accidentally include NULL rows.
    expect(JSON.stringify(args.where.OR[1])).toContain('"lt"');
    expect(JSON.stringify(args.where.OR[1])).not.toContain('null');
  });
});
