/**
 * Inicia sesión como admin y guarda el token para el MCP.
 *   npm --prefix tools/mcp-productos run login [-- https://otra-direccion]
 */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

import { saveSession, storeOrigin } from './session.mjs';

const DEFAULT_STORE = 'https://vaconyapa.com.ar';

async function ask(question, { hidden = false } = {}) {
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  rl.once('SIGINT', () => process.exit(130));
  const answer = rl.question(question);
  muted = hidden;
  const value = await answer;
  rl.close();
  if (hidden) process.stdout.write('\n');
  return value;
}

async function call(origin, path, options) {
  const res = await fetch(`${origin}/api/v1${path}`, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  }).catch((error) => {
    throw new Error(`No se pudo conectar con ${origin} (${error.cause?.code ?? error.message})`);
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    const detail = typeof body?.detail === 'string' ? body.detail : `respuesta ${res.status}`;
    throw new Error(`${origin}: ${detail}`);
  }
  return body;
}

try {
  if (!process.stdin.isTTY) throw new Error('Hay que correrlo en una terminal.');
  const origin = storeOrigin(process.argv[2] ?? DEFAULT_STORE);
  console.log(`Tienda: ${origin}`);
  // Antes de pedir la contraseña: que la dirección sea la tienda.
  await call(origin, '/products');

  const username = (await ask('Email de admin: ')).trim();
  const password = await ask('Contraseña (no se ve al escribir): ', { hidden: true });
  const { access_token: token } = await call(origin, '/auth/login', {
    method: 'POST',
    body: new URLSearchParams({ username, password }),
  });
  const user = await call(origin, '/auth/me', { headers: { authorization: `Bearer ${token}` } });
  if (user.role !== 'admin') throw new Error('Esa cuenta no es de administrador.');

  await saveSession({ origin, token });
  console.log('Listo: la sesión dura 24 horas. La contraseña no se guardó.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
