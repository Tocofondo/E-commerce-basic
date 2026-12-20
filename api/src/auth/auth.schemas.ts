import { z } from 'zod';

import { arPhone } from '../common/phone.js';
import type { User } from '../generated/prisma/client.js';

/** Emails siempre en minúsculas: la tabla `users` además lo exige. */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export const emailField = z.string().transform(normalizeEmail).pipe(z.email().max(255));
const newPassword = z.string().min(8).max(128);
const fullName = z.string().max(255).nullish();

// Sin `role`: el registro público siempre crea "customer".
export const registerSchema = z.object({
  email: emailField,
  phone: arPhone,
  password: newPassword,
  full_name: fullName,
  // Uno inválido se ignora: un link mal copiado no traba el registro.
  referral_code: z.string().max(16).nullish(),
});

// Form-encoded, `username` = email (formato OAuth2 del backend original).
export const loginSchema = z.object({
  username: z.string().max(255),
  password: z.string().max(1024),
});

/** Solo se toca lo que viene; `full_name: null` lo borra. */
export const updateProfileSchema = z.object({ full_name: fullName, phone: arPhone.nullish() });

export const changePasswordSchema = z.object({
  current_password: z.string().max(1024),
  new_password: newPassword,
});

export const forgotPasswordSchema = z.object({ email: emailField });

export const resetPasswordSchema = z.object({ token: z.string(), new_password: newPassword });

export const userRead = (user: User) => ({
  id: user.id,
  email: user.email,
  phone: user.phone,
  full_name: user.fullName,
  role: user.role,
  is_active: user.isActive,
  referral_code: user.referralCode,
});

export const tokenRead = (token: string) => ({ access_token: token, token_type: 'bearer' });
