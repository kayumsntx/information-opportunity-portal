import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  ApprovalAction,
  AuthorStatus,
  AuthorType,
  ContentType,
  PostRevisionStatus,
  PostStatus,
} from '../enums.js';

@Schema({ _id: false })
export class CategoryTranslationEmbedded {
  @Prop({ type: String, required: true })
  language!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: null })
  description!: string | null;
}

@Schema({ collection: 'categories', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Category {
  @Prop({ type: String, required: true, unique: true })
  slug!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: String, default: null })
  imageUrl!: string | null;

  @Prop({ type: String, default: null })
  iconUrl!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'Category', default: null, index: true })
  parentId!: Types.ObjectId | null;

  @Prop({ type: Boolean, default: true, index: true })
  isActive!: boolean;

  @Prop({ type: Number, default: 0 })
  order!: number;

  @Prop({ type: [CategoryTranslationEmbedded], default: [] })
  translations!: CategoryTranslationEmbedded[];

  createdAt!: Date;
  updatedAt!: Date;
}

export type CategoryDocument = HydratedDocument<Category>;
export const CategorySchema = SchemaFactory.createForClass(Category);

@Schema({ collection: 'author_profiles', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AuthorProfile {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: AuthorType, default: AuthorType.LOCAL, index: true })
  authorType!: AuthorType;

  @Prop({ type: String, enum: AuthorStatus, default: AuthorStatus.PENDING_REVIEW, index: true })
  status!: AuthorStatus;

  @Prop({ type: String, required: true })
  displayName!: string;

  @Prop({ type: String, default: null })
  bio!: string | null;

  @Prop({ type: String, default: null })
  profileImage!: string | null;

  @Prop({ type: String, default: null })
  expertise!: string | null;

  @Prop({ type: String, default: null })
  country!: string | null;

  @Prop({ type: String, default: null })
  location!: string | null;

  @Prop({ type: String, default: 'en' })
  language!: string;

  @Prop({ type: String, default: null })
  city!: string | null;

  @Prop({ type: String, default: null })
  organization!: string | null;

  @Prop({ type: String, default: null })
  website!: string | null;

  @Prop({ type: Object, default: null })
  socialLinks!: Record<string, unknown> | null;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Category' }], default: [] })
  assignedCategoryIds!: Types.ObjectId[];

  @Prop({ type: Boolean, default: false })
  canPublishDirectly!: boolean;

  @Prop({ type: Date, default: null })
  verifiedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AuthorProfileDocument = HydratedDocument<AuthorProfile>;
export const AuthorProfileSchema = SchemaFactory.createForClass(AuthorProfile);
AuthorProfileSchema.index({ assignedCategoryIds: 1 });

@Schema({ collection: 'tags', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Tag {
  @Prop({ type: String, required: true, unique: true })
  name!: string;

  @Prop({ type: String, required: true, unique: true })
  slug!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export type TagDocument = HydratedDocument<Tag>;
export const TagSchema = SchemaFactory.createForClass(Tag);

@Schema({ _id: false })
export class PostSourceEmbedded {
  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  url!: string;
}

export enum PostImageSourceType {
  EXTERNAL_URL = 'EXTERNAL_URL',
  CLOUDINARY_UPLOAD = 'CLOUDINARY_UPLOAD',
}

@Schema({ _id: true })
export class PostImageEmbedded {
  _id?: Types.ObjectId;

  @Prop({ type: String, enum: PostImageSourceType, required: true })
  sourceType!: PostImageSourceType;

  @Prop({ type: String, required: true })
  url!: string;

  @Prop({ type: String, default: null })
  publicId?: string | null;

  @Prop({ type: Number, default: null })
  width?: number | null;

  @Prop({ type: Number, default: null })
  height?: number | null;

  @Prop({ type: String, default: null })
  format?: string | null;

  @Prop({ type: Number, default: null })
  bytes?: number | null;

  @Prop({ type: Boolean, default: false })
  isFeatured!: boolean;

  @Prop({ type: Number, default: 0 })
  order!: number;
}

export const PostImageEmbeddedSchema = SchemaFactory.createForClass(PostImageEmbedded);

@Schema({ collection: 'posts', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Post {
  @Prop({ type: String, required: true, unique: true })
  slug!: string;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, default: null })
  excerpt!: string | null;

  @Prop({ type: String, required: true })
  content!: string;

  @Prop({ type: String, enum: ContentType, required: true, index: true })
  contentType!: ContentType;

  @Prop({ type: String, enum: PostStatus, default: PostStatus.DRAFT, index: true })
  status!: PostStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'AuthorProfile', default: null })
  authorProfileId!: Types.ObjectId | null;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Category' }], default: [] })
  categoryIds!: Types.ObjectId[];

  @Prop({ type: [String], default: [] })
  tags!: string[];

  @Prop({ type: [PostSourceEmbedded], default: [] })
  sources!: PostSourceEmbedded[];

  @Prop({ type: String, default: null })
  featuredImage!: string | null;

  @Prop({ type: String, default: null })
  imageAlt!: string | null;

  @Prop({ type: Object, default: null })
  additionalImages!: unknown;

  @Prop({ type: [PostImageEmbeddedSchema], default: [] })
  images!: PostImageEmbedded[];

  @Prop({ type: Object, default: null })
  attachments!: unknown;

  @Prop({ type: String, default: null, index: true })
  country!: string | null;

  @Prop({ type: String, default: null })
  city!: string | null;

  @Prop({ type: String, default: null })
  organization!: string | null;

  @Prop({ type: String, default: null })
  sourceName!: string | null;

  @Prop({ type: String, default: null })
  sourceUrl!: string | null;

  @Prop({ type: Date, default: null })
  sourcePublicationDate!: Date | null;

  @Prop({ type: Date, default: null })
  lastVerifiedDate!: Date | null;

  @Prop({ type: String, default: 'en', index: true })
  language!: string;

  @Prop({ type: String, default: null })
  applyUrl!: string | null;

  @Prop({ type: Date, default: null, index: true })
  applicationDeadline!: Date | null;

  @Prop({ type: Boolean, default: false })
  isFeatured!: boolean;

  @Prop({ type: Boolean, default: false })
  hasPendingRevision!: boolean;

  @Prop({ type: Number, default: 0 })
  viewsCount!: number;

  @Prop({ type: Date, default: null, index: true })
  publishedAt!: Date | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  approvedById!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  // SEO Fields
  @Prop({ type: String, default: null })
  seoTitle!: string | null;

  @Prop({ type: String, default: null })
  seoDescription!: string | null;

  @Prop({ type: String, default: null })
  canonicalUrl!: string | null;

  @Prop({ type: String, default: null })
  focusKeyword!: string | null;

  @Prop({ type: String, default: null })
  ogImage!: string | null;

  @Prop({ type: Boolean, default: false })
  noIndex!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type PostDocument = HydratedDocument<Post>;
export const PostSchema = SchemaFactory.createForClass(Post);
PostSchema.index({ status: 1, contentType: 1, publishedAt: -1 });
PostSchema.index({ 'images.publicId': 1 }, { sparse: true });
PostSchema.index({ categoryIds: 1, status: 1 });
PostSchema.index({ title: 'text', excerpt: 'text', content: 'text', organization: 'text' });

@Schema({ collection: 'post_revisions', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class PostRevision {
  @Prop({ type: Types.ObjectId, ref: 'Post', required: true, index: true })
  postId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  authorId!: Types.ObjectId;

  @Prop({ type: Number, required: true })
  revisionNumber!: number;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, default: null })
  slug!: string | null;

  @Prop({ type: String, default: null })
  excerpt!: string | null;

  @Prop({ type: String, required: true })
  content!: string;

  @Prop({ type: String, default: null })
  featuredImage!: string | null;

  @Prop({ type: String, default: null })
  seoTitle!: string | null;

  @Prop({ type: String, default: null })
  seoDescription!: string | null;

  @Prop({ type: String, enum: ContentType, default: null })
  contentType!: ContentType | null;

  @Prop({ type: String, default: 'en' })
  language!: string;

  @Prop({ type: String, default: null })
  canonicalUrl!: string | null;

  @Prop({ type: Object, default: null })
  additionalImages!: unknown;

  @Prop({ type: [PostImageEmbeddedSchema], default: [] })
  images!: PostImageEmbedded[];

  @Prop({ type: Object, default: null })
  attachments!: unknown;

  @Prop({ type: String, default: null })
  sourceName!: string | null;

  @Prop({ type: String, default: null })
  sourceUrl!: string | null;

  @Prop({ type: Date, default: null })
  sourcePublicationDate!: Date | null;

  @Prop({ type: Date, default: null })
  lastVerifiedDate!: Date | null;

  @Prop({ type: String, enum: PostRevisionStatus, default: PostRevisionStatus.DRAFT, index: true })
  status!: PostRevisionStatus;

  @Prop({ type: String, default: null })
  changeLog!: string | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: Object, default: null })
  categoriesSnapshot!: unknown;

  @Prop({ type: Object, default: null })
  tagsSnapshot!: unknown;

  createdAt!: Date;
  updatedAt!: Date;
}

export type PostRevisionDocument = HydratedDocument<PostRevision>;
export const PostRevisionSchema = SchemaFactory.createForClass(PostRevision);
PostRevisionSchema.index({ postId: 1, revisionNumber: 1 }, { unique: true });

@Schema({ collection: 'post_approvals', timestamps: { createdAt: true, updatedAt: false }, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class PostApproval {
  @Prop({ type: Types.ObjectId, ref: 'Post', required: true, index: true })
  postId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'PostRevision', default: null })
  revisionId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  reviewerId!: Types.ObjectId;

  @Prop({ type: String, enum: ApprovalAction, required: true })
  action!: ApprovalAction;

  @Prop({ type: String, default: null })
  comment!: string | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  createdAt!: Date;
}

export type PostApprovalDocument = HydratedDocument<PostApproval>;
export const PostApprovalSchema = SchemaFactory.createForClass(PostApproval);
