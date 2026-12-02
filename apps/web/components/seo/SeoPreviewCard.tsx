'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface SeoPreviewCardProps {
  title: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  focusKeyword: string;
  imageAlt: string;
}

export default function SeoPreviewCard({
  title,
  slug,
  seoTitle,
  seoDescription,
  focusKeyword,
  imageAlt,
}: SeoPreviewCardProps) {
  const effectiveTitle = seoTitle.trim() || title.trim() || 'Post Title Preview';
  const effectiveDesc =
    seoDescription.trim() || 'Meta description preview will appear here in search results.';

  const warnings: string[] = [];
  if (!seoTitle.trim()) warnings.push('SEO Title is empty (falling back to post title).');
  if (effectiveTitle.length > 60) warnings.push(`SEO Title is ${effectiveTitle.length} chars (recommended <= 60).`);
  if (!seoDescription.trim()) warnings.push('Meta Description is empty.');
  if (effectiveDesc.length > 160) warnings.push(`Meta Description is ${effectiveDesc.length} chars (recommended <= 160).`);
  if (!imageAlt.trim()) warnings.push('Image alt text is empty (recommended for accessibility & image SEO).');
  if (!focusKeyword.trim()) warnings.push('Focus keyword is not set.');

  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        Google Search Preview
      </div>
      <div className="bg-white border border-slate-200 rounded-lg p-3.5">
        <div className="text-xs text-emerald-700 truncate">
          https://your-portal.com/posts/{slug || 'post-slug'}
        </div>
        <div className="text-base font-medium text-blue-700 truncate mt-0.5">
          {effectiveTitle}
        </div>
        <div className="text-xs text-slate-600 line-clamp-2 mt-1">
          {effectiveDesc}
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="space-y-1">
          {warnings.map((w) => (
            <div key={w} className="flex items-center gap-1.5 text-[11px] text-amber-700">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
