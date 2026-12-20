import type { PipeTransform } from '@nestjs/common';

import { ApiError } from './http.js';

/** El INT de MySQL: un id más grande no puede existir. */
export const MAX_INT = 2_147_483_647;

/** `:id` numérico de la ruta. Uno imposible es un 404, no un error de la base. */
export class IdPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    const id = /^\d{1,10}$/.test(value) ? Number(value) : 0;
    if (id < 1 || id > MAX_INT) throw new ApiError(404, 'Not Found');
    return id;
  }
}
