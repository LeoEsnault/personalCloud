import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Transform, Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { DiskService } from './disk.service';

export const CHUNK_SIZE = 4 * 1024 * 1024;
const MAX_FILE_SIZE = 20 * 1024 * 1024 * 1024;

export interface Upload {
  id: string;
  name: string;
  size: number;
  offset: number;
  hashes: string[];
  completed: boolean;
  savedAs?: string;
  finalName?: string;
}

@Injectable()
export class UploadService {
  private readonly active = new Set<string>();

  constructor(private readonly disks: DiskService) {}

  private async storage(diskPath: string, filePath: string) {
    const directory = await this.disks.resolvePath(diskPath, filePath);
    if (!(await fs.promises.stat(directory)).isDirectory()) throw new BadRequestException('Dossier invalide');
    const storage = path.join(directory, '.personalcloud-uploads');
    try {
      await fs.promises.mkdir(storage, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const stat = await fs.promises.lstat(storage);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new ConflictException('Dossier de transfert invalide');
    return { directory, storage };
  }

  private validateId(id: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException('Identifiant de transfert invalide');
    }
  }

  private async writeMetadata(storage: string, upload: Upload) {
    const temporary = path.join(storage, `${upload.id}.${randomUUID()}.tmp`);
    try {
      await fs.promises.writeFile(temporary, JSON.stringify(upload), { flag: 'wx', mode: 0o600 });
      await fs.promises.rename(temporary, path.join(storage, `${upload.id}.json`));
    } finally {
      await fs.promises.unlink(temporary).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  }

  private async readMetadata(storage: string, id: string): Promise<Upload> {
    this.validateId(id);
    try {
      return JSON.parse(await fs.promises.readFile(path.join(storage, `${id}.json`), 'utf8')) as Upload;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundException('Transfert introuvable');
      throw error;
    }
  }

  private async exclusive<T>(id: string, action: () => Promise<T>): Promise<T> {
    if (this.active.has(id)) throw new ConflictException('Transfert déjà en cours');
    this.active.add(id);
    try {
      return await action();
    } finally {
      this.active.delete(id);
    }
  }

  async start(diskPath: string, filePath: string, name: string, size: number) {
    if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/\0]/.test(name)) {
      throw new BadRequestException('Nom de fichier invalide');
    }
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_SIZE) {
      throw new BadRequestException('Taille de fichier invalide ou supérieure à 20 Gio');
    }
    await this.disks.ensureDirectory(diskPath, filePath);
    const { storage } = await this.storage(diskPath, filePath);
    const upload: Upload = { id: randomUUID(), name, size, offset: 0, hashes: [], completed: false };
    const dataPath = path.join(storage, `${upload.id}.part`);
    await fs.promises.writeFile(dataPath, '', { flag: 'wx', mode: 0o600 });
    try {
      await this.writeMetadata(storage, upload);
    } catch (error) {
      await fs.promises.unlink(dataPath);
      throw error;
    }
    return { ...upload, chunkSize: CHUNK_SIZE };
  }

  async direct(diskPath: string, filePath: string, name: string, input: Readable) {
      if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/\0]/.test(name)) {
        throw new BadRequestException('Nom de fichier invalide');
      }
      const { directory, storage } = await this.storage(diskPath, filePath);
      const temporary = path.join(storage, `${randomUUID()}.part`);
      try {
        await pipeline(input, fs.createWriteStream(temporary, { flags: 'wx', mode: 0o600 }));
        if ((input as Readable & { truncated?: boolean }).truncated) throw new BadRequestException('Fichier trop volumineux');
        const extension = path.extname(name);
        const stem = name.slice(0, name.length - extension.length);
        for (let index = 0; index < 10000; index++) {
          const savedAs = index === 0 ? name : `${stem} (${index})${extension}`;
          try {
            await fs.promises.link(temporary, path.join(directory, savedAs));
            return { originalname: name, path: path.join(directory, savedAs) };
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          }
        }
        throw new ConflictException('Impossible de trouver un nom disponible');
      } finally {
        await fs.promises.unlink(temporary).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        });
      }
  }

  async status(diskPath: string, filePath: string, id: string) {
    const { storage } = await this.storage(diskPath, filePath);
    return this.exclusive(id, async () => {
      const upload = await this.readMetadata(storage, id);
      if (!upload.completed) {
        const data = await fs.promises.open(path.join(storage, `${id}.part`), 'r+');
        try {
          const stat = await data.stat();
          if (stat.size < upload.offset) throw new ConflictException('Transfert incomplet sur le serveur');
          if (stat.size > upload.offset) await data.truncate(upload.offset);
        } finally {
          await data.close();
        }
      }
      return { ...upload, chunkSize: CHUNK_SIZE };
    });
  }

  async chunk(diskPath: string, filePath: string, id: string, offset: number, input: Readable) {
    const { storage } = await this.storage(diskPath, filePath);
    return this.exclusive(id, async () => {
      const upload = await this.readMetadata(storage, id);
      if (upload.completed || offset !== upload.offset) throw new ConflictException('Position de transfert incorrecte');
      const expected = Math.min(CHUNK_SIZE, upload.size - upload.offset);
      if (expected <= 0) throw new BadRequestException('Aucun bloc attendu');
      const dataPath = path.join(storage, `${id}.part`);
      const digest = createHash('sha256');
      let received = 0;
      const validator = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          received += chunk.length;
          if (received > expected) return callback(new BadRequestException('Bloc trop volumineux'));
          digest.update(chunk);
          callback(null, chunk);
        },
      });
      try {
        await pipeline(input, validator, fs.createWriteStream(dataPath, { flags: 'r+', start: offset }));
        if (received !== expected || (input as Readable & { truncated?: boolean }).truncated) {
          throw new BadRequestException('Bloc incomplet');
        }
        upload.offset += received;
        upload.hashes.push(digest.digest('hex'));
        await this.writeMetadata(storage, upload);
      } catch (error) {
        await fs.promises.truncate(dataPath, offset);
        throw error;
      }
      return { offset: upload.offset, hash: upload.hashes.at(-1) };
    });
  }

  async complete(diskPath: string, filePath: string, id: string) {
    const { directory, storage } = await this.storage(diskPath, filePath);
    return this.exclusive(id, async () => {
      const upload = await this.readMetadata(storage, id);
      if (upload.completed) {
        await fs.promises.unlink(path.join(storage, `${id}.part`)).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        });
        return upload;
      }
      if (upload.offset !== upload.size) throw new ConflictException('Transfert incomplet');
      const dataPath = path.join(storage, `${id}.part`);
      const extension = path.extname(upload.name);
      const stem = upload.name.slice(0, upload.name.length - extension.length);
      for (let index = 0; index < 10000; index++) {
        const name = upload.finalName || (index === 0 ? upload.name : `${stem} (${index})${extension}`);
        if (!upload.finalName) {
          upload.finalName = name;
          await this.writeMetadata(storage, upload);
        }
        try {
          await fs.promises.link(dataPath, path.join(directory, name));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          const [source, destination] = await Promise.all([
            fs.promises.stat(dataPath), fs.promises.stat(path.join(directory, name)),
          ]);
          if (!source.ino || !destination.ino || source.dev !== destination.dev || source.ino !== destination.ino) {
            delete upload.finalName;
            continue;
          }
        }
        upload.completed = true;
        upload.savedAs = name;
        await this.writeMetadata(storage, upload);
        await fs.promises.unlink(dataPath);
        return upload;
      }
      throw new ConflictException('Impossible de trouver un nom disponible');
    });
  }
}
