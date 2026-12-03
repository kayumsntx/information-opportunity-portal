import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { CategoriesService } from './categories.service.js';

function chainable<T>(result: T) {
  const q: any = {
    populate: vi.fn(() => q),
    select: vi.fn(() => q),
    sort: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('CategoriesService', () => {
  let service: CategoriesService;
  let categoryModel: any;
  let postModel: any;
  let authorProfileModel: any;
  let auditLogModel: any;

  beforeEach(() => {
    categoryModel = {
      find: vi.fn(() => chainable([])),
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(null)),
      create: vi.fn(),
      findByIdAndUpdate: vi.fn(() => chainable({})),
      deleteOne: vi.fn().mockResolvedValue({ deletedCount: 1 }),
      countDocuments: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue([]),
    };
    postModel = {
      countDocuments: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue([]),
    };
    authorProfileModel = {
      countDocuments: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue([]),
    };
    auditLogModel = {
      create: vi.fn().mockResolvedValue({ _id: 'log-1' }),
    };

    service = new CategoriesService(
      categoryModel,
      postModel,
      authorProfileModel,
      auditLogModel,
    );
  });

  describe('create', () => {
    it('creates a category with auto-generated slug', async () => {
      categoryModel.findOne.mockReturnValueOnce(chainable(null));
      categoryModel.create.mockResolvedValueOnce({
        _id: 'cat-1',
        name: 'Jobs',
        slug: 'jobs',
        order: 0,
        isActive: true,
        parentId: null,
        toJSON: () => ({
          id: 'cat-1',
          name: 'Jobs',
          slug: 'jobs',
          order: 0,
          isActive: true,
          parentId: null,
        }),
      });

      const result = await service.create({ name: 'Jobs' }, 'admin-1');

      expect(result.id).toBe('cat-1');
      expect(categoryModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Jobs',
          slug: 'jobs',
          parentId: null,
          isActive: true,
        }),
      );
      expect(auditLogModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CATEGORY_CREATED',
          entityId: 'cat-1',
        }),
      );
    });

    it('throws ConflictException if slug already exists', async () => {
      categoryModel.findOne.mockReturnValueOnce(
        chainable({ _id: 'existing-id', slug: 'jobs' }),
      );

      await expect(service.create({ name: 'Jobs', slug: 'jobs' })).rejects.toThrow(
        ConflictException,
      );
    });

    it('validates parent category exists when parentId is provided', async () => {
      categoryModel.findOne.mockReturnValueOnce(chainable(null));
      categoryModel.findById.mockReturnValueOnce(chainable(null));

      await expect(
        service.create({ name: 'Government Jobs', parentId: 'non-existent-parent' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('update & circular check', () => {
    it('prevents a category from being its own parent', async () => {
      categoryModel.findById.mockResolvedValueOnce({ _id: 'cat-1', slug: 'jobs' });

      await expect(
        service.update('cat-1', { parentId: 'cat-1' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('detects and rejects circular parent relationships', async () => {
      categoryModel.findById
        .mockResolvedValueOnce({ _id: 'cat-1', slug: 'jobs' })
        .mockReturnValueOnce(chainable({ _id: 'cat-3', name: 'Cat 3' }))
        .mockReturnValueOnce(chainable({ parentId: 'cat-2' }))
        .mockReturnValueOnce(chainable({ parentId: 'cat-1' }));

      await expect(
        service.update('cat-1', { parentId: 'cat-3' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('delete safety checks', () => {
    it('prevents deletion if category contains subcategories', async () => {
      categoryModel.findById.mockResolvedValueOnce({
        _id: 'cat-1',
        name: 'Jobs',
        slug: 'jobs',
      });
      categoryModel.countDocuments.mockResolvedValueOnce(1);
      postModel.countDocuments.mockResolvedValueOnce(0);

      await expect(service.delete('cat-1')).rejects.toThrow(BadRequestException);
    });

    it('prevents deletion if category contains posts', async () => {
      categoryModel.findById.mockResolvedValueOnce({
        _id: 'cat-1',
        name: 'Jobs',
        slug: 'jobs',
      });
      categoryModel.countDocuments.mockResolvedValueOnce(0);
      postModel.countDocuments.mockResolvedValueOnce(1);

      await expect(service.delete('cat-1')).rejects.toThrow(BadRequestException);
    });

    it('deletes category safely when no posts and no subcategories exist', async () => {
      categoryModel.findById.mockResolvedValueOnce({
        _id: 'cat-1',
        name: 'Jobs',
        slug: 'jobs',
      });
      categoryModel.countDocuments.mockResolvedValueOnce(0);
      postModel.countDocuments.mockResolvedValueOnce(0);

      const result = await service.delete('cat-1', 'admin-1');

      expect(result.id).toBe('cat-1');
      expect(categoryModel.deleteOne).toHaveBeenCalledWith({ _id: 'cat-1' });
      expect(auditLogModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'CATEGORY_DELETED' }),
      );
    });
  });

  describe('multilingual support and tree generation', () => {
    it('applies translation fallback for requested language', async () => {
      categoryModel.find.mockReturnValueOnce(
        chainable([
          {
            _id: 'cat-1',
            name: 'Education',
            slug: 'education',
            description: 'English description',
            iconUrl: null,
            imageUrl: null,
            order: 0,
            isActive: true,
            parentId: null,
            translations: [
              {
                language: 'bn',
                name: 'শিক্ষা',
                description: 'বাংলা বিবরণ',
              },
            ],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      );

      const result = await service.findAll('bn');

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('শিক্ষা');
      expect(result[0].description).toBe('বাংলা বিবরণ');
    });

    it('falls back to default name if translation for requested language is missing', async () => {
      categoryModel.find.mockReturnValueOnce(
        chainable([
          {
            _id: 'cat-1',
            name: 'Education',
            slug: 'education',
            description: 'English description',
            iconUrl: null,
            imageUrl: null,
            order: 0,
            isActive: true,
            parentId: null,
            translations: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      );

      const result = await service.findAll('de');
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Education');
    });

    it('findTree structures nested parent and child categories', async () => {
      categoryModel.find.mockReturnValueOnce(
        chainable([
          {
            _id: 'cat-root',
            name: 'Jobs',
            slug: 'jobs',
            order: 1,
            isActive: true,
            parentId: null,
            translations: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          {
            _id: 'cat-child',
            name: 'Gov Jobs',
            slug: 'gov-jobs',
            order: 1,
            isActive: true,
            parentId: 'cat-root',
            translations: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      );

      const tree = await service.findTree();
      expect(tree).toHaveLength(1);
      expect(tree[0].id).toBe('cat-root');
      expect(tree[0].children).toHaveLength(1);
      expect(tree[0].children[0].id).toBe('cat-child');
    });
  });

  describe('category statistics', () => {
    it('returns correct counts', async () => {
      categoryModel.countDocuments
        .mockResolvedValueOnce(10)
        .mockResolvedValueOnce(8)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(7);

      const stats = await service.getCategoryStats();
      expect(stats).toEqual({
        total: 10,
        active: 8,
        inactive: 2,
        parentCount: 3,
        childCount: 7,
      });
    });
  });
});
