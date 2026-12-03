import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule, ObserveInstrument } from './app.module.js';
import { validateEnv } from './config/env.js';

async function bootstrap() {
  // Fail fast on invalid or missing configuration, BEFORE creating the app or
  // binding to a port, so a misconfigured deployment never comes up in an
  // unsafe state. Never logs or echoes secret values.
  const env = validateEnv(process.env);

  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });

  // Proxy trust for correct client-IP resolution behind a reverse proxy.
  // Default 0 = trust no forwarded headers (req.ip is the socket address), so
  // X-Forwarded-For can never be spoofed to rotate rate-limit identities.
  // When set (hop count or loopback/linklocal/uniquelocal), the deployment's
  // proxy MUST overwrite — not blindly append to — X-Forwarded-For.
  // Configured on the underlying Express instance (INestApplication has no
  // generic `set`).
  app.getHttpAdapter().getInstance().set('trust proxy', env.trustProxy);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS: the Vite web app runs on a different origin in development. When
  // CORS_ORIGIN is configured it becomes an explicit allow-list; in production
  // validateEnv refuses to start without it, so the permissive fallback below
  // can only apply outside production.
  app.enableCors(
    env.corsOrigins.length > 0
      ? {
          origin: env.corsOrigins,
          credentials: true,
          exposedHeaders: ['X-Session-Token'],
        }
      : {
          origin: true,
          credentials: true,
          exposedHeaders: ['X-Session-Token'],
        },
  );

  await app.listen(env.port);
}
await bootstrap().catch((error) => {
  // A failed startup must exit non-zero promptly: Phase 1's scheduler (the
  // nightly session-cleanup cron) registers timers that would otherwise keep
  // the event loop alive after an init failure, leaving a process that
  // serves nothing and never exits. Orchestrators detect failures via exit.
  console.error('Fatal: application failed to start');
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
