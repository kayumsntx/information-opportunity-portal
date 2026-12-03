import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { PublicCacheService } from '../common/cache/public-cache.service.js';
import { AuthorStatus, PostStatus } from '../database/enums.js';
import {
  AuthorProfile,
  AuthorProfileDocument,
  Category,
  CategoryDocument,
  Post,
  PostDocument,
} from '../database/schemas/content.schema.js';

@Injectable()
export class SeoService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(AuthorProfile.name)
    private readonly authorProfileModel: Model<AuthorProfileDocument>,
    @Optional() private readonly cache?: PublicCacheService,
  ) {}

  async getPublicSitemapData() {
    const cacheKey = 'public:seo:sitemap';
    const cached = this.cache?.get<unknown>(cacheKey);
    if (cached) return cached;

    const [posts, categories, authors] = await Promise.all([
      this.postModel
        .find({ status: PostStatus.PUBLISHED })
        .select('slug contentType publishedAt updatedAt')
        .sort({ updatedAt: -1 })
        .limit(5000)
        .lean(),
      this.categoryModel
        .find({ isActive: true })
        .select('slug updatedAt')
        .sort({ order: 1 })
        .lean(),
      this.authorProfileModel
        .find({ status: AuthorStatus.ACTIVE })
        .select('displayName updatedAt')
        .lean(),
    ]);

    const payload = {
      posts,
      categories,
      authors: authors.map((a) => ({
        id: a._id.toString(),
        displayName: a.displayName,
        updatedAt: a.updatedAt,
      })),
    };
    this.cache?.set(cacheKey, payload, 60_000);
    return payload;
  }
}
