'use client';

import React, { useRef, useState } from 'react';
import {
  Star,
  Trash2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Link2,
  Cloud,
  GripVertical,
  Image as ImageIcon,
} from 'lucide-react';
import { API_BASE_URL, fetchApi } from '@/lib/api';
import ImageUploader, { type UploadedImageAsset } from '../upload/ImageUploader';

export interface PostImageItem {
  id?: string;
  sourceType: 'EXTERNAL_URL' | 'CLOUDINARY_UPLOAD';
  url: string;
  publicId?: string | null;
  width?: number | null;
  height?: number | null;
  format?: string | null;
  bytes?: number | null;
  isFeatured: boolean;
  order: number;
}

interface PostImagesManagerProps {
  postId?: string;
  mode?: 'author' | 'admin';
  images: PostImageItem[];
  onChange: (images: PostImageItem[]) => void;
  maxImages?: number;
}

export default function PostImagesManager({
  postId,
  mode = 'author',
  images,
  onChange,
  maxImages = 12,
}: PostImagesManagerProps) {
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [validatingUrl, setValidatingUrl] = useState(false);
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const apiPrefix =
    mode === 'admin' ? `/api/v1/admin/posts/${postId}` : `/api/v1/author/posts/${postId}`;

  const normalizeOrder = (list: PostImageItem[]): PostImageItem[] => {
    let hasFeatured = list.some((i) => i.isFeatured);
    return list.map((img, idx) => {
      const isFeatured = hasFeatured ? img.isFeatured : idx === 0;
      if (isFeatured) hasFeatured = true;
      return { ...img, isFeatured, order: idx };
    });
  };

  const handleUploadedAssets = (assets: UploadedImageAsset[]) => {
    const remainingSlots = Math.max(0, maxImages - images.length);
    const additions: PostImageItem[] = assets.slice(0, remainingSlots).map((asset, idx) => ({
      sourceType: 'CLOUDINARY_UPLOAD',
      url: asset.secureUrl || asset.url,
      publicId: asset.publicId ?? null,
      width: asset.width ?? null,
      height: asset.height ?? null,
      format: asset.format ?? null,
      bytes: asset.bytes ?? null,
      isFeatured: images.length === 0 && idx === 0,
      order: images.length + idx,
    }));
    onChange(normalizeOrder([...images, ...additions]));
  };

  const handleAddExternalUrl = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (images.length >= maxImages) {
      setUrlError(`Maximum ${maxImages} images allowed per post.`);
      return;
    }

    setUrlError(null);
    setValidatingUrl(true);
    try {
      const res = await fetchApi<{ valid: boolean; url: string }>(
        '/api/v1/upload/validate-url',
        {
          method: 'POST',
          body: JSON.stringify({ url: trimmed, checkAccessibility: true }),
        },
      );
      const next: PostImageItem[] = [
        ...images,
        {
          sourceType: 'EXTERNAL_URL',
          url: res.url,
          publicId: null,
          isFeatured: images.length === 0,
          order: images.length,
        },
      ];
      onChange(normalizeOrder(next));
      setUrlInput('');
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Invalid external image URL');
    } finally {
      setValidatingUrl(false);
    }
  };

  const handleSetFeatured = (index: number) => {
    const next = images.map((img, idx) => ({
      ...img,
      isFeatured: idx === index,
    }));
    onChange(normalizeOrder(next));
  };

  const handleRemoveImage = async (index: number) => {
    const target = images[index];
    if (postId && target?.id && target.id !== 'legacy-featured') {
      try {
        const updated = await fetchApi<{ images?: PostImageItem[] }>(
          `${apiPrefix}/images/${target.id}`,
          { method: 'DELETE' },
        );
        if (updated.images) {
          onChange(normalizeOrder(updated.images));
          return;
        }
      } catch {
        // Fall back to local removal on draft save
      }
    }
    const next = images.filter((_, idx) => idx !== index);
    onChange(normalizeOrder(next));
  };

  const handleMove = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= images.length || fromIdx === toIdx) return;
    const copy = [...images];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onChange(normalizeOrder(copy));
  };

  const triggerReplace = (index: number) => {
    setReplacingIndex(index);
    replaceInputRef.current?.click();
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetIdx = replacingIndex;
    e.target.value = '';
    if (!file || targetIdx === null) return;

    const target = images[targetIdx];
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
    const formData = new FormData();
    formData.append('file', file);

    try {
      if (postId && target?.id && target.id !== 'legacy-featured') {
        const res = await fetch(`${API_BASE_URL}${apiPrefix}/images/${target.id}/replace`, {
          method: 'PUT',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: formData,
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.message || 'Failed to replace image');
        }
        const updated = (await res.json()) as { images?: PostImageItem[] };
        if (updated.images) {
          onChange(normalizeOrder(updated.images));
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/v1/upload?folder=posts`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: formData,
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.message || 'Failed to upload replacement image');
        }
        const asset = (await res.json()) as UploadedImageAsset;
        const next = [...images];
        next[targetIdx] = {
          ...target,
          sourceType: 'CLOUDINARY_UPLOAD',
          url: asset.secureUrl || asset.url,
          publicId: asset.publicId ?? null,
          width: asset.width ?? null,
          height: asset.height ?? null,
          format: asset.format ?? null,
          bytes: asset.bytes ?? file.size,
        };
        onChange(normalizeOrder(next));
      }
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Failed to replace image');
    } finally {
      setReplacingIndex(null);
    }
  };

  const featuredImage = images.find((i) => i.isFeatured) ?? images[0];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900">Post Images</h3>
          <p className="text-xs text-slate-500">
            Mix Cloudinary uploads and external image URLs ({images.length}/{maxImages} images).
          </p>
        </div>
      </div>

      {/* Featured Image Highlight */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
          <span>Featured / Cover Image</span>
        </p>
        {featuredImage ? (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={featuredImage.url}
              alt="Featured cover"
              className="w-24 h-16 rounded-lg object-cover border border-slate-200 bg-white"
            />
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                {featuredImage.sourceType === 'CLOUDINARY_UPLOAD' ? 'Cloudinary' : 'External URL'}
              </span>
              <p className="text-xs text-slate-600 truncate mt-1">{featuredImage.url}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ImageIcon className="w-4 h-4" />
            <span>No featured image yet. Upload an image or add an image URL below.</span>
          </div>
        )}
      </div>

      {/* Direct Cloudinary Upload */}
      <ImageUploader
        folder="posts"
        multiple
        maxFiles={Math.max(1, maxImages - images.length)}
        label="Upload Images (Cloudinary)"
        allowExternalUrl={false}
        onUploaded={handleUploadedAssets}
      />

      {/* External Image URL Input */}
      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-slate-700">Add External Image URL</label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/image.jpg"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="button"
            disabled={validatingUrl || !urlInput.trim()}
            onClick={() => void handleAddExternalUrl()}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            {validatingUrl ? 'Validating...' : 'Add Image URL'}
          </button>
        </div>
        {urlError && <p className="text-xs text-red-600">{urlError}</p>}
      </div>

      {/* Unified Preview Gallery */}
      {images.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Image Preview Gallery (drag or use arrows to reorder)
          </p>
          <input
            ref={replaceInputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp,image/avif"
            onChange={(e) => void handleReplaceFileSelected(e)}
            className="hidden"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {images.map((img, idx) => (
              <div
                key={img.id || `${img.url}-${idx}`}
                draggable
                onDragStart={() => setDraggedIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedIndex !== null) {
                    handleMove(draggedIndex, idx);
                    setDraggedIndex(null);
                  }
                }}
                className={`flex flex-col gap-2.5 p-3 rounded-xl border transition-all ${
                  img.isFeatured
                    ? 'border-amber-300 bg-amber-50/30'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start gap-3">
                  <GripVertical className="w-4 h-4 text-slate-400 mt-1 cursor-grab shrink-0" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={`Post image ${idx + 1}`}
                    className="w-20 h-16 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          img.sourceType === 'CLOUDINARY_UPLOAD'
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {img.sourceType === 'CLOUDINARY_UPLOAD' ? (
                          <Cloud className="w-3 h-3" />
                        ) : (
                          <Link2 className="w-3 h-3" />
                        )}
                        {img.sourceType === 'CLOUDINARY_UPLOAD' ? 'Cloudinary' : 'External URL'}
                      </span>
                      {img.isFeatured && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          Featured
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-1">{img.url}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, idx - 1)}
                      className="p-1 rounded border border-slate-200 text-slate-600 disabled:opacity-40"
                      aria-label="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === images.length - 1}
                      onClick={() => handleMove(idx, idx + 1)}
                      className="p-1 rounded border border-slate-200 text-slate-600 disabled:opacity-40"
                      aria-label="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!img.isFeatured && (
                      <button
                        type="button"
                        onClick={() => handleSetFeatured(idx)}
                        className="px-2 py-1 rounded text-[11px] font-medium border border-amber-200 text-amber-700 hover:bg-amber-50"
                      >
                        Set Featured
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => triggerReplace(idx)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveImage(idx)}
                      className="p-1 rounded text-red-600 hover:bg-red-50"
                      aria-label="Remove image"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
