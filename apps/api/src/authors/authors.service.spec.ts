import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { AuthorsService } from './authors.service.js';
import { AuthorStatus, AuthorType } from '../database/enums.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';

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

describe('AuthorsService', () => {
  let service: AuthorsService;
  let authorProfileModel: any;
  let userModel: any;
  let roleModel: any;
  let categoryModel: any;
  let postModel: any;
  let auditLogModel: any;
  let connection: any;

  beforeEach(() => {
    authorProfileModel = {
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(null)),
      find: vi.fn(() => chainable([])),
      create: vi.fn(),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
      findByIdAndUpdate: vi.fn(() => chainable({})),
      countDocuments: vi.fn().mockResolvedValue(0),
    };
    userModel = {
      findById: vi.fn(() => chainable(null)),
      find: vi.fn(() => chainable([])),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    roleModel = {
      findOne: vi.fn(() => chainable(null)),
    };
    categoryModel = {
      find: vi.fn(() => chainable([])),
      findById: vi.fn(() => chainable(null)),
    };
    postModel = {
      countDocuments: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue([]),
    };
    auditLogModel = {
      create: vi.fn().mockResolvedValue({ _id: 'log-1' }),
    };
    const mockSession = {
      withTransaction: vi.fn(async (cb: () => Promise<void>) => cb()),
      endSession: vi.fn(),
    };
    connection = {
      startSession: vi.fn().mockResolvedValue(mockSession),
    };

    service = new AuthorsService(
      authorProfileModel,
      userModel,
      roleModel,
      categoryModel,
      postModel,
      auditLogModel,
      connection,
    );
  });

  describe('create (promote user to author)', () => {
    it('creates author profile and assigns CATEGORY_AUTHOR role in transaction', async () => {
      userModel.findById.mockReturnValueOnce(
        chainable({ _id: 'user-1', email: 'user@example.com' }),
      );
      authorProfileModel.findOne.mockReturnValueOnce(chainable(null));
      roleModel.findOne.mockReturnValueOnce(
        chainable({ _id: 'role-author-id', name: SystemRole.CATEGORY_AUTHOR }),
      );
      authorProfileModel.create.mockResolvedValueOnce([
        {
          _id: 'author-1',
          userId: 'user-1',
          displayName: 'John Writer',
          authorType: AuthorType.LOCAL,
          status: AuthorStatus.PENDING_REVIEW,
        },
      ]);
      authorProfileModel.findById.mockReturnValueOnce(
        chainable({
          _id: 'author-1',
          userId: { _id: 'user-1', email: 'user@example.com', phone: null, status: 'ACTIVE' },
          displayName: 'John Writer',
          authorType: AuthorType.LOCAL,
          status: AuthorStatus.PENDING_REVIEW,
          assignedCategoryIds: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      const result = await service.create(
        {
          userId: 'user-1',
          authorType: AuthorType.LOCAL,
          displayName: 'John Writer',
        },
        'admin-1',
      );

      expect(result.id).toBe('author-1');
      expect(authorProfileModel.create).toHaveBeenCalled();
      expect(userModel.updateOne).toHaveBeenCalled();
      expect(auditLogModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'AUTHOR_PROMOTED',
          entityId: 'author-1',
        }),
      );
    });

    it('throws ConflictException if user already has an author profile', async () => {
      userModel.findById.mockReturnValueOnce(
        chainable({ _id: 'user-1', email: 'user@example.com' }),
      );
      authorProfileModel.findOne.mockReturnValueOnce(
        chainable({ _id: 'existing-author-id' }),
      );

      await expect(
        service.create({
          userId: 'user-1',
          authorType: AuthorType.LOCAL,
          displayName: 'John Writer',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws NotFoundException if user does not exist', async () => {
      userModel.findById.mockReturnValueOnce(chainable(null));

      await expect(
        service.create({
          userId: 'non-existent',
          authorType: AuthorType.LOCAL,
          displayName: 'John Writer',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('category assignment', () => {
    it('assigns active categories to author', async () => {
      authorProfileModel.findById
        .mockResolvedValueOnce({
          _id: 'author-1',
          userId: 'user-1',
          displayName: 'John Writer',
          assignedCategoryIds: [],
        })
        .mockReturnValueOnce(
          chainable({
            _id: 'author-1',
            userId: 'user-1',
            assignedCategoryIds: [
              { _id: 'cat-1', name: 'Jobs', slug: 'jobs', iconUrl: null, isActive: true },
              { _id: 'cat-2', name: 'Education', slug: 'education', iconUrl: null, isActive: true },
            ],
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );

      categoryModel.find.mockReturnValueOnce(
        chainable([
          { _id: 'cat-1', name: 'Jobs', isActive: true },
          { _id: 'cat-2', name: 'Education', isActive: true },
        ]),
      );

      const result = await service.assignCategories(
        'author-1',
        ['cat-1', 'cat-2'],
        'admin-1',
      );

      expect(result).toHaveLength(2);
      expect(authorProfileModel.updateOne).toHaveBeenCalledTimes(1);
    });

    it('removes a category assignment from author', async () => {
      const catId = '675000000000000000000001';
      authorProfileModel.findById.mockResolvedValueOnce({
        _id: 'author-1',
        userId: 'user-1',
        displayName: 'John Writer',
        assignedCategoryIds: [catId],
      });

      const result = await service.removeCategory('author-1', catId, 'admin-1');
      expect(result.message).toContain('successfully removed');
      expect(authorProfileModel.updateOne).toHaveBeenCalled();
    });
  });

  describe('canAuthorPostInCategory validation rule', () => {
    it('returns true when author is ACTIVE, category is active, and author is assigned', async () => {
      authorProfileModel.findOne.mockReturnValueOnce(
        chainable({
          _id: 'author-1',
          userId: 'user-1',
          status: AuthorStatus.ACTIVE,
          assignedCategoryIds: ['cat-1'],
        }),
      );
      categoryModel.findById.mockReturnValueOnce(
        chainable({ _id: 'cat-1', isActive: true }),
      );

      const canPost = await service.canAuthorPostInCategory('user-1', 'cat-1');
      expect(canPost).toBe(true);
    });

    it('returns false if author is SUSPENDED', async () => {
      authorProfileModel.findOne.mockReturnValueOnce(
        chainable({
          _id: 'author-1',
          userId: 'user-1',
          status: AuthorStatus.SUSPENDED,
          assignedCategoryIds: ['cat-1'],
        }),
      );

      const canPost = await service.canAuthorPostInCategory('user-1', 'cat-1');
      expect(canPost).toBe(false);
    });

    it('returns false if author is not assigned to the category', async () => {
      authorProfileModel.findOne.mockReturnValueOnce(
        chainable({
          _id: 'author-1',
          userId: 'user-1',
          status: AuthorStatus.ACTIVE,
          assignedCategoryIds: [],
        }),
      );
      categoryModel.findById.mockReturnValueOnce(
        chainable({ _id: 'cat-1', isActive: true }),
      );

      const canPost = await service.canAuthorPostInCategory('user-1', 'cat-1');
      expect(canPost).toBe(false);
    });
  });

  describe('author statistics', () => {
    it('returns correct counts', async () => {
      authorProfileModel.countDocuments
        .mockResolvedValueOnce(20)
        .mockResolvedValueOnce(14)
        .mockResolvedValueOnce(6)
        .mockResolvedValueOnce(16)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(1);

      const stats = await service.getAuthorStats();
      expect(stats).toEqual({
        total: 20,
        local: 14,
        international: 6,
        active: 16,
        pending: 3,
        suspended: 1,
      });
    });
  });
});
