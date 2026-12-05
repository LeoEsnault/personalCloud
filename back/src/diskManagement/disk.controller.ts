import {
  BadRequestException, Body, Controller, Get, Param, Post, Query, Req, Res,
  UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { lookup } from 'mime-types';
import { FastifyReply, FastifyRequest } from 'fastify';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { DiskService } from './disk.service';
import { CHUNK_SIZE, UploadService } from './upload.service';
import '@fastify/multipart';

@Controller('disk')
export class DiskController {
  private readonly tickets = new Map<string, { token: string; diskPath: string; filePath: string; expires: number }>();

  constructor(
    private readonly diskService: DiskService,
    private readonly uploads: UploadService,
    private readonly auth: AuthService,
  ) {}

  @Get('getDisk')
  @UseGuards(AuthGuard)
  getAvailableDisks() {
    return this.diskService.getAvailableDisks();
  }

  @Get('getFiles')
  @UseGuards(AuthGuard)
  getFiles(@Query('diskPath') diskPath: string) {
    return this.diskService.getFiles(diskPath);
  }

  @Get('getFileContenu')
  @UseGuards(AuthGuard)
  getFileContenu(@Query('diskPath') diskPath: string, @Query('filePath') filePath: string) {
    return this.diskService.getFileContenu(diskPath, filePath);
  }

  private async sendFile(diskPath: string, filePath: string, req: FastifyRequest, res: FastifyReply) {
    const fullPath = await this.diskService.resolvePath(diskPath, filePath);
    const stat = await fs.promises.stat(fullPath);
    if (!stat.isFile()) throw new BadRequestException('Fichier invalide');
    res.header('Content-Type', lookup(fullPath) || 'application/octet-stream');
    res.header('Accept-Ranges', 'bytes');
    res.header('Cache-Control', 'private, no-store');
    res.header('Referrer-Policy', 'no-referrer');
    const range = req.headers.range;
    if (!range) {
      res.header('Content-Length', stat.size);
      return res.send(fs.createReadStream(fullPath));
    }
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2]) || stat.size === 0) {
      return res.code(416).header('Content-Range', `bytes */${stat.size}`).send();
    }
    let start = match[1] ? Number(match[1]) : Math.max(0, stat.size - Number(match[2]));
    let end = match[1] && match[2] ? Number(match[2]) : stat.size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= stat.size || start > end ||
        (!match[1] && Number(match[2]) === 0)) {
      return res.code(416).header('Content-Range', `bytes */${stat.size}`).send();
    }
    end = Math.min(end, stat.size - 1);
    res.code(206).headers({
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': end - start + 1,
    });
    return res.send(fs.createReadStream(fullPath, { start, end }));
  }

  @Get('streamFile')
  @UseGuards(AuthGuard)
  streamFile(@Query('diskPath') diskPath: string, @Query('filePath') filePath: string, @Req() req: FastifyRequest, @Res() res: FastifyReply) {
    return this.sendFile(diskPath, filePath, req, res);
  }

  @Post('mediaTicket')
  @UseGuards(AuthGuard)
  async mediaTicket(@Body() body: { diskPath: string; filePath: string }, @Req() req: FastifyRequest) {
    await this.diskService.resolvePath(body.diskPath, body.filePath);
    const now = Date.now();
    for (const [key, value] of this.tickets) if (value.expires <= now) this.tickets.delete(key);
    const ticket = randomBytes(32).toString('hex');
    this.tickets.set(ticket, {
      token: req.headers.authorization!.slice(7),
      diskPath: body.diskPath,
      filePath: body.filePath,
      expires: now + 60 * 60 * 1000,
    });
    return { ticket };
  }

  @Get('media')
  media(@Query('ticket') ticket: string, @Req() req: FastifyRequest, @Res() res: FastifyReply) {
    const entry = this.tickets.get(ticket);
    if (!entry || entry.expires <= Date.now() || !this.auth.validate(entry.token)) {
      if (ticket) this.tickets.delete(ticket);
      throw new UnauthorizedException('Accès au média expiré');
    }
    return this.sendFile(entry.diskPath, entry.filePath, req, res);
  }

  @Get('thumbnail')
  @UseGuards(AuthGuard)
  async thumbnail(@Query('diskPath') diskPath: string, @Query('filePath') filePath: string, @Query('preview') preview: string, @Res() res: FastifyReply) {
    const image = await this.diskService.thumbnail(diskPath, filePath, preview === '1');
    return res.headers({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-cache' }).send(image);
  }

  @Get('downloadFolderAsZip')
  @UseGuards(AuthGuard)
  async downloadFolderAsZip(@Query('diskPath') diskPath: string, @Query('folderPath') folderPath: string, @Res() res: FastifyReply) {
    const fullPath = await this.diskService.resolvePath(diskPath, folderPath);
    const zip = await this.diskService.downloadFolderAsZip(fullPath);
    return res.headers({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(path.basename(fullPath))}.zip"`,
      'Content-Length': zip.length,
    }).send(zip);
  }

  @Post('uploadFiles')
  @UseGuards(AuthGuard)
  async uploadFiles(@Query('diskPath') diskPath: string, @Query('filePath') filePath: string, @Req() req: FastifyRequest) {
    const saved: { originalname: string; path: string }[] = [];
    for await (const part of req.files()) {
      try {
        saved.push(await this.uploads.direct(diskPath, filePath || '', part.filename, part.file));
      } catch (error) {
        part.file.resume();
        throw error;
      }
    }
    if (!saved.length) throw new BadRequestException('Fichiers manquants');
    return saved;
  }

  @Post('uploads')
  @UseGuards(AuthGuard)
  startUpload(@Body() body: { diskPath: string; filePath: string; name: string; size: number }) {
    return this.uploads.start(body.diskPath, body.filePath, body.name, body.size);
  }

  @Get('uploads/:id')
  @UseGuards(AuthGuard)
  uploadStatus(@Param('id') id: string, @Query('diskPath') diskPath: string, @Query('filePath') filePath: string) {
    return this.uploads.status(diskPath, filePath || '', id);
  }

  @Post('uploads/:id/chunk')
  @UseGuards(AuthGuard)
  async uploadChunk(@Param('id') id: string, @Query('diskPath') diskPath: string, @Query('filePath') filePath: string,
    @Query('offset') offset: string, @Req() req: FastifyRequest) {
    if (!/^\d+$/.test(offset || '')) throw new BadRequestException('Position invalide');
    const part = await req.file({ limits: { fileSize: CHUNK_SIZE + 1, files: 1 } });
    if (!part) throw new BadRequestException('Bloc manquant');
    try {
      return await this.uploads.chunk(diskPath, filePath || '', id, Number(offset), part.file);
    } catch (error) {
      part.file.resume();
      throw error;
    }
  }

  @Post('uploads/:id/complete')
  @UseGuards(AuthGuard)
  completeUpload(@Param('id') id: string, @Query('diskPath') diskPath: string, @Query('filePath') filePath: string) {
    return this.uploads.complete(diskPath, filePath || '', id);
  }
}
