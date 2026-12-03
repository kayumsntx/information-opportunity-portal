import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsInt,
  IsMongoId,
  IsDateString,
  IsArray,
  Matches,
  Min,
  Max,
  MinLength,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  AdCampaignStatus,
  AdPlacementKey,
  AdProviderType,
  AdTargetDevice,
} from '../../database/enums.js';

export class UpsertProviderDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEnum(AdProviderType)
  type!: AdProviderType;

  @IsBoolean()
  isEnabled!: boolean;

  @IsOptional()
  @Matches(/^pub-\d{16}$/, {
    message: 'publisherId must match Google AdSense format pub-XXXXXXXXXXXXXXXX',
  })
  publisherId?: string;

  @IsOptional()
  @Matches(/^ca-pub-\d{16}$/, {
    message: 'adsenseClientId must match Google AdSense format ca-pub-XXXXXXXXXXXXXXXX',
  })
  adsenseClientId?: string;

  @IsOptional()
  @IsBoolean()
  autoAdsEnabled?: boolean;
}

export class CreatePlacementDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsEnum(AdPlacementKey)
  placementKey!: AdPlacementKey;

  @IsEnum(AdProviderType)
  providerType!: AdProviderType;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  adFormat?: string = 'auto';

  @IsOptional()
  @IsString()
  @MaxLength(60)
  adsenseSlotId?: string;

  @IsOptional()
  @IsBoolean()
  desktopVisible?: boolean = true;

  @IsOptional()
  @IsBoolean()
  mobileVisible?: boolean = true;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean = false;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number = 0;
}

export class UpdatePlacementDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsEnum(AdProviderType)
  providerType?: AdProviderType;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  adFormat?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  adsenseSlotId?: string;

  @IsOptional()
  @IsBoolean()
  desktopVisible?: boolean;

  @IsOptional()
  @IsBoolean()
  mobileVisible?: boolean;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number;
}

export class CreateCampaignDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  advertiserName!: string;

  @IsString()
  @MaxLength(500)
  bannerImageUrl!: string;

  @IsString()
  @MaxLength(500)
  destinationUrl!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  altText!: string;

  @IsMongoId()
  placementId!: string;

  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsOptional()
  @IsEnum(AdCampaignStatus)
  status?: AdCampaignStatus = AdCampaignStatus.DRAFT;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number = 0;

  @IsOptional()
  @IsEnum(AdTargetDevice)
  targetDevice?: AdTargetDevice = AdTargetDevice.ALL;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  sanitizedHtml?: string;
}

export class UpdateCampaignDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  advertiserName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  bannerImageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  destinationUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  altText?: string;

  @IsOptional()
  @IsMongoId()
  placementId?: string;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsEnum(AdCampaignStatus)
  status?: AdCampaignStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number;

  @IsOptional()
  @IsEnum(AdTargetDevice)
  targetDevice?: AdTargetDevice;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  sanitizedHtml?: string;
}

export class UpdateAdSettingsDto {
  @IsOptional()
  @IsBoolean()
  adsEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  adsTxtContent?: string;

  @IsOptional()
  @IsBoolean()
  consentRequired?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludedPaths?: string[];
}
