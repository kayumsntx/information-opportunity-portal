import { Injectable, Logger } from '@nestjs/common';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { LocalStorageService } from './local-storage.service.js';
import type { IStorageService, UploadAssetResult, UploadedFile } from './storage.interface.js';

@Injectable()
export class CloudinaryStorageService implements IStorageService {
  private readonly logger = new Logger(CloudinaryStorageService.name);
  private readonly configured: boolean;
  private readonly folderPrefix: string;

  constructor(private readonly localFallback: LocalStorageService) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
    this.folderPrefix = (process.env.CLOUDINARY_FOLDER_PREFIX || 'infoport')
      .replace(/[^a-zA-Z0-9_-]/g, '') || 'infoport';

    this.configured = Boolean(cloudName && apiKey && apiSecret);

    if (this.configured) {
      cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
      });
      this.logger.log(`Cloudinary storage enabled (cloud: ${cloudName})`);
    } else {
      this.logger.warn(
        'Cloudinary credentials not configured; falling back to local disk storage.',
      );
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  private sanitizeFolder(folder: string): string {
    const clean = folder.replace(/[^a-zA-Z0-9_/-]/g, '').replace(/^\/+|\/+$/g, '');
    return clean || 'images';
  }

  private buildOptimizedUrl(publicId: string, resourceType: string): string {
    if (resourceType !== 'image') {
      return cloudinary.url(publicId, {
        secure: true,
        resource_type: resourceType,
      });
    }
    return cloudinary.url(publicId, {
      secure: true,
      resource_type: 'image',
      transformation: [{ fetch_format: 'auto', quality: 'auto' }],
    });
  }

  async uploadAsset(file: UploadedFile, folder: string): Promise<UploadAssetResult> {
    const safeFolder = this.sanitizeFolder(folder);

    if (!this.configured) {
      const localUrl = await this.localFallback.uploadFile(file, safeFolder);
      return {
        url: localUrl,
        secureUrl: localUrl,
        bytes: file.size,
        sourceType: 'LOCAL_UPLOAD',
      };
    }

    const isPdf = file.mimetype === 'application/pdf';
    const targetFolder = `${this.folderPrefix}/${safeFolder}`;

    const result = await new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: targetFolder,
          resource_type: isPdf ? 'raw' : 'image',
          use_filename: false,
          unique_filename: true,
          overwrite: false,
        },
        (error, uploadResult) => {
          if (error || !uploadResult) {
            reject(error ?? new Error('Cloudinary upload returned empty response'));
            return;
          }
          resolve(uploadResult);
        },
      );
      stream.end(file.buffer);
    });

    const optimizedUrl = isPdf
      ? result.secure_url
      : this.buildOptimizedUrl(result.public_id, result.resource_type || 'image');

    return {
      url: optimizedUrl,
      secureUrl: optimizedUrl,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes,
      sourceType: 'CLOUDINARY_UPLOAD',
    };
  }

  async uploadFile(file: UploadedFile, folder: string): Promise<string> {
    const asset = await this.uploadAsset(file, folder);
    return asset.secureUrl;
  }

  async deleteFile(key: string): Promise<void> {
    if (!key) return;

    if (key.startsWith('/uploads/')) {
      await this.localFallback.deleteFile(key);
      return;
    }

    if (!this.configured) {
      this.logger.warn(`Cannot delete remote asset '${key}' without Cloudinary configuration.`);
      return;
    }

    await cloudinary.uploader.destroy(key, { invalidate: true });
    this.logger.log(`Deleted Cloudinary asset: ${key}`);
  }
}
