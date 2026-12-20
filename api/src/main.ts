import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';

import { AppModule } from './app.module.js';
import { loadConfig } from './config.js';
import { setupSecurityHeaders, setupWeb } from './web.js';

const config = loadConfig();
const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config));
app.enableShutdownHooks();
setupSecurityHeaders(app);
// dist/main.js + dist/public (ver api/scripts/copy-web.mjs).
setupWeb(app, join(import.meta.dirname, 'public'), config.uploadsDir);
await app.listen(config.port);
