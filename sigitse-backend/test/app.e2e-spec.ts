import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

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

  afterEach(async () => {
    await app.close();
  });
});
