/** Hash de contraseñas y JWT. Sin Nest ni base de datos. */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';

// --- Contraseñas: scrypt (nativo de Node) con los parámetros de OWASP ---

const SCRYPT = { N: 2 ** 14, r: 8, p: 5 };
const KEY_LENGTH = 32;

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, SCRYPT, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, key] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Huella del hash actual, que viaja en cada JWT (`pwd`). Al cambiar la
 * contraseña cambia la huella: se cierran las sesiones abiertas y un link de
 * reseteo sirve una sola vez.
 */
export const passwordFingerprint = (hashedPassword: string): string =>
  createHash('sha256').update(hashedPassword).digest('hex').slice(0, 16);

// --- JWT ---

/** Un token de reseteo lleva `scope` y nunca sirve como sesión, ni al revés. */
export type TokenKind = 'access' | 'password_reset';

const LIFETIME: Record<TokenKind, string> = { access: '24h', password_reset: '30m' };
const ALGORITHM = 'HS256';

export interface TokenClaims {
  email: string;
  fingerprint: string;
}

export function createToken(kind: TokenKind, user: TokenClaims, secret: string): Promise<string> {
  return new SignJWT({
    pwd: user.fingerprint,
    ...(kind === 'access' ? {} : { scope: kind }),
  })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(user.email)
    .setExpirationTime(LIFETIME[kind])
    .sign(new TextEncoder().encode(secret));
}

/** Null si es inválido, venció o es de otro tipo. */
export async function readToken(
  kind: TokenKind,
  token: string,
  secret: string,
): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: [ALGORITHM],
      requiredClaims: ['exp', 'sub'],
    });
    const scope = kind === 'access' ? undefined : kind;
    if (payload.scope !== scope || !payload.sub || typeof payload.pwd !== 'string') return null;
    return { email: payload.sub, fingerprint: payload.pwd };
  } catch {
    return null;
  }
}
