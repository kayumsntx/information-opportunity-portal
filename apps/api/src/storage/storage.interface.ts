export interface UploadedFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface UploadAssetResult {
  url: string;
  secureUrl: string;
  publicId?: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
  sourceType: 'CLOUDINARY_UPLOAD' | 'LOCAL_UPLOAD';
}

export interface IStorageService {
  uploadFile(file: UploadedFile, folder: string): Promise<string>;
  uploadAsset?(file: UploadedFile, folder: string): Promise<UploadAssetResult>;
  deleteFile(key: string): Promise<void>;
  isConfigured?(): boolean;
}

export const STORAGE_SERVICE = 'STORAGE_SERVICE';
