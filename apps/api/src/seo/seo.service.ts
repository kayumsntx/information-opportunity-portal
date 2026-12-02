import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { PublicCacheService } from '../common/cache/public-cache.service.js';
import { AuthorStatus, PostStatus } from '../generated/prisma/enums.js';

@Injectable()
export class SeoService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: PublicCacheService,
  ) {}

  async getPublicSitemapData() {
    const cacheKey = 'public:seo:sitemap';
    const cached = this.cache?.get<unknown>(cacheKey);
    if (cached) return cached;

    const [posts, categories, authors] = await Promise.all([
      this.prisma.post.findMany({
        where: { status: PostStatus.PUBLISHED },
        select: {
          slug: true,
          contentType: true,
          publishedAt: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 5000,
      }),
      this.prisma.category.findMany({
        where: { isActive: true },
        select: {
          slug: true,
          updatedAt: true,
        },
        orderBy: { order: 'asc' },
      }),
      this.prisma.authorProfile.findMany({
        where: { status: AuthorStatus.ACTIVE },
        select: {
          id: true,
          displayName: true,
          updatedAt: true,
        },
      }),
    ]);

    const payload = { posts, categories, authors };
    this.cache?.set(cacheKey, payload, 60_000);
    return payload;
  }
}
