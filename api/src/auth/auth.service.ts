import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { z } from 'zod';

import { ApiError } from '../common/http.js';
import { Mailer } from '../common/mailer.js';
import { CONFIG, type AppConfig } from '../config.js';
import { Prisma, type User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma.service.js';
import { normalizeEmail, type registerSchema, type updateProfileSchema } from './auth.schemas.js';
import {
  createToken,
  hashPassword,
  passwordFingerprint,
  readToken,
  type TokenKind,
  verifyPassword,
} from './security.js';

/** Sin 0/O/1/I, para poder dictarlo. */
const REFERRAL_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newReferralCode = (): string =>
  Array.from({ length: 8 }, () => REFERRAL_ALPHABET[randomInt(REFERRAL_ALPHABET.length)]).join('');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Para gastar lo mismo que un login real cuando el email no existe. */
  private readonly dummyHash = hashPassword('timing-equalizer');

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Mailer) private readonly mailer: Mailer,
  ) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  }

  /** Siempre crea un cliente: un admin se promueve en la base (HOSTINGER.md). */
  async register(data: z.output<typeof registerSchema>): Promise<User> {
    const code = data.referral_code?.trim().toUpperCase();
    const referrer = code
      ? await this.prisma.user.findFirst({ where: { referralCode: code, isActive: true } })
      : null;
    try {
      return await this.prisma.user.create({
        data: {
          email: data.email,
          phone: data.phone,
          hashedPassword: await hashPassword(data.password),
          fullName: data.full_name ?? null,
          referralCode: newReferralCode(),
          referredById: referrer?.id ?? null,
        },
      });
    } catch (error) {
      const duplicated =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
      // También puede chocar el código de referido (1 en 10^12): eso es un 500.
      if (duplicated && (await this.findByEmail(data.email))) {
        throw new ApiError(409, 'Ya existe un usuario con ese email');
      }
      throw error;
    }
  }

  /** Null si el email no existe, la contraseña no es o la cuenta está inactiva. */
  async authenticate(email: string, password: string): Promise<User | null> {
    const user = await this.findByEmail(email);
    const matches = await verifyPassword(password, user?.hashedPassword ?? (await this.dummyHash));
    return user && matches && user.isActive ? user : null;
  }

  tokenFor(user: User, kind: TokenKind = 'access'): Promise<string> {
    const claims = { email: user.email, fingerprint: passwordFingerprint(user.hashedPassword) };
    return createToken(kind, claims, this.config.secretKey);
  }

  /** Null si el token no vale o es anterior al último cambio de contraseña. */
  async userFromToken(token: string, kind: TokenKind = 'access'): Promise<User | null> {
    const claims = await readToken(kind, token, this.config.secretKey);
    const user = claims && (await this.findByEmail(claims.email));
    return user && claims.fingerprint === passwordFingerprint(user.hashedPassword) ? user : null;
  }

  async setPassword(user: User, password: string): Promise<User> {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { hashedPassword: await hashPassword(password) },
    });
    this.logger.log(`Contraseña actualizada: usuario ${user.id}`);
    return updated;
  }

  updateProfile(user: User, data: z.output<typeof updateProfileSchema>): Promise<User> {
    return this.prisma.user.update({
      where: { id: user.id },
      // undefined = no tocar. El teléfono es obligatorio: null tampoco lo toca.
      data: { fullName: data.full_name, phone: data.phone ?? undefined },
    });
  }

  /** Sin esperar: el tiempo de respuesta no delata si el email existe. */
  sendPasswordResetInBackground(email: string): void {
    this.sendPasswordReset(email).catch((error: unknown) =>
      this.logger.error('Falló el envío del reseteo de contraseña', error),
    );
  }

  private async sendPasswordReset(email: string): Promise<void> {
    const user = await this.findByEmail(email);
    if (!user) return;
    const link = `${this.config.publicUrl}/reset-password?token=${await this.tokenFor(user, 'password_reset')}`;
    const { storeName } = this.config;
    await this.mailer.send({
      to: user.email,
      subject: `Restablecer tu contraseña - ${storeName}`,
      text:
        `Recibimos un pedido para restablecer tu contraseña en ${storeName}.\n\n` +
        'Hacé click en este link para elegir una nueva contraseña (válido por 30 minutos):\n' +
        `${link}\n\nSi no fuiste vos, ignorá este email.`,
    });
  }
}
