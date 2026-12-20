/**
 * Sesión de admin guardada por `login.mjs`: la dirección de la tienda y el
 * token (24 h). La contraseña nunca se guarda. Va fuera del repo, que es
 * público, y solo la puede leer el usuario de la máquina.
 */
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const file = () =>
  process.env.VACONYAPA_SESSION ?? join(homedir(), '.config', 'vaconyapa', 'session.json');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Solo https (o la propia máquina): por acá viajan la contraseña y el token. */
export function storeOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))) {
    throw new Error(`La dirección de la tienda tiene que empezar con https:// (${value})`);
  }
  return url.origin;
}

export async function saveSession(session) {
  await mkdir(dirname(file()), { recursive: true, mode: 0o700 });
  await writeFile(file(), JSON.stringify(session), { mode: 0o600 });
  // `mode` solo vale al crear el archivo.
  await chmod(file(), 0o600);
}

export const LOGIN_HINT =
  'La persona tiene que iniciar sesión en su terminal con: npm --prefix tools/mcp-productos run login';

export async function readSession() {
  let session;
  try {
    session = JSON.parse(await readFile(file(), 'utf8'));
  } catch {
    throw new Error(`No hay una sesión iniciada. ${LOGIN_HINT}`);
  }
  return { origin: storeOrigin(session.origin), token: session.token };
}
