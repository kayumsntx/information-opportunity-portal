import {
  IsOptional,
  IsString,
  IsEnum,
  IsInt,
  Min,
  Max,
  MaxLength,
  IsDateString,
  IsIn,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ContentType } from '../../generated/prisma/enums.js';

export const SEARCH_SORT_OPTIONS = [
  'latest',
  'oldest',
  'relevant',
  'deadline_soonest',
  'deadline_latest',
  'title_asc',
] as const;

export type SearchSortOption = (typeof SEARCH_SORT_OPTIONS)[number];

export const DATE_PRESETS = [
  'today',
  'last_7_days',
  'last_30_days',
  'last_90_days',
] as const;

export type DatePreset = (typeof DATE_PRESETS)[number];

export const DEADLINE_STATUSES = [
  'closing_soon',
  'closing_today',
  'closing_7_days',
  'closing_30_days',
  'expired',
] as const;

export type DeadlineStatus = (typeof DEADLINE_STATUSES)[number];

export class SearchQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  categoryId?: string;

  @IsOptional()
  @IsEnum(ContentType)
  contentType?: ContentType;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  country?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  organization?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @MaxLength(10)
  language?: string;

  @IsOptional()
  @IsIn(DATE_PRESETS)
  datePreset?: DatePreset;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsIn(DEADLINE_STATUSES)
  deadlineStatus?: DeadlineStatus;

  @IsOptional()
  @IsDateString()
  deadlineFrom?: string;

  @IsOptional()
  @IsDateString()
  deadlineTo?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return undefined;
  })
  featured?: boolean;

  @IsOptional()
  @IsIn(SEARCH_SORT_OPTIONS)
  sortBy?: SearchSortOption;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 12;
}

export class SearchSuggestionsDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''))
  @IsString()
  @MaxLength(100)
  q!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number = 8;
}
