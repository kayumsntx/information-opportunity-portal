'use client';

import React, { useEffect, useRef } from 'react';

interface GoogleAdSenseProps {
  clientId: string;
  slotId: string;
  format?: string;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export default function GoogleAdSense({
  clientId,
  slotId,
  format = 'auto',
}: GoogleAdSenseProps) {
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!clientId || !slotId) return;

    // Prevent duplicate AdSense script loading
    const scriptId = 'google-adsense-script';
    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.async = true;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
      script.crossOrigin = 'anonymous';
      document.head.appendChild(script);
    }

    if (!pushedRef.current) {
      pushedRef.current = true;
      try {
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
      } catch {
        // Ignore AdSense push errors in dev/blocked environments
      }
    }
  }, [clientId, slotId]);

  return (
    <ins
      className="adsbygoogle block w-full"
      style={{ display: 'block' }}
      data-ad-client={clientId}
      data-ad-slot={slotId}
      data-ad-format={format}
      data-full-width-responsive="true"
    />
  );
}
