/**
 * App real contra MySQL. Cada archivo de tests usa su propia base
 * (`<DATABASE_URL>_test_<archivo>`), así corren en paralelo. El usuario
 * necesita permiso para crearlas: ver HOSTINGER.md. Corre sobre `dist/`: usar
 * `npm run test:api`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { createApp } from '../../dist/app.js';
import { loadConfig } from '../../dist/config.js';
import { Mailer } from '../../dist/common/mailer.js';
import { PrismaService } from '../../dist/prisma.service.js';

const url = new URL(process.env.DATABASE_URL);
url.pathname += `_test_${basename(process.argv[1], '.test.mjs')}`;
export const uploadsDir = mkdtempSync(join(tmpdir(), 'vaconyapa-test-'));
process.on('exit', () => rmSync(uploadsDir, { recursive: true, force: true }));
export const env = {
  ...process.env,
  DATABASE_URL: url.href,
  UPLOADS_DIR: uploadsDir,
  PUBLIC_URL: 'https://tienda.test',
  SMTP_HOST: '',
  RATE_LIMIT_ENABLED: 'false',
};

export const PASSWORD = 'clave-segura-123';

export async function startApp(overrides = {}) {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });
  const app = await createApp(loadConfig({ ...env, ...overrides }));
  app.useLogger(['error']);
  await app.listen(0, '127.0.0.1');
  const base = `${await app.getUrl()}/api/v1`;
  const prisma = app.get(PrismaService);

  const sentEmails = [];
  app.get(Mailer).send = async (email) => void sentEmails.push(email);

  const request = async (method, path, { body, form, files, token, headers } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: files ?? (form ? new URLSearchParams(form) : body && JSON.stringify(body)),
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
  };
  const register = (overrides = {}) =>
    request('POST', '/auth/register', {
      body: { email: 'cliente@ejemplo.com', phone: '3415551234', password: PASSWORD, ...overrides },
    });
  const login = (username = 'cliente@ejemplo.com', password = PASSWORD) =>
    request('POST', '/auth/login', { form: { username, password } });

  /** Sesión de un usuario nuevo con ese rol. */
  const sessionFor = async (role) => {
    const email = `${role}@ejemplo.com`;
    await register({ email });
    await prisma.user.update({ where: { email }, data: { role } });
    return (await login(email)).json.access_token;
  };

  return {
    app,
    origin: new URL(base).origin,
    prisma,
    sentEmails,
    request,
    register,
    login,
    sessionFor,
    tokenFor: async (...args) => (await login(...args)).json.access_token,
    clean: async () => {
      sentEmails.length = 0;
      await prisma.order.deleteMany();
      await prisma.product.deleteMany();
      await prisma.user.deleteMany();
    },
  };
}
