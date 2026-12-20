import { z } from 'zod';

const INVALID_PHONE_MESSAGE =
  'Ingresá un celular argentino con código de área, sin 0 ni 15 (ej. 341 555-1234)';

/**
 * Teléfono argentino al formato de `wa.me`: solo dígitos, `549` + código de
 * área + número. Acepta `+54 9 341 555-1234`, `0341 15 555-1234`, etc. Null si
 * no es válido. Mismo algoritmo que frontend/src/app/core/phone.ts.
 */
export function normalizeArPhone(raw: string): string | null {
  let national = raw.replace(/\D/g, '').replace(/^00/, '');
  if (national.startsWith('54')) national = national.slice(2).replace(/^9/, '');
  national = national.replace(/^0/, '');

  // Código de área + "15" + número: el 15 sobra en formato internacional. El
  // código de área es de 2 dígitos (11, AMBA), 3 o 4.
  if (national.length === 12) {
    const areaLengths = national.startsWith('11') ? [2] : [3, 4];
    const area = areaLengths.find((length) => national.slice(length, length + 2) === '15');
    if (area) national = national.slice(0, area) + national.slice(area + 2);
  }

  return national.length === 10 && !national.startsWith('0') ? `549${national}` : null;
}

/** Para todo schema que reciba el teléfono de un cliente. */
export const arPhone = z.string().transform((raw, ctx) => {
  const phone = normalizeArPhone(raw);
  if (phone) return phone;
  ctx.addIssue({ code: 'custom', message: INVALID_PHONE_MESSAGE });
  return z.NEVER;
});
