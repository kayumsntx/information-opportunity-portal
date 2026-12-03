import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ValidationPipe } from '@nestjs/common';
import { SearchService } from './search.service.js';
import { SearchQueryDto } from './dto/search-query.dto.js';
import { ContentType, PostStatus } from '../database/enums.js';

const mockPublishedPost = {
  _id: 'post-1',
  title: 'Software Engineer in Germany',
  slug: 'software-engineer-germany',
  excerpt: 'Exciting opportunity',
  featuredImage: null,
  contentType: ContentType.JOB,
  language: 'en',
  country: 'Germany',
  organization: 'Tech GmbH',
  sourceName: 'Tech GmbH',
  applicationDeadline: new Date('2026-12-30T00:00:00Z'),
  publishedAt: new Date('2026-12-01T00:00:00Z'),
  isFeatured: true,
  viewsCount: 10,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  authorId: { _id: 'u1', email: 'editor@example.com', profile: { displayName: 'editor' } },
  categoryIds: [{ _id: 'c1', name: 'Jobs', slug: 'jobs' }],
  tags: ['Germany'],
};

function chainable<T>(result: T) {
  const q: any = {
    populate: vi.fn(() => q),
    select: vi.fn(() => q),
    sort: vi.fn(() => q),
    skip: vi.fn(() => q),
    limit: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('SearchService', () => {
  let service: SearchService;
  let postModel: any;
  let categoryModel: any;

  beforeEach(() => {
    postModel = {
      find: vi.fn(() => chainable([mockPublishedPost])),
      countDocuments: vi.fn().mockResolvedValue(1),
    };
    categoryModel = {
      find: vi.fn(() => chainable([{ _id: 'c1', name: 'Jobs', slug: 'jobs' }])),
    };
    service = new SearchService(postModel, categoryModel);
  });

  it('always enforces PostStatus.PUBLISHED to exclude unpublished content', async () => {
    await service.search({});
    const filter = postModel.find.mock.calls[0][0];
    expect(filter.$and).toContainEqual({ status: PostStatus.PUBLISHED });
  });

  it('trims and normalizes English keyword search across title, excerpt, content, organization, and tags', async () => {
    const res = await service.search({ q: '  software   engineer  ' });
    expect(res.data.query).toBe('software engineer');
    const filter = postModel.find.mock.calls[0][0];
    expect(filter.$and.some((c: any) => Array.isArray(c.$or))).toBe(true);
  });

  it('supports Bangla Unicode search terms cleanly', async () => {
    const res = await service.search({ q: 'সরকারি চাকরি' });
    expect(res.data.query).toBe('সরকারি চাকরি');
    expect(postModel.find).toHaveBeenCalled();
  });

  it('filters by category slug and includes child categories', async () => {
    categoryModel.find
      .mockReturnValueOnce(chainable([{ _id: 'c1' }]))
      .mockReturnValueOnce(chainable([{ _id: 'c2' }]));

    await service.search({ category: 'jobs' });
    const filter = postModel.find.mock.calls[0][0];
    expect(filter.$and).toContainEqual({
      categoryIds: { $in: ['c1', 'c2'] },
    });
  });

  it('returns empty results when requested category does not exist', async () => {
    categoryModel.find.mockReturnValueOnce(chainable([]));
    postModel.find.mockReturnValueOnce(chainable([]));
    postModel.countDocuments.mockResolvedValueOnce(0);

    const res = await service.search({ category: 'non-existent' });
    expect(res.data.items).toEqual([]);
    expect(res.data.pagination.totalItems).toBe(0);
  });

  it('filters by contentType, country, organization, language, and featured', async () => {
    await service.search({
      contentType: ContentType.SCHOLARSHIP,
      country: 'Germany',
      organization: 'DAAD',
      language: 'bn',
      featured: true,
    });

    const filter = postModel.find.mock.calls[0][0];
    expect(filter.$and).toContainEqual({ contentType: ContentType.SCHOLARSHIP });
    expect(filter.$and).toContainEqual({ language: 'bn' });
    expect(filter.$and).toContainEqual({ isFeatured: true });
  });

  it('applies publication date presets', async () => {
    await service.search({ datePreset: 'last_7_days' });
    const filter = postModel.find.mock.calls[0][0];
    const pubFilter = filter.$and.find((c: Record<string, unknown>) => 'publishedAt' in c);
    expect(pubFilter.publishedAt.$gte).toBeInstanceOf(Date);
  });

  it('applies deadline filter only to deadline-relevant content types', async () => {
    await service.search({ deadlineStatus: 'closing_7_days' });
    const filter = postModel.find.mock.calls[0][0];
    const deadlineCond = filter.$and.find(
      (c: Record<string, unknown>) => 'applicationDeadline' in c,
    );
    expect(deadlineCond).toBeDefined();
    expect(deadlineCond.contentType.$in).toContain(ContentType.JOB);
    expect(deadlineCond.contentType.$in).not.toContain(ContentType.GENERAL_ARTICLE);
  });

  it('applies validated sorting options', async () => {
    const q1 = chainable([mockPublishedPost]);
    postModel.find.mockReturnValueOnce(q1);
    await service.search({ sortBy: 'title_asc' });
    expect(q1.sort).toHaveBeenCalledWith({ title: 1 });

    const q2 = chainable([mockPublishedPost]);
    postModel.find.mockReturnValueOnce(q2);
    await service.search({ sortBy: 'deadline_soonest' });
    expect(q2.sort).toHaveBeenCalledWith({
      applicationDeadline: 1,
      publishedAt: -1,
    });
  });

  it('calculates pagination metadata accurately', async () => {
    const q = chainable([mockPublishedPost]);
    postModel.find.mockReturnValueOnce(q);
    postModel.countDocuments.mockResolvedValueOnce(25);

    const res = await service.search({ page: 2, limit: 10 });

    expect(q.skip).toHaveBeenCalledWith(10);
    expect(q.limit).toHaveBeenCalledWith(10);
    expect(res.data.pagination).toEqual({
      page: 2,
      limit: 10,
      totalItems: 25,
      totalPages: 3,
    });
  });

  it('returns public suggestions only for published posts and active categories', async () => {
    const res = await service.getSuggestions({ q: 'job', limit: 5 });
    expect(res.success).toBe(true);
    expect(postModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ status: PostStatus.PUBLISHED }),
    );
    expect(categoryModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: true }),
    );
  });
});

describe('SearchQueryDto Validation', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it('rejects invalid sortBy values and excessive limit', async () => {
    await expect(
      pipe.transform(
        { sortBy: 'DROP TABLE posts' },
        { type: 'query', metatype: SearchQueryDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform({ limit: 500 }, { type: 'query', metatype: SearchQueryDto }),
    ).rejects.toThrow();
  });
});
