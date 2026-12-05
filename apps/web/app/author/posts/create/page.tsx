'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import SeoPreviewCard from '@/components/seo/SeoPreviewCard';
import PostImagesManager, { type PostImageItem } from '@/components/posts/PostImagesManager';

const CONTENT_TYPES = ['JOB', 'EDUCATION', 'SCHOLARSHIP', 'MIGRATION', 'TRAINING', 'CAREER_GUIDE', 'GENERAL_ARTICLE'];

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function AuthorCreatePostPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    title: '',
    slug: '',
    excerpt: '',
    content: '',
    featuredImage: '',
    contentType: 'JOB',
    language: 'en',
    categoryIds: '',
    tags: '',
    sourceName: '',
    sourceUrl: '',
    sourcePublicationDate: '',
    seoTitle: '',
    seoDescription: '',
    canonicalUrl: '',
    focusKeyword: '',
    ogImage: '',
    imageAlt: '',
  });
  const [images, setImages] = useState<PostImageItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleImagesChange = useCallback((nextImages: PostImageItem[]) => {
    setImages(nextImages);
    const featured = nextImages.find((i) => i.isFeatured) ?? nextImages[0];
    setForm((prev) => ({ ...prev, featuredImage: featured?.url ?? '' }));
  }, []);

  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === 'title' && !prev.slug) updated.slug = slugify(value);
      return updated;
    });
  };

  const submitForm = useCallback(
    async (action: 'draft' | 'submit') => {
      setSaving(true);
      setError('');
      try {
        const payload = {
          ...form,
          images,
          categoryIds: form.categoryIds.split(',').map((s) => s.trim()).filter(Boolean),
          tags: form.tags.split(',').map((s) => s.trim()).filter(Boolean),
          sourcePublicationDate: form.sourcePublicationDate || undefined,
          canonicalUrl: form.canonicalUrl || undefined,
        };

        const post = await fetchApi<{ id: string }>('/api/v1/author/posts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        if (action === 'submit') {
          await fetchApi(`/api/v1/author/posts/${post.id}/submit`, {
            method: 'POST',
            body: JSON.stringify({ changeLog: 'Initial submission for review' }),
          });
        }

        router.push('/author/posts');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create post');
      } finally {
        setSaving(false);
      }
    },
    [form, images, router],
  );

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Create New Post</h1>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Title *</label>
          <input className="w-full border rounded-lg px-3 py-2 bg-white" value={form.title} onChange={set('title')} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Slug</label>
          <input className="w-full border rounded-lg px-3 py-2 font-mono text-sm bg-white" value={form.slug} onChange={set('slug')} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Content Type *</label>
            <select className="w-full border rounded-lg px-3 py-2 bg-white" value={form.contentType} onChange={set('contentType')}>
              {CONTENT_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Language</label>
            <select className="w-full border rounded-lg px-3 py-2 bg-white" value={form.language} onChange={set('language')}>
              <option value="en">English</option>
              <option value="bn">বাংলা</option>
              <option value="de">Deutsch</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Assigned Category IDs (comma-separated) *</label>
          <input
            className="w-full border rounded-lg px-3 py-2 bg-white"
            value={form.categoryIds}
            onChange={set('categoryIds')}
            placeholder="cat-id-1, cat-id-2"
          />
          <p className="text-xs text-slate-500 mt-1">You can only publish into categories assigned to your author profile.</p>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Excerpt</label>
          <textarea className="w-full border rounded-lg px-3 py-2 bg-white" rows={2} value={form.excerpt} onChange={set('excerpt')} />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Content *</label>
          <textarea className="w-full border rounded-lg px-3 py-2 font-mono text-sm bg-white" rows={12} value={form.content} onChange={set('content')} />
        </div>
        <PostImagesManager
          mode="author"
          images={images}
          onChange={handleImagesChange}
        />
        <div>
          <label className="block text-sm font-medium mb-1">Tags (comma-separated)</label>
          <input className="w-full border rounded-lg px-3 py-2 bg-white" value={form.tags} onChange={set('tags')} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Source Name</label>
            <input className="w-full border rounded-lg px-3 py-2 bg-white" value={form.sourceName} onChange={set('sourceName')} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Source URL</label>
            <input className="w-full border rounded-lg px-3 py-2 bg-white" value={form.sourceUrl} onChange={set('sourceUrl')} />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Source Publication Date</label>
          <input type="date" className="border rounded-lg px-3 py-2 bg-white" value={form.sourcePublicationDate} onChange={set('sourcePublicationDate')} />
        </div>
        <details className="border rounded-lg p-4 bg-white">
          <summary className="font-medium cursor-pointer">SEO Settings</summary>
          <div className="mt-3 space-y-3">
            <div>
              <label className="block text-sm font-medium mb-1">SEO Title</label>
              <input className="w-full border rounded-lg px-3 py-2" value={form.seoTitle} onChange={set('seoTitle')} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">SEO Description</label>
              <textarea className="w-full border rounded-lg px-3 py-2" rows={2} value={form.seoDescription} onChange={set('seoDescription')} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Canonical URL</label>
              <input className="w-full border rounded-lg px-3 py-2" value={form.canonicalUrl} onChange={set('canonicalUrl')} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Focus Keyword</label>
                <input className="w-full border rounded-lg px-3 py-2" value={form.focusKeyword} onChange={set('focusKeyword')} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Image Alt Text</label>
                <input className="w-full border rounded-lg px-3 py-2" value={form.imageAlt} onChange={set('imageAlt')} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Social Sharing Image (OG Image URL)</label>
              <input className="w-full border rounded-lg px-3 py-2" value={form.ogImage} onChange={set('ogImage')} />
            </div>
            <SeoPreviewCard
              title={form.title}
              slug={form.slug}
              seoTitle={form.seoTitle}
              seoDescription={form.seoDescription}
              focusKeyword={form.focusKeyword}
              imageAlt={form.imageAlt}
            />
          </div>
        </details>
      </div>

      <div className="flex gap-3 mt-6">
        <button
          disabled={saving}
          onClick={() => submitForm('draft')}
          className="px-4 py-2 border rounded-lg bg-white hover:bg-gray-50 disabled:opacity-50"
        >
          Save Draft
        </button>
        <button
          disabled={saving}
          onClick={() => submitForm('submit')}
          className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50"
        >
          Submit for Review
        </button>
      </div>
    </div>
  );
}
