import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import multipart from '@fastify/multipart';
import { getDiskInfo } from 'node-disk-info';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
const sharp: typeof import('sharp').default = require('sharp');
import { InjectOptions, Response } from 'light-my-request';
import { AuthService } from '../auth/auth.service';
import { DiskModule } from './disk.module';
import { DiskService } from './disk.service';
import { UploadService } from './upload.service';

jest.mock('node-disk-info', () => ({ getDiskInfo: jest.fn() }));

describe('Disk transfers', () => {
  let app: NestFastifyApplication;
  let temporary: string;
  let root: string;
  let authenticated: boolean;
  const token = 'a'.repeat(64);
  const headers = { authorization: `Bearer ${token}` };
  const query = (filePath = '') => new URLSearchParams({ diskPath: root, filePath }).toString();

  beforeEach(async () => {
    temporary = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'personalcloud-test-'));
    root = path.join(temporary, 'disk');
    await fs.promises.mkdir(root);
    jest.mocked(getDiskInfo).mockResolvedValue([{ mounted: root }] as Awaited<ReturnType<typeof getDiskInfo>>);
    authenticated = true;
    const module = await Test.createTestingModule({ imports: [DiskModule] })
      .overrideProvider(AuthService)
      .useValue({ validate: (value: string) => value === token && authenticated })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.register(multipart, { limits: { fileSize: 20 * 1024 * 1024 * 1024 } });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterEach(async () => {
    await app.close();
    await fs.promises.rm(temporary, { recursive: true, force: true });
  });

  const inject = async (options: InjectOptions): Promise<Response> =>
    app.getHttpAdapter().getInstance().inject(options);

  it('rejects unknown disks, traversal, and symlinks outside the selected disk', async () => {
    await fs.promises.writeFile(path.join(temporary, 'outside.txt'), 'private');
    await fs.promises.symlink(path.join(temporary, 'outside.txt'), path.join(root, 'link.txt'));
    for (const filePath of ['../outside.txt', 'link.txt']) {
      const response = await inject({ method: 'GET', url: `/disk/streamFile?${query(filePath)}`, headers });
      expect(response.statusCode).toBe(403);
    }
    const response = await inject({
      method: 'GET',
      url: `/disk/getFiles?${new URLSearchParams({ diskPath: temporary })}`,
      headers,
    });
    expect(response.statusCode).toBe(403);
  });

  it('resumes checked chunks and preserves an existing file on completion', async () => {
    await fs.promises.mkdir(path.join(root, 'photos'));
    await fs.promises.writeFile(path.join(root, 'photos', 'photo.jpg'), 'existing');
    const original = Buffer.concat([Buffer.alloc(4 * 1024 * 1024, 17), Buffer.from('final')]);
    const start = await inject({
      method: 'POST', url: '/disk/uploads', headers,
      payload: { diskPath: root, filePath: 'photos', name: 'photo.jpg', size: original.length },
    });
    expect(start.statusCode).toBe(201);
    const { id, chunkSize } = start.json();
    const sendChunk = async (offset: number, data: Buffer) => {
      const boundary = 'personalcloud-test-boundary';
      return inject({
        method: 'POST',
        url: `/disk/uploads/${id}/chunk?${query('photos')}&offset=${offset}`,
        headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: Buffer.concat([
          Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="chunk"\r\nContent-Type: application/octet-stream\r\n\r\n`),
          data,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]),
      });
    };
    const first = original.subarray(0, chunkSize);
    expect((await sendChunk(0, Buffer.from('short'))).statusCode).toBe(400);
    const beforeRetry = await inject({ method: 'GET', url: `/disk/uploads/${id}?${query('photos')}`, headers });
    expect(beforeRetry.json().offset).toBe(0);
    expect((await sendChunk(99, Buffer.alloc(32768))).statusCode).toBe(409);
    const uploaded = await sendChunk(0, first);
    expect(uploaded.statusCode).toBe(201);
    expect(uploaded.json()).toEqual({ offset: chunkSize, hash: createHash('sha256').update(first).digest('hex') });

    const partialPath = path.join(root, 'photos', '.personalcloud-uploads', `${id}.part`);
    await fs.promises.appendFile(partialPath, 'interrupted');
    const resumedService = new UploadService(new DiskService());
    const status = await resumedService.status(root, 'photos', id);
    expect(status.offset).toBe(chunkSize);
    expect((await fs.promises.stat(partialPath)).size).toBe(chunkSize);
    const last = await sendChunk(chunkSize, original.subarray(chunkSize));
    expect(last.statusCode).toBe(201);
    const complete = await inject({ method: 'POST', url: `/disk/uploads/${id}/complete?${query('photos')}`, headers });
    expect(complete.json().savedAs).toBe('photo (1).jpg');
    expect(await fs.promises.readFile(path.join(root, 'photos', 'photo.jpg'), 'utf8')).toBe('existing');
    expect((await fs.promises.readFile(path.join(root, 'photos', 'photo (1).jpg'))).equals(original)).toBe(true);
    expect((await inject({ method: 'POST', url: `/disk/uploads/${id}/complete?${query('photos')}`, headers })).json().savedAs).toBe('photo (1).jpg');
  });

  it('finishes an upload after a crash between linking the file and recording completion', async () => {
    const service = new UploadService(new DiskService());
    const upload = await service.start(root, 'nested', 'empty.txt', 0);
    const storage = path.join(root, 'nested', '.personalcloud-uploads');
    const metadataPath = path.join(storage, `${upload.id}.json`);
    const metadata = JSON.parse(await fs.promises.readFile(metadataPath, 'utf8'));
    metadata.finalName = 'empty.txt';
    await fs.promises.writeFile(metadataPath, JSON.stringify(metadata));
    await fs.promises.link(path.join(storage, `${upload.id}.part`), path.join(root, 'nested', 'empty.txt'));
    const result = await service.complete(root, 'nested', upload.id);
    expect(result.savedAs).toBe('empty.txt');
    expect(await fs.promises.readdir(path.join(root, 'nested'))).toEqual(['.personalcloud-uploads', 'empty.txt']);
  });

  it('serves authenticated byte ranges and invalidates media tickets on logout', async () => {
    await fs.promises.writeFile(path.join(root, 'clip.mp4'), '0123456789');
    const ticketResponse = await inject({
      method: 'POST', url: '/disk/mediaTicket', headers,
      payload: { diskPath: root, filePath: 'clip.mp4' },
    });
    const { ticket } = ticketResponse.json();
    const response = await inject({ method: 'GET', url: `/disk/media?ticket=${ticket}`, headers: { range: 'bytes=2-4' } });
    expect(response.statusCode).toBe(206);
    expect(response.headers['content-range']).toBe('bytes 2-4/10');
    expect(response.body).toBe('234');
    expect((await inject({ method: 'GET', url: `/disk/media?ticket=${ticket}`, headers: { range: 'bytes=99-' } })).statusCode).toBe(416);
    authenticated = false;
    expect((await inject({ method: 'GET', url: `/disk/media?ticket=${ticket}` })).statusCode).toBe(401);
  });

  it('creates a small thumbnail and refuses archives with symlinks', async () => {
    const imagePath = path.join(root, 'large.png');
    await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#ff00aa' } }).png().toFile(imagePath);
    const response = await inject({ method: 'GET', url: `/disk/thumbnail?${query('large.png')}`, headers });
    expect(response.statusCode).toBe(200);
    expect((await sharp(response.rawPayload).metadata()).width).toBe(300);
    await fs.promises.symlink(path.join(temporary, 'outside'), path.join(root, 'link'));
    const zip = await inject({ method: 'GET', url: `/disk/downloadFolderAsZip?${new URLSearchParams({ diskPath: root, folderPath: '' })}`, headers });
    expect(zip.statusCode).toBe(403);
    const stat = await fs.promises.stat(imagePath);
    const key = createHash('sha256').update(`${await fs.promises.realpath(imagePath)}\0${stat.size}\0${stat.mtimeMs}\0false`).digest('hex');
    await fs.promises.unlink(path.join(os.tmpdir(), `personalcloud-thumbnails-${process.getuid?.() ?? 'user'}`, `${key}.jpg`));
  });
});
