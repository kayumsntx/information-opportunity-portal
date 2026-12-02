import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { PostsService } from './posts.service.js';
import { PostQueryDto } from './dto/post-query.dto.js';

@Controller('api/v1/public/posts')
export class PublicPostsController {
  constructor(private readonly postsService: PostsService) {}

  @Get()
  @Header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120')
  findAll(@Query() query: PostQueryDto) {
    return this.postsService.publicFindAll(query);
  }

  @Get('featured')
  @Header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120')
  findFeatured() {
    return this.postsService.publicFindFeatured();
  }

  @Get(':slug')
  @Header('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120')
  findBySlug(@Param('slug') slug: string) {
    return this.postsService.publicFindBySlug(slug);
  }
}
