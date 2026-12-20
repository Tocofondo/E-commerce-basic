import 'reflect-metadata';

import { createApp } from './app.js';
import { loadConfig } from './config.js';

// Sin `await` suelto: Hostinger carga este archivo con `require()`, que no
// acepta módulos ESM con top-level await (ERR_REQUIRE_ASYNC_MODULE).
async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const app = await createApp(config);
  await app.listen(config.port);
}

bootstrap().catch((error: unknown) => {
  console.error('No se pudo iniciar la app:', error);
  process.exit(1);
});
