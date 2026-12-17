import { jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from './auth.controller';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let app: INestApplication<App>;
  let controller: AuthController;
  const register = jest.fn<() => Promise<{ ok: boolean }>>();
  const login = jest.fn<() => Promise<{ ok: boolean }>>();

  beforeEach(async () => {
    register.mockReset().mockResolvedValue({ ok: true });
    login.mockReset().mockResolvedValue({ ok: true });

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        AuthRateLimitGuard,
        {
          provide: AuthService,
          useValue: { register, login },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('limits login requests to five per minute per IP', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'user@example.com', password: 'invalid' })
        .expect(200);
    }

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'user@example.com', password: 'invalid' })
      .expect(429);
    expect(login).toHaveBeenCalledTimes(5);
  });

  it('limits registration requests to five per minute per IP', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({})
        .expect(201);
    }

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({})
      .expect(429);
    expect(register).toHaveBeenCalledTimes(5);
  });
});
