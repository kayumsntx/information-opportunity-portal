import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AdCampaignStatus, AdProviderType } from '../database/enums.js';
import {
  AdCampaign,
  AdCampaignDocument,
  AdPlacement,
  AdPlacementDocument,
  AdvertisementProvider,
  AdvertisementProviderDocument,
  AdvertisementSettings,
  AdvertisementSettingsDocument,
} from '../database/schemas/advertisements.schema.js';
import { AuditLog, AuditLogDocument } from '../database/schemas/auth.schema.js';
import {
  CreateCampaignDto,
  CreatePlacementDto,
  UpdateAdSettingsDto,
  UpdateCampaignDto,
  UpdatePlacementDto,
  UpsertProviderDto,
} from './dto/advertisements.dto.js';

const DEFAULT_EXCLUDED_PATHS = ['/chat', '/community/groups', '/login', '/register', '/admin', '/author'];

@Injectable()
export class AdvertisementsService {
  constructor(
    @InjectModel(AdvertisementSettings.name)
    private readonly settingsModel: Model<AdvertisementSettingsDocument>,
    @InjectModel(AdvertisementProvider.name)
    private readonly providerModel: Model<AdvertisementProviderDocument>,
    @InjectModel(AdPlacement.name)
    private readonly placementModel: Model<AdPlacementDocument>,
    @InjectModel(AdCampaign.name)
    private readonly campaignModel: Model<AdCampaignDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
  ) {}

  assertSafeDestinationUrl(url: string): string {
    let parsed: URL;
    try {
      parsed = new URL(url.trim());
    } catch {
      throw new BadRequestException('Invalid destination URL');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new BadRequestException('Destination URL must use http or https protocol');
    }
    return parsed.toString();
  }

  assertSafeBannerUrl(url: string): string {
    const trimmed = url.trim();
    if (trimmed.startsWith('/uploads/')) {
      return trimmed;
    }
    return this.assertSafeDestinationUrl(trimmed);
  }

  sanitizeHtml(raw?: string): string | undefined {
    if (!raw) return undefined;
    return raw
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
      .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
      .replace(/<embed[\s\S]*?>/gi, '')
      .replace(/\son\w+\s*=\s*(['"]).*?\1/gi, '')
      .replace(/\son\w+\s*=\s*[^\s>]+/gi, '')
      .replace(/javascript:/gi, '');
  }

  validateAdsTxt(content: string): string {
    const lines = content.split(/\r?\n/);
    const linePattern =
      /^[a-zA-Z0-9.-]+\s*,\s*[a-zA-Z0-9_-]+\s*,\s*(DIRECT|RESELLER)(\s*,\s*[a-zA-Z0-9]+)?\s*(#.*)?$/;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      if (!linePattern.test(line)) {
        throw new BadRequestException(`Invalid ads.txt entry: "${line}"`);
      }
    }
    return content.trim();
  }

  async getSettings() {
    const existing = await this.settingsModel
      .findOne()
      .sort({ updatedAt: -1 })
      .lean();
    if (existing) return { ...existing, id: existing._id.toString() };

    const created = await this.settingsModel.create({
      adsEnabled: false,
      consentRequired: true,
      excludedPaths: DEFAULT_EXCLUDED_PATHS,
    });
    return created.toJSON();
  }

  async updateSettings(dto: UpdateAdSettingsDto, adminId: string) {
    const existing = await this.getSettings();
    const validatedAdsTxt =
      dto.adsTxtContent !== undefined ? this.validateAdsTxt(dto.adsTxtContent) : undefined;

    const updated = await this.settingsModel
      .findByIdAndUpdate(
        existing.id,
        {
          $set: {
            ...(dto.adsEnabled !== undefined && { adsEnabled: dto.adsEnabled }),
            ...(validatedAdsTxt !== undefined && { adsTxtContent: validatedAdsTxt }),
            ...(dto.consentRequired !== undefined && { consentRequired: dto.consentRequired }),
            ...(dto.excludedPaths !== undefined && { excludedPaths: dto.excludedPaths }),
            updatedById: adminId,
          },
        },
        { new: true },
      )
      .lean();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_SETTINGS_UPDATED',
      entityType: 'AdvertisementSettings',
      entityId: updated!._id.toString(),
      description: 'Updated advertisement global settings',
    });

    return { ...updated, id: updated!._id.toString() };
  }

  async getAdsTxt(): Promise<string> {
    const settings = await this.getSettings();
    return settings.adsTxtContent || '';
  }

  async getPublicConfig() {
    const [settings, adsenseProvider] = await Promise.all([
      this.getSettings(),
      this.providerModel.findOne({ type: AdProviderType.GOOGLE_ADSENSE }).lean(),
    ]);

    return {
      adsEnabled: settings.adsEnabled,
      consentRequired: settings.consentRequired,
      excludedPaths: (settings.excludedPaths as string[] | null) ?? DEFAULT_EXCLUDED_PATHS,
      adsense: {
        enabled: Boolean(adsenseProvider?.isEnabled && adsenseProvider?.adsenseClientId),
        clientId: adsenseProvider?.isEnabled ? adsenseProvider.adsenseClientId : null,
        autoAdsEnabled: Boolean(adsenseProvider?.isEnabled && adsenseProvider?.autoAdsEnabled),
      },
    };
  }

