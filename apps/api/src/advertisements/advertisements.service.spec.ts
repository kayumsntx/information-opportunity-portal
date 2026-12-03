import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { AdvertisementsService } from './advertisements.service.js';
import { AdminAdvertisementsController } from './admin-advertisements.controller.js';
import {
  AdCampaignStatus,
  AdPlacementKey,
  AdProviderType,
} from '../database/enums.js';
import { ROLES_KEY } from '../auth/decorators/roles.decorator.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';

function chainable<T>(result: T) {
  const q: any = {
    populate: vi.fn(() => q),
    sort: vi.fn(() => q),
    limit: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('AdvertisementsService', () => {
  let service: AdvertisementsService;
  let settingsModel: any;
  let providerModel: any;
  let placementModel: any;
  let campaignModel: any;
  let auditLogModel: any;

  beforeEach(() => {
    settingsModel = {
      findOne: vi.fn(() =>
        chainable({
          _id: 'set-1',
          adsEnabled: true,
          consentRequired: true,
          adsTxtContent:
            'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
          excludedPaths: ['/chat', '/community/groups'],
        }),
      ),
      create: vi.fn().mockResolvedValue({
        toJSON: () => ({ id: 'set-1', adsEnabled: false }),
      }),
      findByIdAndUpdate: vi.fn(() =>
        chainable({ _id: 'set-1', adsEnabled: true }),
      ),
    };
    providerModel = {
      findOne: vi.fn(() =>
        chainable({
          _id: 'prov-1',
          type: AdProviderType.GOOGLE_ADSENSE,
          isEnabled: true,
          adsenseClientId: 'ca-pub-1234567890123456',
          autoAdsEnabled: false,
          config: { secretInternalNote: 'do-not-expose' },
        }),
      ),
      find: vi.fn(() => chainable([])),
      findOneAndUpdate: vi.fn(() =>
        chainable({
          _id: 'prov-1',
          type: AdProviderType.GOOGLE_ADSENSE,
          isEnabled: true,
        }),
      ),
    };
    placementModel = {
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(null)),
      find: vi.fn(() => chainable([])),
      create: vi.fn().mockResolvedValue({
        _id: 'pl-1',
        placementKey: AdPlacementKey.HOMEPAGE_TOP,
        toJSON: () => ({ id: 'pl-1', placementKey: AdPlacementKey.HOMEPAGE_TOP }),
      }),
    };
    campaignModel = {
      find: vi.fn(() => chainable([])),
      create: vi.fn().mockResolvedValue({
        _id: 'camp-1',
        title: 'Spring Campaign',
      }),
      aggregate: vi
        .fn()
        .mockResolvedValue([{ _id: AdCampaignStatus.ACTIVE, count: 2 }]),
    };
    auditLogModel = {
      create: vi.fn().mockResolvedValue({}),
    };

    service = new AdvertisementsService(
      settingsModel,
      providerModel,
      placementModel,
      campaignModel,
      auditLogModel,
    );
  });

  it('prevents duplicate placement keys', async () => {
    placementModel.findOne.mockReturnValueOnce(chainable({ _id: 'existing' }));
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

  it('does not expose private config in public config', async () => {
    const cfg = await service.getPublicConfig();
    expect(cfg.adsense.clientId).toBe('ca-pub-1234567890123456');
    expect(JSON.stringify(cfg)).not.toContain('secretInternalNote');
    expect(cfg.excludedPaths).toContain('/chat');
  });

  it('returns empty placements when adsEnabled is false', async () => {
    settingsModel.findOne.mockReturnValueOnce(
      chainable({ _id: 'set-1', adsEnabled: false }),
    );
    const placements = await service.getPublicPlacements();
    expect(placements).toEqual([]);
  });

  it('rejects invalid campaign dates (endDate <= startDate)', async () => {
    placementModel.findById.mockReturnValueOnce(chainable({ _id: 'pl-1' }));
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
    placementModel.findById.mockReturnValueOnce(chainable({ _id: 'pl-1' }));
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
    const clean = service.sanitizeHtml(
      '<div onclick="alert(1)"><script>evil()</script>Hello</div>',
    );
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('onclick');
    expect(clean).toContain('Hello');
  });

  it('validates ads.txt format and rejects malformed or injected lines', () => {
    const valid = service.validateAdsTxt(
      'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
    );
    expect(valid).toContain('google.com');

    expect(() => service.validateAdsTxt('<script>alert(1)</script>')).toThrow(
      BadRequestException,
    );
  });

  it('requires SUPER_ADMIN role on AdminAdvertisementsController', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, AdminAdvertisementsController);
    expect(roles).toContain(SystemRole.SUPER_ADMIN);
  });
});
