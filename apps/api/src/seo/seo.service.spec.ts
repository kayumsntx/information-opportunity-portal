import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SeoService } from './seo.service.js';
import { PublicCacheService } from '../common/cache/public-cache.service.js';
import { AuthorStatus, PostStatus } from '../generated/prisma/enums.js';

describe('SeoService & PublicCacheService', () => {
  let seoService: SeoService;
  let cache: PublicCacheService;
  let prisma: {
    post: { findMany: ReturnType<typeof vi.fn> };
    category: { findMany: ReturnType<typeof vi.fn> };
    authorProfile: { findMany: ReturnType<typeof vi.fn> };
  };

  beforeEach(() => {
    cache = new PublicCacheService();
    prisma = {
      post: {
        findMany: vi.fn().mockResolvedValue([
          { slug: 'published-job', contentType: 'JOB', publishedAt: new Date(), updatedAt: new Date() },
        ]),
      },
      category: {
        findMany: vi.fn().mockResolvedValue([{ slug: 'jobs', updatedAt: new Date() }]),
      },
      authorProfile: {
        findMany: vi.fn().mockResolvedValue([{ id: 'auth-1', displayName: 'Jane', updatedAt: new Date() }]),
      },
    };
    seoService = new SeoService(prisma as never, cache);
  });

  it('queries only PUBLISHED posts, active categories, and active author profiles', async () => {
    const data = await seoService.getPublicSitemapData();
    expect(prisma.post.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: PostStatus.PUBLISHED } }),
    );
    expect(prisma.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isActive: true } }),
    );
    expect(prisma.authorProfile.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: AuthorStatus.ACTIVE } }),
    );
    expect(JSON.stringify(data)).not.toContain('email');
  });

  it('caches sitemap response and invalidates on prefix clear', async () => {
    await seoService.getPublicSitemapData();
    await seoService.getPublicSitemapData();
    expect(prisma.post.findMany).toHaveBeenCalledTimes(1);

    cache.invalidatePrefix('public:');
    await seoService.getPublicSitemapData();
    expect(prisma.post.findMany).toHaveBeenCalledTimes(2);
  });

  it('expires cached entries after TTL', () => {
    cache.set('public:test', { ok: true }, -10);
    expect(cache.get('public:test')).toBeNull();
  });
});
