import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';

import { CONFIG, type AppConfig } from '../config.js';
import { ApiError } from './http.js';

/** [intentos, segundos] */
export type Limit = readonly [max: number, windowSeconds: number];

/** Por encima de esta cantidad de claves se barren las vencidas. */
const SWEEP_THRESHOLD = 10_000;
/** La ventana más larga que se usa. */
const MAX_WINDOW_MS = 3_600_000;

export const clientIp = (req: Request): string => req.ip ?? 'unknown';

/**
 * Límite de intentos por clave (IP, email...) con ventana deslizante, en
 * memoria. Si Hostinger frena la app por inactividad la cuenta vuelve a cero,
 * y está bien: un ataque en curso la mantiene despierta.
 */
@Injectable()
export class RateLimiter {
  private readonly logger = new Logger(RateLimiter.name);
  private readonly hits = new Map<string, number[]>();

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  /** 429 si `key` agotó sus intentos. No registra uno nuevo. */
  ensure(key: string, [max, windowSeconds]: Limit): void {
    if (!this.config.rateLimitEnabled) return;
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const recent = (this.hits.get(key) ?? []).filter((at) => at > now - windowMs);
    const oldest = recent[0];
    if (oldest === undefined || recent.length < max) return;

    this.logger.warn(`Demasiados intentos: ${key}`);
    throw new ApiError(429, 'Demasiados intentos. Esperá unos minutos y probá de nuevo.', {
      'Retry-After': String(Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))),
    });
  }

  /** Registra un intento sin chequear (para contar solo los fallidos). */
  record(key: string): void {
    if (!this.config.rateLimitEnabled) return;
    const now = Date.now();
    const kept = (this.hits.get(key) ?? []).filter((at) => at > now - MAX_WINDOW_MS);
    this.hits.set(key, [...kept, now]);
    if (this.hits.size > SWEEP_THRESHOLD) {
      for (const [other, times] of this.hits) {
        if ((times.at(-1) ?? 0) <= now - MAX_WINDOW_MS) this.hits.delete(other);
      }
    }
  }

  /** Chequea y registra: el caso común. */
  hit(key: string, limit: Limit): void {
    this.ensure(key, limit);
    this.record(key);
  }
}
