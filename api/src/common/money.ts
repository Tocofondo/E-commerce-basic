import { z } from 'zod';

/** Monto en pesos, para una columna DECIMAL(12, 2). En el JSON viaja como número. */
export const money = z
  .number()
  .min(0)
  .max(9_999_999_999.99)
  .refine((amount) => Number(amount.toFixed(2)) === amount, 'El monto admite hasta 2 decimales');
