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
      res.status(err.status).json(err.response ?? { message: err.message });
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
