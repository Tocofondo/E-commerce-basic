/**
 * Errores con la misma forma que el backend FastAPI (`{ detail }`): es lo que
 * lee el frontend (`core/http-error.ts`).
 */
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
  type PipeTransform,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

export class ApiError extends HttpException {
  constructor(
    status: number,
    detail: unknown,
    readonly headers: Record<string, string> = {},
  ) {
    super({ detail }, status);
  }
}

const CLIENT_ERRORS: Record<number, string> = {
  404: 'Not Found',
  413: 'El archivo es demasiado grande.',
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(error: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) {
      res.end();
      return;
    }
    if (error instanceof ApiError) {
      res.status(error.getStatus()).set(error.headers).json(error.getResponse());
      return;
    }
    // HttpException de Nest, o error de Express/body-parser (JSON roto, body
    // demasiado grande): los 4xx se informan, lo demás es un 500 sin detalles.
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : Number((error as { status?: unknown } | null)?.status) || 500;
    if (status >= 400 && status < 500) {
      res.status(status).json({ detail: CLIENT_ERRORS[status] ?? 'Pedido inválido' });
      return;
    }
    this.logger.error('Error no controlado', error instanceof Error ? error.stack : String(error));
    res.status(500).json({ detail: 'Internal Server Error' });
  }
}

/** Valida el body con Zod. Un body inválido es 422, con la lista de errores
 * en el formato de Pydantic; los mensajes propios van con `Value error, `. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    throw new ApiError(
      422,
      result.error.issues.map((issue) => ({
        type: issue.code === 'custom' ? 'value_error' : issue.code,
        loc: ['body', ...issue.path],
        msg: issue.code === 'custom' ? `Value error, ${issue.message}` : issue.message,
      })),
    );
  }
}
