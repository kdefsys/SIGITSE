import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const frontendOrigin =
    process.env.FRONTEND_ORIGIN ??
    (process.env.NODE_ENV === 'production' ? undefined : 'http://localhost:5173');
  if (!frontendOrigin) {
    throw new Error('FRONTEND_ORIGIN must be configured for production.');
  }

  const parsedFrontendOrigin = new URL(frontendOrigin);
  const isLoopback =
    parsedFrontendOrigin.hostname === 'localhost' ||
    parsedFrontendOrigin.hostname === '127.0.0.1' ||
    parsedFrontendOrigin.hostname === '[::1]';
  const allowInsecureLoopback =
    process.env.NODE_ENV !== 'production' &&
    isLoopback &&
    parsedFrontendOrigin.protocol === 'http:';
  if (
    parsedFrontendOrigin.protocol !== 'https:' &&
    !allowInsecureLoopback
  ) {
    throw new Error('The frontend origin must use HTTPS except in local development.');
  }

  const rawTrustProxy = process.env.TRUST_PROXY?.trim();
  if (rawTrustProxy) {
    const parsedHops = Number(rawTrustProxy);
    const expressApp = app.getHttpAdapter().getInstance() as {
      set: (setting: string, value: unknown) => void;
    };
    expressApp.set(
      'trust proxy',
      Number.isInteger(parsedHops) && parsedHops > 0 ? parsedHops : 1,
    );
  }

  app.enableCors({
    origin: parsedFrontendOrigin.origin,
  });

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Validación global de DTOs con sanitización de campos extras
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Removemos las propiedades no definidas en los DTOs
      forbidNonWhitelisted: true, // Lanzamos error si se envían propiedades no permitidas
      transform: true, // Transformamos tipos automáticamente (ej. string a number)
    }),
  );

  const rawPort = process.env.PORT ?? '3000';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: ${rawPort}`);
  }

  await app.listen(port, '0.0.0.0');
}
void bootstrap().catch((error: unknown) => {
  console.error('No se pudo iniciar SIGITSE backend', error);
  process.exit(1);
});
