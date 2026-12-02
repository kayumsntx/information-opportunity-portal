'use client';

import React from 'react';

interface DirectAdBannerProps {
  title: string;
  advertiserName: string;
  bannerImageUrl: string;
  destinationUrl: string;
  altText: string;
}

export default function DirectAdBanner({
  title,
  advertiserName,
  bannerImageUrl,
  destinationUrl,
  altText,
}: DirectAdBannerProps) {
  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-3 py-1 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[10px] text-slate-400 uppercase tracking-wider">
        <span>Advertisement</span>
        <span>{advertiserName}</span>
      </div>
      <a
        href={destinationUrl}
        target="_blank"
        rel="noopener noreferrer sponsored"
        title={title}
        className="block"
      >
        <img
          src={bannerImageUrl}
          alt={altText}
          className="w-full max-h-44 object-contain mx-auto bg-slate-50"
        />
      </a>
    </div>
  );
}
