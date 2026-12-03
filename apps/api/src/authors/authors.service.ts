import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Types, type Connection, type Model } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { AuthorStatus, AuthorType, NotificationType } from '../database/enums.js';
import {
  AuthorProfile,
  AuthorProfileDocument,
  Category,
  CategoryDocument,
  Post,
  PostDocument,
} from '../database/schemas/content.schema.js';
import {
  AuditLog,
  AuditLogDocument,
  Role,
  RoleDocument,
  User,
  UserDocument,
} from '../database/schemas/auth.schema.js';
import { CreateAuthorDto } from './dto/create-author.dto.js';
import { UpdateAuthorDto } from './dto/update-author.dto.js';
import { UpdateOwnProfileDto } from './dto/update-own-profile.dto.js';
import { AuthorQueryDto } from './dto/author-query.dto.js';
import {
  AuthorProfileResponseDto,
  AuthorStatsDto,
  PaginatedAuthorsResponseDto,
} from './dto/author-response.dto.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class AuthorsService {
  constructor(
    @InjectModel(AuthorProfile.name)
    private readonly authorProfileModel: Model<AuthorProfileDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
    @InjectConnection() private readonly connection: Connection,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private mapAuthorResponse(
    author: any,
    postsCount = 0,
  ): AuthorProfileResponseDto {
    const id = author._id?.toString ? author._id.toString() : author.id;
    const userDoc = author.userId && author.userId._id ? author.userId : null;
    const userId = userDoc ? userDoc._id.toString() : String(author.userId);
    const categories = (author.assignedCategoryIds || []) as any[];

    const assignedCategories = categories.map((cat) => ({
      id: cat._id ? `${id}:${cat._id.toString()}` : String(cat),
      categoryId: cat._id ? cat._id.toString() : String(cat),
      name: cat.name,
      slug: cat.slug,
      iconUrl: cat.iconUrl ?? null,
      assignedAt: author.updatedAt || author.createdAt,
    }));

    return {
      id,
      userId,
      displayName: author.displayName,
      bio: author.bio ?? null,
      profileImage: author.profileImage ?? null,
      country: author.country ?? null,
      location: author.location ?? null,
      language: author.language ?? 'en',
      website: author.website ?? null,
      socialLinks: (author.socialLinks as Record<string, any>) ?? null,
      authorType: author.authorType,
      status: author.status,
      user: userDoc
        ? {
            id: userDoc._id.toString(),
            email: userDoc.email,
            phone: userDoc.phone ?? null,
            status: userDoc.status,
          }
        : undefined,
      assignedCategories,
      postsCount,
      createdAt: author.createdAt,
      updatedAt: author.updatedAt,
    };
  }

  private async getPostsCountMap(userIds: Types.ObjectId[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map();
    const counts = await this.postModel.aggregate<{ _id: unknown; count: number }>([
      { $match: { authorId: { $in: userIds } } },
      { $group: { _id: '$authorId', count: { $sum: 1 } } },
    ]);
    return new Map(counts.map((c) => [String(c._id), c.count]));
  }

  async create(dto: CreateAuthorDto, adminId?: string): Promise<AuthorProfileResponseDto> {
    const user = await this.userModel.findById(dto.userId).lean();
    if (!user) {
      throw new NotFoundException(`User with ID '${dto.userId}' not found`);
    }

    const existingAuthor = await this.authorProfileModel
      .findOne({ userId: user._id })
      .lean();
    if (existingAuthor) {
      throw new ConflictException(`User '${user.email}' already has an author profile`);
    }

    const authorRole = await this.roleModel
      .findOne({ name: SystemRole.CATEGORY_AUTHOR })
      .lean();
    if (!authorRole) {
      throw new NotFoundException(
        `Role '${SystemRole.CATEGORY_AUTHOR}' not configured in the system`,
      );
    }

    const categoryObjectIds: Types.ObjectId[] = [];
    if (dto.categoryIds && dto.categoryIds.length > 0) {
      const validCategories = await this.categoryModel
        .find({ _id: { $in: dto.categoryIds }, isActive: true })
        .select('_id')
        .lean();
      if (validCategories.length !== dto.categoryIds.length) {
        throw new BadRequestException(
          'One or more specified categories do not exist or are inactive',
        );
      }
      categoryObjectIds.push(...validCategories.map((c) => c._id as Types.ObjectId));
    }

    const initialStatus = dto.status ?? AuthorStatus.PENDING_REVIEW;
    const session = await this.connection.startSession();
    let createdProfileId = '';

    try {
      await session.withTransaction(async () => {
        const [profile] = await this.authorProfileModel.create(
          [
            {
              userId: user._id,
              displayName: dto.displayName,
              authorType: dto.authorType,
              status: initialStatus,
              bio: dto.bio ?? null,
              profileImage: dto.profileImage ?? null,
              country: dto.country ?? null,
              location: dto.location ?? null,
              language: dto.language ?? 'en',
              website: dto.website ?? null,
              socialLinks: dto.socialLinks ?? null,
              assignedCategoryIds: categoryObjectIds,
            },
          ],
          { session },
        );
        createdProfileId = profile._id.toString();

        await this.userModel.updateOne(
          { _id: user._id },
          { $addToSet: { roleIds: authorRole._id } },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.logAudit({
      userId: adminId,
      action: 'AUTHOR_PROMOTED',
      entityType: 'AuthorProfile',
      entityId: createdProfileId,
      description: `User '${user.email}' promoted to author '${dto.displayName}' (${dto.authorType})`,
      metadata: { userId: user._id.toString(), authorType: dto.authorType, status: initialStatus },
    });

    return this.findById(createdProfileId);
  }

  async findAll(query: AuthorQueryDto): Promise<PaginatedAuthorsResponseDto> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 10;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (query.authorType) filter.authorType = query.authorType;
    if (query.status) filter.status = query.status;
    if (query.country) filter.country = new RegExp(escapeRegex(query.country), 'i');

    if (query.search) {
      const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
      const matchingUsers = await this.userModel
        .find({ email: rx })
        .select('_id')
        .lean();
      filter.$or = [
        { displayName: rx },
        { bio: rx },
        { location: rx },
        { country: rx },
        ...(matchingUsers.length > 0
          ? [{ userId: { $in: matchingUsers.map((u) => u._id) } }]
          : []),
      ];
    }

    const [total, authors] = await Promise.all([
      this.authorProfileModel.countDocuments(filter),
      this.authorProfileModel
        .find(filter)
        .populate('userId', 'email phone status')
        .populate('assignedCategoryIds', 'name slug iconUrl')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const userIds = authors
      .map((a: any) => (a.userId?._id ? a.userId._id : a.userId))
      .filter(Boolean);
    const countsMap = await this.getPostsCountMap(userIds);

    return {
      data: authors.map((a: any) => {
        const uid = a.userId?._id ? a.userId._id.toString() : String(a.userId);
        return this.mapAuthorResponse(a, countsMap.get(uid) ?? 0);
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findById(id: string): Promise<AuthorProfileResponseDto> {
    const author = await this.authorProfileModel
      .findById(id)
      .populate('userId', 'email phone status')
      .populate('assignedCategoryIds', 'name slug iconUrl')
      .lean();

    if (!author) {
      throw new NotFoundException(`Author profile with ID '${id}' not found`);
    }

    const uid = (author as any).userId?._id ?? author.userId;
    const postsCount = await this.postModel.countDocuments({ authorId: uid });
    return this.mapAuthorResponse(author, postsCount);
  }

  async update(
    id: string,
    dto: UpdateAuthorDto,
    adminId?: string,
  ): Promise<AuthorProfileResponseDto> {
    const existing = await this.authorProfileModel.findById(id);
    if (!existing) {
      throw new NotFoundException(`Author profile with ID '${id}' not found`);
    }

    const updated = await this.authorProfileModel.findByIdAndUpdate(
      id,
      {
        $set: {
          ...(dto.authorType && { authorType: dto.authorType }),
          ...(dto.displayName && { displayName: dto.displayName }),
          ...(dto.bio !== undefined && { bio: dto.bio }),
          ...(dto.profileImage !== undefined && { profileImage: dto.profileImage }),
          ...(dto.country !== undefined && { country: dto.country }),
          ...(dto.location !== undefined && { location: dto.location }),
          ...(dto.language !== undefined && { language: dto.language }),
          ...(dto.website !== undefined && { website: dto.website }),
          ...(dto.socialLinks !== undefined && { socialLinks: dto.socialLinks }),
          ...(dto.status && { status: dto.status }),
        },
      },
      { new: true },
    );

    await this.logAudit({
      userId: adminId,
      action: 'AUTHOR_PROFILE_UPDATED',
      entityType: 'AuthorProfile',
      entityId: id,
      description: `Author profile '${updated!.displayName}' updated by admin`,
      metadata: { changes: dto },
    });

    return this.findById(id);
  }

  async updateStatus(
    id: string,
    status: AuthorStatus,
    adminId?: string,
  ): Promise<AuthorProfileResponseDto> {
    const author = await this.authorProfileModel.findById(id);
    if (!author) {
      throw new NotFoundException(`Author profile with ID '${id}' not found`);
    }

    const updated = await this.authorProfileModel.findByIdAndUpdate(
      id,
      { $set: { status } },
      { new: true },
    );

    await this.logAudit({
      userId: adminId,
      action: 'AUTHOR_STATUS_CHANGED',
      entityType: 'AuthorProfile',
      entityId: id,
      description: `Author '${updated!.displayName}' status changed from '${author.status}' to '${status}'`,
      metadata: { previousStatus: author.status, newStatus: status },
    });

    if (this.notifications) {
      let notifType: NotificationType | null = null;
      let notifTitle = 'Author Status Updated';
      let notifBody = `Your author profile status has been updated to ${status}.`;

      if (status === AuthorStatus.SUSPENDED) {
        notifType = NotificationType.AUTHOR_SUSPENDED;
        notifTitle = 'Author Account Suspended';
        notifBody = 'Your author privileges have been suspended.';
      } else if (status === AuthorStatus.ACTIVE && author.status === AuthorStatus.SUSPENDED) {
        notifType = NotificationType.AUTHOR_REACTIVATED;
        notifTitle = 'Author Account Reactivated';
        notifBody = 'Your author privileges have been reactivated.';
      } else if (status === AuthorStatus.ACTIVE && author.status === AuthorStatus.PENDING_REVIEW) {
        notifType = NotificationType.AUTHOR_APPLICATION_APPROVED;
        notifTitle = 'Author Application Approved';
        notifBody = 'Congratulations! Your author application has been approved.';
      } else if (status === AuthorStatus.INACTIVE && author.status === AuthorStatus.PENDING_REVIEW) {
        notifType = NotificationType.AUTHOR_APPLICATION_REJECTED;
        notifTitle = 'Author Application Rejected';
        notifBody = 'Your author application was not approved at this time.';
      }

      if (notifType) {
        await this.notifications.create({
          userId: author.userId.toString(),
          actorId: adminId,
          type: notifType,
          title: notifTitle,
          body: notifBody,
          entityType: 'AuthorProfile',
          entityId: id,
          actionUrl: '/author/posts',
        });
      }
    }

    return this.findById(id);
  }

  async assignCategories(authorId: string, categoryIds: string[], adminId?: string) {
    const author = await this.authorProfileModel.findById(authorId);
    if (!author) {
      throw new NotFoundException(`Author profile with ID '${authorId}' not found`);
    }

    const categories = await this.categoryModel
      .find({ _id: { $in: categoryIds }, isActive: true })
      .lean();
    if (categories.length !== categoryIds.length) {
      throw new BadRequestException(
        'One or more selected categories are invalid or inactive',
      );
    }

    await this.authorProfileModel.updateOne(
      { _id: author._id },
      { $addToSet: { assignedCategoryIds: { $each: categories.map((c) => c._id) } } },
    );

    await this.logAudit({
      userId: adminId,
      action: 'AUTHOR_CATEGORIES_ASSIGNED',
      entityType: 'AuthorProfile',
      entityId: authorId,
      description: `Assigned ${categories.length} category(ies) to author '${author.displayName}'`,
      metadata: { authorId, assignedCategoryIds: categoryIds },
    });

    return this.getAuthorCategories(authorId);
  }

  async removeCategory(authorId: string, categoryId: string, adminId?: string) {
    const author = await this.authorProfileModel.findById(authorId);
    if (!author) {
      throw new NotFoundException(`Author profile with ID '${authorId}' not found`);
    }

    const hasCat = author.assignedCategoryIds.some(
      (id) => id.toString() === categoryId,
    );
    if (!hasCat) {
      throw new NotFoundException('Category assignment not found for this author');
    }

    await this.authorProfileModel.updateOne(
      { _id: author._id },
      { $pull: { assignedCategoryIds: new Types.ObjectId(categoryId) } },
    );

    await this.logAudit({
      userId: adminId,
      action: 'AUTHOR_CATEGORY_REMOVED',
      entityType: 'AuthorProfile',
      entityId: authorId,
      description: `Removed category '${categoryId}' from author '${author.displayName}'`,
      metadata: { authorId, categoryId },
    });

    return { message: 'Category assignment successfully removed', categoryId };
  }

  async getAuthorCategories(authorId: string) {
    const author = await this.authorProfileModel
      .findById(authorId)
      .populate('assignedCategoryIds')
      .lean();

    if (!author) {
      throw new NotFoundException(`Author profile with ID '${authorId}' not found`);
    }

    return ((author.assignedCategoryIds || []) as any[]).map((cat) => ({
      id: `${author._id.toString()}:${cat._id.toString()}`,
      categoryId: cat._id.toString(),
      name: cat.name,
      slug: cat.slug,
      iconUrl: cat.iconUrl ?? null,
      isActive: cat.isActive,
      assignedAt: author.updatedAt || author.createdAt,
    }));
  }

  async getAuthorsByCategory(categoryId: string) {
    const category = await this.categoryModel.findById(categoryId).lean();
    if (!category) {
      throw new NotFoundException(`Category with ID '${categoryId}' not found`);
    }

    const authors = await this.authorProfileModel
      .find({ assignedCategoryIds: category._id })
      .sort({ updatedAt: -1 })
      .lean();

    return authors.map((ap) => ({
      assignmentId: `${ap._id.toString()}:${categoryId}`,
      assignedAt: ap.updatedAt || ap.createdAt,
      userId: ap.userId.toString(),
      authorProfile: { ...ap, id: ap._id.toString() },
    }));
  }

  async getMyProfile(userId: string): Promise<AuthorProfileResponseDto> {
    const author = await this.authorProfileModel
      .findOne({ userId })
      .populate('userId', 'email phone status')
      .populate('assignedCategoryIds', 'name slug iconUrl')
      .lean();

    if (!author) {
      throw new NotFoundException('Author profile not found for the authenticated user');
    }

    const postsCount = await this.postModel.countDocuments({ authorId: userId });
    return this.mapAuthorResponse(author, postsCount);
  }

  async updateMyProfile(
    userId: string,
    dto: UpdateOwnProfileDto,
  ): Promise<AuthorProfileResponseDto> {
    const author = await this.authorProfileModel.findOne({ userId });
    if (!author) {
      throw new NotFoundException('Author profile not found for the authenticated user');
    }

    const updated = await this.authorProfileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          ...(dto.displayName && { displayName: dto.displayName }),
          ...(dto.bio !== undefined && { bio: dto.bio }),
          ...(dto.profileImage !== undefined && { profileImage: dto.profileImage }),
          ...(dto.country !== undefined && { country: dto.country }),
          ...(dto.location !== undefined && { location: dto.location }),
          ...(dto.language !== undefined && { language: dto.language }),
          ...(dto.website !== undefined && { website: dto.website }),
          ...(dto.socialLinks !== undefined && { socialLinks: dto.socialLinks }),
        },
      },
      { new: true },
    );

    return this.findById(updated!._id.toString());
  }

  async getMyCategories(userId: string) {
    const author = await this.authorProfileModel.findOne({ userId }).lean();
    if (!author) {
      throw new NotFoundException('Author profile not found for the authenticated user');
    }

    return this.getAuthorCategories(author._id.toString());
  }

  async getAuthorStats(): Promise<AuthorStatsDto> {
    const [total, local, international, active, pending, suspended] =
      await Promise.all([
        this.authorProfileModel.countDocuments(),
        this.authorProfileModel.countDocuments({ authorType: AuthorType.LOCAL }),
        this.authorProfileModel.countDocuments({
          authorType: AuthorType.INTERNATIONAL,
        }),
        this.authorProfileModel.countDocuments({ status: AuthorStatus.ACTIVE }),
        this.authorProfileModel.countDocuments({
          status: AuthorStatus.PENDING_REVIEW,
        }),
        this.authorProfileModel.countDocuments({ status: AuthorStatus.SUSPENDED }),
      ]);

    return { total, local, international, active, pending, suspended };
  }

  async canAuthorPostInCategory(
    userId: string,
    categoryId: string,
  ): Promise<boolean> {
    const author = await this.authorProfileModel.findOne({ userId }).lean();
    if (!author || author.status !== AuthorStatus.ACTIVE) {
      return false;
    }

    const category = await this.categoryModel.findById(categoryId).lean();
    if (!category || !category.isActive) {
      return false;
    }

    return author.assignedCategoryIds.some((id) => id.toString() === categoryId);
  }

  private async logAudit(params: {
    userId?: string;
    action: string;
    entityType: string;
    entityId: string;
    description: string;
    metadata?: Record<string, any>;
  }) {
    try {
      await this.auditLogModel.create({
        userId: params.userId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        description: params.description,
        metadata: params.metadata ?? {},
      });
    } catch {
      // Non-blocking
    }
  }
}
