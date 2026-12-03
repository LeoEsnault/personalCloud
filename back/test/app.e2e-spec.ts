import { Test, TestingModule } from '@nestjs/testing';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';
import { DiskService } from './../src/diskManagement/disk.service';

function getToken(responseBody: string): string {
  const body: unknown = JSON.parse(responseBody);
  if (
    !body ||
    typeof body !== 'object' ||
    !('token' in body) ||
    typeof body.token !== 'string'
  ) {
    throw new Error('Token absent de la réponse');
  }
  return body.token;
}

describe('AppController (e2e)', () => {
  let app: NestFastifyApplication;
  const originalUsername = process.env.AUTH_USERNAME;
  const originalPassword = process.env.AUTH_PASSWORD;

  beforeEach(async () => {
    process.env.AUTH_USERNAME = 'test-user';
    process.env.AUTH_PASSWORD = 'test-password';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DiskService)
      .useValue({ getAvailableDisks: jest.fn().mockResolvedValue(['disk']) })
      .compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterEach(async () => {
    if (app) await app.close();
    jest.restoreAllMocks();
    if (originalUsername === undefined) delete process.env.AUTH_USERNAME;
    else process.env.AUTH_USERNAME = originalUsername;
    if (originalPassword === undefined) delete process.env.AUTH_PASSWORD;
    else process.env.AUTH_PASSWORD = originalPassword;
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('refuse les identifiants absents ou incorrects', async () => {
    await request(app.getHttpServer()).post('/auth/login').send({}).expect(401);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'test-user', password: 'wrong' })
      .expect(401);
  });

  it('protège les routes disque, vérifie la session et révoque le jeton', async () => {
    const server = app.getHttpServer();
    const paths = [
      '/disk/getDisk',
      '/disk/getFiles',
      '/disk/getFileContenu',
      '/disk/streamFile',
      '/disk/downloadFolderAsZip',
    ];
    for (const path of paths) await request(server).get(path).expect(401);
    await request(server).post('/disk/uploadFiles').expect(401);
    await request(server)
      .get('/auth/session')
      .set('Authorization', 'Bearer invalid')
      .expect(401);

    const login = await request(server)
      .post('/auth/login')
      .send({ username: 'test-user', password: 'test-password' })
      .expect(201);
    const token = getToken(login.text);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    await request(server)
      .get('/auth/session')
      .auth(token, { type: 'bearer' })
      .expect(200);
    await request(server)
      .get('/disk/getDisk')
      .auth(token, { type: 'bearer' })
      .expect(200, ['disk']);
    await request(server)
      .post('/auth/logout')
      .auth(token, { type: 'bearer' })
      .expect(201);
    await request(server)
      .get('/disk/getDisk')
      .auth(token, { type: 'bearer' })
      .expect(401);
  });

  it('refuse un jeton expiré', async () => {
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'test-user', password: 'test-password' })
      .expect(201);
    clock.mockReturnValue(now + 60 * 60 * 1000);
    await request(app.getHttpServer())
      .get('/disk/getDisk')
      .auth(getToken(login.text), { type: 'bearer' })
      .expect(401);
  });
});
