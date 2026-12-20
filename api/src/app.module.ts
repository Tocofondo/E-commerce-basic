import { type DynamicModule, Module } from '@nestjs/common';

import { CONFIG, type AppConfig } from './config.js';
import { DiagnosticsController } from './diagnostics/diagnostics.controller.js';
import { DiagnosticsService } from './diagnostics/diagnostics.service.js';
import { HealthController } from './health.controller.js';
import { PrismaService } from './prisma.service.js';

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, DiagnosticsController],
      providers: [{ provide: CONFIG, useValue: config }, PrismaService, DiagnosticsService],
    };
  }
}
