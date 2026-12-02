import { Controller, Get, Header } from '@nestjs/common';
import { SeoService } from './seo.service.js';

@Controller('api/v1/public/seo')
export class SeoController {
  constructor(private readonly seoService: SeoService) {}

  @Get('sitemap')
  @Header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120')
  getSitemapData() {
    return this.seoService.getPublicSitemapData();
  }
}
