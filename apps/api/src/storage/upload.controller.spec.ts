import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { UploadController } from './upload.controller.js';
import type { IStorageService, UploadedFile } from './storage.interface.js';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

describe('UploadController', () => {
  let controller: UploadController;
  let mockStorage: IStorageService;

  beforeEach(() => {
    mockStorage = {
      uploadFile: vi.fn().mockResolvedValue('/uploads/images/test-uuid.png'),
      deleteFile: vi.fn().mockResolvedValue(undefined),
    };
    controller = new UploadController(mockStorage);
  });

  it('should require JwtAuthGuard on UploadController', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, UploadController);
    expect(guards).toBeDefined();
    expect(guards).toContain(JwtAuthGuard);
  });

  it('should reject when no file is provided', async () => {
    await expect(controller.uploadFile(undefined as never)).rejects.toThrow(BadRequestException);
  });

  it('should reject unsupported file types', async () => {
    const exeFile: UploadedFile = {
      fieldname: 'file',
      originalname: 'malware.exe',
      encoding: '7bit',
      mimetype: 'application/x-msdownload',
      size: 1024,
      buffer: Buffer.from('test'),
    };

    await expect(controller.uploadFile(exeFile)).rejects.toThrow(BadRequestException);
  });

  it('should reject image files larger than 10MB', async () => {
    const largeImage: UploadedFile = {
      fieldname: 'file',
      originalname: 'huge.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 11 * 1024 * 1024,
      buffer: Buffer.alloc(10),
    };

    await expect(controller.uploadFile(largeImage)).rejects.toThrow(BadRequestException);
  });

  it('should upload a valid PNG image and return URL', async () => {
    const validImage: UploadedFile = {
      fieldname: 'file',
      originalname: 'photo.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    };

    const result = await controller.uploadFile(validImage);
    expect(mockStorage.uploadFile).toHaveBeenCalledWith(expect.any(Object), 'images');
    expect(result).toMatchObject({
      url: '/uploads/images/test-uuid.png',
      mimetype: 'image/png',
      size: 1024,
    });
  });

  it('should upload a valid PDF into documents folder', async () => {
    (mockStorage.uploadFile as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      '/uploads/documents/doc-uuid.pdf',
    );
    const validPdf: UploadedFile = {
      fieldname: 'file',
      originalname: 'notice.pdf',
      encoding: '7bit',
      mimetype: 'application/pdf',
      size: 5 * 1024 * 1024,
      buffer: Buffer.from('%PDF-1.4\n...'),
    };

    const result = await controller.uploadFile(validPdf);
    expect(mockStorage.uploadFile).toHaveBeenCalledWith(expect.any(Object), 'documents');
    expect(result.url).toBe('/uploads/documents/doc-uuid.pdf');
  });

  it('should reject spoofed PNG with executable MZ magic bytes', async () => {
    const spoofedPng: UploadedFile = {
      fieldname: 'file',
      originalname: 'malware.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
    };

    await expect(controller.uploadFile(spoofedPng)).rejects.toThrow(BadRequestException);
  });

  it('should upload multiple valid images including AVIF to posts folder', async () => {
    const pngFile: UploadedFile = {
      fieldname: 'files',
      originalname: 'one.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    };
    const avifFile: UploadedFile = {
      fieldname: 'files',
      originalname: 'two.avif',
      encoding: '7bit',
      mimetype: 'image/avif',
      size: 1024,
      buffer: Buffer.from([0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]),
    };

    const res = await controller.uploadImages([pngFile, avifFile], 'posts');
    expect(res.items).toHaveLength(2);
    expect(mockStorage.uploadFile).toHaveBeenCalledTimes(2);
  });

  it('should reject invalid or private external image URLs', async () => {
    await expect(
      controller.validateImageUrl({ url: 'not-a-url', checkAccessibility: false }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      controller.validateImageUrl({ url: 'http://127.0.0.1/secret.png', checkAccessibility: false }),
    ).rejects.toThrow(BadRequestException);
  });
});
