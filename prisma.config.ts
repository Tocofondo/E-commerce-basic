import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'api/prisma/schema.prisma',
  migrations: { path: 'api/prisma/migrations' },
  // `process.env` y no `env()`: `prisma generate` (postinstall) no necesita la
  // base y no tiene que fallar si DATABASE_URL todavía no está.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
