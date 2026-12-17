import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 5;
const MAX_TRACKED_KEYS = 10_000;

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly attempts = new Map<string, { count: number; resetAt: number }>();

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const now = Date.now();

    for (const [key, attempt] of this.attempts) {
      if (attempt.resetAt > now) {
        break;
      }
      this.attempts.delete(key);
    }

    const key = `${request.ip ?? 'unknown'}:${request.path}`;
    const attempt = this.attempts.get(key);
    if (attempt && attempt.resetAt > now) {
      if (attempt.count >= MAX_REQUESTS) {
        response.setHeader(
          'Retry-After',
          Math.ceil((attempt.resetAt - now) / 1000).toString(),
        );
        throw new HttpException(
          'Demasiados intentos. Espera un minuto antes de volver a intentarlo.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      attempt.count += 1;
    } else {
      if (this.attempts.size >= MAX_TRACKED_KEYS) {
        response.setHeader('Retry-After', Math.ceil(WINDOW_MS / 1000).toString());
        throw new HttpException(
          'El servicio está recibiendo demasiados intentos. Vuelve a probar en un minuto.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      this.attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    }

    return true;
  }
}
