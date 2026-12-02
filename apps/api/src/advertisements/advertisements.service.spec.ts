import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { AdvertisementsService } from './advertisements.service.js';
import { AdminAdvertisementsController } from './admin-advertisements.controller.js';
import { AdCampaignStatus, AdPlacementKey, AdProviderType } from '../generated/prisma/enums.js';
import { ROLES_KEY } from '../auth/decorators/roles.decorator.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';

function makePrisma() {
  return {
    advertisementSettings: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'set-1',
        adsEnabled: true,
        consentRequired: true,
        adsTxtContent: 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
        excludedPaths: ['/chat', '/community/groups'],
      }),
      create: vi.fn().mockResolvedValue({ id: 'set-1', adsEnabled: false }),
      update: vi.fn().mockResolvedValue({ id: 'set-1', adsEnabled: true }),
    },
    advertisementProvider: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'prov-1',
        type: AdProviderType.GOOGLE_ADSENSE,
        isEnabled: true,
        adsenseClientId: 'ca-pub-1234567890123456',
        autoAdsEnabled: false,
        configJson: { secretInternalNote: 'do-not-expose' },
      }),
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({ id: 'prov-1', type: AdProviderType.GOOGLE_ADSENSE, isEnabled: true }),
    },
    adPlacement: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'pl-1', placementKey: AdPlacementKey.HOMEPAGE_TOP }),
      update: vi.fn().mockResolvedValue({ id: 'pl-1' }),
      delete: vi.fn().mockResolvedValue({ id: 'pl-1' }),
    },
    adCampaign: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'camp-1', title: 'Spring Campaign' }),
      groupBy: vi.fn().mockResolvedValue([{ status: AdCampaignStatus.ACTIVE, _count: { id: 2 } }]),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
  };
}

describe('AdvertisementsService', () => {
  let service: AdvertisementsService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(() => {
    prisma = makePrisma();
    service = new AdvertisementsService(prisma as never);
  });

  it('prevents duplicate placement keys', async () => {
    prisma.adPlacement.findUnique.mockResolvedValueOnce({ id: 'existing' });
    await expect(
      service.createPlacement(
        {
          name: 'Header',
          placementKey: AdPlacementKey.HEADER,
          providerType: AdProviderType.DIRECT_ADVERTISEMENT,
        },
        'admin-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('does not expose private configJson in public config', async () => {
    const cfg = await service.getPublicConfig();
    expect(cfg.adsense.clientId).toBe('ca-pub-1234567890123456');
    expect(JSON.stringify(cfg)).not.toContain('secretInternalNote');
    expect(cfg.excludedPaths).toContain('/chat');
  });

  it('returns empty placements when adsEnabled is false', async () => {
    prisma.advertisementSettings.findFirst.mockResolvedValueOnce({
      id: 'set-1',
      adsEnabled: false,
    });
    const placements = await service.getPublicPlacements();
    expect(placements).toEqual([]);
  });

  it('rejects invalid campaign dates (endDate <= startDate)', async () => {
    prisma.adPlacement.findUnique.mockResolvedValueOnce({ id: 'pl-1' });
    await expect(
      service.createCampaign(
        {
          title: 'Bad Dates',
          advertiserName: 'Acme',
          bannerImageUrl: 'https://example.com/banner.png',
          destinationUrl: 'https://example.com',
          altText: 'Acme Banner',
          placementId: 'pl-1',
          startDate: '2026-12-10T00:00:00Z',
          endDate: '2026-12-05T00:00:00Z',
        },
        'admin-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects unsafe javascript: destination URLs', async () => {
    prisma.adPlacement.findUnique.mockResolvedValueOnce({ id: 'pl-1' });
    await expect(
      service.createCampaign(
        {
          title: 'XSS Ad',
          advertiserName: 'Attacker',
          bannerImageUrl: 'https://example.com/banner.png',
          destinationUrl: 'javascript:alert(1)',
          altText: 'Evil',
          placementId: 'pl-1',
          startDate: '2026-12-01T00:00:00Z',
          endDate: '2026-12-20T00:00:00Z',
        },
        'admin-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('strips script tags and event handlers from sanitizedHtml', () => {
    const clean = service.sanitizeHtml('<div onclick="alert(1)"><script>evil()</script>Hello</div>');
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('onclick');
    expect(clean).toContain('Hello');
  });

  it('validates ads.txt format and rejects malformed or injected lines', () => {
    const valid = service.validateAdsTxt('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0');
    expect(valid).toContain('google.com');

    expect(() => service.validateAdsTxt('<script>alert(1)</script>')).toThrow(BadRequestException);
  });

  it('requires SUPER_ADMIN role on AdminAdvertisementsController', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, AdminAdvertisementsController);
    expect(roles).toContain(SystemRole.SUPER_ADMIN);
  });
});
