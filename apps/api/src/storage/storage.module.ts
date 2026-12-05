import { Module } from '@nestjs/common';
import { CloudinaryStorageService } from './cloudinary-storage.service.js';
import { LocalStorageService } from './local-storage.service.js';
import { STORAGE_SERVICE } from './storage.interface.js';
import { UploadController } from './upload.controller.js';

@Module({
  controllers: [UploadController],
  providers: [
    LocalStorageService,
    CloudinaryStorageService,
    {
      provide: STORAGE_SERVICE,
      useExisting: CloudinaryStorageService,
    },
  ],
  exports: [STORAGE_SERVICE, CloudinaryStorageService],
})
export class StorageModule {}
