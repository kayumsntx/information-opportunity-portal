import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { ContentType, PostStatus } from '../database/enums.js';
import {
  Category,
  CategoryDocument,
  Post,
  PostDocument,
} from '../database/schemas/content.schema.js';
import { UserDocument } from '../database/schemas/auth.schema.js';
import { SearchQueryDto, SearchSuggestionsDto } from './dto/search-query.dto.js';

const DEADLINE_RELEVANT_TYPES: ContentType[] = [
  ContentType.JOB,
  ContentType.EDUCATION,
  ContentType.SCHOLARSHIP,
  ContentType.MIGRATION,
  ContentType.TRAINING,
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class SearchService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
  ) {}

  private formatSearchPost(post: any) {
    const id = post._id?.toString ? post._id.toString() : post.id;
    const authorDoc = post.authorId as UserDocument | null;
    const categories = (post.categoryIds || []) as CategoryDocument[];

    return {
      id,
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt ?? null,
      featuredImage: post.featuredImage ?? null,
      contentType: post.contentType,
      language: post.language,
      country: post.country ?? null,
      organization: post.organization ?? null,
      sourceName: post.sourceName ?? null,
      applicationDeadline: post.applicationDeadline ?? null,
      publishedAt: post.publishedAt ?? null,
      isFeatured: Boolean(post.isFeatured),
      viewsCount: post.viewsCount ?? 0,
      createdAt: post.createdAt,
      author: authorDoc && authorDoc._id
        ? {
            id: authorDoc._id.toString(),
            username: authorDoc.profile?.displayName ?? authorDoc.email,
            profile: authorDoc.profile
              ? {
                  firstName: authorDoc.profile.firstName ?? null,
                  lastName: authorDoc.profile.lastName ?? null,
                  displayName: authorDoc.profile.displayName ?? null,
                }
              : null,
          }
        : null,
      postCategories: categories.map((cat, idx) => ({
        isPrimary: idx === 0,
        category: {
          id: cat._id ? cat._id.toString() : String(cat),
          name: cat.name,
          slug: cat.slug,
        },
      })),
      postTags: (post.tags || []).map((t: string) => ({
        tag: {
          id: t,
          name: t,
          slug: t.toLowerCase().replace(/\s+/g, '-'),
        },
      })),
    };
  }

  async search(dto: SearchQueryDto) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 12;
    const skip = (page - 1) * limit;
    const normalizedQuery = dto.q ? dto.q.trim().replace(/\s+/g, ' ') : '';

    const filter = await this.buildFilter(dto, normalizedQuery);
    const sortBy = dto.sortBy ?? (normalizedQuery ? 'relevant' : 'latest');
    const sort = this.buildSort(sortBy, Boolean(normalizedQuery));

    const [rows, totalItems] = await Promise.all([
      this.postModel
        .find(filter)
        .populate('authorId', 'email profile')
        .populate('categoryIds', 'name slug')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      this.postModel.countDocuments(filter),
    ]);

    const items = rows.map((r) => this.formatSearchPost(r));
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

    const rx = new RegExp(escapeRegex(q), 'i');

    const [posts, categories] = await Promise.all([
      this.postModel
        .find({
          status: PostStatus.PUBLISHED,
          $or: [{ title: rx }, { organization: rx }],
        })
        .select('title slug contentType')
        .sort({ isFeatured: -1, publishedAt: -1 })
        .limit(limit)
        .lean(),
      this.categoryModel
        .find({
          isActive: true,
          name: rx,
        })
        .select('name slug')
        .sort({ order: 1 })
        .limit(5)
        .lean(),
    ]);

    return {
      success: true,
      data: {
        posts: posts.map((p) => ({
          id: p._id.toString(),
          title: p.title,
          slug: p.slug,
          contentType: p.contentType,
        })),
        categories: categories.map((c) => ({
          id: c._id.toString(),
          name: c.name,
          slug: c.slug,
        })),
      },
    };
  }

  private async resolveCategoryIds(dto: SearchQueryDto): Promise<Types.ObjectId[] | null> {
    const idInputs = dto.categoryId
      ? dto.categoryId.split(',').map((s) => s.trim()).filter((s) => Types.ObjectId.isValid(s))
      : [];
    const slugInputs = dto.category
      ? dto.category.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    if (idInputs.length === 0 && slugInputs.length === 0) {
      if (dto.categoryId) return [];
      return null;
    }

    const orClauses: Record<string, unknown>[] = [];
    if (idInputs.length > 0) {
      orClauses.push({ _id: { $in: idInputs.map((id) => new Types.ObjectId(id)) } });
    }
    if (slugInputs.length > 0) {
      orClauses.push({ slug: { $in: slugInputs } });
    }

    const matchedCategories = await this.categoryModel
      .find({ isActive: true, $or: orClauses })
      .select('_id')
      .lean();

    const parentIds = matchedCategories.map((c) => c._id);
    if (parentIds.length === 0) return [];

    const childCategories = await this.categoryModel
      .find({ parentId: { $in: parentIds }, isActive: true })
      .select('_id')
      .lean();

    const seen = new Set<string>();
    const allIds: Types.ObjectId[] = [];
    for (const doc of [...matchedCategories, ...childCategories]) {
      const key = doc._id.toString();
      if (!seen.has(key)) {
        seen.add(key);
        allIds.push(doc._id as Types.ObjectId);
      }
    }

    return allIds;
  }

  private async buildFilter(
    dto: SearchQueryDto,
    normalizedQuery: string,
  ): Promise<Record<string, unknown>> {
    const andConditions: Record<string, unknown>[] = [{ status: PostStatus.PUBLISHED }];

    if (normalizedQuery) {
      const rx = new RegExp(escapeRegex(normalizedQuery), 'i');
      andConditions.push({
        $or: [
          { title: rx },
          { excerpt: rx },
          { content: rx },
          { organization: rx },
          { sourceName: rx },
          { tags: rx },
        ],
      });
    }

    const categoryIds = await this.resolveCategoryIds(dto);
    if (categoryIds !== null) {
      if (categoryIds.length === 0) {
        andConditions.push({ _id: { $in: [] } });
      } else {
        andConditions.push({ categoryIds: { $in: categoryIds } });
      }
    }

    if (dto.contentType) {
      andConditions.push({ contentType: dto.contentType });
    }

    if (dto.country) {
      andConditions.push({ country: new RegExp(escapeRegex(dto.country), 'i') });
    }

    if (dto.organization) {
      const rx = new RegExp(escapeRegex(dto.organization), 'i');
      andConditions.push({
        $or: [{ organization: rx }, { sourceName: rx }],
      });
    }

    if (dto.language) {
      andConditions.push({ language: dto.language });
    }

    if (dto.featured !== undefined) {
      andConditions.push({ isFeatured: dto.featured });
    }

    const pubDateRange = this.resolvePublicationDateRange(dto);
    if (pubDateRange) {
      andConditions.push({ publishedAt: pubDateRange });
    }

    const deadlineFilter = this.resolveDeadlineFilter(dto);
    if (deadlineFilter) {
      andConditions.push({
        contentType: { $in: DEADLINE_RELEVANT_TYPES },
        applicationDeadline: deadlineFilter,
      });
    }

    return { $and: andConditions };
  }

  private resolvePublicationDateRange(dto: SearchQueryDto): Record<string, Date> | null {
    const now = new Date();
    let $gte: Date | undefined;
    let $lte: Date | undefined;

    if (dto.datePreset === 'today') {
      $gte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      $lte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (dto.datePreset === 'last_7_days') {
      $gte = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (dto.datePreset === 'last_30_days') {
      $gte = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (dto.datePreset === 'last_90_days') {
      $gte = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    }

    if (dto.dateFrom) $gte = new Date(dto.dateFrom);
    if (dto.dateTo) $lte = new Date(dto.dateTo);

    if (!$gte && !$lte) return null;
    return { ...($gte ? { $gte } : {}), ...($lte ? { $lte } : {}) };
  }

  private resolveDeadlineFilter(dto: SearchQueryDto): Record<string, Date> | null {
    const now = new Date();
    let $gte: Date | undefined;
    let $lte: Date | undefined;
    let $lt: Date | undefined;

    if (dto.deadlineStatus === 'closing_today') {
      $gte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      $lte = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (dto.deadlineStatus === 'closing_soon' || dto.deadlineStatus === 'closing_7_days') {
      $gte = now;
      $lte = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    } else if (dto.deadlineStatus === 'closing_30_days') {
      $gte = now;
      $lte = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    } else if (dto.deadlineStatus === 'expired') {
      $lt = now;
    }

    if (dto.deadlineFrom) $gte = new Date(dto.deadlineFrom);
    if (dto.deadlineTo) $lte = new Date(dto.deadlineTo);

    if (!$gte && !$lte && !$lt) return null;
    return {
      ...($gte ? { $gte } : {}),
      ...($lte ? { $lte } : {}),
      ...($lt ? { $lt } : {}),
    };
  }

  private buildSort(
    sortBy: string,
    hasQuery: boolean,
  ): Record<string, 1 | -1> {
    switch (sortBy) {
      case 'oldest':
        return { publishedAt: 1, createdAt: 1 };
      case 'deadline_soonest':
        return { applicationDeadline: 1, publishedAt: -1 };
      case 'deadline_latest':
        return { applicationDeadline: -1, publishedAt: -1 };
      case 'title_asc':
        return { title: 1 };
      case 'relevant':
        return hasQuery
          ? { isFeatured: -1, publishedAt: -1 }
          : { publishedAt: -1, createdAt: -1 };
      case 'latest':
      default:
        return { publishedAt: -1, createdAt: -1 };
    }
  }
}
