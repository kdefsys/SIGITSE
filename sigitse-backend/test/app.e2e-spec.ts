import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  const findUserById = jest.fn<
    (args: { where: { id: number } }) => Promise<{
      id: number;
      email: string;
      role: Role;
    } | null>
  >();

  beforeEach(async () => {
    findUserById.mockReset();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ user: { findUnique: findUserById } })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('/itse (GET) requires authentication', () => {
    return request(app.getHttpServer()).get('/itse').expect(401);
  });

  it('/itse/drafts (POST) requires authentication', () => {
    return request(app.getHttpServer()).post('/itse/drafts').send({}).expect(401);
  });

  it('/itse/drafts (GET) requires authentication', () => {
    return request(app.getHttpServer()).get('/itse/drafts').expect(401);
  });

  it('/itse/inspectors (GET) requires authentication', () => {
    return request(app.getHttpServer()).get('/itse/inspectors').expect(401);
  });

  it('/itse/inspectors/1/schedule (GET) requires authentication', () => {
    return request(app.getHttpServer())
      .get('/itse/inspectors/1/schedule')
      .expect(401);
  });

  it('/itse/1/cargo/download (GET) requires authentication', () => {
    return request(app.getHttpServer()).get('/itse/1/cargo/download').expect(401);
  });

  it('/itse/1/document-requirement (POST) requires authentication', () => {
    return request(app.getHttpServer())
      .post('/itse/1/document-requirement')
      .send({})
      .expect(401);
  });

  it('/itse/1/inspection-draft (PUT) requires authentication', () => {
    return request(app.getHttpServer())
      .put('/itse/1/inspection-draft')
      .send({})
      .expect(401);
  });

  it('/itse/1/inspection-photos (POST) requires authentication', () => {
    return request(app.getHttpServer())
      .post('/itse/1/inspection-photos')
      .expect(401);
  });

  it('/itse/1/technical-report (POST) requires authentication', () => {
    return request(app.getHttpServer())
      .post('/itse/1/technical-report')
      .expect(401);
  });

  it('/itse/1/technical-report/download (GET) requires authentication', () => {
    return request(app.getHttpServer())
      .get('/itse/1/technical-report/download')
      .expect(401);
  });

  it('/itse/1/conclusion/download (GET) requires authentication', () => {
    return request(app.getHttpServer())
      .get('/itse/1/conclusion/download')
      .expect(401);
  });

  it('/itse/1/certificate/download (GET) requires authentication', () => {
    return request(app.getHttpServer())
      .get('/itse/1/certificate/download')
      .expect(401);
  });

  it('/admin/users (GET) requires authentication', () => {
    return request(app.getHttpServer()).get('/admin/users').expect(401);
  });

  it('/itse/1/lifting/documents, /respond, /verification-mode, and /resolve require authentication', async () => {
    await request(app.getHttpServer())
      .post('/itse/1/lifting/documents')
      .expect(401);
    await request(app.getHttpServer())
      .post('/itse/1/lifting/respond')
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .post('/itse/1/lifting/verification-mode')
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .post('/itse/1/lifting/resolve')
      .send({})
      .expect(401);
  });

  it('rejects inspector calling administrado lifting respond over HTTP', async () => {
    findUserById.mockResolvedValue({
      id: 7,
      email: 'inspector@example.com',
      role: Role.INSPECTOR,
    });
    const token = await app.get(JwtService).signAsync({ sub: 7 });

    await request(app.getHttpServer())
      .post('/itse/1/lifting/respond')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(403);
  });

  it('rejects an administrado trying to classify risk over HTTP', async () => {
    findUserById.mockResolvedValue({
      id: 7,
      email: 'administered@example.com',
      role: Role.ADMINISTRADO,
    });
    const token = await app.get(JwtService).signAsync({ sub: 7 });

    await request(app.getHttpServer())
      .patch('/itse/1/classify-risk')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(403);
  });

  it('rejects an inspector trying to issue a document review over HTTP', async () => {
    findUserById.mockResolvedValue({
      id: 7,
      email: 'inspector@example.com',
      role: Role.INSPECTOR,
    });
    const token = await app.get(JwtService).signAsync({ sub: 7 });

    await request(app.getHttpServer())
      .patch('/itse/1/review')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(403);
  });

  it('/itse/1/visits/1/suspend and suspension-acta/download enforce auth and inspector role', async () => {
    await request(app.getHttpServer())
      .post('/itse/1/visits/1/suspend')
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .get('/itse/1/visits/1/suspension-acta/download')
      .expect(401);

    findUserById.mockResolvedValue({
      id: 8,
      email: 'funcionario@example.com',
      role: Role.FUNCIONARIO,
    });
    const funcionarioToken = await app.get(JwtService).signAsync({ sub: 8 });
    await request(app.getHttpServer())
      .post('/itse/1/visits/1/suspend')
      .set('Authorization', `Bearer ${funcionarioToken}`)
      .send({
        cause: 'COMPLEJIDAD_ESTABLECIMIENTO',
        detail: 'Detalle válido de prueba con más de diez caracteres.',
      })
      .expect(403);
  });

  it('/itse/1/inspection-sync/* and sync-conflicts dismiss enforce auth and role guards', async () => {
    await request(app.getHttpServer())
      .post('/itse/1/inspection-sync/draft')
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .post('/itse/1/inspection-sync/photos')
      .expect(401);
    await request(app.getHttpServer())
      .post('/itse/1/sync-conflicts/1/dismiss')
      .send({})
      .expect(401);

    findUserById.mockResolvedValue({
      id: 7,
      email: 'inspector@example.com',
      role: Role.INSPECTOR,
    });
    const inspectorToken = await app.get(JwtService).signAsync({ sub: 7 });
    await request(app.getHttpServer())
      .post('/itse/1/sync-conflicts/1/dismiss')
      .set('Authorization', `Bearer ${inspectorToken}`)
      .send({ note: 'Intento no autorizado' })
      .expect(403);
  });

  afterEach(async () => {
    await app.close();
  });
});
