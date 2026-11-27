import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

interface PrismaError {
  code?: string;
  meta?: { target?: string[] };
  message: string;
}

@Catch()
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const err = exception as PrismaError & { status?: number; response?: unknown };

    // Pass through NestJS HTTP exceptions
    if (err.status && typeof err.status === 'number' && err.status >= 400) {
      // NestJS HttpExceptions normally carry an object response
      // ({ statusCode, message, error }). A few — notably
      // @nestjs/throttler's ThrottlerException — carry a plain STRING
      // response; serializing that directly would emit a bare JSON string
      // body with no `message` field. Normalize string responses into a
      // consistent JSON body (the exception's own message; internals are
      // never exposed). Object responses pass through unchanged.
      const body =
        typeof err.response === 'string'
          ? { statusCode: err.status, message: err.response }
          : err.response ?? { message: err.message };
      res.status(err.status).json(body);
      return;
    }

    if (err.code === 'P2002') {
      res.status(HttpStatus.CONFLICT).json({
        statusCode: 409,
        error: 'Conflict',
        message: `Duplicate value for field: ${(err.meta?.target ?? []).join(', ')}`,
      });
      return;
    }

    if (err.code === 'P2025') {
      res.status(HttpStatus.NOT_FOUND).json({
        statusCode: 404,
        error: 'Not Found',
        message: 'Record not found',
      });
      return;
    }

    this.logger.error('Unhandled error', exception);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
    });
  }
}
