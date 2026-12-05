import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  Post,
  Query,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import * as path from 'path';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import {
  assertValidExternalImageUrl,
  verifyExternalImageAccessible,
} from './image-url.util.js';
import { STORAGE_SERVICE } from './storage.interface.js';
import type {
  IStorageService,
  UploadAssetResult,
  UploadedFile as IUploadedFile,
} from './storage.interface.js';

const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
];
const ALLOWED_MIME_TYPES = [...ALLOWED_IMAGE_MIME_TYPES, 'application/pdf'];
const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);
const ALLOWED_EXTENSIONS = new Set([...ALLOWED_IMAGE_EXTENSIONS, '.pdf']);
const ALLOWED_FOLDERS = new Set([
  'images',
  'posts',
  'avatars',
  'authors',
  'categories',
  'groups',
  'ads',
  'documents',
]);
const IMAGE_MAX_SIZE = 10 * 1024 * 1024; // 10MB
const PDF_MAX_SIZE = 20 * 1024 * 1024; // 20MB
const MAX_MULTI_UPLOAD = 10;

export class ValidateImageUrlDto {
  @IsString()
  url!: string;

  @IsOptional()
  @IsBoolean()
  checkAccessibility?: boolean;
}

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
    if (ext === '.avif') {
      return (
        buffer.length >= 12 &&
        buffer.subarray(4, 8).toString('ascii') === 'ftyp' &&
        (buffer.subarray(8, 12).toString('ascii') === 'avif' ||
          buffer.subarray(8, 12).toString('ascii') === 'avis' ||
          buffer.subarray(8, 12).toString('ascii') === 'mif1')
      );
    }
    if (ext === '.pdf') {
      return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
    }
    return false;
  }

  private sanitizeFolder(folder?: string, fallback = 'images'): string {
    const clean = (folder || fallback).trim().toLowerCase();
    return ALLOWED_FOLDERS.has(clean) ? clean : fallback;
  }

  private validateAndSanitizeFile(
    file: IUploadedFile,
    imagesOnly = false,
  ): IUploadedFile {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = imagesOnly ? ALLOWED_IMAGE_EXTENSIONS : ALLOWED_EXTENSIONS;
    const allowedMimes = imagesOnly ? ALLOWED_IMAGE_MIME_TYPES : ALLOWED_MIME_TYPES;

    if (!allowedExts.has(ext) || !allowedMimes.includes(file.mimetype)) {
      throw new BadRequestException(
        `Unsupported file type: ${file.mimetype}. Allowed: ${allowedMimes.join(', ')}`,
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

    return {
      fieldname: file.fieldname,
      originalname: path.basename(file.originalname),
      encoding: file.encoding,
      mimetype: file.mimetype,
      size: file.size,
      buffer: file.buffer,
    };
  }

  private async storeFile(
    uploadedFile: IUploadedFile,
    folder: string,
  ): Promise<UploadAssetResult> {
    if (this.storage.uploadAsset) {
      return this.storage.uploadAsset(uploadedFile, folder);
    }
    const url = await this.storage.uploadFile(uploadedFile, folder);
    return {
      url,
      secureUrl: url,
      bytes: uploadedFile.size,
      sourceType: 'LOCAL_UPLOAD',
    };
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(
    @UploadedFile() file: IUploadedFile | undefined,
    @Query('folder') folder?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    const sanitized = this.validateAndSanitizeFile(file, false);
    const targetFolder =
      sanitized.mimetype === 'application/pdf'
        ? 'documents'
        : this.sanitizeFolder(folder, 'images');

    const asset = await this.storeFile(sanitized, targetFolder);

    return {
      ...asset,
      mimetype: sanitized.mimetype,
      size: sanitized.size,
    };
  }

  @Post('images')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(FilesInterceptor('files', MAX_MULTI_UPLOAD))
  async uploadImages(
    @UploadedFiles() files: IUploadedFile[] | undefined,
    @Query('folder') folder?: string,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('At least one image file is required');
    }

    if (files.length > MAX_MULTI_UPLOAD) {
      throw new BadRequestException(
        `Too many files. Maximum ${MAX_MULTI_UPLOAD} images per request.`,
      );
    }

    const sanitizedFiles = files.map((file) => this.validateAndSanitizeFile(file, true));
    const targetFolder = this.sanitizeFolder(folder, 'images');

    const items = await Promise.all(
      sanitizedFiles.map(async (file) => {
        const asset = await this.storeFile(file, targetFolder);
        return {
          ...asset,
          originalname: file.originalname,
          mimetype: file.mimetype,
          size: file.size,
        };
      }),
    );

    return { items };
  }

  @Post('validate-url')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async validateImageUrl(@Body() dto: ValidateImageUrlDto) {
    if (dto.checkAccessibility !== false) {
      return verifyExternalImageAccessible(dto.url);
    }
    const url = assertValidExternalImageUrl(dto.url);
    return { valid: true, accessible: null, url, contentType: null };
  }
}
