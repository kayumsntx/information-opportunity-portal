'use client';

import React, { useCallback, useRef, useState } from 'react';
import {
  UploadCloud,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Link2,
} from 'lucide-react';
import { API_BASE_URL, fetchApi } from '@/lib/api';

export interface UploadedImageAsset {
  url: string;
  secureUrl: string;
  publicId?: string | null;
  width?: number | null;
  height?: number | null;
  format?: string | null;
  bytes?: number | null;
  sourceType: 'CLOUDINARY_UPLOAD' | 'EXTERNAL_URL' | 'LOCAL_UPLOAD';
}

interface PendingFileItem {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: 'queued' | 'uploading' | 'success' | 'error';
  error?: string;
}

interface ImageUploaderProps {
  folder?: 'posts' | 'avatars' | 'authors' | 'categories' | 'groups' | 'ads' | 'images';
  multiple?: boolean;
  maxFiles?: number;
  maxSizeMb?: number;
  label?: string;
  value?: string;
  onChange?: (url: string) => void;
  onUploaded?: (assets: UploadedImageAsset[]) => void;
  allowExternalUrl?: boolean;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif'];

function uploadSingleFileWithProgress(
  file: File,
  folder: string,
  onProgress: (pct: number) => void,
): Promise<UploadedImageAsset> {
  return new Promise((resolve, reject) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}/api/v1/upload?folder=${encodeURIComponent(folder)}`);
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({
            url: parsed.secureUrl || parsed.url,
            secureUrl: parsed.secureUrl || parsed.url,
            publicId: parsed.publicId ?? null,
            width: parsed.width ?? null,
            height: parsed.height ?? null,
            format: parsed.format ?? null,
            bytes: parsed.bytes ?? file.size,
            sourceType: parsed.sourceType || 'CLOUDINARY_UPLOAD',
          });
        } else {
          const msg = Array.isArray(parsed.message)
            ? parsed.message.join(', ')
            : parsed.message || `Upload failed (${xhr.status})`;
          reject(new Error(msg));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading image'));

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export default function ImageUploader({
  folder = 'images',
  multiple = false,
  maxFiles = 10,
  maxSizeMb = 10,
  label = 'Upload Image',
  value,
  onChange,
  onUploaded,
  allowExternalUrl = true,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<PendingFileItem[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [validatingUrl, setValidatingUrl] = useState(false);

  const validateClientFile = useCallback(
    (file: File): string | null => {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        return `Unsupported format (${file.type || file.name}). Allowed: JPEG, PNG, WebP, AVIF.`;
      }
      if (file.size > maxSizeMb * 1024 * 1024) {
        return `File exceeds ${maxSizeMb}MB limit.`;
      }
      return null;
    },
    [maxSizeMb],
  );

  const enqueueFiles = useCallback(
    (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const incoming = Array.from(fileList).slice(0, multiple ? maxFiles : 1);

      const newItems: PendingFileItem[] = incoming.map((file) => {
        const err = validateClientFile(file);
        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          progress: 0,
          status: err ? 'error' : 'queued',
          error: err ?? undefined,
        };
      });

      setQueue((prev) => (multiple ? [...prev, ...newItems] : newItems));
    },
    [maxFiles, multiple, validateClientFile],
  );

  const removeQueuedItem = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const uploadQueuedFiles = async () => {
    const toUpload = queue.filter((item) => item.status === 'queued');
    if (toUpload.length === 0) return;

    const uploadedAssets: UploadedImageAsset[] = [];

    await Promise.all(
      toUpload.map(async (item) => {
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', progress: 5 } : q)),
        );
        try {
          const asset = await uploadSingleFileWithProgress(item.file, folder, (pct) => {
            setQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q)),
            );
          });
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id ? { ...q, status: 'success', progress: 100 } : q,
            ),
          );
          uploadedAssets.push(asset);
        } catch (err) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: 'error',
                    error: err instanceof Error ? err.message : 'Upload failed',
                  }
                : q,
            ),
          );
        }
      }),
    );

    if (uploadedAssets.length > 0) {
      if (onChange) onChange(uploadedAssets[0].secureUrl);
      if (onUploaded) onUploaded(uploadedAssets);
    }
  };

  const handleApplyExternalUrl = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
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
      if (onChange) onChange(res.url);
      if (onUploaded) {
        onUploaded([
          {
            url: res.url,
            secureUrl: res.url,
            sourceType: 'EXTERNAL_URL',
          },
        ]);
      }
      setUrlInput('');
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Invalid image URL');
    } finally {
      setValidatingUrl(false);
    }
  };

  const queuedCount = queue.filter((q) => q.status === 'queued').length;

  return (
    <div className="space-y-3">
      {label && <label className="block text-sm font-medium text-slate-700">{label}</label>}

      {value && !multiple && (
        <div className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 bg-slate-50">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt="Current image preview"
            className="w-16 h-16 rounded-lg object-cover border border-slate-200 bg-white"
          />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-slate-700 truncate">{value}</p>
          </div>
          {onChange && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
              aria-label="Remove image"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          enqueueFiles(e.dataTransfer.files);
        }}
        className={`border-2 border-dashed rounded-xl p-4 text-center transition-colors ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/50'
            : 'border-slate-300 hover:border-indigo-400 bg-slate-50/50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          multiple={multiple}
          onChange={(e) => enqueueFiles(e.target.files)}
          className="hidden"
        />
        <UploadCloud className="w-7 h-7 text-indigo-500 mx-auto mb-1.5" />
        <p className="text-xs text-slate-600">
          Drag and drop {multiple ? 'images' : 'an image'} here, or{' '}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="font-semibold text-indigo-600 hover:text-indigo-700 underline"
          >
            browse files
          </button>
        </p>
        <p className="text-[11px] text-slate-400 mt-1">
          JPEG, PNG, WebP, AVIF · Max {maxSizeMb}MB per image
        </p>
      </div>

      {/* Queue Previews & Progress */}
      {queue.length > 0 && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {queue.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 bg-white"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className="w-12 h-12 rounded-lg object-cover shrink-0 border border-slate-100"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-slate-800 truncate">{item.file.name}</p>
                  <div className="mt-1 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        item.status === 'error'
                          ? 'bg-red-500'
                          : item.status === 'success'
                            ? 'bg-emerald-500'
                            : 'bg-indigo-600'
                      }`}
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                  {item.error && (
                    <p className="text-[11px] text-red-600 mt-0.5 truncate">{item.error}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {item.status === 'uploading' && (
                    <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                  )}
                  {item.status === 'success' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  )}
                  {item.status === 'error' && (
                    <AlertCircle className="w-4 h-4 text-red-600" />
                  )}
                  {item.status !== 'uploading' && (
                    <button
                      type="button"
                      onClick={() => removeQueuedItem(item.id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-600"
                      aria-label="Remove selected file"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {queuedCount > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void uploadQueuedFiles()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Upload {queuedCount} Image{queuedCount > 1 ? 's' : ''}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Optional External Image URL Input */}
      {allowExternalUrl && (
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Or paste external image URL (https://...)"
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="button"
              disabled={validatingUrl || !urlInput.trim()}
              onClick={() => void handleApplyExternalUrl()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {validatingUrl ? 'Checking...' : 'Add URL'}
            </button>
          </div>
          {urlError && <p className="text-xs text-red-600">{urlError}</p>}
        </div>
      )}
    </div>
  );
}
