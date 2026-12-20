import { type DynamicModule, Module } from '@nestjs/common';

import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { Mailer } from './common/mailer.js';
import { RateLimiter } from './common/rate-limit.js';
import { CONFIG, type AppConfig } from './config.js';
import { DiagnosticsController } from './diagnostics/diagnostics.controller.js';
import { DiagnosticsService } from './diagnostics/diagnostics.service.js';
import { HealthController } from './health.controller.js';
import { PrismaService } from './prisma.service.js';
import { ProductsController } from './products/products.controller.js';
import { ProductsService } from './products/products.service.js';

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, DiagnosticsController, AuthController, ProductsController],
      providers: [
        { provide: CONFIG, useValue: config },
        PrismaService,
        DiagnosticsService,
        RateLimiter,
        Mailer,
        AuthService,
        ProductsService,
      ],
    };
  }
}
