import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ContentType, PostStatus } from '../generated/prisma/enums.js';
import { SearchQueryDto, SearchSuggestionsDto } from './dto/search-query.dto.js';

const DEADLINE_RELEVANT_TYPES: ContentType[] = [
  ContentType.JOB,
  ContentType.EDUCATION,
  ContentType.SCHOLARSHIP,
  ContentType.MIGRATION,
  ContentType.TRAINING,
];

const PUBLIC_SEARCH_SELECT = {
  id: true,
  title: true,
  slug: true,
  excerpt: true,
  featuredImage: true,
  contentType: true,
  language: true,
  country: true,
  organization: true,
  sourceName: true,
  applicationDeadline: true,
  publishedAt: true,
  isFeatured: true,
  viewsCount: true,
  createdAt: true,
  author: {
    select: {
      id: true,
      username: true,
      profile: {
        select: {
          firstName: true,
          lastName: true,
          displayName: true,
        },
      },
    },
  },
  postCategories: {
    select: {
      isPrimary: true,
      category: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
  },
  postTags: {
    select: {
      tag: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
  },
};

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(dto: SearchQueryDto) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 12;
    const skip = (page - 1) * limit;
    const normalizedQuery = dto.q ? dto.q.trim().replace(/\s+/g, ' ') : '';

    const where = await this.buildWhereClause(dto, normalizedQuery);
    const sortBy = dto.sortBy ?? (normalizedQuery ? 'relevant' : 'latest');

    let items: unknown[] = [];
    let totalItems = 0;

    if (sortBy === 'relevant' && normalizedQuery) {
      const rankedIds = await this.getRelevanceOrderedIds(normalizedQuery, where, skip, limit);
      if (rankedIds !== null) {
        totalItems = rankedIds.total;
        if (rankedIds.ids.length > 0) {
          const rows = await this.prisma.post.findMany({
            where: { id: { in: rankedIds.ids } },
            select: PUBLIC_SEARCH_SELECT,
          });
          const rowMap = new Map(rows.map((r) => [r.id, r]));
          items = rankedIds.ids.map((id) => rowMap.get(id)).filter(Boolean);
        }
      } else {
        // Fallback when $queryRaw is not used or unavailable
        const [rows, total] = await Promise.all([
          this.prisma.post.findMany({
            where,
            skip,
            take: limit,
            select: PUBLIC_SEARCH_SELECT,
            orderBy: [{ isFeatured: 'desc' }, { publishedAt: 'desc' }],
          }),
          this.prisma.post.count({ where }),
        ]);
        items = rows;
        totalItems = total;
      }
    } else {
      const orderBy = this.buildOrderBy(sortBy);
      const [rows, total] = await Promise.all([
        this.prisma.post.findMany({
          where,
          skip,
          take: limit,
          select: PUBLIC_SEARCH_SELECT,
          orderBy,
        }),
        this.prisma.post.count({ where }),
      ]);
      items = rows;
      totalItems = total;
    }

    const totalPages = Math.ceil(totalItems / limit);

    return {
      success: true,
      data: {
        items,
        pagination: {
          page,
          limit,
          totalItems,
          totalPages,
        },
        filters: {
          category: dto.category ?? null,
          categoryId: dto.categoryId ?? null,
          contentType: dto.contentType ?? null,
          country: dto.country ?? null,
          organization: dto.organization ?? null,
          language: dto.language ?? null,
          datePreset: dto.datePreset ?? null,
          dateFrom: dto.dateFrom ?? null,
          dateTo: dto.dateTo ?? null,
          deadlineStatus: dto.deadlineStatus ?? null,
          deadlineFrom: dto.deadlineFrom ?? null,
          deadlineTo: dto.deadlineTo ?? null,
          featured: dto.featured ?? null,
          sortBy,
        },
        query: normalizedQuery,
      },
    };
  }

  async getSuggestions(dto: SearchSuggestionsDto) {
    const q = dto.q.trim().replace(/\s+/g, ' ');
    const limit = dto.limit ?? 8;

    if (!q) {
      return {
        success: true,
        data: { posts: [], categories: [] },
      };
    }

    const [posts, categories] = await Promise.all([
      this.prisma.post.findMany({
        where: {
          status: PostStatus.PUBLISHED,
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { organization: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: {
          id: true,
          title: true,
          slug: true,
          contentType: true,
        },
        orderBy: [{ isFeatured: 'desc' }, { publishedAt: 'desc' }],
        take: limit,
      }),
      this.prisma.category.findMany({
        where: {
          isActive: true,
          name: { contains: q, mode: 'insensitive' },
        },
        select: {
          id: true,
          name: true,
          slug: true,
        },
        orderBy: { order: 'asc' },
        take: 5,
      }),
    ]);

    return {
      success: true,
      data: { posts, categories },
    };
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────────

  private async resolveCategoryIds(dto: SearchQueryDto): Promise<string[] | null> {
    const idInputs = dto.categoryId
      ? dto.categoryId.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    const slugInputs = dto.category
      ? dto.category.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    if (idInputs.length === 0 && slugInputs.length === 0) {
      return null;
    }

    const matchedCategories = await this.prisma.category.findMany({
      where: {
        isActive: true,
        OR: [
          ...(idInputs.length > 0 ? [{ id: { in: idInputs } }] : []),
          ...(slugInputs.length > 0 ? [{ slug: { in: slugInputs } }] : []),
        ],
      },
      select: {
        id: true,
        children: {
          where: { isActive: true },
          select: { id: true },
        },
      },
    });

    const allIds = new Set<string>();
    for (const cat of matchedCategories) {
      allIds.add(cat.id);
      for (const child of cat.children) {
        allIds.add(child.id);
      }
    }

    // If user passed explicit IDs that didn't match active categories, preserve empty-match behavior
    return Array.from(allIds);
  }

  private async buildWhereClause(
    dto: SearchQueryDto,
    normalizedQuery: string,
  ): Promise<Prisma.PostWhereInput> {
    const andConditions: Prisma.PostWhereInput[] = [
      { status: PostStatus.PUBLISHED },
    ];

    if (normalizedQuery) {
      andConditions.push({
        OR: [
          { title: { contains: normalizedQuery, mode: 'insensitive' } },
          { excerpt: { contains: normalizedQuery, mode: 'insensitive' } },
          { content: { contains: normalizedQuery, mode: 'insensitive' } },
          { organization: { contains: normalizedQuery, mode: 'insensitive' } },
          { sourceName: { contains: normalizedQuery, mode: 'insensitive' } },
          {
            postTags: {
              some: {
                tag: {
                  name: { contains: normalizedQuery, mode: 'insensitive' },
                },
              },
            },
          },
        ],
      });
    }

    const categoryIds = await this.resolveCategoryIds(dto);
    if (categoryIds !== null) {
      if (categoryIds.length === 0) {
        // Force empty result set when requested category does not exist
        andConditions.push({ id: '__no_matching_category__' });
      } else {
        andConditions.push({
          postCategories: {
            some: {
              categoryId: { in: categoryIds },
            },
          },
        });
      }
    }

    if (dto.contentType) {
      andConditions.push({ contentType: dto.contentType });
    }

    if (dto.country) {
      andConditions.push({
        country: { contains: dto.country, mode: 'insensitive' },
      });
    }

    if (dto.organization) {
      andConditions.push({
        OR: [
          { organization: { contains: dto.organization, mode: 'insensitive' } },
          { sourceName: { contains: dto.organization, mode: 'insensitive' } },
        ],
      });
    }

    if (dto.language) {
      andConditions.push({ language: dto.language });
    }

    if (dto.featured !== undefined) {
      andConditions.push({ isFeatured: dto.featured });
    }

    // Publication Date Filtering
    const pubDateRange = this.resolvePublicationDateRange(dto);
    if (pubDateRange) {
      andConditions.push({ publishedAt: pubDateRange });
    }

    // Application Deadline Filtering (only for deadline-relevant content types)
    const deadlineFilter = this.resolveDeadlineFilter(dto);
    if (deadlineFilter) {
      andConditions.push({
        contentType: { in: DEADLINE_RELEVANT_TYPES },
        applicationDeadline: deadlineFilter,
      });
    }

    return { AND: andConditions };
  }

  private resolvePublicationDateRange(dto: SearchQueryDto): Prisma.DateTimeNullableFilter | null {
    const now = new Date();
    let gte: Date | undefined;
    let lte: Date | undefined;

    if (dto.datePreset === 'today') {
      gte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      lte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (dto.datePreset === 'last_7_days') {
      gte = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (dto.datePreset === 'last_30_days') {
      gte = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (dto.datePreset === 'last_90_days') {
      gte = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    }

    if (dto.dateFrom) gte = new Date(dto.dateFrom);
    if (dto.dateTo) lte = new Date(dto.dateTo);

    if (!gte && !lte) return null;
    return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
  }

  private resolveDeadlineFilter(dto: SearchQueryDto): Prisma.DateTimeNullableFilter | null {
    const now = new Date();
    let gte: Date | undefined;
    let lte: Date | undefined;
    let lt: Date | undefined;

    if (dto.deadlineStatus === 'closing_today') {
      gte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      lte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (dto.deadlineStatus === 'closing_soon' || dto.deadlineStatus === 'closing_7_days') {
      gte = now;
      lte = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    } else if (dto.deadlineStatus === 'closing_30_days') {
      gte = now;
      lte = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    } else if (dto.deadlineStatus === 'expired') {
      lt = now;
    }

    if (dto.deadlineFrom) gte = new Date(dto.deadlineFrom);
    if (dto.deadlineTo) lte = new Date(dto.deadlineTo);

    if (!gte && !lte && !lt) return null;
    return {
      ...(gte ? { gte } : {}),
      ...(lte ? { lte } : {}),
      ...(lt ? { lt } : {}),
    };
  }

  private buildOrderBy(sortBy: string): Prisma.PostOrderByWithRelationInput[] {
    switch (sortBy) {
      case 'oldest':
        return [{ publishedAt: 'asc' }, { createdAt: 'asc' }];
      case 'deadline_soonest':
        return [{ applicationDeadline: { sort: 'asc', nulls: 'last' } }, { publishedAt: 'desc' }];
      case 'deadline_latest':
        return [{ applicationDeadline: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }];
      case 'title_asc':
        return [{ title: 'asc' }];
      case 'latest':
      default:
        return [{ publishedAt: 'desc' }, { createdAt: 'desc' }];
    }
  }

  /**
   * Uses PostgreSQL Full-Text Search (ts_rank_cd with 'simple' dictionary) combined with
   * title exact/prefix boost for relevance sorting.
   * Returns null if $queryRaw is not available (e.g. mocked unit tests without $queryRaw).
   */
  private async getRelevanceOrderedIds(
    query: string,
    where: Prisma.PostWhereInput,
    skip: number,
    limit: number,
  ): Promise<{ ids: string[]; total: number } | null> {
    if (typeof this.prisma.$queryRaw !== 'function') {
      return null;
    }

    // First narrow candidate IDs safely via Prisma parameterized WHERE
    const candidates = await this.prisma.post.findMany({
      where,
      select: { id: true },
    });

    if (candidates.length === 0) {
      return { ids: [], total: 0 };
    }

    const candidateIds = candidates.map((c) => c.id);

    const ranked = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id
      FROM "posts" p
      WHERE p.id = ANY(${candidateIds}::text[])
      ORDER BY
        (CASE WHEN LOWER(p.title) = LOWER(${query}) THEN 10.0 ELSE 0.0 END) +
        (CASE WHEN LOWER(p.title) LIKE LOWER(${query + '%'}) THEN 4.0 ELSE 0.0 END) +
        ts_rank_cd(
          setweight(to_tsvector('simple', coalesce(p.title, '')), 'A') ||
          setweight(to_tsvector('simple', coalesce(p.excerpt, '')), 'B') ||
          setweight(to_tsvector('simple', coalesce(p.content, '')), 'C'),
          plainto_tsquery('simple', ${query})
        ) DESC,
        p.is_featured DESC,
        p.published_at DESC NULLS LAST
      LIMIT ${limit} OFFSET ${skip}
    `;

    return {
      ids: ranked.map((r) => r.id),
      total: candidateIds.length,
    };
  }
}