  async getPublicPlacements() {
    const settings = await this.getSettings();
    if (!settings.adsEnabled) {
      return [];
    }

    const now = new Date();
    const placements = await this.placementModel
      .find({ isEnabled: true })
      .sort({ priority: -1 })
      .lean();

    return Promise.all(
      placements.map(async (p) => {
        const campaigns = await this.campaignModel
          .find({
            placementId: p._id,
            status: { $in: [AdCampaignStatus.ACTIVE, AdCampaignStatus.SCHEDULED] },
            startDate: { $lte: now },
            endDate: { $gte: now },
          })
          .sort({ priority: -1 })
          .limit(3)
          .lean();

        return {
          ...p,
          id: p._id.toString(),
          campaigns: campaigns.map((c) => ({ ...c, id: c._id.toString() })),
        };
      }),
    );
  }

  async listProviders() {
    const rows = await this.providerModel.find().sort({ createdAt: 1 }).lean();
    return rows.map((r) => ({ ...r, id: r._id.toString() }));
  }

  async upsertProvider(dto: UpsertProviderDto, adminId: string) {
    const provider = await this.providerModel
      .findOneAndUpdate(
        { type: dto.type },
        {
          $set: {
            name: dto.name,
            isEnabled: dto.isEnabled,
            publisherId: dto.publisherId ?? null,
            adsenseClientId: dto.adsenseClientId ?? null,
            autoAdsEnabled: dto.autoAdsEnabled ?? false,
          },
          $setOnInsert: { type: dto.type },
        },
        { upsert: true, new: true },
      )
      .lean();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_PROVIDER_UPDATED',
      entityType: 'AdvertisementProvider',
      entityId: provider!._id.toString(),
      description: `Configured ad provider ${provider!.type} (enabled=${provider!.isEnabled})`,
    });

    return { ...provider, id: provider!._id.toString() };
  }

  async listPlacements() {
    const [placements, counts] = await Promise.all([
      this.placementModel.find().sort({ priority: -1, createdAt: 1 }).lean(),
      this.campaignModel.aggregate<{ _id: unknown; count: number }>([
        { $group: { _id: '$placementId', count: { $sum: 1 } } },
      ]),
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
    return placements.map((p) => ({
      ...p,
      id: p._id.toString(),
      _count: { campaigns: countMap.get(p._id.toString()) ?? 0 },
    }));
  }

  async createPlacement(dto: CreatePlacementDto, adminId: string) {
    const existing = await this.placementModel
      .findOne({ placementKey: dto.placementKey })
      .lean();
    if (existing) {
      throw new ConflictException(`Placement key ${dto.placementKey} already exists`);
    }

    const placement = await this.placementModel.create({
      name: dto.name,
      placementKey: dto.placementKey,
      providerType: dto.providerType,
      adFormat: dto.adFormat ?? 'auto',
      adsenseSlotId: dto.adsenseSlotId ?? null,
      desktopVisible: dto.desktopVisible ?? true,
      mobileVisible: dto.mobileVisible ?? true,
      isEnabled: dto.isEnabled ?? false,
      priority: dto.priority ?? 0,
    });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_PLACEMENT_CREATED',
      entityType: 'AdPlacement',
      entityId: placement._id.toString(),
      description: `Created placement ${placement.placementKey}`,
    });

    return placement.toJSON();
  }

  async updatePlacement(id: string, dto: UpdatePlacementDto, adminId: string) {
    const existing = await this.placementModel.findById(id);
    if (!existing) throw new NotFoundException('Ad placement not found');

    const updated = await this.placementModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true })
      .lean();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_PLACEMENT_UPDATED',
      entityType: 'AdPlacement',
      entityId: id,
      description: `Updated placement ${updated!.placementKey}`,
    });

    return { ...updated, id: updated!._id.toString() };
  }

  async deletePlacement(id: string, adminId: string) {
    const existing = await this.placementModel.findById(id);
    if (!existing) throw new NotFoundException('Ad placement not found');

    await this.placementModel.deleteOne({ _id: existing._id });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_PLACEMENT_DELETED',
      entityType: 'AdPlacement',
      entityId: id,
      description: `Deleted placement ${existing.placementKey}`,
    });

    return { message: 'Placement deleted' };
  }

  async listCampaigns() {
    const rows = await this.campaignModel
      .find()
      .populate('placementId')
      .sort({ priority: -1, createdAt: -1 })
      .lean();
    return rows.map((c: any) => ({
      ...c,
      id: c._id.toString(),
      placementId: c.placementId?._id ? c.placementId._id.toString() : String(c.placementId),
      placement: c.placementId?._id
        ? { ...c.placementId, id: c.placementId._id.toString() }
        : null,
    }));
  }

  async createCampaign(dto: CreateCampaignDto, adminId: string) {
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end <= start) {
      throw new BadRequestException('Campaign endDate must be after startDate');
    }

    const placement = await this.placementModel.findById(dto.placementId).lean();
    if (!placement) throw new NotFoundException('Target placement not found');

    const safeDest = this.assertSafeDestinationUrl(dto.destinationUrl);
    const safeBanner = this.assertSafeBannerUrl(dto.bannerImageUrl);
    const sanitizedHtml = this.sanitizeHtml(dto.sanitizedHtml);

    const created = await this.campaignModel.create({
      title: dto.title.trim(),
      advertiserName: dto.advertiserName.trim(),
      bannerImageUrl: safeBanner,
      destinationUrl: safeDest,
      altText: dto.altText.trim(),
      placementId: dto.placementId,
      startDate: start,
      endDate: end,
      status: dto.status ?? AdCampaignStatus.DRAFT,
      priority: dto.priority ?? 0,
      targetDevice: dto.targetDevice,
      sanitizedHtml: sanitizedHtml ?? null,
      createdById: adminId,
    });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_CAMPAIGN_CREATED',
      entityType: 'AdCampaign',
      entityId: created._id.toString(),
      description: `Created campaign "${created.title}"`,
    });

    const populated = await this.campaignModel
      .findById(created._id)
      .populate('placementId')
      .lean();

    return {
      ...populated,
      id: populated!._id.toString(),
      placement: (populated as any).placementId
        ? { ...(populated as any).placementId, id: (populated as any).placementId._id.toString() }
        : null,
    };
  }

  async updateCampaign(id: string, dto: UpdateCampaignDto, adminId: string) {
    const existing = await this.campaignModel.findById(id);
    if (!existing) throw new NotFoundException('Campaign not found');

    const start = dto.startDate ? new Date(dto.startDate) : existing.startDate;
    const end = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    if (end <= start) {
      throw new BadRequestException('Campaign endDate must be after startDate');
    }

    const safeDest = dto.destinationUrl
      ? this.assertSafeDestinationUrl(dto.destinationUrl)
      : undefined;
    const safeBanner = dto.bannerImageUrl
      ? this.assertSafeBannerUrl(dto.bannerImageUrl)
      : undefined;
    const sanitizedHtml =
      dto.sanitizedHtml !== undefined
        ? this.sanitizeHtml(dto.sanitizedHtml)
        : undefined;

    const updated = await this.campaignModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            ...(dto.title !== undefined && { title: dto.title.trim() }),
            ...(dto.advertiserName !== undefined && {
              advertiserName: dto.advertiserName.trim(),
            }),
            ...(safeBanner !== undefined && { bannerImageUrl: safeBanner }),
            ...(safeDest !== undefined && { destinationUrl: safeDest }),
            ...(dto.altText !== undefined && { altText: dto.altText.trim() }),
            ...(dto.placementId !== undefined && { placementId: dto.placementId }),
            ...(dto.startDate !== undefined && { startDate: start }),
            ...(dto.endDate !== undefined && { endDate: end }),
            ...(dto.status !== undefined && { status: dto.status }),
            ...(dto.priority !== undefined && { priority: dto.priority }),
            ...(dto.targetDevice !== undefined && { targetDevice: dto.targetDevice }),
            ...(sanitizedHtml !== undefined && { sanitizedHtml }),
          },
        },
        { new: true },
      )
      .populate('placementId')
      .lean();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_CAMPAIGN_UPDATED',
      entityType: 'AdCampaign',
      entityId: id,
      description: `Updated campaign "${updated!.title}" (status=${updated!.status})`,
    });

    return {
      ...updated,
      id: updated!._id.toString(),
      placement: (updated as any).placementId
        ? { ...(updated as any).placementId, id: (updated as any).placementId._id.toString() }
        : null,
    };
  }

  async deleteCampaign(id: string, adminId: string) {
    const existing = await this.campaignModel.findById(id);
    if (!existing) throw new NotFoundException('Campaign not found');

    await this.campaignModel.deleteOne({ _id: existing._id });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'AD_CAMPAIGN_DELETED',
      entityType: 'AdCampaign',
      entityId: id,
      description: `Deleted campaign "${existing.title}"`,
    });

    return { message: 'Campaign deleted' };
  }

  async getReports() {
    const [providers, placements, campaignsByStatus] = await Promise.all([
      this.providerModel.find().lean(),
      this.placementModel.find().lean(),
      this.campaignModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const row of campaignsByStatus) {
      statusCounts[row._id] = row.count;
    }

    return {
      providersCount: providers.length,
      enabledProvidersCount: providers.filter((p) => p.isEnabled).length,
      placementsCount: placements.length,
      enabledPlacementsCount: placements.filter((p) => p.isEnabled).length,
      campaignsByStatus: statusCounts,
    };
  }
}
