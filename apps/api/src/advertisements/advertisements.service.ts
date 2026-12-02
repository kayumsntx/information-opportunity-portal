import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AdCampaignStatus, AdProviderType } from '../generated/prisma/enums.js';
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
  constructor(private readonly prisma: PrismaService) {}

  // ─── Security Validation Helpers ────────────────────────────────────────────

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
    const linePattern = /^[a-zA-Z0-9.-]+\s*,\s*[a-zA-Z0-9_-]+\s*,\s*(DIRECT|RESELLER)(\s*,\s*[a-zA-Z0-9]+)?\s*(#.*)?$/;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      if (!linePattern.test(line)) {
        throw new BadRequestException(`Invalid ads.txt entry: "${line}"`);
      }
    }
    return content.trim();
  }

  // ─── Settings & ads.txt ─────────────────────────────────────────────────────

  async getSettings() {
    const existing = await this.prisma.advertisementSettings.findFirst({
      orderBy: { updatedAt: 'desc' },
    });
    if (existing) return existing;

    return this.prisma.advertisementSettings.create({
      data: {
        adsEnabled: false,
        consentRequired: true,
        excludedPaths: DEFAULT_EXCLUDED_PATHS,
      },
    });
  }

  async updateSettings(dto: UpdateAdSettingsDto, adminId: string) {
    const existing = await this.getSettings();
    const validatedAdsTxt =
      dto.adsTxtContent !== undefined ? this.validateAdsTxt(dto.adsTxtContent) : undefined;

    const updated = await this.prisma.advertisementSettings.update({
      where: { id: existing.id },
      data: {
        adsEnabled: dto.adsEnabled,
        adsTxtContent: validatedAdsTxt,
        consentRequired: dto.consentRequired,
        excludedPaths: dto.excludedPaths ? (dto.excludedPaths as Prisma.InputJsonValue) : undefined,
        updatedById: adminId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_SETTINGS_UPDATED',
        entityType: 'AdvertisementSettings',
        entityId: updated.id,
        description: 'Updated advertisement global settings',
      },
    });

    return updated;
  }

  async getAdsTxt(): Promise<string> {
    const settings = await this.getSettings();
    return settings.adsTxtContent || '';
  }

  // ─── Public Endpoints ───────────────────────────────────────────────────────

  async getPublicConfig() {
    const [settings, adsenseProvider] = await Promise.all([
      this.getSettings(),
      this.prisma.advertisementProvider.findUnique({
        where: { type: AdProviderType.GOOGLE_ADSENSE },
      }),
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
    const placements = await this.prisma.adPlacement.findMany({
      where: { isEnabled: true },
      orderBy: { priority: 'desc' },
      include: {
        campaigns: {
          where: {
            status: { in: [AdCampaignStatus.ACTIVE, AdCampaignStatus.SCHEDULED] },
            startDate: { lte: now },
            endDate: { gte: now },
          },
          orderBy: { priority: 'desc' },
          take: 3,
        },
      },
    });

    return placements;
  }

  // ─── Providers (Admin) ──────────────────────────────────────────────────────

  async listProviders() {
    return this.prisma.advertisementProvider.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async upsertProvider(dto: UpsertProviderDto, adminId: string) {
    const provider = await this.prisma.advertisementProvider.upsert({
      where: { type: dto.type },
      create: {
        name: dto.name,
        type: dto.type,
        isEnabled: dto.isEnabled,
        publisherId: dto.publisherId,
        adsenseClientId: dto.adsenseClientId,
        autoAdsEnabled: dto.autoAdsEnabled ?? false,
      },
      update: {
        name: dto.name,
        isEnabled: dto.isEnabled,
        publisherId: dto.publisherId,
        adsenseClientId: dto.adsenseClientId,
        autoAdsEnabled: dto.autoAdsEnabled,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_PROVIDER_UPDATED',
        entityType: 'AdvertisementProvider',
        entityId: provider.id,
        description: `Configured ad provider ${provider.type} (enabled=${provider.isEnabled})`,
      },
    });

    return provider;
  }

  // ─── Placements (Admin) ─────────────────────────────────────────────────────

  async listPlacements() {
    return this.prisma.adPlacement.findMany({
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      include: { _count: { select: { campaigns: true } } },
    });
  }

  async createPlacement(dto: CreatePlacementDto, adminId: string) {
    const existing = await this.prisma.adPlacement.findUnique({
      where: { placementKey: dto.placementKey },
    });
    if (existing) {
      throw new ConflictException(`Placement key ${dto.placementKey} already exists`);
    }

    const placement = await this.prisma.adPlacement.create({
      data: {
        name: dto.name,
        placementKey: dto.placementKey,
        providerType: dto.providerType,
        adFormat: dto.adFormat ?? 'auto',
        adsenseSlotId: dto.adsenseSlotId,
        desktopVisible: dto.desktopVisible ?? true,
        mobileVisible: dto.mobileVisible ?? true,
        isEnabled: dto.isEnabled ?? false,
        priority: dto.priority ?? 0,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_PLACEMENT_CREATED',
        entityType: 'AdPlacement',
        entityId: placement.id,
        description: `Created placement ${placement.placementKey}`,
      },
    });

    return placement;
  }

  async updatePlacement(id: string, dto: UpdatePlacementDto, adminId: string) {
    const existing = await this.prisma.adPlacement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Ad placement not found');

    const updated = await this.prisma.adPlacement.update({
      where: { id },
      data: dto,
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_PLACEMENT_UPDATED',
        entityType: 'AdPlacement',
        entityId: id,
        description: `Updated placement ${updated.placementKey}`,
      },
    });

    return updated;
  }

  async deletePlacement(id: string, adminId: string) {
    const existing = await this.prisma.adPlacement.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Ad placement not found');

    await this.prisma.adPlacement.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_PLACEMENT_DELETED',
        entityType: 'AdPlacement',
        entityId: id,
        description: `Deleted placement ${existing.placementKey}`,
      },
    });

    return { message: 'Placement deleted' };
  }

  // ─── Campaigns (Admin) ──────────────────────────────────────────────────────

  async listCampaigns() {
    return this.prisma.adCampaign.findMany({
      include: { placement: true },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createCampaign(dto: CreateCampaignDto, adminId: string) {
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end <= start) {
      throw new BadRequestException('Campaign endDate must be after startDate');
    }

    const placement = await this.prisma.adPlacement.findUnique({ where: { id: dto.placementId } });
    if (!placement) throw new NotFoundException('Target placement not found');

    const safeDest = this.assertSafeDestinationUrl(dto.destinationUrl);
    const safeBanner = this.assertSafeBannerUrl(dto.bannerImageUrl);
    const sanitizedHtml = this.sanitizeHtml(dto.sanitizedHtml);

    const campaign = await this.prisma.adCampaign.create({
      data: {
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
        sanitizedHtml,
        createdById: adminId,
      },
      include: { placement: true },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_CAMPAIGN_CREATED',
        entityType: 'AdCampaign',
        entityId: campaign.id,
        description: `Created campaign "${campaign.title}"`,
      },
    });

    return campaign;
  }

  async updateCampaign(id: string, dto: UpdateCampaignDto, adminId: string) {
    const existing = await this.prisma.adCampaign.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Campaign not found');

    const start = dto.startDate ? new Date(dto.startDate) : existing.startDate;
    const end = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    if (end <= start) {
      throw new BadRequestException('Campaign endDate must be after startDate');
    }

    const safeDest = dto.destinationUrl ? this.assertSafeDestinationUrl(dto.destinationUrl) : undefined;
    const safeBanner = dto.bannerImageUrl ? this.assertSafeBannerUrl(dto.bannerImageUrl) : undefined;
    const sanitizedHtml = dto.sanitizedHtml !== undefined ? this.sanitizeHtml(dto.sanitizedHtml) : undefined;

    const updated = await this.prisma.adCampaign.update({
      where: { id },
      data: {
        title: dto.title?.trim(),
        advertiserName: dto.advertiserName?.trim(),
        bannerImageUrl: safeBanner,
        destinationUrl: safeDest,
        altText: dto.altText?.trim(),
        placementId: dto.placementId,
        startDate: dto.startDate ? start : undefined,
        endDate: dto.endDate ? end : undefined,
        status: dto.status,
        priority: dto.priority,
        targetDevice: dto.targetDevice,
        sanitizedHtml,
      },
      include: { placement: true },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_CAMPAIGN_UPDATED',
        entityType: 'AdCampaign',
        entityId: id,
        description: `Updated campaign "${updated.title}" (status=${updated.status})`,
      },
    });

    return updated;
  }

  async deleteCampaign(id: string, adminId: string) {
    const existing = await this.prisma.adCampaign.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Campaign not found');

    await this.prisma.adCampaign.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'AD_CAMPAIGN_DELETED',
        entityType: 'AdCampaign',
        entityId: id,
        description: `Deleted campaign "${existing.title}"`,
      },
    });

    return { message: 'Campaign deleted' };
  }

  // ─── Reports (Real Configuration & Status Counts Only) ──────────────────────

  async getReports() {
    const [providers, placements, campaignsByStatus] = await Promise.all([
      this.prisma.advertisementProvider.findMany(),
      this.prisma.adPlacement.findMany(),
      this.prisma.adCampaign.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const row of campaignsByStatus) {
      statusCounts[row.status] = row._count.id;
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
