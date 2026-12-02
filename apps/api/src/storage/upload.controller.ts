import {
  Controller,
  Post,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as path from 'path';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { STORAGE_SERVICE } from './storage.interface.js';
import type { IStorageService, UploadedFile as IUploadedFile } from './storage.interface.js';

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
const IMAGE_MAX_SIZE = 10 * 1024 * 1024; // 10MB
const PDF_MAX_SIZE = 20 * 1024 * 1024;   // 20MB

@Controller('api/v1/upload')
@UseGuards(JwtAuthGuard)
export class UploadController {
  constructor(
    @Inject(STORAGE_SERVICE) private readonly storage: IStorageService,
  ) {}

  private verifyFileSignature(buffer: Buffer, ext: string): boolean {
    if (!buffer || buffer.length === 0) return false;
    // Reject PE/ELF executables immediately
    if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) return false;
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x7f &&
      buffer[1] === 0x45 &&
      buffer[2] === 0x4c &&
      buffer[3] === 0x46
    ) {
      return false;
    }

    if (ext === '.jpg' || ext === '.jpeg') {
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (ext === '.png') {
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    }
    if (ext === '.webp') {
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    if (ext === '.pdf') {
      return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
    }
    return false;
  }

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(
    @UploadedFile() file: IUploadedFile | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(
        `Unsupported file type: ${file.mimetype}. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
      );
    }

    if (!this.verifyFileSignature(file.buffer, ext)) {
      throw new BadRequestException('File contents do not match declared file type');
    }

    const maxSize = file.mimetype === 'application/pdf' ? PDF_MAX_SIZE : IMAGE_MAX_SIZE;
    if (file.size > maxSize) {
      throw new BadRequestException(
        `File too large. Max allowed: ${maxSize / (1024 * 1024)}MB`,
      );
    }

    const folder = file.mimetype === 'application/pdf' ? 'documents' : 'images';

    const uploadedFile: IUploadedFile = {
      fieldname: file.fieldname,
      originalname: path.basename(file.originalname),
      encoding: file.encoding,
      mimetype: file.mimetype,
      size: file.size,
      buffer: file.buffer,
    };

    const url = await this.storage.uploadFile(uploadedFile, folder);

    return { url, mimetype: file.mimetype, size: file.size };
  }
}
