import { Test, TestingModule } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('HealthController', () => {
  let controller: HealthController;
  const queryRaw = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: { $queryRaw: queryRaw } }],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('reports ok (200 path) when the database responds', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const response = await controller.check();

    expect(response.status).toBe('ok');
    expect(response.checks.database).toBe('up');
    expect(response.uptimeSeconds).toBeTypeOf('number');
    expect(response.timestamp).toBeTypeOf('string');
    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it('reports degraded and throws 503 when the database fails', async () => {
    queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:5432'));

    const error = await controller.check().catch((e) => e);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    const body = error.getResponse() as Record<string, unknown>;
    expect(body).toMatchObject({
      status: 'degraded',
      checks: { database: 'down' },
    });
    // No driver error text may leak into the response body.
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
  });

  it('reports degraded when the database check exceeds the timeout', async () => {
    vi.useFakeTimers();
    try {
      queryRaw.mockReturnValue(new Promise(() => undefined)); // never settles

      // Attach the rejection handler BEFORE the timer fires, otherwise the
      // rejection is briefly unhandled and Vitest flags it as an error.
      const settled = controller.check().catch((e) => e);
      await vi.advanceTimersByTimeAsync(2_000);
      const error = await settled;

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      const body = error.getResponse() as Record<string, unknown>;
      expect(body).toMatchObject({
        status: 'degraded',
        checks: { database: 'down' },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('never includes error details in the degraded body', async () => {
    const leakyMessage = 'FATAL: password authentication failed for "nabra_user"';
    queryRaw.mockRejectedValue(new Error(leakyMessage));

    const error = await controller.check().catch((e) => e);
    const body = error.getResponse() as Record<string, unknown>;

    expect(JSON.stringify(body)).not.toContain('password');
    expect(JSON.stringify(body)).not.toContain('nabra_user');
  });
});
