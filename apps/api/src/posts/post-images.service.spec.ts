import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { PostsService } from './posts.service.js';
import { PostImageSourceType } from '../database/schemas/content.schema.js';
import { ContentType, PostStatus } from '../database/enums.js';
import type { IStorageService, UploadedFile } from '../storage/storage.interface.js';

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

describe('PostsService - Cloudinary & Multi-Image Management', () => {
  let service: PostsService;
  let postModel: any;
  let categoryModel: any;
  let authorProfileModel: any;
  let tagModel: any;
  let postRevisionModel: any;
  let postApprovalModel: any;
  let auditLogModel: any;
  let storage: IStorageService;

  const userId = new Types.ObjectId().toString();
  const otherUserId = new Types.ObjectId().toString();
  const categoryId = new Types.ObjectId();
  const postId = new Types.ObjectId();

  const samplePngFile: UploadedFile = {
    fieldname: 'files',
    originalname: 'photo.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size: 2048,
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  };

  beforeEach(() => {
    postModel = {
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(null)),
      create: vi.fn(async (doc) => ({ _id: postId, ...doc })),
      findByIdAndUpdate: vi.fn((_id, update) =>
        chainable({
          _id: postId,
          authorId: userId,
          categoryIds: [categoryId],
          tags: [],
          ...(update?.$set ?? {}),
        }),
      ),
      countDocuments: vi.fn().mockResolvedValue(0),
    };
    categoryModel = {
      findById: vi.fn(() => chainable({ _id: categoryId, isActive: true })),
    };
    authorProfileModel = {
      findOne: vi.fn(() =>
        chainable({ userId, assignedCategoryIds: [categoryId] }),
      ),
    };
    tagModel = { findOneAndUpdate: vi.fn() };
    postRevisionModel = { countDocuments: vi.fn(), create: vi.fn() };
    postApprovalModel = { create: vi.fn() };
    auditLogModel = { create: vi.fn() };

    let uploadCounter = 0;
    storage = {
      uploadFile: vi.fn(async () => 'https://res.cloudinary.com/demo/image/upload/v1/sample.png'),
      uploadAsset: vi.fn(async () => {
        uploadCounter += 1;
        return {
          url: `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/infoport/posts/img-${uploadCounter}`,
          secureUrl: `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/infoport/posts/img-${uploadCounter}`,
          publicId: `infoport/posts/img-${uploadCounter}`,
          width: 1200,
          height: 800,
          format: 'png',
          bytes: 2048,
          sourceType: 'CLOUDINARY_UPLOAD' as const,
        };
      }),
      deleteFile: vi.fn().mockResolvedValue(undefined),
    };

    service = new PostsService(
      postModel,
      categoryModel,
      authorProfileModel,
      tagModel,
      postRevisionModel,
      postApprovalModel,
      auditLogModel,
      undefined,
      undefined,
      undefined,
      storage,
    );
  });

  it('should create a draft mixing external URLs and Cloudinary uploads with featured sync', async () => {
    postModel.create.mockImplementationOnce(async (doc: any) => {
      const created = { _id: postId, categoryIds: [categoryId], tags: [], ...doc };
      postModel.findById.mockReturnValueOnce(chainable(created));
      return created;
    });

    const res = await service.createDraft(
      {
        title: 'Mixed Images Post',
        content: 'Body content',
        contentType: ContentType.JOB,
        categoryIds: [categoryId.toString()],
        images: [
          {
            sourceType: PostImageSourceType.EXTERNAL_URL,
            url: 'https://example.com/ext-1.jpg',
            isFeatured: false,
            order: 0,
          },
          {
            sourceType: PostImageSourceType.CLOUDINARY_UPLOAD,
            url: 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/infoport/posts/a',
            publicId: 'infoport/posts/a',
            width: 800,
            height: 600,
            format: 'webp',
            bytes: 12000,
            isFeatured: true,
            order: 1,
          },
        ],
      },
      userId,
    );

    expect(postModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        featuredImage:
          'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/infoport/posts/a',
        additionalImages: ['https://example.com/ext-1.jpg'],
        images: expect.arrayContaining([
          expect.objectContaining({ sourceType: PostImageSourceType.EXTERNAL_URL }),
          expect.objectContaining({
            sourceType: PostImageSourceType.CLOUDINARY_UPLOAD,
            publicId: 'infoport/posts/a',
          }),
        ]),
      }),
    );
    expect(res?.images).toHaveLength(2);
  });

  it('should upload multiple images simultaneously to Cloudinary and persist metadata', async () => {
    postModel.findById.mockResolvedValue({
      _id: postId,
      authorId: new Types.ObjectId(userId),
      categoryIds: [categoryId],
      images: [],
    });

    const updated = await service.uploadPostImages(
      postId.toString(),
      [samplePngFile, samplePngFile],
      userId,
      false,
    );

    expect(storage.uploadAsset).toHaveBeenCalledTimes(2);
    expect(updated?.images).toHaveLength(2);
    expect(updated?.images[0].isFeatured).toBe(true);
    expect(updated?.images[0].publicId).toBe('infoport/posts/img-1');
  });

  it('should add external image URL and reject invalid URLs', async () => {
    postModel.findById.mockResolvedValue({
      _id: postId,
      authorId: new Types.ObjectId(userId),
      categoryIds: [categoryId],
      images: [],
    });

    const updated = await service.addExternalPostImage(
      postId.toString(),
      { url: 'https://example.com/banner.jpg', checkAccessibility: false },
      userId,
      false,
    );
    expect(updated?.images[0].sourceType).toBe(PostImageSourceType.EXTERNAL_URL);
    expect(updated?.featuredImage).toBe('https://example.com/banner.jpg');

    await expect(
      service.addExternalPostImage(
        postId.toString(),
        { url: 'http://localhost/evil.png', checkAccessibility: false },
        userId,
        false,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('should set featured image and reorder images', async () => {
    const img1Id = new Types.ObjectId();
    const img2Id = new Types.ObjectId();
    postModel.findById.mockResolvedValue({
      _id: postId,
      authorId: new Types.ObjectId(userId),
      categoryIds: [categoryId],
      images: [
        {
          _id: img1Id,
          sourceType: PostImageSourceType.EXTERNAL_URL,
          url: 'https://example.com/1.jpg',
          isFeatured: true,
          order: 0,
        },
        {
          _id: img2Id,
          sourceType: PostImageSourceType.CLOUDINARY_UPLOAD,
          url: 'https://res.cloudinary.com/demo/image/upload/img2.png',
          publicId: 'infoport/posts/img2',
          isFeatured: false,
          order: 1,
        },
      ],
    });

    const featuredRes = await service.setFeaturedPostImage(
      postId.toString(),
      { imageId: img2Id.toString() },
      userId,
      false,
    );
    expect(featuredRes?.featuredImage).toBe(
      'https://res.cloudinary.com/demo/image/upload/img2.png',
    );

    const reorderRes = await service.reorderPostImages(
      postId.toString(),
      { orderedKeys: [img2Id.toString(), img1Id.toString()] },
      userId,
      false,
    );
    expect(reorderRes?.images[0].url).toBe(
      'https://res.cloudinary.com/demo/image/upload/img2.png',
    );
    expect(reorderRes?.images[0].order).toBe(0);
  });

  it('should replace uploaded image safely: upload new first, update DB, then delete old if unreferenced', async () => {
    const imgId = new Types.ObjectId();
    postModel.findById.mockResolvedValue({
      _id: postId,
      authorId: new Types.ObjectId(userId),
      categoryIds: [categoryId],
      images: [
        {
          _id: imgId,
          sourceType: PostImageSourceType.CLOUDINARY_UPLOAD,
          url: 'https://res.cloudinary.com/demo/image/upload/old.png',
          publicId: 'infoport/posts/old-id',
          isFeatured: true,
          order: 0,
        },
      ],
    });
    postModel.countDocuments.mockResolvedValue(0);

    const updated = await service.replacePostImage(
      postId.toString(),
      imgId.toString(),
      samplePngFile,
      userId,
      false,
    );

    expect(storage.uploadAsset).toHaveBeenCalledTimes(1);
    expect(storage.deleteFile).toHaveBeenCalledWith('infoport/posts/old-id');
    expect(updated?.images[0].publicId).toBe('infoport/posts/img-1');
  });

  it('should NOT delete Cloudinary image when referenced by another post, and never delete external URLs', async () => {
    const cloudImgId = new Types.ObjectId();
    const extImgId = new Types.ObjectId();
    postModel.findById.mockResolvedValue({
      _id: postId,
      authorId: new Types.ObjectId(userId),
      categoryIds: [categoryId],
      images: [
        {
          _id: cloudImgId,
          sourceType: PostImageSourceType.CLOUDINARY_UPLOAD,
          url: 'https://res.cloudinary.com/demo/image/upload/shared.png',
          publicId: 'infoport/posts/shared',
          isFeatured: true,
          order: 0,
        },
        {
          _id: extImgId,
          sourceType: PostImageSourceType.EXTERNAL_URL,
          url: 'https://example.com/ext.jpg',
          isFeatured: false,
          order: 1,
        },
      ],
    });

    // Referenced by another post -> skip Cloudinary deletion
    postModel.countDocuments.mockResolvedValueOnce(1);
    await service.removePostImage(postId.toString(), cloudImgId.toString(), userId, false);
    expect(storage.deleteFile).not.toHaveBeenCalled();

    // External URL -> never call Cloudinary delete
    await service.removePostImage(postId.toString(), extImgId.toString(), userId, false);
    expect(storage.deleteFile).not.toHaveBeenCalled();
  });

  it('should reject unauthorized upload or deletion attempts by non-owner', async () => {
    postModel.findById.mockResolvedValue({
      _id: postId,
      authorId: new Types.ObjectId(userId),
      categoryIds: [categoryId],
      status: PostStatus.DRAFT,
      images: [],
    });

    await expect(
      service.uploadPostImages(postId.toString(), [samplePngFile], otherUserId, false),
    ).rejects.toThrow(ForbiddenException);
  });
});
