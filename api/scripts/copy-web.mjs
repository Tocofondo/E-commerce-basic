// Copia el build de Angular a dist/public, que es lo que sirve NestJS.
import { cpSync, rmSync } from 'node:fs';

rmSync('dist/public', { recursive: true, force: true });
cpSync('frontend/dist/E-commerce-basic/browser', 'dist/public', { recursive: true });
