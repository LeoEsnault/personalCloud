import { BadRequestException, ForbiddenException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { getDiskInfo } from 'node-disk-info';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createHash, randomUUID } from 'crypto';
import * as AdmZip from 'adm-zip';
const sharp: typeof import('sharp').default = require('sharp');

const convertHeic = require('heic-convert') as (options: {
  buffer: Buffer;
  format: 'JPEG';
  quality: number;
}) => Promise<ArrayBuffer>;

@Injectable()
export class DiskService {
  private disks: Awaited<ReturnType<typeof getDiskInfo>> = [];
  private disksFetchedAt = 0;
  private readonly cachePath = path.join(os.tmpdir(), `personalcloud-thumbnails-${process.getuid?.() ?? 'user'}`);

  private async prepareCache() {
    try {
      await fs.promises.mkdir(this.cachePath, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const stat = await fs.promises.lstat(this.cachePath);
    if (!stat.isDirectory() || stat.isSymbolicLink() ||
        (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))) {
      throw new ForbiddenException('Cache des miniatures non sécurisé');
    }
  }

  async getAvailableDisks() {
    try {
      this.disks = await getDiskInfo();
      this.disksFetchedAt = Date.now();
      return this.disks;
    } catch {
      throw new InternalServerErrorException('Impossible de lire les disques du serveur');
    }
  }

  private async diskRoot(diskPath: string): Promise<string> {
    if (!diskPath || typeof diskPath !== 'string') throw new BadRequestException('Disque manquant');
    if (Date.now() - this.disksFetchedAt > 10000) await this.getAvailableDisks();
    if (!this.disks.some((disk) => disk.mounted === diskPath)) {
      throw new ForbiddenException('Disque non autorisé');
    }
    return fs.promises.realpath(diskPath);
  }

  private relativeParts(filePath = ''): string[] {
    if (typeof filePath !== 'string' || filePath.includes('\\') || filePath.includes('\0')) {
      throw new BadRequestException('Chemin invalide');
    }
    const parts = filePath.split('/').filter(Boolean);
    if (parts.some((part) => part === '.' || part === '..' || part === '.personalcloud-uploads')) {
      throw new ForbiddenException('Chemin interdit');
    }
    return parts;
  }

  private async assertInside(root: string, target: string) {
    const relative = path.relative(root, target);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new ForbiddenException('Chemin hors du disque');
    }
    const [rootStat, targetStat] = await Promise.all([fs.promises.stat(root), fs.promises.stat(target)]);
    if (rootStat.dev !== targetStat.dev) throw new ForbiddenException('Chemin sur un autre disque');
  }

  async resolvePath(diskPath: string, filePath = ''): Promise<string> {
    const root = await this.diskRoot(diskPath);
    const target = await fs.promises.realpath(path.join(root, ...this.relativeParts(filePath)));
    await this.assertInside(root, target);
    return target;
  }

  async ensureDirectory(diskPath: string, filePath = ''): Promise<string> {
    const root = await this.diskRoot(diskPath);
    let current = root;
    for (const part of this.relativeParts(filePath)) {
      const next = path.join(current, part);
      try {
        await fs.promises.mkdir(next);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
      current = await fs.promises.realpath(next);
      await this.assertInside(root, current);
      if (!(await fs.promises.stat(current)).isDirectory()) throw new BadRequestException('Dossier invalide');
    }
    return current;
  }

  async getFiles(diskPath: string) {
    return this.getFileContenu(diskPath, '');
  }

  async getFileContenu(diskPath: string, filePath: string) {
    const directory = await this.resolvePath(diskPath, filePath);
    return (await fs.promises.readdir(directory)).filter((name) => name !== '.personalcloud-uploads');
  }

  async thumbnail(diskPath: string, filePath: string, preview = false): Promise<Buffer> {
    const file = await this.resolvePath(diskPath, filePath);
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) throw new BadRequestException('Fichier invalide');
    const key = createHash('sha256').update(`${file}\0${stat.size}\0${stat.mtimeMs}\0${preview}`).digest('hex');
    await this.prepareCache();
    const cached = path.join(this.cachePath, `${key}.jpg`);
    try {
      return await fs.promises.readFile(cached);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    let input: string | Buffer = file;
    if (/\.(heic|heif)$/i.test(file)) {
      if (stat.size > 100 * 1024 * 1024) throw new BadRequestException('Image HEIC supérieure à 100 Mio');
      const original = await fs.promises.readFile(file);
      input = Buffer.from(await convertHeic({ buffer: original, format: 'JPEG', quality: 0.9 }));
    }
    const image = await sharp(input, { limitInputPixels: 100_000_000 })
      .rotate()
      .resize({ width: preview ? 2048 : 300, height: preview ? 2048 : 300, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: preview ? 85 : 75 })
      .toBuffer();
    const temporary = path.join(this.cachePath, `${randomUUID()}.tmp`);
    try {
      await fs.promises.writeFile(temporary, image, { flag: 'wx', mode: 0o600 });
      await fs.promises.rename(temporary, cached);
    } finally {
      await fs.promises.unlink(temporary).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    return image;
  }

  async downloadFolderAsZip(fullPath: string): Promise<Buffer> {
    const zip = new AdmZip();
    const device = (await fs.promises.stat(fullPath)).dev;
    const inspect = async (directory: string) => {
      for (const entry of await fs.promises.readdir(directory, { withFileTypes: true })) {
        if (entry.name === '.personalcloud-uploads') continue;
        if (entry.isSymbolicLink()) throw new ForbiddenException('Les archives contenant des liens symboliques ne sont pas autorisées');
        const entryPath = path.join(directory, entry.name);
        if ((await fs.promises.stat(entryPath)).dev !== device) throw new ForbiddenException('Archive contenant un autre disque');
        if (entry.isDirectory()) {
          zip.addFile(`${path.relative(fullPath, entryPath).split(path.sep).join('/')}/`, Buffer.alloc(0));
          await inspect(entryPath);
        } else if (entry.isFile()) {
          zip.addLocalFile(entryPath, path.relative(fullPath, directory).split(path.sep).join('/'));
        }
      }
    };
    await inspect(fullPath);
    return zip.toBuffer();
  }
}
