import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AdvertisementsService } from './advertisements.service.js';
import { PublicAdvertisementsController } from './public-advertisements.controller.js';
import { AdminAdvertisementsController } from './admin-advertisements.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [PublicAdvertisementsController, AdminAdvertisementsController],
  providers: [AdvertisementsService],
  exports: [AdvertisementsService],
})
export class AdvertisementsModule {}
