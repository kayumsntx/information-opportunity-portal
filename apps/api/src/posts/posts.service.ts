import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PublicCacheService } from '../common/cache/public-cache.service.js';
import {
  STORAGE_SERVICE,
  type IStorageService,
  type UploadedFile as StorageUploadedFile,
} from '../storage/storage.interface.js';
import {
  assertValidExternalImageUrl,
  verifyExternalImageAccessible,
} from '../storage/image-url.util.js';
import {
  ApprovalAction,
  ContentType,
  NotificationType,
  PostRevisionStatus,
  PostStatus,
} from '../database/enums.js';
import {
  AuthorProfile,
  AuthorProfileDocument,
  Category,
  CategoryDocument,
  Post,
  PostApproval,
  PostApprovalDocument,
  PostDocument,
  PostImageEmbedded,
  PostImageSourceType,
  PostRevision,
  PostRevisionDocument,
  Tag,
  TagDocument,
} from '../database/schemas/content.schema.js';
import { AuditLog, AuditLogDocument } from '../database/schemas/auth.schema.js';
import { CreatePostDto } from './dto/create-post.dto.js';
import { UpdatePostDto } from './dto/update-post.dto.js';
import { SubmitPostDto } from './dto/submit-post.dto.js';
import { ApprovePostDto } from './dto/approve-post.dto.js';
import { RejectPostDto } from './dto/reject-post.dto.js';
import { RequestChangesDto } from './dto/request-changes.dto.js';
import { PostQueryDto } from './dto/post-query.dto.js';
import {
  AddExternalPostImageDto,
  PostImageItemDto,
  ReorderPostImagesDto,
  SetFeaturedPostImageDto,
} from './dto/post-image.dto.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(AuthorProfile.name)
    private readonly authorProfileModel: Model<AuthorProfileDocument>,
    @InjectModel(Tag.name) private readonly tagModel: Model<TagDocument>,
    @InjectModel(PostRevision.name)
    private readonly postRevisionModel: Model<PostRevisionDocument>,
    @InjectModel(PostApproval.name)
    private readonly postApprovalModel: Model<PostApprovalDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly walletService?: WalletService,
    @Optional() private readonly publicCache?: PublicCacheService,
    @Optional()
    @Inject(STORAGE_SERVICE)
    private readonly storage?: IStorageService,
  ) {}

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private async uniqueSlug(base: string, excludeId?: string): Promise<string> {
    const slug = this.slugify(base);
    let counter = 0;
    while (true) {
      const candidate = counter === 0 ? slug : `${slug}-${counter}`;
      const existing = await this.postModel
        .findOne({ slug: candidate })
        .select('_id')
        .lean();
      if (!existing || existing._id.toString() === excludeId) return candidate;
      counter++;
    }
  }

  private getMaxPostImages(): number {
    const parsed = Number(process.env.MAX_POST_IMAGES);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 12;
  }

  private normalizePostImages(
    images?: PostImageItemDto[] | PostImageEmbedded[],
  ): {
    images: PostImageEmbedded[];
    featuredImage: string | null;
    additionalImages: string[];
  } {
    const list = images ?? [];
    const maxImages = this.getMaxPostImages();
    if (list.length > maxImages) {
      throw new BadRequestException(
        `A post can contain at most ${maxImages} images`,
      );
    }

    if (list.length === 0) {
      return { images: [], featuredImage: null, additionalImages: [] };
    }

    const sorted = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    let featuredAssigned = false;

    const normalized: PostImageEmbedded[] = sorted.map((img, idx) => {
      const url =
        img.sourceType === PostImageSourceType.EXTERNAL_URL
          ? assertValidExternalImageUrl(img.url)
          : img.url;
      const isFeatured = Boolean(img.isFeatured) && !featuredAssigned;
      if (isFeatured) featuredAssigned = true;

      return {
        ...((img as PostImageItemDto).id && Types.ObjectId.isValid((img as PostImageItemDto).id!)
          ? { _id: new Types.ObjectId((img as PostImageItemDto).id!) }
          : (img as PostImageEmbedded)._id
            ? { _id: (img as PostImageEmbedded)._id }
            : { _id: new Types.ObjectId() }),
        sourceType: img.sourceType,
        url,
        publicId: img.publicId ?? null,
        width: img.width ?? null,
        height: img.height ?? null,
        format: img.format ?? null,
        bytes: img.bytes ?? null,
        isFeatured,
        order: idx,
      };
    });

    if (!featuredAssigned && normalized.length > 0) {
      normalized[0].isFeatured = true;
    }

    const featured = normalized.find((i) => i.isFeatured) ?? normalized[0];
    const additionalImages = normalized
      .filter((i) => !i.isFeatured)
      .map((i) => i.url);

    return {
      images: normalized,
      featuredImage: featured?.url ?? null,
      additionalImages,
    };
  }

  private async safeDeleteCloudinaryAsset(
    publicId: string | null | undefined,
    excludePostId: string,
  ): Promise<void> {
    if (!publicId || !this.storage) return;
    const refCount = await this.postModel.countDocuments({
      _id: { $ne: excludePostId },
      'images.publicId': publicId,
    });
    if (refCount > 0) {
      return;
    }
    await this.storage.deleteFile(publicId);
  }

  private formatPost(post: any) {
    if (!post) return null;
    const id = post._id?.toString ? post._id.toString() : post.id;
    const authorDoc = post.authorId && post.authorId._id ? post.authorId : null;
    const categories = (post.categoryIds || []) as any[];

    const rawImages = Array.isArray(post.images) ? post.images : [];
    const formattedImages =
      rawImages.length > 0
        ? rawImages
            .map((img: any, idx: number) => ({
              id: img._id?.toString ? img._id.toString() : img.id || `img-${idx}`,
              sourceType: img.sourceType,
              url: img.url,
              publicId: img.publicId ?? null,
              width: img.width ?? null,
              height: img.height ?? null,
              format: img.format ?? null,
              bytes: img.bytes ?? null,
              isFeatured: Boolean(img.isFeatured),
              order: img.order ?? idx,
            }))
            .sort((a: any, b: any) => a.order - b.order)
        : post.featuredImage
          ? [
              {
                id: 'legacy-featured',
                sourceType: PostImageSourceType.EXTERNAL_URL,
                url: post.featuredImage,
                publicId: null,
                width: null,
                height: null,
                format: null,
                bytes: null,
                isFeatured: true,
                order: 0,
              },
            ]
          : [];

    return {
      ...post,
      id,
      images: formattedImages,
      authorId: authorDoc ? authorDoc._id.toString() : String(post.authorId),
      author: authorDoc
        ? {
            id: authorDoc._id.toString(),
            email: authorDoc.email,
            username: authorDoc.profile?.displayName ?? authorDoc.email,
          }
        : undefined,
      postCategories: categories.map((c, idx) => ({
        isPrimary: idx === 0,
        categoryId: c._id ? c._id.toString() : String(c),
        category: c._id
          ? { id: c._id.toString(), name: c.name, slug: c.slug }
          : undefined,
      })),
      postTags: (post.tags || []).map((t: string) => ({
        tag: { id: t, name: t, slug: this.slugify(t) },
      })),
    };
  }

  async assertAuthorOwnsPost(postId: string, userId: string): Promise<void> {
    const post = await this.postModel.findById(postId).select('authorId').lean();
    if (!post) throw new NotFoundException('Post not found');
    if (post.authorId.toString() !== userId) {
      throw new ForbiddenException('You do not own this post');
    }
  }

  async assertAuthorCanPostInCategory(
    userId: string,
    categoryId: string,
  ): Promise<void> {
    const profile = await this.authorProfileModel.findOne({ userId }).lean();
    const assigned =
      profile &&
      profile.assignedCategoryIds.some((id) => id.toString() === categoryId);
    if (!assigned) {
      throw new ForbiddenException(`You are not assigned to category ${categoryId}`);
    }
  }

  private async upsertTags(tags: string[]): Promise<string[]> {
    const names: string[] = [];
    for (const name of tags) {
      const clean = name.trim();
      if (!clean) continue;
      const slug = this.slugify(clean);
      await this.tagModel.findOneAndUpdate(
        { slug },
        { $setOnInsert: { name: clean, slug } },
        { upsert: true },
      );
      names.push(clean);
    }
    return names;
  }

  private async validateCategoryIds(
    categoryIds: string[],
    userId?: string,
  ): Promise<Types.ObjectId[]> {
    if (!categoryIds || categoryIds.length === 0) {
      throw new BadRequestException('At least one category is required');
    }
    const result: Types.ObjectId[] = [];
    for (const catId of categoryIds) {
      const cat = await this.categoryModel.findById(catId).lean();
      if (!cat || !cat.isActive) {
        throw new BadRequestException(`Category ${catId} not found or inactive`);
      }
      if (userId) {
        await this.assertAuthorCanPostInCategory(userId, catId);
      }
      result.push(cat._id as Types.ObjectId);
    }
    return result;
  }

  // ─── AUTHOR METHODS ──────────────────────────────────────────────────────────

  async createDraft(dto: CreatePostDto, userId: string) {
    const slug = await this.uniqueSlug(dto.slug || dto.title);
    const categoryIds = await this.validateCategoryIds(dto.categoryIds, userId);
    const tags = dto.tags && dto.tags.length > 0 ? await this.upsertTags(dto.tags) : [];

    const normalizedImages =
      dto.images !== undefined ? this.normalizePostImages(dto.images) : null;

    const created = await this.postModel.create({
      title: dto.title,
      slug,
      excerpt: dto.excerpt ?? null,
      content: dto.content,
      featuredImage: normalizedImages
        ? normalizedImages.featuredImage
        : (dto.featuredImage ?? null),
      contentType: dto.contentType,
      language: dto.language ?? 'en',
      status: PostStatus.DRAFT,
      isFeatured: dto.isFeatured ?? false,
      seoTitle: dto.seoTitle ?? null,
      seoDescription: dto.seoDescription ?? null,
      canonicalUrl: dto.canonicalUrl ?? null,
      focusKeyword: dto.focusKeyword ?? null,
      ogImage: dto.ogImage ?? null,
      imageAlt: dto.imageAlt ?? null,
      additionalImages: normalizedImages
        ? normalizedImages.additionalImages
        : (dto.additionalImages ?? null),
      ...(normalizedImages ? { images: normalizedImages.images } : {}),
      attachments: dto.attachments ?? null,
      sourceName: dto.sourceName ?? null,
      sourceUrl: dto.sourceUrl ?? null,
      sourcePublicationDate: dto.sourcePublicationDate
        ? new Date(dto.sourcePublicationDate)
        : null,
      lastVerifiedDate: dto.lastVerifiedDate
        ? new Date(dto.lastVerifiedDate)
        : null,
      country: dto.country ?? null,
      organization: dto.organization ?? null,
      applicationDeadline: dto.applicationDeadline
        ? new Date(dto.applicationDeadline)
        : null,
      authorId: userId,
      categoryIds,
      tags,
    });

    await this.auditLogModel.create({
      userId,
      action: 'POST_CREATED',
      entityType: 'Post',
      entityId: created._id.toString(),
      description: `Post created: ${created.title}`,
      metadata: { title: created.title, status: created.status },
    });

    const populated = await this.postModel
      .findById(created._id)
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .lean();

    return this.formatPost(populated);
  }

  async findAuthorPosts(userId: string, query: PostQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = { authorId: userId };
    if (query.status) filter.status = query.status;
    if (query.contentType) filter.contentType = query.contentType;
    if (query.search) {
      filter.title = new RegExp(escapeRegex(query.search), 'i');
    }

    const [rows, total] = await Promise.all([
      this.postModel
        .find(filter)
        .populate('authorId', 'email profile')
        .populate('categoryIds', 'name slug')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.postModel.countDocuments(filter),
    ]);

    return {
      data: rows.map((r) => this.formatPost(r)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findAuthorPostById(postId: string, userId: string) {
    await this.assertAuthorOwnsPost(postId, userId);
    const [post, revisions, approvals] = await Promise.all([
      this.postModel
        .findById(postId)
        .populate('authorId', 'email profile')
        .populate('categoryIds', 'name slug')
        .lean(),
      this.postRevisionModel
        .find({ postId })
        .sort({ revisionNumber: -1 })
        .lean(),
      this.postApprovalModel
        .find({ postId })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    return {
      ...this.formatPost(post),
      revisions: revisions.map((r) => ({ ...r, id: r._id.toString() })),
      approvals: approvals.map((a) => ({ ...a, id: a._id.toString() })),
    };
  }

  async updateDraft(postId: string, dto: UpdatePostDto, userId: string) {
    await this.assertAuthorOwnsPost(postId, userId);
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (
      post.status === PostStatus.PENDING ||
      post.status === PostStatus.PUBLISHED
    ) {
      throw new BadRequestException(
        `Cannot edit a post with status ${post.status}`,
      );
    }

    let slug = post.slug;
    if (dto.slug && dto.slug !== post.slug) {
      slug = await this.uniqueSlug(dto.slug, postId);
    } else if (dto.title && dto.title !== post.title && !dto.slug) {
      slug = await this.uniqueSlug(dto.title, postId);
    }

    const categoryIds = dto.categoryIds
      ? await this.validateCategoryIds(dto.categoryIds, userId)
      : undefined;
    const tags = dto.tags ? await this.upsertTags(dto.tags) : undefined;
    const normalizedImages =
      dto.images !== undefined ? this.normalizePostImages(dto.images) : null;

    const updated = await this.postModel
      .findByIdAndUpdate(
        postId,
        {
          $set: {
            ...(dto.title !== undefined && { title: dto.title }),
            slug,
            ...(dto.excerpt !== undefined && { excerpt: dto.excerpt }),
            ...(dto.content !== undefined && { content: dto.content }),
            ...(normalizedImages
              ? {
                  images: normalizedImages.images,
                  featuredImage: normalizedImages.featuredImage,
                  additionalImages: normalizedImages.additionalImages,
                }
              : {
                  ...(dto.featuredImage !== undefined && {
                    featuredImage: dto.featuredImage,
                  }),
                  ...(dto.additionalImages !== undefined && {
                    additionalImages: dto.additionalImages,
                  }),
                }),
            ...(dto.contentType !== undefined && { contentType: dto.contentType }),
            ...(dto.language !== undefined && { language: dto.language }),
            ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
            ...(dto.seoDescription !== undefined && { seoDescription: dto.seoDescription }),
            ...(dto.canonicalUrl !== undefined && { canonicalUrl: dto.canonicalUrl }),
            ...(dto.focusKeyword !== undefined && { focusKeyword: dto.focusKeyword }),
            ...(dto.ogImage !== undefined && { ogImage: dto.ogImage }),
            ...(dto.imageAlt !== undefined && { imageAlt: dto.imageAlt }),
            ...(dto.additionalImages !== undefined && { additionalImages: dto.additionalImages }),
            ...(dto.attachments !== undefined && { attachments: dto.attachments }),
            ...(dto.sourceName !== undefined && { sourceName: dto.sourceName }),
            ...(dto.sourceUrl !== undefined && { sourceUrl: dto.sourceUrl }),
            ...(dto.sourcePublicationDate !== undefined && {
              sourcePublicationDate: new Date(dto.sourcePublicationDate),
            }),
            ...(dto.lastVerifiedDate !== undefined && {
              lastVerifiedDate: new Date(dto.lastVerifiedDate),
            }),
            ...(dto.country !== undefined && { country: dto.country }),
            ...(dto.organization !== undefined && { organization: dto.organization }),
            ...(dto.applicationDeadline !== undefined && {
              applicationDeadline: new Date(dto.applicationDeadline),
            }),
            ...(categoryIds ? { categoryIds } : {}),
            ...(tags ? { tags } : {}),
          },
        },
        { new: true },
      )
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .lean();

    return this.formatPost(updated);
  }

  async deleteDraft(postId: string, userId: string) {
    await this.assertAuthorOwnsPost(postId, userId);
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (post.status !== PostStatus.DRAFT) {
      throw new BadRequestException('Only DRAFT posts can be deleted');
    }

    await this.postModel.deleteOne({ _id: post._id });

    await this.auditLogModel.create({
      userId,
      action: 'POST_DELETED',
      entityType: 'Post',
      entityId: postId,
      description: `Post deleted: ${post.title}`,
      metadata: { title: post.title },
    });

    return { message: 'Post deleted successfully' };
  }

  async submitForReview(postId: string, userId: string, dto: SubmitPostDto) {
    await this.assertAuthorOwnsPost(postId, userId);
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (
      post.status !== PostStatus.DRAFT &&
      post.status !== PostStatus.REJECTED
    ) {
      throw new BadRequestException(
        `Cannot submit a post with status ${post.status}`,
      );
    }

    const revisionCount = await this.postRevisionModel.countDocuments({ postId });

    const revision = await this.postRevisionModel.create({
      postId,
      revisionNumber: revisionCount + 1,
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt,
      content: post.content,
      featuredImage: post.featuredImage,
      seoTitle: post.seoTitle,
      seoDescription: post.seoDescription,
      contentType: post.contentType as ContentType,
      language: post.language,
      canonicalUrl: post.canonicalUrl,
      additionalImages: post.additionalImages,
      attachments: post.attachments,
      sourceName: post.sourceName,
      sourceUrl: post.sourceUrl,
      sourcePublicationDate: post.sourcePublicationDate,
      lastVerifiedDate: post.lastVerifiedDate,
      authorId: userId,
      status: PostRevisionStatus.PENDING_REVIEW,
      changeLog: dto.changeLog ?? null,
      categoriesSnapshot: post.categoryIds,
      tagsSnapshot: post.tags,
    });

    const updatedPost = await this.postModel
      .findByIdAndUpdate(
        postId,
        { $set: { status: PostStatus.PENDING, hasPendingRevision: true } },
        { new: true },
      )
      .lean();

    await this.postApprovalModel.create({
      postId,
      revisionId: revision._id,
      reviewerId: userId,
      action: ApprovalAction.SUBMITTED,
    });

    await this.auditLogModel.create({
      userId,
      action: 'POST_SUBMITTED',
      entityType: 'Post',
      entityId: postId,
      description: 'Post submitted for review',
      metadata: {
        status: updatedPost?.status,
        revisionId: revision._id.toString(),
      },
    });

    await this.notifications?.notifyAdmins({
      actorId: userId,
      type:
        revisionCount > 0
          ? NotificationType.POST_REVISION_SUBMITTED
          : NotificationType.POST_SUBMITTED,
      title:
        revisionCount > 0
          ? 'Post Revision Submitted'
          : 'New Post Submitted for Approval',
      body: `"${post.title}" has been submitted for editorial review.`,
      entityType: 'Post',
      entityId: postId,
      actionUrl: `/admin/posts/${postId}/edit`,
    });

    return { ...updatedPost, id: updatedPost?._id.toString() };
  }

  async getAuthorRevisions(postId: string, userId: string) {
    await this.assertAuthorOwnsPost(postId, userId);
    const revs = await this.postRevisionModel
      .find({ postId })
      .sort({ revisionNumber: -1 })
      .lean();
    return revs.map((r) => ({ ...r, id: r._id.toString() }));
  }

  async getAuthorApprovals(postId: string, userId: string) {
    await this.assertAuthorOwnsPost(postId, userId);
    const approvals = await this.postApprovalModel
      .find({ postId })
      .populate('reviewerId', 'email profile')
      .sort({ createdAt: -1 })
      .lean();
    return approvals.map((a: any) => ({
      ...a,
      id: a._id.toString(),
      reviewer: a.reviewerId?._id
        ? {
            id: a.reviewerId._id.toString(),
            email: a.reviewerId.email,
            username: a.reviewerId.profile?.displayName ?? a.reviewerId.email,
          }
        : undefined,
    }));
  }

  // ─── ADMIN METHODS ───────────────────────────────────────────────────────────

  async adminFindAll(query: PostQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.contentType) filter.contentType = query.contentType;
    if (query.authorId) filter.authorId = query.authorId;
    if (query.language) filter.language = query.language;
    if (query.isFeatured !== undefined) filter.isFeatured = query.isFeatured;
    if (query.search) filter.title = new RegExp(escapeRegex(query.search), 'i');
    if (query.categoryId) filter.categoryIds = query.categoryId;
    if (query.dateFrom || query.dateTo) {
      filter.createdAt = {
        ...(query.dateFrom ? { $gte: new Date(query.dateFrom) } : {}),
        ...(query.dateTo ? { $lte: new Date(query.dateTo) } : {}),
      };
    }

    const [rows, total] = await Promise.all([
      this.postModel
        .find(filter)
        .populate('authorId', 'email profile')
        .populate('categoryIds', 'name slug')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.postModel.countDocuments(filter),
    ]);

    return {
      data: rows.map((r) => this.formatPost(r)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async adminFindById(id: string) {
    const post = await this.postModel
      .findById(id)
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .lean();
    if (!post) throw new NotFoundException('Post not found');

    const [revisions, approvals] = await Promise.all([
      this.postRevisionModel
        .find({ postId: id })
        .sort({ revisionNumber: -1 })
        .lean(),
      this.postApprovalModel
        .find({ postId: id })
        .populate('reviewerId', 'email profile')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    return {
      ...this.formatPost(post),
      revisions: revisions.map((r) => ({ ...r, id: r._id.toString() })),
      approvals: approvals.map((a: any) => ({
        ...a,
        id: a._id.toString(),
        reviewer: a.reviewerId?._id
          ? {
              id: a.reviewerId._id.toString(),
              email: a.reviewerId.email,
              username: a.reviewerId.profile?.displayName ?? a.reviewerId.email,
            }
          : undefined,
      })),
    };
  }

  async adminUpdate(id: string, dto: UpdatePostDto, adminId: string) {
    const post = await this.postModel.findById(id);
    if (!post) throw new NotFoundException('Post not found');

    let slug = post.slug;
    if (dto.slug && dto.slug !== post.slug) {
      slug = await this.uniqueSlug(dto.slug, id);
    }

    const categoryIds = dto.categoryIds
      ? await this.validateCategoryIds(dto.categoryIds)
      : undefined;
    const tags = dto.tags ? await this.upsertTags(dto.tags) : undefined;

    const contentChanged =
      post.status === PostStatus.PUBLISHED &&
      (dto.title !== undefined ||
        dto.content !== undefined ||
        dto.excerpt !== undefined);

    if (contentChanged) {
      const revisionCount = await this.postRevisionModel.countDocuments({
        postId: id,
      });
      await this.postRevisionModel.create({
        postId: id,
        revisionNumber: revisionCount + 1,
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt,
        content: post.content,
        featuredImage: post.featuredImage,
        seoTitle: post.seoTitle,
        seoDescription: post.seoDescription,
        authorId: adminId,
        status: PostRevisionStatus.PENDING_REVIEW,
        changeLog: 'Admin edit of published post',
      });
    }

    const normalizedImages =
      dto.images !== undefined ? this.normalizePostImages(dto.images) : null;

    const updated = await this.postModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            ...(dto.title !== undefined && { title: dto.title }),
            slug,
            ...(dto.excerpt !== undefined && { excerpt: dto.excerpt }),
            ...(dto.content !== undefined && { content: dto.content }),
            ...(normalizedImages
              ? {
                  images: normalizedImages.images,
                  featuredImage: normalizedImages.featuredImage,
                  additionalImages: normalizedImages.additionalImages,
                }
              : {
                  ...(dto.featuredImage !== undefined && {
                    featuredImage: dto.featuredImage,
                  }),
                  ...(dto.additionalImages !== undefined && {
                    additionalImages: dto.additionalImages,
                  }),
                }),
            ...(dto.contentType !== undefined && { contentType: dto.contentType }),
            ...(dto.language !== undefined && { language: dto.language }),
            ...(dto.isFeatured !== undefined && { isFeatured: dto.isFeatured }),
            ...(dto.seoTitle !== undefined && { seoTitle: dto.seoTitle }),
            ...(dto.seoDescription !== undefined && { seoDescription: dto.seoDescription }),
            ...(dto.canonicalUrl !== undefined && { canonicalUrl: dto.canonicalUrl }),
            ...(dto.focusKeyword !== undefined && { focusKeyword: dto.focusKeyword }),
            ...(dto.ogImage !== undefined && { ogImage: dto.ogImage }),
            ...(dto.imageAlt !== undefined && { imageAlt: dto.imageAlt }),
            ...(dto.attachments !== undefined && { attachments: dto.attachments }),
            ...(dto.sourceName !== undefined && { sourceName: dto.sourceName }),
            ...(dto.sourceUrl !== undefined && { sourceUrl: dto.sourceUrl }),
            ...(dto.sourcePublicationDate !== undefined && {
              sourcePublicationDate: new Date(dto.sourcePublicationDate),
            }),
            ...(dto.lastVerifiedDate !== undefined && {
              lastVerifiedDate: new Date(dto.lastVerifiedDate),
            }),
            ...(dto.country !== undefined && { country: dto.country }),
            ...(dto.organization !== undefined && { organization: dto.organization }),
            ...(dto.applicationDeadline !== undefined && {
              applicationDeadline: new Date(dto.applicationDeadline),
            }),
            ...(categoryIds ? { categoryIds } : {}),
            ...(tags ? { tags } : {}),
          },
        },
        { new: true },
      )
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .lean();

    return this.formatPost(updated);
  }

  async adminDelete(id: string, adminId: string) {
    const post = await this.postModel.findById(id);
    if (!post) throw new NotFoundException('Post not found');
    await this.postModel.deleteOne({ _id: post._id });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'POST_DELETED',
      entityType: 'Post',
      entityId: id,
      description: `Admin deleted post: ${post.title}`,
      metadata: { title: post.title },
    });

    return { message: 'Post deleted' };
  }

  async findPending() {
    const rows = await this.postModel
      .find({ status: PostStatus.PENDING })
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .sort({ updatedAt: 1 })
      .lean();
    return rows.map((r) => this.formatPost(r));
  }

  async approvePost(postId: string, adminId: string, dto: ApprovePostDto) {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (post.status !== PostStatus.PENDING) {
      throw new BadRequestException('Only PENDING posts can be approved');
    }

    const latestRevision = await this.postRevisionModel
      .findOne({ postId, status: PostRevisionStatus.PENDING_REVIEW })
      .sort({ revisionNumber: -1 });

    await this.postRevisionModel.updateMany(
      { postId, status: PostRevisionStatus.PENDING_REVIEW },
      { $set: { status: PostRevisionStatus.APPROVED } },
    );

    const updatedPost = await this.postModel
      .findByIdAndUpdate(
        postId,
        {
          $set: {
            status: PostStatus.APPROVED,
            hasPendingRevision: false,
            approvedAt: new Date(),
            approvedById: adminId,
          },
        },
        { new: true },
      )
      .lean();

    await this.postApprovalModel.create({
      postId,
      revisionId: latestRevision?._id ?? null,
      reviewerId: adminId,
      action: ApprovalAction.APPROVED,
      comment: dto.comment ?? null,
    });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'POST_APPROVED',
      entityType: 'Post',
      entityId: postId,
      description: 'Post approved',
      metadata: { status: PostStatus.APPROVED },
    });

    await this.notifications?.create({
      userId: post.authorId.toString(),
      actorId: adminId,
      type:
        latestRevision && latestRevision.revisionNumber > 1
          ? NotificationType.POST_REVISION_APPROVED
          : NotificationType.POST_APPROVED,
      title: 'Post Approved',
      body: `Your post "${post.title}" has been approved.`,
      entityType: 'Post',
      entityId: postId,
      actionUrl: `/author/posts/${postId}/edit`,
    });

    return { ...updatedPost, id: updatedPost?._id.toString() };
  }

  async rejectPost(postId: string, adminId: string, dto: RejectPostDto) {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (post.status !== PostStatus.PENDING) {
      throw new BadRequestException('Only PENDING posts can be rejected');
    }

    const latestRevision = await this.postRevisionModel
      .findOne({ postId, status: PostRevisionStatus.PENDING_REVIEW })
      .sort({ revisionNumber: -1 });

    await this.postRevisionModel.updateMany(
      { postId, status: PostRevisionStatus.PENDING_REVIEW },
      {
        $set: {
          status: PostRevisionStatus.REJECTED,
          rejectionReason: dto.rejectionReason,
        },
      },
    );

    const updatedPost = await this.postModel
      .findByIdAndUpdate(
        postId,
        {
          $set: {
            status: PostStatus.REJECTED,
            hasPendingRevision: false,
            rejectionReason: dto.rejectionReason,
          },
        },
        { new: true },
      )
      .lean();

    await this.postApprovalModel.create({
      postId,
      revisionId: latestRevision?._id ?? null,
      reviewerId: adminId,
      action: ApprovalAction.REJECTED,
      rejectionReason: dto.rejectionReason,
    });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'POST_REJECTED',
      entityType: 'Post',
      entityId: postId,
      description: 'Post rejected',
      metadata: {
        status: PostStatus.REJECTED,
        rejectionReason: dto.rejectionReason,
      },
    });

    await this.notifications?.create({
      userId: post.authorId.toString(),
      actorId: adminId,
      type:
        latestRevision && latestRevision.revisionNumber > 1
          ? NotificationType.POST_REVISION_REJECTED
          : NotificationType.POST_REJECTED,
      title: 'Post Rejected',
      body: `Your post "${post.title}" was rejected: ${dto.rejectionReason}`,
      entityType: 'Post',
      entityId: postId,
      actionUrl: `/author/posts/${postId}/edit`,
    });

    return { ...updatedPost, id: updatedPost?._id.toString() };
  }

  async requestChanges(
    postId: string,
    adminId: string,
    dto: RequestChangesDto,
  ) {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (post.status !== PostStatus.PENDING) {
      throw new BadRequestException(
        'Only PENDING posts can have changes requested',
      );
    }

    const latestRevision = await this.postRevisionModel
      .findOne({ postId, status: PostRevisionStatus.PENDING_REVIEW })
      .sort({ revisionNumber: -1 });

    await this.postRevisionModel.updateMany(
      { postId, status: PostRevisionStatus.PENDING_REVIEW },
      { $set: { status: PostRevisionStatus.REJECTED } },
    );

    const updatedPost = await this.postModel
      .findByIdAndUpdate(
        postId,
        { $set: { status: PostStatus.DRAFT, hasPendingRevision: false } },
        { new: true },
      )
      .lean();

    await this.postApprovalModel.create({
      postId,
      revisionId: latestRevision?._id ?? null,
      reviewerId: adminId,
      action: ApprovalAction.CHANGES_REQUESTED,
      comment: dto.comment ?? null,
    });

    return { ...updatedPost, id: updatedPost?._id.toString() };
  }

  async publishPost(postId: string, adminId: string) {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (post.status !== PostStatus.APPROVED) {
      throw new BadRequestException('Only APPROVED posts can be published');
    }

    const updatedPost = await this.postModel
      .findByIdAndUpdate(
        postId,
        { $set: { status: PostStatus.PUBLISHED, publishedAt: new Date() } },
        { new: true },
      )
      .lean();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'POST_PUBLISHED',
      entityType: 'Post',
      entityId: postId,
      description: 'Post published',
      metadata: { status: PostStatus.PUBLISHED },
    });

    await this.notifications?.create({
      userId: post.authorId.toString(),
      actorId: adminId,
      type: NotificationType.POST_PUBLISHED,
      title: 'Post Published',
      body: `Your post "${post.title}" is now live!`,
      entityType: 'Post',
      entityId: postId,
      actionUrl: `/posts/${post.slug}`,
    });

    await this.walletService?.awardPointsForPublishedPost(postId, adminId);
    this.publicCache?.invalidatePrefix('public:');

    return { ...updatedPost, id: updatedPost?._id.toString() };
  }

  async unpublishPost(postId: string, adminId: string) {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');
    if (post.status !== PostStatus.PUBLISHED) {
      throw new BadRequestException('Only PUBLISHED posts can be unpublished');
    }

    const updated = await this.postModel
      .findByIdAndUpdate(
        postId,
        { $set: { status: PostStatus.APPROVED } },
        { new: true },
      )
      .lean();

    await this.walletService?.reversePointsForPost(
      postId,
      adminId,
      'Post unpublished',
    );
    this.publicCache?.invalidatePrefix('public:');

    return { ...updated, id: updated?._id.toString() };
  }

  async archivePost(postId: string, adminId: string) {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');

    const updatedPost = await this.postModel
      .findByIdAndUpdate(
        postId,
        { $set: { status: PostStatus.ARCHIVED } },
        { new: true },
      )
      .lean();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'POST_ARCHIVED',
      entityType: 'Post',
      entityId: postId,
      description: 'Post archived',
      metadata: { status: PostStatus.ARCHIVED },
    });

    if (post.status === PostStatus.PUBLISHED) {
      await this.walletService?.reversePointsForPost(
        postId,
        adminId,
        'Post archived',
      );
    }
    this.publicCache?.invalidatePrefix('public:');

    return { ...updatedPost, id: updatedPost?._id.toString() };
  }

  async getPostRevisions(postId: string) {
    const revs = await this.postRevisionModel
      .find({ postId })
      .sort({ revisionNumber: -1 })
      .lean();
    return revs.map((r) => ({ ...r, id: r._id.toString() }));
  }

  async getPostStats() {
    const [byStatusRaw, byContentTypeRaw, recentSubmissions, total] =
      await Promise.all([
        this.postModel.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        this.postModel.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$contentType', count: { $sum: 1 } } },
        ]),
        this.postModel.countDocuments({
          status: PostStatus.PENDING,
          updatedAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        }),
        this.postModel.countDocuments(),
      ]);

    const byStatus: Record<string, number> = {};
    for (const row of byStatusRaw) byStatus[row._id] = row.count;

    const byContentType: Record<string, number> = {};
    for (const row of byContentTypeRaw) byContentType[row._id] = row.count;

    return { byStatus, byContentType, recentSubmissions, total };
  }

  // ─── PUBLIC METHODS ──────────────────────────────────────────────────────────

  async publicFindAll(query: PostQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = { status: PostStatus.PUBLISHED };
    if (query.contentType) filter.contentType = query.contentType;
    if (query.language) filter.language = query.language;
    if (query.search) filter.title = new RegExp(escapeRegex(query.search), 'i');
    if (query.categoryId) filter.categoryIds = query.categoryId;

    const [rows, total] = await Promise.all([
      this.postModel
        .find(filter)
        .populate('authorId', 'email profile')
        .populate('categoryIds', 'name slug')
        .sort({ publishedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.postModel.countDocuments(filter),
    ]);

    return {
      data: rows.map((r) => this.formatPost(r)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async publicFindBySlug(slug: string) {
    const post = await this.postModel
      .findOneAndUpdate(
        { slug, status: PostStatus.PUBLISHED },
        { $inc: { viewsCount: 1 } },
        { new: true },
      )
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .lean();

    if (!post) throw new NotFoundException('Post not found');
    return this.formatPost(post);
  }

  async publicFindFeatured() {
    const rows = await this.postModel
      .find({ status: PostStatus.PUBLISHED, isFeatured: true })
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .sort({ publishedAt: -1 })
      .limit(10)
      .lean();
    return rows.map((r) => this.formatPost(r));
  }

  // ─── POST IMAGE MANAGEMENT ───────────────────────────────────────────────────

  private async getAuthorizedPostForImages(
    postId: string,
    userId: string,
    isAdmin: boolean,
  ): Promise<PostDocument> {
    const post = await this.postModel.findById(postId);
    if (!post) throw new NotFoundException('Post not found');

    if (!isAdmin) {
      if (post.authorId.toString() !== userId) {
        throw new ForbiddenException('You do not own this post');
      }
      for (const catId of post.categoryIds || []) {
        await this.assertAuthorCanPostInCategory(userId, catId.toString());
      }
    }

    return post;
  }

  private async persistPostImages(
    post: PostDocument,
    rawImages: PostImageEmbedded[],
  ) {
    const { images, featuredImage, additionalImages } =
      this.normalizePostImages(rawImages);
    const updated = await this.postModel
      .findByIdAndUpdate(
        post._id,
        {
          $set: {
            images,
            featuredImage,
            additionalImages,
          },
        },
        { new: true },
      )
      .populate('authorId', 'email profile')
      .populate('categoryIds', 'name slug')
      .lean();
    this.publicCache?.invalidatePrefix('public:');
    return this.formatPost(updated);
  }

  async uploadPostImages(
    postId: string,
    files: StorageUploadedFile[],
    userId: string,
    isAdmin: boolean,
  ) {
    if (!this.storage) {
      throw new BadRequestException('Storage service is not available');
    }
    if (!files || files.length === 0) {
      throw new BadRequestException('At least one image file is required');
    }

    const post = await this.getAuthorizedPostForImages(postId, userId, isAdmin);
    const existingImages: PostImageEmbedded[] = [...(post.images || [])];
    const maxImages = this.getMaxPostImages();

    if (existingImages.length + files.length > maxImages) {
      throw new BadRequestException(
        `Uploading ${files.length} images exceeds the limit of ${maxImages} images per post`,
      );
    }

    const uploadedPublicIds: string[] = [];
    try {
      const newImages: PostImageEmbedded[] = [];
      for (let i = 0; i < files.length; i++) {
        const asset = this.storage.uploadAsset
          ? await this.storage.uploadAsset(files[i], 'posts')
          : {
              url: await this.storage.uploadFile(files[i], 'posts'),
              secureUrl: '',
              sourceType: 'LOCAL_UPLOAD' as const,
            };
        if (asset.publicId) uploadedPublicIds.push(asset.publicId);

        newImages.push({
          _id: new Types.ObjectId(),
          sourceType: PostImageSourceType.CLOUDINARY_UPLOAD,
          url: asset.secureUrl || asset.url,
          publicId: asset.publicId ?? null,
          width: asset.width ?? null,
          height: asset.height ?? null,
          format: asset.format ?? null,
          bytes: asset.bytes ?? files[i].size,
          isFeatured: existingImages.length === 0 && i === 0,
          order: existingImages.length + i,
        });
      }

      return await this.persistPostImages(post, [...existingImages, ...newImages]);
    } catch (error) {
      for (const publicId of uploadedPublicIds) {
        await this.safeDeleteCloudinaryAsset(publicId, post._id.toString()).catch(
          () => undefined,
        );
      }
      throw error;
    }
  }

  async addExternalPostImage(
    postId: string,
    dto: AddExternalPostImageDto,
    userId: string,
    isAdmin: boolean,
  ) {
    const post = await this.getAuthorizedPostForImages(postId, userId, isAdmin);
    const existingImages: PostImageEmbedded[] = [...(post.images || [])];
    const maxImages = this.getMaxPostImages();

    if (existingImages.length + 1 > maxImages) {
      throw new BadRequestException(
        `A post can contain at most ${maxImages} images`,
      );
    }

    const verifiedUrl =
      dto.checkAccessibility !== false
        ? (await verifyExternalImageAccessible(dto.url)).url
        : assertValidExternalImageUrl(dto.url);

    const updatedList = existingImages.map((img) =>
      dto.isFeatured ? { ...img, isFeatured: false } : img,
    );
    updatedList.push({
      _id: new Types.ObjectId(),
      sourceType: PostImageSourceType.EXTERNAL_URL,
      url: verifiedUrl,
      publicId: null,
      width: null,
      height: null,
      format: null,
      bytes: null,
      isFeatured: Boolean(dto.isFeatured) || existingImages.length === 0,
      order: existingImages.length,
    });

    return this.persistPostImages(post, updatedList);
  }

  async replacePostImage(
    postId: string,
    imageId: string,
    file: StorageUploadedFile,
    userId: string,
    isAdmin: boolean,
  ) {
    if (!this.storage) {
      throw new BadRequestException('Storage service is not available');
    }
    if (!file) {
      throw new BadRequestException('Replacement image file is required');
    }

    const post = await this.getAuthorizedPostForImages(postId, userId, isAdmin);
    const existingImages: PostImageEmbedded[] = [...(post.images || [])];
    const idx = existingImages.findIndex(
      (img) => img._id?.toString() === imageId,
    );
    if (idx === -1) {
      throw new NotFoundException(`Image '${imageId}' not found on this post`);
    }

    const previous = existingImages[idx];

    // 1. Upload new image first
    const asset = this.storage.uploadAsset
      ? await this.storage.uploadAsset(file, 'posts')
      : {
          url: await this.storage.uploadFile(file, 'posts'),
          secureUrl: '',
          sourceType: 'LOCAL_UPLOAD' as const,
        };

    // 2. Update MongoDB only after successful upload
    const updatedList = [...existingImages];
    updatedList[idx] = {
      _id: previous._id ?? new Types.ObjectId(),
      sourceType: PostImageSourceType.CLOUDINARY_UPLOAD,
      url: asset.secureUrl || asset.url,
      publicId: asset.publicId ?? null,
      width: asset.width ?? null,
      height: asset.height ?? null,
      format: asset.format ?? null,
      bytes: asset.bytes ?? file.size,
      isFeatured: previous.isFeatured,
      order: previous.order,
    };

    let result;
    try {
      result = await this.persistPostImages(post, updatedList);
    } catch (dbErr) {
      if (asset.publicId) {
        await this.safeDeleteCloudinaryAsset(
          asset.publicId,
          post._id.toString(),
        ).catch(() => undefined);
      }
      throw dbErr;
    }

    // 3. Delete old Cloudinary image only after DB update succeeds & no other references exist
    if (
      previous.sourceType === PostImageSourceType.CLOUDINARY_UPLOAD &&
      previous.publicId &&
      previous.publicId !== asset.publicId
    ) {
      await this.safeDeleteCloudinaryAsset(
        previous.publicId,
        post._id.toString(),
      ).catch(() => undefined);
    }

    return result;
  }

  async removePostImage(
    postId: string,
    imageId: string,
    userId: string,
    isAdmin: boolean,
  ) {
    const post = await this.getAuthorizedPostForImages(postId, userId, isAdmin);
    const existingImages: PostImageEmbedded[] = [...(post.images || [])];
    const target = existingImages.find((img) => img._id?.toString() === imageId);
    if (!target) {
      throw new NotFoundException(`Image '${imageId}' not found on this post`);
    }

    const remaining = existingImages.filter(
      (img) => img._id?.toString() !== imageId,
    );
    const result = await this.persistPostImages(post, remaining);

    if (
      target.sourceType === PostImageSourceType.CLOUDINARY_UPLOAD &&
      target.publicId
    ) {
      await this.safeDeleteCloudinaryAsset(
        target.publicId,
        post._id.toString(),
      ).catch(() => undefined);
    }

    return result;
  }

  async setFeaturedPostImage(
    postId: string,
    dto: SetFeaturedPostImageDto,
    userId: string,
    isAdmin: boolean,
  ) {
    const post = await this.getAuthorizedPostForImages(postId, userId, isAdmin);
    const existingImages: PostImageEmbedded[] = [...(post.images || [])];
    if (existingImages.length === 0) {
      throw new BadRequestException('Post has no images');
    }

    const matched = existingImages.some(
      (img) =>
        (dto.imageId && img._id?.toString() === dto.imageId) ||
        (dto.url && img.url === dto.url),
    );
    if (!matched) {
      throw new NotFoundException('Specified image not found on this post');
    }

    const updatedList = existingImages.map((img) => ({
      ...img,
      isFeatured:
        (dto.imageId && img._id?.toString() === dto.imageId) ||
        Boolean(dto.url && img.url === dto.url),
    }));

    return this.persistPostImages(post, updatedList);
  }

  async reorderPostImages(
    postId: string,
    dto: ReorderPostImagesDto,
    userId: string,
    isAdmin: boolean,
  ) {
    const post = await this.getAuthorizedPostForImages(postId, userId, isAdmin);
    const existingImages: PostImageEmbedded[] = [...(post.images || [])];
    const orderIndex = new Map(dto.orderedKeys.map((key, idx) => [key, idx]));

    const sorted = [...existingImages].sort((a, b) => {
      const aKey = a._id?.toString() ?? a.url;
      const bKey = b._id?.toString() ?? b.url;
      const aOrder = orderIndex.get(aKey) ?? orderIndex.get(a.url) ?? Number.MAX_SAFE_INTEGER;
      const bOrder = orderIndex.get(bKey) ?? orderIndex.get(b.url) ?? Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder;
    });

    const reordered = sorted.map((img, idx) => ({
      ...img,
      order: idx,
    }));

    return this.persistPostImages(post, reordered);
  }
}
