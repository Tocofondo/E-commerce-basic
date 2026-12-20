import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';

import { ApiError, ZodPipe } from '../common/http.js';
import { clientIp, type Limit, RateLimiter } from '../common/rate-limit.js';
import type { User } from '../generated/prisma/client.js';
import { CurrentUser, UserGuard } from './auth.guards.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  normalizeEmail,
  registerSchema,
  resetPasswordSchema,
  tokenRead,
  updateProfileSchema,
  userRead,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import { verifyPassword } from './security.js';

// Generosos por IP (muchos celulares comparten IP pública) y más estrictos
// por email, que es lo que se ataca de verdad.
const LOGIN_IP: Limit = [20, 60];
const LOGIN_EMAIL_FAILURES: Limit = [5, 300];
const REGISTER_IP: Limit = [10, 3600];
const FORGOT_IP: Limit = [10, 3600];
const FORGOT_EMAIL: Limit = [3, 3600];
const CHANGE_PASSWORD_FAILURES: Limit = [5, 300];

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  @Post('register')
  async register(
    @Req() req: Request,
    @Body(new ZodPipe(registerSchema)) body: z.output<typeof registerSchema>,
  ) {
    this.limiter.hit(`register:ip:${clientIp(req)}`, REGISTER_IP);
    return userRead(await this.auth.register(body));
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Req() req: Request,
    @Body(new ZodPipe(loginSchema)) body: z.output<typeof loginSchema>,
  ) {
    const emailKey = `login:email:${normalizeEmail(body.username)}`;
    this.limiter.hit(`login:ip:${clientIp(req)}`, LOGIN_IP);
    this.limiter.ensure(emailKey, LOGIN_EMAIL_FAILURES);

    const user = await this.auth.authenticate(body.username, body.password);
    if (!user) {
      // Por email solo cuentan los fallidos.
      this.limiter.record(emailKey);
      throw new ApiError(401, 'Email o contraseña incorrectos', { 'WWW-Authenticate': 'Bearer' });
    }
    return tokenRead(await this.auth.tokenFor(user));
  }

  @Get('me')
  @UseGuards(UserGuard)
  me(@CurrentUser() user: User) {
    return userRead(user);
  }

  @Patch('me')
  @UseGuards(UserGuard)
  async updateMe(
    @CurrentUser() user: User,
    @Body(new ZodPipe(updateProfileSchema)) body: z.output<typeof updateProfileSchema>,
  ) {
    return userRead(await this.auth.updateProfile(user, body));
  }

  /** Cierra las demás sesiones; devuelve un token nuevo para esta. */
  @Post('change-password')
  @HttpCode(200)
  @UseGuards(UserGuard)
  async changePassword(
    @CurrentUser() user: User,
    @Body(new ZodPipe(changePasswordSchema)) body: z.output<typeof changePasswordSchema>,
  ) {
    const key = `change-password:${user.id}`;
    this.limiter.ensure(key, CHANGE_PASSWORD_FAILURES);
    if (!(await verifyPassword(body.current_password, user.hashedPassword))) {
      this.limiter.record(key);
      throw new ApiError(400, 'La contraseña actual no es correcta');
    }
    const updated = await this.auth.setPassword(user, body.new_password);
    return tokenRead(await this.auth.tokenFor(updated));
  }

  /** Responde igual exista o no el email. */
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(
    @Req() req: Request,
    @Body(new ZodPipe(forgotPasswordSchema)) body: z.output<typeof forgotPasswordSchema>,
  ) {
    this.limiter.hit(`forgot:ip:${clientIp(req)}`, FORGOT_IP);
    this.limiter.hit(`forgot:email:${body.email}`, FORGOT_EMAIL);
    this.auth.sendPasswordResetInBackground(body.email);
    return {
      detail: 'Si el email está registrado, te enviamos un link para restablecer tu contraseña.',
    };
  }

  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(
    @Body(new ZodPipe(resetPasswordSchema)) body: z.output<typeof resetPasswordSchema>,
  ) {
    const user = await this.auth.userFromToken(body.token, 'password_reset');
    if (!user) throw new ApiError(400, 'El link de reseteo es inválido o expiró');
    await this.auth.setPassword(user, body.new_password);
    return { detail: 'Contraseña actualizada' };
  }
}
