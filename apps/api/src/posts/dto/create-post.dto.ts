import { IsString, IsOptional, IsBoolean, IsArray, IsEnum, IsUrl, IsDateString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ContentType } from '../../database/enums.js';
import { PostImageItemDto } from './post-image.dto.js';

export class CreatePostDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  excerpt?: string;

  @IsString()
  content!: string;

  @IsOptional()
  @IsString()
  featuredImage?: string;

  @IsEnum(ContentType)
  contentType!: ContentType;

  @IsOptional()
  @IsString()
  language?: string;

  @IsArray()
  @IsString({ each: true })
  categoryIds!: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsString()
  sourceName?: string;

  @IsOptional()
  @IsString()
  sourceUrl?: string;

  @IsOptional()
  @IsDateString()
  sourcePublicationDate?: string;

  @IsOptional()
  @IsDateString()
  lastVerifiedDate?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  organization?: string;

  @IsOptional()
  @IsDateString()
  applicationDeadline?: string;

  @IsOptional()
  @IsString()
  seoTitle?: string;

  @IsOptional()
  @IsString()
  seoDescription?: string;

  @IsOptional()
  @IsUrl()
  canonicalUrl?: string;

  @IsOptional()
  @IsString()
  focusKeyword?: string;

  @IsOptional()
  @IsString()
  ogImage?: string;

  @IsOptional()
  @IsString()
  imageAlt?: string;

  @IsOptional()
  additionalImages?: unknown;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PostImageItemDto)
  images?: PostImageItemDto[];

  @IsOptional()
  attachments?: unknown;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;
}
