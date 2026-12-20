/**
 * Configuración central: todo lo que sale del entorno se lee acá, nunca
 * `process.env` suelto en otros módulos.
 *
 * En Hostinger las variables se cargan en hPanel; en local, en `.env` (ver
 * `.env.example`).
 */
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** Largo mínimo de SECRET_KEY: 32 bytes es lo que pide HS256 (RFC 7518). */
export const MIN_SECRET_KEY_LENGTH = 32;

export interface AppConfig {
  isProduction: boolean;
  port: number | string;
  databaseUrl: string;
  secretKey: string;
  /** Carpeta de las fotos de producto. Tiene que estar fuera de la app:
   * cada deploy de Hostinger reemplaza `hbuilds/` y `public_html/`. */
  uploadsDir: string;
  /** Habilita `GET /api/v1/diagnostics`. Vacío = la ruta no existe. */
  diagnosticsToken: string;
  /** URL de la tienda, para los links de los mails. Sin barra final. */
  publicUrl: string;
  storeName: string;
  /** Null = no se mandan mails. */
  smtp: SmtpConfig | null;
  /** Se apaga solo en los tests. */
  rateLimitEnabled: boolean;
}

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}

/** Falla al arrancar si falta algo: mejor no levantar que levantar inseguro. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // Seguro por defecto: solo es desarrollo si se pide explícitamente.
  const isProduction = env.NODE_ENV !== 'development';

  const databaseUrl = env.DATABASE_URL ?? '';
  if (!/^(mysql|mariadb):\/\//.test(databaseUrl)) {
    throw new Error('Falta DATABASE_URL (mysql://usuario:clave@127.0.0.1:3306/base).');
  }

  const secretKey = env.SECRET_KEY ?? '';
  if (secretKey.length < MIN_SECRET_KEY_LENGTH) {
    throw new Error(
      `SECRET_KEY falta o tiene menos de ${MIN_SECRET_KEY_LENGTH} caracteres. ` +
        'Para generarla: openssl rand -hex 32',
    );
  }

  const diagnosticsToken = env.DIAGNOSTICS_TOKEN ?? '';
  if (diagnosticsToken && diagnosticsToken.length < MIN_SECRET_KEY_LENGTH) {
    throw new Error(`DIAGNOSTICS_TOKEN tiene que tener al menos ${MIN_SECRET_KEY_LENGTH} caracteres.`);
  }

  const publicUrl = (env.PUBLIC_URL ?? '').replace(/\/+$/, '');
  const smtpHost = env.SMTP_HOST ?? '';
  if (smtpHost && !publicUrl) {
    throw new Error('Falta PUBLIC_URL (https://tu-dominio): va en los links de los mails.');
  }

  return {
    isProduction,
    // Sin Number(): algunos hostings pasan la ruta de un socket en PORT.
    port: env.PORT || 3000,
    databaseUrl,
    secretKey,
    uploadsDir: resolve(env.UPLOADS_DIR || join(homedir(), 'vaconyapa-uploads')),
    diagnosticsToken,
    publicUrl: publicUrl || 'http://localhost:3000',
    storeName: env.STORE_NAME || 'VACONYAPA',
    smtp: smtpHost
      ? {
          host: smtpHost,
          port: Number(env.SMTP_PORT || 465),
          user: env.SMTP_USER ?? '',
          password: env.SMTP_PASSWORD ?? '',
          from: env.SMTP_FROM || env.SMTP_USER || '',
        }
      : null,
    rateLimitEnabled: env.RATE_LIMIT_ENABLED !== 'false',
  };
}

export const CONFIG = Symbol('CONFIG');
