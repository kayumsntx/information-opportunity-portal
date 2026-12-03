import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SeoService } from './seo.service.js';
import { PublicCacheService } from '../common/cache/public-cache.service.js';
import { AuthorStatus, PostStatus } from '../database/enums.js';

function chainable<T>(result: T) {
  const q: any = {
    select: vi.fn(() => q),
    sort: vi.fn(() => q),
    limit: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
  };
  return q;
}

describe('SeoService & PublicCacheService', () => {
  let seoService: SeoService;
  let cache: PublicCacheService;
  let postModel: any;
  let categoryModel: any;
  let authorProfileModel: any;

  beforeEach(() => {
    cache = new PublicCacheService();
    postModel = {
      find: vi.fn(() =>
        chainable([
          { slug: 'published-job', contentType: 'JOB', publishedAt: new Date(), updatedAt: new Date() },
        ]),
      ),
    };
    categoryModel = {
      find: vi.fn(() => chainable([{ slug: 'jobs', updatedAt: new Date() }])),
    };
    authorProfileModel = {
      find: vi.fn(() =>
        chainable([{ _id: 'auth-1', displayName: 'Jane', updatedAt: new Date() }]),
      ),
    };

    seoService = new SeoService(postModel, categoryModel, authorProfileModel, cache);
  });

  it('queries only PUBLISHED posts, active categories, and active author profiles', async () => {
    const data = await seoService.getPublicSitemapData();
    expect(postModel.find).toHaveBeenCalledWith({ status: PostStatus.PUBLISHED });
    expect(categoryModel.find).toHaveBeenCalledWith({ isActive: true });
    expect(authorProfileModel.find).toHaveBeenCalledWith({ status: AuthorStatus.ACTIVE });
    expect(JSON.stringify(data)).not.toContain('email');
  });

  it('caches sitemap response and invalidates on prefix clear', async () => {
    await seoService.getPublicSitemapData();
    await seoService.getPublicSitemapData();
    expect(postModel.find).toHaveBeenCalledTimes(1);

    cache.invalidatePrefix('public:');
    await seoService.getPublicSitemapData();
    expect(postModel.find).toHaveBeenCalledTimes(2);
  });

  it('expires cached entries after TTL', () => {
    cache.set('public:test', { ok: true }, -10);
    expect(cache.get('public:test')).toBeNull();
  });
});
