import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';

import { CONFIG, type AppConfig } from './config.js';
import { PrismaClient } from './generated/prisma/client.js';

/** Conexiones simultáneas a MySQL: pocas, el plan compartido las limita. */
const CONNECTION_LIMIT = 5;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(CONFIG) config: AppConfig) {
    const url = new URL(config.databaseUrl);
    super({
      adapter: new PrismaMariaDb({
        // Hostinger genera la URL con `localhost`, que en Node puede resolver a
        // ::1, donde el usuario de MySQL no tiene permiso.
        host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
        port: Number(url.port || 3306),
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.slice(1)),
        connectionLimit: CONNECTION_LIMIT,
        // MySQL 8 sin TLS (local) lo necesita para caching_sha2_password.
        allowPublicKeyRetrieval: !config.isProduction,
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
