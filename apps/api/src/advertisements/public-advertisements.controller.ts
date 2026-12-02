import { Controller, Get, Header } from '@nestjs/common';
import { AdvertisementsService } from './advertisements.service.js';

@Controller('api/v1/advertisements')
export class PublicAdvertisementsController {
  constructor(private readonly adsService: AdvertisementsService) {}

  @Get('config')
  getPublicConfig() {
    return this.adsService.getPublicConfig();
  }

  @Get('placements')
  getPublicPlacements() {
    return this.adsService.getPublicPlacements();
  }

  @Get('ads.txt')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  getAdsTxt() {
    return this.adsService.getAdsTxt();
  }
}
