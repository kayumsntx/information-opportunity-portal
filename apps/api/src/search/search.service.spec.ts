import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ValidationPipe } from '@nestjs/common';
import { SearchService } from './search.service.js';
import { SearchQueryDto } from './dto/search-query.dto.js';
import { ContentType, PostStatus } from '../generated/prisma/enums.js';

const mockPublishedPost = {
  id: 'post-1',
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
  author: { id: 'u1', username: 'editor', profile: null },
  postCategories: [{ isPrimary: true, category: { id: 'c1', name: 'Jobs', slug: 'jobs' } }],
  postTags: [{ tag: { id: 't1', name: 'Germany', slug: 'germany' } }],
};

function makePrisma() {
  return {
    post: {
      findMany: vi.fn().mockResolvedValue([mockPublishedPost]),
      count: vi.fn().mockResolvedValue(1),
    },
    category: {
      findMany: vi.fn().mockResolvedValue([
        { id: 'c1', name: 'Jobs', slug: 'jobs', children: [{ id: 'c2' }] },
      ]),
    },
  };
}

describe('SearchService', () => {
  let service: SearchService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(() => {
    prisma = makePrisma();
    service = new SearchService(prisma as never);
  });

  it('always enforces PostStatus.PUBLISHED to exclude unpublished content', async () => {
    await service.search({});
    const call = prisma.post.findMany.mock.calls[0][0];
    expect(call.where.AND).toContainEqual({ status: PostStatus.PUBLISHED });
  });

  it('trims and normalizes English keyword search across title, excerpt, content, organization, and tags', async () => {
    const res = await service.search({ q: '  software   engineer  ' });
    expect(res.data.query).toBe('software engineer');
    const call = prisma.post.findMany.mock.calls[0][0];
    expect(call.where.AND).toContainEqual({
      OR: expect.arrayContaining([
        { title: { contains: 'software engineer', mode: 'insensitive' } },
        { excerpt: { contains: 'software engineer', mode: 'insensitive' } },
        { content: { contains: 'software engineer', mode: 'insensitive' } },
        { organization: { contains: 'software engineer', mode: 'insensitive' } },
      ]),
    });
  });

  it('supports Bangla Unicode search terms cleanly', async () => {
    const res = await service.search({ q: 'সরকারি চাকরি' });
    expect(res.data.query).toBe('সরকারি চাকরি');
    const call = prisma.post.findMany.mock.calls[0][0];
    expect(call.where.AND).toContainEqual({
      OR: expect.arrayContaining([
        { title: { contains: 'সরকারি চাকরি', mode: 'insensitive' } },
      ]),
    });
  });

  it('filters by category slug and includes child categories', async () => {
    await service.search({ category: 'jobs' });
    const call = prisma.post.findMany.mock.calls[0][0];
    expect(call.where.AND).toContainEqual({
      postCategories: { some: { categoryId: { in: ['c1', 'c2'] } } },
    });
  });

  it('returns empty results when requested category does not exist', async () => {
    prisma.category.findMany.mockResolvedValueOnce([]);
    prisma.post.findMany.mockResolvedValueOnce([]);
    prisma.post.count.mockResolvedValueOnce(0);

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

    const call = prisma.post.findMany.mock.calls[0][0];
    expect(call.where.AND).toContainEqual({ contentType: ContentType.SCHOLARSHIP });
    expect(call.where.AND).toContainEqual({ country: { contains: 'Germany', mode: 'insensitive' } });
    expect(call.where.AND).toContainEqual({ language: 'bn' });
    expect(call.where.AND).toContainEqual({ isFeatured: true });
  });

  it('applies publication date presets', async () => {
    await service.search({ datePreset: 'last_7_days' });
    const call = prisma.post.findMany.mock.calls[0][0];
    const pubFilter = call.where.AND.find((c: Record<string, unknown>) => 'publishedAt' in c);
    expect(pubFilter.publishedAt.gte).toBeInstanceOf(Date);
  });

  it('applies deadline filter only to deadline-relevant content types', async () => {
    await service.search({ deadlineStatus: 'closing_7_days' });
    const call = prisma.post.findMany.mock.calls[0][0];
    const deadlineCond = call.where.AND.find((c: Record<string, unknown>) => 'applicationDeadline' in c);
    expect(deadlineCond).toBeDefined();
    expect(deadlineCond.contentType.in).toContain(ContentType.JOB);
    expect(deadlineCond.contentType.in).not.toContain(ContentType.GENERAL_ARTICLE);
  });

  it('applies validated sorting options', async () => {
    await service.search({ sortBy: 'title_asc' });
    expect(prisma.post.findMany.mock.calls[0][0].orderBy).toEqual([{ title: 'asc' }]);

    await service.search({ sortBy: 'deadline_soonest' });
    expect(prisma.post.findMany.mock.calls[1][0].orderBy).toEqual([
      { applicationDeadline: { sort: 'asc', nulls: 'last' } },
      { publishedAt: 'desc' },
    ]);
  });

  it('uses PostgreSQL full-text search $queryRaw for relevance sorting when available', async () => {
    const prismaWithRaw = {
      ...prisma,
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'post-1' }]),
    };
    prismaWithRaw.post.findMany
      .mockResolvedValueOnce([{ id: 'post-1' }])
      .mockResolvedValueOnce([mockPublishedPost]);

    const svc = new SearchService(prismaWithRaw as never);
    const res = await svc.search({ q: 'Germany', sortBy: 'relevant' });

    expect(prismaWithRaw.$queryRaw).toHaveBeenCalledOnce();
    expect(res.data.items).toHaveLength(1);
  });

  it('calculates pagination metadata accurately', async () => {
    prisma.post.count.mockResolvedValueOnce(25);
    const res = await service.search({ page: 2, limit: 10 });

    expect(prisma.post.findMany.mock.calls[0][0].skip).toBe(10);
    expect(prisma.post.findMany.mock.calls[0][0].take).toBe(10);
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
    expect(prisma.post.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: PostStatus.PUBLISHED }),
      }),
    );
    expect(prisma.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true }),
      }),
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
      pipe.transform({ sortBy: 'DROP TABLE posts' }, { type: 'query', metatype: SearchQueryDto }),
    ).rejects.toThrow();

    await expect(
      pipe.transform({ limit: '500' }, { type: 'query', metatype: SearchQueryDto }),
    ).rejects.toThrow();
  });
});
