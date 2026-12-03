import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { UpsertTranslationDto } from './dto/upsert-translation.dto.js';
import {
  CategoryResponseDto,
  CategoryStatsDto,
  CategoryTreeItemDto,
} from './dto/category-response.dto.js';
import {
  AuthorProfile,
  AuthorProfileDocument,
  Category,
  CategoryDocument,
  Post,
  PostDocument,
} from '../database/schemas/content.schema.js';
import { AuditLog, AuditLogDocument } from '../database/schemas/auth.schema.js';

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(AuthorProfile.name)
    private readonly authorProfileModel: Model<AuthorProfileDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
  ) {}

  private applyTranslation<
    T extends {
      name: string;
      description?: string | null;
      translations?: Array<{
        language: string;
        name: string;
        description?: string | null;
      }>;
    },
  >(item: T, lang?: string): T {
    if (!lang || !item.translations || item.translations.length === 0) {
      return item;
    }

    const translation = item.translations.find(
      (t) => t.language.toLowerCase() === lang.toLowerCase(),
    );
    if (translation) {
      return {
        ...item,
        name: translation.name,
        description: translation.description ?? item.description,
      };
    }

    return item;
  }

  private async getPostCountMap(): Promise<Map<string, number>> {
    const counts = await this.postModel.aggregate<{ _id: unknown; count: number }>([
      { $unwind: '$categoryIds' },
      { $group: { _id: '$categoryIds', count: { $sum: 1 } } },
    ]);
    return new Map(counts.map((c) => [String(c._id), c.count]));
  }

  private async getAuthorCountMap(): Promise<Map<string, number>> {
    const counts = await this.authorProfileModel.aggregate<{
      _id: unknown;
      count: number;
    }>([
      { $unwind: '$assignedCategoryIds' },
      { $group: { _id: '$assignedCategoryIds', count: { $sum: 1 } } },
    ]);
    return new Map(counts.map((c) => [String(c._id), c.count]));
  }

  // ==========================================================================
  // PUBLIC APIS
  // ==========================================================================

  async findAll(lang?: string): Promise<CategoryResponseDto[]> {
    const [categories, postCountMap] = await Promise.all([
      this.categoryModel
        .find({ isActive: true })
        .populate<{ parentId: { _id: any; name: string; slug: string } | null }>(
          'parentId',
          'name slug',
        )
        .sort({ order: 1, name: 1 })
        .lean(),
      this.getPostCountMap(),
    ]);

    return categories.map((cat) => {
      const id = cat._id.toString();
      const parentObj = cat.parentId
        ? {
            id: cat.parentId._id.toString(),
            name: cat.parentId.name,
            slug: cat.parentId.slug,
          }
        : null;
      const transformed = this.applyTranslation(cat, lang);
      return {
        id,
        name: transformed.name,
        slug: transformed.slug,
        description: transformed.description,
        iconUrl: transformed.iconUrl,
        imageUrl: transformed.imageUrl,
        order: transformed.order,
        isActive: transformed.isActive,
        parentId: parentObj ? parentObj.id : null,
        parent: parentObj as any,
        postCount: postCountMap.get(id) ?? 0,
        createdAt: transformed.createdAt,
        updatedAt: transformed.updatedAt,
      };
    });
  }

  async findTree(lang?: string): Promise<CategoryTreeItemDto[]> {
    const [allActive, postCountMap] = await Promise.all([
      this.categoryModel
        .find({ isActive: true })
        .sort({ order: 1, name: 1 })
        .lean(),
      this.getPostCountMap(),
    ]);

    const translatedList: CategoryTreeItemDto[] = allActive.map((cat) => {
      const id = cat._id.toString();
      const translated = this.applyTranslation(cat, lang);
      return {
        id,
        name: translated.name,
        slug: translated.slug,
        description: translated.description,
        iconUrl: translated.iconUrl,
        imageUrl: translated.imageUrl,
        order: translated.order,
        isActive: translated.isActive,
        parentId: translated.parentId ? translated.parentId.toString() : null,
        postCount: postCountMap.get(id) ?? 0,
        createdAt: translated.createdAt,
        updatedAt: translated.updatedAt,
        children: [] as CategoryTreeItemDto[],
      };
    });

    const map = new Map<string, CategoryTreeItemDto>();
    for (const item of translatedList) {
      map.set(item.id, item);
    }

    const tree: CategoryTreeItemDto[] = [];
    for (const item of translatedList) {
      if (item.parentId && map.has(item.parentId)) {
        map.get(item.parentId)!.children.push(item);
      } else {
        tree.push(item);
      }
    }

    return tree;
  }

  async findBySlug(slug: string, lang?: string): Promise<CategoryResponseDto> {
    const category = await this.categoryModel
      .findOne({ slug })
      .populate('parentId')
      .lean();

    if (!category || !category.isActive) {
      throw new NotFoundException(`Category with slug '${slug}' not found`);
    }

    const id = category._id.toString();
    const [children, postCount] = await Promise.all([
      this.categoryModel
        .find({ parentId: category._id, isActive: true })
        .sort({ order: 1, name: 1 })
        .lean(),
      this.postModel.countDocuments({ categoryIds: category._id }),
    ]);

    const transformed = this.applyTranslation(category, lang);
    const translatedChildren = children.map((child) => ({
      ...this.applyTranslation(child, lang),
      id: child._id.toString(),
    }));

    return {
      id,
      name: transformed.name,
      slug: transformed.slug,
      description: transformed.description,
      iconUrl: transformed.iconUrl,
      imageUrl: transformed.imageUrl,
      order: transformed.order,
      isActive: transformed.isActive,
      parentId: transformed.parentId
        ? (transformed.parentId as any)._id?.toString() || String(transformed.parentId)
        : null,
      parent: transformed.parentId as any,
      children: translatedChildren as any,
      translations: transformed.translations as any,
      postCount,
      createdAt: transformed.createdAt,
      updatedAt: transformed.updatedAt,
    };
  }

  // ==========================================================================
  // ADMIN APIS
  // ==========================================================================

  async adminFindAll() {
    const [categories, postCountMap, authorCountMap, childCounts] =
      await Promise.all([
        this.categoryModel
          .find()
          .populate<{ parentId: { _id: any; name: string; slug: string } | null }>(
            'parentId',
            'name slug',
          )
          .sort({ order: 1, name: 1 })
          .lean(),
        this.getPostCountMap(),
        this.getAuthorCountMap(),
        this.categoryModel.aggregate<{ _id: unknown; count: number }>([
          { $match: { parentId: { $ne: null } } },
          { $group: { _id: '$parentId', count: { $sum: 1 } } },
        ]),
      ]);

    const childCountMap = new Map(childCounts.map((c) => [String(c._id), c.count]));

    return categories.map((cat) => {
      const id = cat._id.toString();
      const parentObj = cat.parentId
        ? {
            id: cat.parentId._id.toString(),
            name: cat.parentId.name,
            slug: cat.parentId.slug,
          }
        : null;
      return {
        id,
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        iconUrl: cat.iconUrl,
        imageUrl: cat.imageUrl,
        order: cat.order,
        isActive: cat.isActive,
        parentId: parentObj ? parentObj.id : null,
        parent: parentObj,
        translations: cat.translations,
        childrenCount: childCountMap.get(id) ?? 0,
        postsCount: postCountMap.get(id) ?? 0,
        authorsCount: authorCountMap.get(id) ?? 0,
        createdAt: cat.createdAt,
        updatedAt: cat.updatedAt,
      };
    });
  }

  async adminFindById(id: string) {
    const category = await this.categoryModel
      .findById(id)
      .populate('parentId')
      .lean();

    if (!category) {
      throw new NotFoundException(`Category with ID '${id}' not found`);
    }

    const [children, postCount, authorCount, postCountMap] = await Promise.all([
      this.categoryModel
        .find({ parentId: category._id })
        .sort({ order: 1, name: 1 })
        .lean(),
      this.postModel.countDocuments({ categoryIds: category._id }),
      this.authorProfileModel.countDocuments({
        assignedCategoryIds: category._id,
      }),
      this.getPostCountMap(),
    ]);

    return {
      ...category,
      id: category._id.toString(),
      children: children.map((c) => ({
        ...c,
        id: c._id.toString(),
        postCount: postCountMap.get(c._id.toString()) ?? 0,
      })),
      postCount,
      authorCount,
    };
  }

  async create(dto: CreateCategoryDto, adminId?: string) {
    const targetSlug = dto.slug ? slugify(dto.slug) : slugify(dto.name);

    if (!targetSlug) {
      throw new BadRequestException('A valid category name or slug is required');
    }

    const existingSlug = await this.categoryModel
      .findOne({ slug: targetSlug })
      .lean();
    if (existingSlug) {
      throw new ConflictException(`Category with slug '${targetSlug}' already exists`);
    }

    if (dto.parentId) {
      const parent = await this.categoryModel.findById(dto.parentId).lean();
      if (!parent) {
        throw new NotFoundException(`Parent category with ID '${dto.parentId}' not found`);
      }
    }

    const category = await this.categoryModel.create({
      name: dto.name,
      slug: targetSlug,
      description: dto.description ?? null,
      iconUrl: dto.iconUrl ?? null,
      imageUrl: dto.imageUrl ?? null,
      parentId: dto.parentId ?? null,
      order: dto.order ?? 0,
      isActive: dto.isActive !== undefined ? dto.isActive : true,
    });

    await this.logAudit({
      userId: adminId,
      action: 'CATEGORY_CREATED',
      entityType: 'Category',
      entityId: category._id.toString(),
      description: `Category '${category.name}' created with slug '${category.slug}'`,
      metadata: {
        name: category.name,
        slug: category.slug,
        parentId: category.parentId?.toString() ?? null,
      },
    });

    return category.toJSON();
  }

  async update(id: string, dto: UpdateCategoryDto, adminId?: string) {
    const existing = await this.categoryModel.findById(id);
    if (!existing) {
      throw new NotFoundException(`Category with ID '${id}' not found`);
    }

    let targetSlug = existing.slug;
    if (dto.slug && dto.slug !== existing.slug) {
      targetSlug = slugify(dto.slug);
      const conflict = await this.categoryModel
        .findOne({ slug: targetSlug })
        .lean();
      if (conflict && conflict._id.toString() !== id) {
        throw new ConflictException(`Category with slug '${targetSlug}' already exists`);
      }
    }

    if (dto.parentId !== undefined) {
      if (dto.parentId === id) {
        throw new BadRequestException('A category cannot be its own parent');
      }

      if (dto.parentId !== null) {
        const parent = await this.categoryModel.findById(dto.parentId).lean();
        if (!parent) {
          throw new NotFoundException(`Parent category with ID '${dto.parentId}' not found`);
        }
        await this.assertNoCircularParent(id, dto.parentId);
      }
    }

    const updated = await this.categoryModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            ...(dto.name && { name: dto.name }),
            ...(dto.slug && { slug: targetSlug }),
            ...(dto.description !== undefined && { description: dto.description }),
            ...(dto.iconUrl !== undefined && { iconUrl: dto.iconUrl }),
            ...(dto.imageUrl !== undefined && { imageUrl: dto.imageUrl }),
            ...(dto.parentId !== undefined && { parentId: dto.parentId }),
            ...(dto.order !== undefined && { order: dto.order }),
            ...(dto.isActive !== undefined && { isActive: dto.isActive }),
          },
        },
        { new: true },
      )
      .populate('parentId');

    await this.logAudit({
      userId: adminId,
      action: 'CATEGORY_UPDATED',
      entityType: 'Category',
      entityId: id,
      description: `Category '${updated!.name}' updated`,
      metadata: { changes: dto },
    });

    return updated!.toJSON();
  }

  async updateStatus(id: string, isActive: boolean, adminId?: string) {
    const existing = await this.categoryModel.findById(id);
    if (!existing) {
      throw new NotFoundException(`Category with ID '${id}' not found`);
    }

    const updated = await this.categoryModel.findByIdAndUpdate(
      id,
      { $set: { isActive } },
      { new: true },
    );

    await this.logAudit({
      userId: adminId,
      action: 'CATEGORY_STATUS_CHANGED',
      entityType: 'Category',
      entityId: id,
      description: `Category '${updated!.name}' status changed to ${isActive ? 'ACTIVE' : 'INACTIVE'}`,
      metadata: { previousStatus: existing.isActive, newStatus: isActive },
    });

    return updated!.toJSON();
  }

  async delete(id: string, adminId?: string) {
    const category = await this.categoryModel.findById(id);
    if (!category) {
      throw new NotFoundException(`Category with ID '${id}' not found`);
    }

    const [childrenCount, postCount] = await Promise.all([
      this.categoryModel.countDocuments({ parentId: category._id }),
      this.postModel.countDocuments({ categoryIds: category._id }),
    ]);

    if (childrenCount > 0) {
      throw new BadRequestException(
        `Cannot delete category '${category.name}' because it contains ${childrenCount} subcategory(ies). Please reassign or delete child categories first, or deactivate this category instead.`,
      );
    }

    if (postCount > 0) {
      throw new BadRequestException(
        `Cannot delete category '${category.name}' because it contains ${postCount} post(s). Deactivate this category instead of deleting to preserve content integrity.`,
      );
    }

    await this.categoryModel.deleteOne({ _id: category._id });

    await this.logAudit({
      userId: adminId,
      action: 'CATEGORY_DELETED',
      entityType: 'Category',
      entityId: id,
      description: `Category '${category.name}' (${category.slug}) deleted`,
      metadata: { name: category.name, slug: category.slug },
    });

    return {
      message: `Category '${category.name}' successfully deleted`,
      id,
    };
  }

  async upsertTranslation(id: string, dto: UpsertTranslationDto, adminId?: string) {
    const category = await this.categoryModel.findById(id);
    if (!category) {
      throw new NotFoundException(`Category with ID '${id}' not found`);
    }

    const lang = dto.language.toLowerCase();
    const existingIdx = category.translations.findIndex(
      (t) => t.language.toLowerCase() === lang,
    );

    const translationEntry = {
      language: lang,
      name: dto.name,
      description: dto.description ?? null,
    };

    if (existingIdx >= 0) {
      category.translations[existingIdx] = translationEntry;
    } else {
      category.translations.push(translationEntry);
    }

    await category.save();

    await this.logAudit({
      userId: adminId,
      action: 'CATEGORY_TRANSLATION_UPSERTED',
      entityType: 'Category',
      entityId: id,
      description: `Translation for '${category.name}' in language '${dto.language}' updated`,
      metadata: { language: dto.language, name: dto.name },
    });

    return translationEntry;
  }

  async getCategoryStats(): Promise<CategoryStatsDto> {
    const [total, active, inactive, parentCount, childCount] = await Promise.all([
      this.categoryModel.countDocuments(),
      this.categoryModel.countDocuments({ isActive: true }),
      this.categoryModel.countDocuments({ isActive: false }),
      this.categoryModel.countDocuments({ parentId: null }),
      this.categoryModel.countDocuments({ parentId: { $ne: null } }),
    ]);

    return {
      total,
      active,
      inactive,
      parentCount,
      childCount,
    };
  }

  private async assertNoCircularParent(
    categoryId: string,
    candidateParentId: string,
  ): Promise<void> {
    let currentParentId: string | null = candidateParentId;
    const visited = new Set<string>();

    while (currentParentId) {
      if (currentParentId === categoryId) {
        throw new BadRequestException(
          'Circular parent-child relationship detected. A category cannot be a child of its own descendant.',
        );
      }

      if (visited.has(currentParentId)) {
        break;
      }
      visited.add(currentParentId);

      const parentRecord: { parentId?: unknown } | null = await this.categoryModel
        .findById(currentParentId)
        .select('parentId')
        .lean();

      currentParentId = parentRecord?.parentId
        ? parentRecord.parentId.toString()
        : null;
    }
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
      // Audit log failures should not fail the main business transaction
    }
  }
}
