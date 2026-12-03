import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  AdCampaignStatus,
  AdPlacementKey,
  AdProviderType,
  AdTargetDevice,
} from '../enums.js';

@Schema({ collection: 'advertisement_providers', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AdvertisementProvider {
  @Prop({ type: String, enum: AdProviderType, required: true, unique: true })
  type!: AdProviderType;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: Boolean, default: false })
  isEnabled!: boolean;

  @Prop({ type: String, default: null })
  publisherId!: string | null;

  @Prop({ type: String, default: null })
  adsenseClientId!: string | null;

  @Prop({ type: Boolean, default: false })
  autoAdsEnabled!: boolean;

  @Prop({ type: String, default: null })
  adsTxtContent!: string | null;

  @Prop({ type: Object, default: null })
  config!: Record<string, unknown> | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AdvertisementProviderDocument = HydratedDocument<AdvertisementProvider>;
export const AdvertisementProviderSchema = SchemaFactory.createForClass(AdvertisementProvider);

@Schema({ collection: 'ad_placements', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AdPlacement {
  @Prop({ type: String, enum: AdPlacementKey, required: true, unique: true })
  placementKey!: AdPlacementKey;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: String, enum: AdProviderType, required: true })
  providerType!: AdProviderType;

  @Prop({ type: String, default: 'auto' })
  adFormat!: string;

  @Prop({ type: String, default: null })
  adsenseSlotId!: string | null;

  @Prop({ type: Boolean, default: true })
  desktopVisible!: boolean;

  @Prop({ type: Boolean, default: true })
  mobileVisible!: boolean;

  @Prop({ type: Boolean, default: false })
  isEnabled!: boolean;

  @Prop({ type: Number, default: 0 })
  priority!: number;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AdPlacementDocument = HydratedDocument<AdPlacement>;
export const AdPlacementSchema = SchemaFactory.createForClass(AdPlacement);

@Schema({ collection: 'ad_campaigns', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AdCampaign {
  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  advertiserName!: string;

  @Prop({ type: String, required: true })
  bannerImageUrl!: string;

  @Prop({ type: String, required: true })
  destinationUrl!: string;

  @Prop({ type: String, required: true })
  altText!: string;

  @Prop({ type: Types.ObjectId, ref: 'AdPlacement', required: true, index: true })
  placementId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  startDate!: Date;

  @Prop({ type: Date, required: true })
  endDate!: Date;

  @Prop({ type: String, enum: AdCampaignStatus, default: AdCampaignStatus.DRAFT, index: true })
  status!: AdCampaignStatus;

  @Prop({ type: Number, default: 0 })
  priority!: number;

  @Prop({ type: String, enum: AdTargetDevice, default: AdTargetDevice.ALL })
  targetDevice!: AdTargetDevice;

  @Prop({ type: String, default: null })
  sanitizedHtml!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdById!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AdCampaignDocument = HydratedDocument<AdCampaign>;
export const AdCampaignSchema = SchemaFactory.createForClass(AdCampaign);
AdCampaignSchema.index({ status: 1, placementId: 1, startDate: 1, endDate: 1 });

@Schema({ collection: 'advertisement_settings', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AdvertisementSettings {
  @Prop({ type: Boolean, default: false })
  adsEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  consentRequired!: boolean;

  @Prop({ type: String, default: null })
  adsTxtContent!: string | null;

  @Prop({ type: [String], default: [] })
  excludedPaths!: string[];

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedById!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AdvertisementSettingsDocument = HydratedDocument<AdvertisementSettings>;
export const AdvertisementSettingsSchema = SchemaFactory.createForClass(AdvertisementSettings);
