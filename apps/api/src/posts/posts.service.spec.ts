import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PostsService } from './posts.service.js';
import {
  ContentType,
  PostRevisionStatus,
  PostStatus,
} from '../database/enums.js';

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

describe('PostsService', () => {
  let service: PostsService;
  let postModel: any;
  let categoryModel: any;
  let authorProfileModel: any;
  let tagModel: any;
  let postRevisionModel: any;
  let postApprovalModel: any;
  let auditLogModel: any;

  const mockPost: any = {
    _id: 'post-1',
    title: 'Test Post',
    slug: 'test-post',
    excerpt: 'An excerpt',
    content: 'Content body',
    featuredImage: null,
    contentType: ContentType.JOB,
    language: 'en',
    status: PostStatus.DRAFT,
    publishedAt: null,
    isFeatured: false,
    viewsCount: 0,
    hasPendingRevision: false,
    authorId: 'user-1',
    categoryIds: ['cat-1'],
    tags: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    postModel = {
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(mockPost)),
      find: vi.fn(() => chainable([mockPost])),
      create: vi.fn().mockResolvedValue(mockPost),
      findByIdAndUpdate: vi.fn(() => chainable(mockPost)),
      findOneAndUpdate: vi.fn(() => chainable(mockPost)),
      deleteOne: vi.fn().mockResolvedValue({ deletedCount: 1 }),
      countDocuments: vi.fn().mockResolvedValue(1),
      aggregate: vi.fn().mockResolvedValue([]),
    };
    categoryModel = {
      findById: vi.fn(() =>
        chainable({ _id: 'cat-1', name: 'Jobs', slug: 'jobs', isActive: true }),
      ),
    };
    authorProfileModel = {
      findOne: vi.fn(() =>
        chainable({ _id: 'ap-1', userId: 'user-1', assignedCategoryIds: ['cat-1'] }),
      ),
    };
    tagModel = {
      findOneAndUpdate: vi.fn().mockResolvedValue({ _id: 'tag-1', name: 'tag' }),
    };
    postRevisionModel = {
      create: vi.fn().mockResolvedValue({
        _id: 'rev-1',
        postId: 'post-1',
        revisionNumber: 1,
        status: PostRevisionStatus.PENDING_REVIEW,
      }),
      find: vi.fn(() =>
        chainable([{ _id: 'rev-1', postId: 'post-1', revisionNumber: 1 }]),
      ),
      findOne: vi.fn(() =>
        chainable({ _id: 'rev-1', postId: 'post-1', revisionNumber: 1 }),
      ),
      countDocuments: vi.fn().mockResolvedValue(0),
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    postApprovalModel = {
      create: vi.fn().mockResolvedValue({}),
      find: vi.fn(() => chainable([])),
    };
    auditLogModel = {
      create: vi.fn().mockResolvedValue({}),
    };

    service = new PostsService(
      postModel,
      categoryModel,
      authorProfileModel,
      tagModel,
      postRevisionModel,
      postApprovalModel,
      auditLogModel,
    );
  });

  it('should create a draft post successfully', async () => {
    const dto = {
      title: 'Test Post',
      content: 'Content body',
      contentType: ContentType.JOB,
      categoryIds: ['cat-1'],
    };

    const result = await service.createDraft(dto, 'user-1');

    expect(postModel.create).toHaveBeenCalledOnce();
    expect(result.status).toBe(PostStatus.DRAFT);
    expect(auditLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'POST_CREATED' }),
    );
  });

  it('should throw ForbiddenException when author is not assigned to category', async () => {
    authorProfileModel.findOne.mockReturnValueOnce(
      chainable({ _id: 'ap-1', userId: 'user-1', assignedCategoryIds: [] }),
    );

    await expect(
      service.createDraft(
        {
          title: 'Test',
          content: 'Body',
          contentType: ContentType.JOB,
          categoryIds: ['cat-unassigned'],
        },
        'user-1',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('should throw ForbiddenException when editing another author post', async () => {
    postModel.findById.mockReturnValueOnce(
      chainable({ ...mockPost, authorId: 'user-other' }),
    );

    await expect(
      service.updateDraft('post-1', { title: 'Updated' }, 'user-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('should throw BadRequestException if trying to submit an already PENDING post', async () => {
    const pendingPost = { ...mockPost, status: PostStatus.PENDING };
    postModel.findById
      .mockReturnValueOnce(chainable(pendingPost))
      .mockResolvedValueOnce(pendingPost);

    await expect(service.submitForReview('post-1', 'user-1', {})).rejects.toThrow(
      BadRequestException,
    );
  });

  it('should submit a draft post and set status to PENDING', async () => {
    const pendingPost = {
      ...mockPost,
      status: PostStatus.PENDING,
      hasPendingRevision: true,
    };
    postModel.findByIdAndUpdate.mockReturnValueOnce(chainable(pendingPost));

    const result = await service.submitForReview('post-1', 'user-1', {
      changeLog: 'Initial submit',
    });

    expect(postRevisionModel.create).toHaveBeenCalledOnce();
    expect(postApprovalModel.create).toHaveBeenCalledOnce();
    expect(result.status).toBe(PostStatus.PENDING);
  });

  it('should approve a pending post', async () => {
    const pendingPost = { ...mockPost, status: PostStatus.PENDING };
    const approvedPost = { ...mockPost, status: PostStatus.APPROVED };
    postModel.findById.mockResolvedValueOnce(pendingPost);
    postModel.findByIdAndUpdate.mockReturnValueOnce(chainable(approvedPost));

    const result = await service.approvePost('post-1', 'admin-1', {
      comment: 'Looks good',
    });

    expect(postRevisionModel.updateMany).toHaveBeenCalledWith(
      expect.anything(),
      { $set: { status: PostRevisionStatus.APPROVED } },
    );
    expect(result.status).toBe(PostStatus.APPROVED);
  });

  it('should reject a pending post with a reason', async () => {
    const pendingPost = { ...mockPost, status: PostStatus.PENDING };
    const rejectedPost = { ...mockPost, status: PostStatus.REJECTED };
    postModel.findById.mockResolvedValueOnce(pendingPost);
    postModel.findByIdAndUpdate.mockReturnValueOnce(chainable(rejectedPost));

    const result = await service.rejectPost('post-1', 'admin-1', {
      rejectionReason: 'Needs more detail',
    });

    expect(result.status).toBe(PostStatus.REJECTED);
    expect(postApprovalModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ rejectionReason: 'Needs more detail' }),
    );
  });

  it('should request changes and set status back to DRAFT', async () => {
    const pendingPost = { ...mockPost, status: PostStatus.PENDING };
    const draftPost = { ...mockPost, status: PostStatus.DRAFT };
    postModel.findById.mockResolvedValueOnce(pendingPost);
    postModel.findByIdAndUpdate.mockReturnValueOnce(chainable(draftPost));

    const result = await service.requestChanges('post-1', 'admin-1', {
      comment: 'Please fix grammar',
    });

    expect(result.status).toBe(PostStatus.DRAFT);
  });

  it('should publish an approved post', async () => {
    const approvedPost = { ...mockPost, status: PostStatus.APPROVED };
    const publishedPost = {
      ...mockPost,
      status: PostStatus.PUBLISHED,
      publishedAt: new Date(),
    };
    postModel.findById.mockResolvedValueOnce(approvedPost);
    postModel.findByIdAndUpdate.mockReturnValueOnce(chainable(publishedPost));

    const result = await service.publishPost('post-1', 'admin-1');
    expect(result.status).toBe(PostStatus.PUBLISHED);
  });

  it('should only return PUBLISHED posts in public API', async () => {
    await service.publicFindAll({ page: 1, limit: 10 });
    expect(postModel.find).toHaveBeenCalledWith(
      expect.objectContaining({ status: PostStatus.PUBLISHED }),
    );
  });

  it('should create a revision when admin edits a published post', async () => {
    const publishedPost = { ...mockPost, status: PostStatus.PUBLISHED };
    postModel.findById.mockResolvedValueOnce(publishedPost);
    postModel.findByIdAndUpdate.mockReturnValueOnce(chainable(publishedPost));

    await service.adminUpdate(
      'post-1',
      { title: 'New Title', content: 'New content' },
      'admin-1',
    );
    expect(postRevisionModel.create).toHaveBeenCalledOnce();
  });

  it('should not allow deleting a non-draft post', async () => {
    const publishedPost = { ...mockPost, status: PostStatus.PUBLISHED };
    postModel.findById
      .mockReturnValueOnce(chainable(publishedPost))
      .mockResolvedValueOnce(publishedPost);

    await expect(service.deleteDraft('post-1', 'user-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('should throw BadRequestException if category is inactive', async () => {
    categoryModel.findById.mockReturnValueOnce(
      chainable({ _id: 'cat-inactive', isActive: false }),
    );

    await expect(
      service.createDraft(
        {
          title: 'Test',
          content: 'Body',
          contentType: ContentType.JOB,
          categoryIds: ['cat-inactive'],
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('should auto-suffix slug when conflict exists', async () => {
    postModel.findOne
      .mockReturnValueOnce(chainable({ _id: 'other-id' }))
      .mockReturnValueOnce(chainable(null));

    postModel.create.mockImplementationOnce((data: any) =>
      Promise.resolve({ ...mockPost, slug: data.slug }),
    );
    postModel.findById.mockReturnValueOnce(
      chainable({ ...mockPost, slug: 'test-post-1' }),
    );

    const result = await service.createDraft(
      {
        title: 'test post',
        content: 'Body',
        contentType: ContentType.JOB,
        categoryIds: ['cat-1'],
      },
      'user-1',
    );
    expect(result.slug).toBe('test-post-1');
  });

  it('should return all revisions ordered by revisionNumber desc', async () => {
    postRevisionModel.find.mockReturnValueOnce(
      chainable([
        { _id: 'rev-2', revisionNumber: 2 },
        { _id: 'rev-1', revisionNumber: 1 },
      ]),
    );

    const result = await service.getPostRevisions('post-1');
    expect(result).toHaveLength(2);
    expect(result[0].revisionNumber).toBe(2);
    expect(result[1].revisionNumber).toBe(1);
  });
});
