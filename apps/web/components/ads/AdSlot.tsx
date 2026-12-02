'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import ResponsiveAdContainer from './ResponsiveAdContainer';
import GoogleAdSense from './GoogleAdSense';
import DirectAdBanner from './DirectAdBanner';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const POLICY_EXCLUDED_PREFIXES = [
  '/chat',
  '/community/groups',
  '/login',
  '/register',
  '/admin',
  '/author',
  '/notifications',
  '/settings',
];

interface PublicAdConfig {
  adsEnabled: boolean;
  consentRequired: boolean;
  excludedPaths: string[];
  adsense: {
    enabled: boolean;
    clientId: string | null;
    autoAdsEnabled: boolean;
  };
}

interface AdCampaignItem {
  id: string;
  title: string;
  advertiserName: string;
  bannerImageUrl: string;
  destinationUrl: string;
  altText: string;
  targetDevice: 'ALL' | 'DESKTOP' | 'MOBILE';
}

interface AdPlacementItem {
  id: string;
  placementKey: string;
  providerType: 'GOOGLE_ADSENSE' | 'DIRECT_ADVERTISEMENT' | 'CUSTOM_HTML';
  adFormat: string;
  adsenseSlotId: string | null;
  desktopVisible: boolean;
  mobileVisible: boolean;
  isEnabled: boolean;
  campaigns: AdCampaignItem[];
}

function AdSlotInner({ placementKey }: { placementKey: string }) {
  const pathname = usePathname() || '/';
  const [config, setConfig] = useState<PublicAdConfig | null>(null);
  const [placement, setPlacement] = useState<AdPlacementItem | null>(null);
  const [consentGranted, setConsentGranted] = useState(false);

  const isPolicyExcluded = POLICY_EXCLUDED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix),
  );

  useEffect(() => {
    if (isPolicyExcluded) return;
    let active = true;

    const load = async () => {
      try {
        const storedConsent =
          typeof window !== 'undefined' ? localStorage.getItem('ad_consent') : null;
        if (active) setConsentGranted(storedConsent === 'granted');

        const [cfgRes, plRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/v1/advertisements/config`),
          fetch(`${API_BASE_URL}/api/v1/advertisements/placements`),
        ]);
        if (!active) return;

        if (cfgRes.ok) {
          const cfg: PublicAdConfig = await cfgRes.json();
          setConfig(cfg);
        }
        if (plRes.ok) {
          const list: AdPlacementItem[] = await plRes.json();
          const matched = list.find((p) => p.placementKey === placementKey) ?? null;
          setPlacement(matched);
        }
      } catch {
        // Fail silently when ads API is unavailable
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [placementKey, isPolicyExcluded]);

  if (isPolicyExcluded || !config?.adsEnabled || !placement?.isEnabled) {
    return null;
  }

  if (config.excludedPaths?.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }

  if (config.consentRequired && !consentGranted) {
    return null;
  }

  if (placement.providerType === 'GOOGLE_ADSENSE') {
    if (!config.adsense.enabled || !config.adsense.clientId || !placement.adsenseSlotId) {
      return null;
    }
    return (
      <ResponsiveAdContainer
        desktopVisible={placement.desktopVisible}
        mobileVisible={placement.mobileVisible}
      >
        <GoogleAdSense
          clientId={config.adsense.clientId}
          slotId={placement.adsenseSlotId}
          format={placement.adFormat}
        />
      </ResponsiveAdContainer>
    );
  }

  const activeCampaign = placement.campaigns?.[0];
  if (!activeCampaign) {
    return null;
  }

  return (
    <ResponsiveAdContainer
      desktopVisible={placement.desktopVisible}
      mobileVisible={placement.mobileVisible}
    >
      <DirectAdBanner
        title={activeCampaign.title}
        advertiserName={activeCampaign.advertiserName}
        bannerImageUrl={activeCampaign.bannerImageUrl}
        destinationUrl={activeCampaign.destinationUrl}
        altText={activeCampaign.altText}
      />
    </ResponsiveAdContainer>
  );
}

export default function AdSlot({ placementKey }: { placementKey: string }) {
  return (
    <Suspense fallback={null}>
      <AdSlotInner placementKey={placementKey} />
    </Suspense>
  );
}
