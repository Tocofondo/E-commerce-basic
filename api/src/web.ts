/**
 * Sirve el build de Angular y las fotos de producto (lo que hacía Caddy):
 * un solo dominio para la tienda y la API, sin CORS.
 */
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { join } from 'node:path';

const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Rutas del backend: nunca caen en el index.html del SPA. */
const BACKEND_PATH = /^\/(api|static|health)(\/|$)/;
/** Con `outputHashing: all`, Angular le pone un hash a cada JS y CSS. */
const HASHED_FILE = /\.(js|css)$/;

export function setupSecurityHeaders(app: NestExpressApplication): void {
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
}

export function setupWeb(app: NestExpressApplication, publicDir: string, uploadsDir: string): void {
  // Cada foto subida tiene un nombre nuevo (UUID): se puede cachear siempre.
  app.useStaticAssets(join(uploadsDir, 'products'), {
    prefix: '/static/products/',
    index: false,
    redirect: false,
    setHeaders: (res) => res.setHeader('Cache-Control', IMMUTABLE),
  });

  app.useStaticAssets(publicDir, {
    index: false,
    redirect: false,
    setHeaders: (res, path) =>
      res.setHeader('Cache-Control', HASHED_FILE.test(path) ? IMMUTABLE : 'no-cache'),
  });

  // Rutas del SPA (ej. /productos/3 con F5). Un .js o .css que no existe es
  // de un deploy viejo: 404, no el index.html disfrazado de script.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isPage = req.method === 'GET' || req.method === 'HEAD';
    if (!isPage || BACKEND_PATH.test(req.path) || HASHED_FILE.test(req.path)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile('index.html', { root: publicDir }, (error) => {
      if (error && !res.headersSent) next(error);
    });
  });
}
