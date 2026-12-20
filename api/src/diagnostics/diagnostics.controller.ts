import { Controller, Get, Headers, Inject, NotFoundException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';

import { CONFIG, type AppConfig } from '../config.js';
import { DiagnosticsService, type DiagnosticsReport } from './diagnostics.service.js';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * Prueba temporal del hosting. El token va en un header (no en la URL, que
 * queda en los logs) y sin él la ruta responde 404, como si no existiera.
 */
@Controller('api/v1/diagnostics')
export class DiagnosticsController {
  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(DiagnosticsService) private readonly diagnostics: DiagnosticsService,
  ) {}

  @Get()
  async run(@Headers('x-diagnostics-token') token = ''): Promise<DiagnosticsReport> {
    const expected = this.config.diagnosticsToken;
    if (!expected || !timingSafeEqual(digest(token), digest(expected))) {
      throw new NotFoundException();
    }
    return this.diagnostics.run();
  }
}
