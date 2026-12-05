import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { PostImageSourceType } from '../../database/schemas/content.schema.js';

export class PostImageItemDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsEnum(PostImageSourceType)
  sourceType!: PostImageSourceType;

  @IsString()
  url!: string;

  @IsOptional()
  @IsString()
  publicId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  width?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  height?: number | null;

  @IsOptional()
  @IsString()
  format?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  bytes?: number | null;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number;
}

export class SetFeaturedPostImageDto {
  @IsOptional()
  @IsString()
  imageId?: string;

  @IsOptional()
  @IsString()
  url?: string;
}

export class ReorderPostImagesDto {
  @IsArray()
  @IsString({ each: true })
  orderedKeys!: string[];
}

export class AddExternalPostImageDto {
  @IsString()
  url!: string;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsBoolean()
  checkAccessibility?: boolean;
}
