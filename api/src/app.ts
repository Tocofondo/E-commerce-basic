import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';

import { AppModule } from './app.module.js';
import { ApiExceptionFilter } from './common/http.js';
import type { AppConfig } from './config.js';
import { setupSecurityHeaders, setupWeb } from './web.js';

export async function createApp(config: AppConfig): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config));
  app.enableShutdownHooks();
  // Delante está el proxy de Hostinger: la IP del cliente viene en
  // X-Forwarded-For. Solo se cree la que agrega él, no la que mande el cliente.
  app.set('trust proxy', 1);
  app.useGlobalFilters(new ApiExceptionFilter());
  setupSecurityHeaders(app);
  // dist/public (ver api/scripts/copy-web.mjs).
  setupWeb(app, join(import.meta.dirname, 'public'), config.uploadsDir);
  return app;
}
