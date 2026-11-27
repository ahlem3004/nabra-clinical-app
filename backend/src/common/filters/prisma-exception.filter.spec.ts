import { describe, expect, it, vi } from 'vitest';
import type { ArgumentsHost } from '@nestjs/common';
import { ConflictException, HttpException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { PrismaExceptionFilter } from './prisma-exception.filter.js';
import { THROTTLE_ERROR_MESSAGE } from '../../auth/throttle.helpers.js';

function makeHost() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => ({}),
    }),
  } as unknown as ArgumentsHost;
  return { res, host };
}

const filter = new PrismaExceptionFilter();

describe('PrismaExceptionFilter — string-response HttpExceptions (throttler 429)', () => {
  it('serializes a ThrottlerException 429 as consistent JSON with the configured message', () => {
    const { res, host } = makeHost();
    const exception = new ThrottlerException(THROTTLE_ERROR_MESSAGE);

    filter.catch(exception, host);

    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 429,
      message: THROTTLE_ERROR_MESSAGE,
    });
  });

  it('normalizes any string-response HttpException into { statusCode, message }', () => {
    const { res, host } = makeHost();

    filter.catch(new HttpException('custom string body', 418), host);

    expect(res.status).toHaveBeenCalledWith(418);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 418,
      message: 'custom string body',
    });
  });

  it('passes object-response HttpExceptions through unchanged (no double wrapping)', () => {
    const { res, host } = makeHost();
    const exception = new ConflictException('already exists');

    filter.catch(exception, host);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(exception.getResponse());
  });

  it('passes ValidationPipe-style object responses (array messages) through unchanged', () => {
    const { res, host } = makeHost();
    const pipeResponse = {
      statusCode: 400,
      message: ['email must be an email'],
      error: 'Bad Request',
    };

    filter.catch(new HttpException(pipeResponse, 400), host);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(pipeResponse);
  });

  it('never leaks exception internals: the 500 fallback stays generic', () => {
    const { res, host } = makeHost();
    const secret = 'internal-database-host-and-stack-details';

    filter.catch(new Error(secret), host);

    expect(res.status).toHaveBeenCalledWith(500);
    const body = (res.json.mock.calls[0][0] as Record<string, unknown>);
    expect(body.statusCode).toBe(500);
    expect(JSON.stringify(body)).not.toContain(secret);
  });
});

describe('PrismaExceptionFilter — Prisma error mapping (unchanged behavior)', () => {
  it('maps P2002 unique-constraint violations to a 409 conflict', () => {
    const { res, host } = makeHost();

    filter.catch(
      { code: 'P2002', meta: { target: ['User.email'] }, message: 'unique' },
      host,
    );

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 409,
      error: 'Conflict',
      message: 'Duplicate value for field: User.email',
    });
  });

  it('maps P2025 record-not-found to a 404', () => {
    const { res, host } = makeHost();

    filter.catch({ code: 'P2025', message: 'not found' }, host);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 404,
      error: 'Not Found',
      message: 'Record not found',
    });
  });
});
