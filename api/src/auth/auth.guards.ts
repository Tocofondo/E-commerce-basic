import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

import { ApiError } from '../common/http.js';
import type { User } from '../generated/prisma/client.js';
import { AuthService } from './auth.service.js';

type AuthedRequest = Request & { user?: User };

/** Exige una sesión válida y deja el usuario en `@CurrentUser()`. */
@Injectable()
export class UserGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    const user = token ? await this.auth.userFromToken(token) : null;
    if (!user) {
      throw new ApiError(401, 'No se pudo validar las credenciales', {
        'WWW-Authenticate': 'Bearer',
      });
    }
    if (!user.isActive) throw new ApiError(400, 'Usuario inactivo');
    req.user = user;
    return true;
  }
}

/** Para todo endpoint de administración. */
@Injectable()
export class AdminGuard extends UserGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (req.user?.role !== 'admin') {
      throw new ApiError(403, 'Se requieren permisos de administrador');
    }
    return true;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthedRequest>().user,
);
