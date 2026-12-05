'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { fetchApi } from '@/lib/api';
import PostImagesManager, { type PostImageItem } from '@/components/posts/PostImagesManager';

const STATUS_COLORS: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-700',
  PENDING: 'bg-yellow-100 text-yellow-700',
  APPROVED: 'bg-blue-100 text-blue-700',
  PUBLISHED: 'bg-green-100 text-green-700',
  REJECTED: 'bg-red-100 text-red-700',
  ARCHIVED: 'bg-slate-100 text-slate-600',
};

const CONTENT_TYPES = ['JOB', 'EDUCATION', 'SCHOLARSHIP', 'MIGRATION', 'TRAINING', 'CAREER_GUIDE', 'GENERAL_ARTICLE'];

interface AuthorPostDetail {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  featuredImage: string | null;
  images?: PostImageItem[];
  contentType: string;
  language: string;
  status: string;
  sourceName: string | null;
  sourceUrl: string | null;
  sourcePublicationDate: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  postCategories: { category: { id: string } }[];
  postTags: { tag: { name: string } }[];
  revisions?: { id: string; revisionNumber: number; status: string; changeLog: string | null; createdAt: string }[];
  approvals?: { id: string; action: string; rejectionReason: string | null; comment: string | null; createdAt: string }[];
}

function AuthorEditPostContent() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [post, setPost] = useState<AuthorPostDetail | null>(null);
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
  });
  const [changeLog, setChangeLog] = useState('');
  const [images, setImages] = useState<PostImageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const p = await fetchApi<AuthorPostDetail>(`/api/v1/author/posts/${id}`);
        setPost(p);
        setForm({
          title: p.title ?? '',
          slug: p.slug ?? '',
          excerpt: p.excerpt ?? '',
          content: p.content ?? '',
          featuredImage: p.featuredImage ?? '',
          contentType: p.contentType ?? 'JOB',
          language: p.language ?? 'en',
          categoryIds: (p.postCategories ?? []).map((pc) => pc.category.id).join(', '),
          tags: (p.postTags ?? []).map((pt) => pt.tag.name).join(', '),
          sourceName: p.sourceName ?? '',
          sourceUrl: p.sourceUrl ?? '',
          sourcePublicationDate: p.sourcePublicationDate ? p.sourcePublicationDate.substring(0, 10) : '',
          seoTitle: p.seoTitle ?? '',
          seoDescription: p.seoDescription ?? '',
          canonicalUrl: p.canonicalUrl ?? '',
        });
        setImages(p.images ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load post');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const set = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleImagesChange = useCallback((nextImages: PostImageItem[]) => {
    setImages(nextImages);
    const featured = nextImages.find((i) => i.isFeatured) ?? nextImages[0];
    setForm((prev) => ({ ...prev, featuredImage: featured?.url ?? '' }));
  }, []);

  const save = useCallback(async () => {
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
      const updated = await fetchApi<AuthorPostDetail>(`/api/v1/author/posts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setPost((prev) => (prev ? { ...prev, ...updated } : updated));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }, [form, id, images]);

  const submitForReview = useCallback(async () => {
    setSaving(true);
    setError('');
    try {
      await fetchApi(`/api/v1/author/posts/${id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ changeLog: changeLog || 'Submitted for review' }),
      });
      router.push('/author/posts');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submit failed');
    } finally {
      setSaving(false);
    }
  }, [id, changeLog, router]);

  if (loading) return <div className="p-6 text-gray-400">Loading...</div>;

  const status = post?.status ?? '';
  const isEditable = status === 'DRAFT' || status === 'REJECTED';
  const latestApproval = post?.approvals?.[0];

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <h1 className="text-2xl font-bold flex-1">Edit Post</h1>
        <span className={`px-3 py-1 rounded text-sm font-medium ${STATUS_COLORS[status] ?? ''}`}>{status}</span>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}

      {latestApproval?.rejectionReason && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          <strong>Rejection Reason:</strong> {latestApproval.rejectionReason}
        </div>
      )}
      {latestApproval?.action === 'CHANGES_REQUESTED' && latestApproval.comment && (
        <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-lg text-sm">
          <strong>Changes Requested:</strong> {latestApproval.comment}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Title</label>
            <input disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 bg-white disabled:bg-gray-100" value={form.title} onChange={set('title')} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Slug</label>
            <input disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 font-mono text-sm bg-white disabled:bg-gray-100" value={form.slug} onChange={set('slug')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Content Type</label>
              <select disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 bg-white disabled:bg-gray-100" value={form.contentType} onChange={set('contentType')}>
                {CONTENT_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Language</label>
              <select disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 bg-white disabled:bg-gray-100" value={form.language} onChange={set('language')}>
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
                <option value="de">Deutsch</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Category IDs (comma-separated)</label>
            <input disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 bg-white disabled:bg-gray-100" value={form.categoryIds} onChange={set('categoryIds')} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Excerpt</label>
            <textarea disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 bg-white disabled:bg-gray-100" rows={2} value={form.excerpt} onChange={set('excerpt')} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Content</label>
            <textarea disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 font-mono text-sm bg-white disabled:bg-gray-100" rows={14} value={form.content} onChange={set('content')} />
          </div>
          {isEditable && (
            <PostImagesManager
              postId={id}
              mode="author"
              images={images}
              onChange={handleImagesChange}
            />
          )}
          <div>
            <label className="block text-sm font-medium mb-1">Tags (comma-separated)</label>
            <input disabled={!isEditable} className="w-full border rounded-lg px-3 py-2 bg-white disabled:bg-gray-100" value={form.tags} onChange={set('tags')} />
          </div>

          {isEditable && (
            <div className="space-y-3 pt-2">
              <div>
                <label className="block text-sm font-medium mb-1">Change Log (for submission)</label>
                <input
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
                  placeholder="Describe your changes..."
                  value={changeLog}
                  onChange={(e) => setChangeLog(e.target.value)}
                />
              </div>
              <div className="flex gap-3">
                <button disabled={saving} onClick={save} className="px-4 py-2 border rounded-lg bg-white hover:bg-gray-50 disabled:opacity-50">
                  Save Draft
                </button>
                <button disabled={saving} onClick={submitForReview} className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">
                  Submit for Review
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="border rounded-xl p-4 bg-white">
            <h2 className="font-semibold text-sm mb-3">Revisions ({post?.revisions?.length ?? 0})</h2>
            {!post?.revisions?.length ? (
              <p className="text-gray-400 text-xs">No revisions yet</p>
            ) : (
              <ul className="space-y-2">
                {post.revisions.map((rev) => (
                  <li key={rev.id} className="text-xs border-b pb-2">
                    <div className="font-medium">Rev #{rev.revisionNumber} — {rev.status}</div>
                    {rev.changeLog && <div className="text-gray-500">{rev.changeLog}</div>}
                    <div className="text-gray-400">{new Date(rev.createdAt).toLocaleDateString()}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border rounded-xl p-4 bg-white">
            <h2 className="font-semibold text-sm mb-3">Approval History</h2>
            {!post?.approvals?.length ? (
              <p className="text-gray-400 text-xs">No approval events yet</p>
            ) : (
              <ul className="space-y-2">
                {post.approvals.map((app) => (
                  <li key={app.id} className="text-xs border-b pb-2">
                    <div className="font-medium">{app.action}</div>
                    {app.comment && <div className="text-gray-600">{app.comment}</div>}
                    {app.rejectionReason && <div className="text-red-600">{app.rejectionReason}</div>}
                    <div className="text-gray-400">{new Date(app.createdAt).toLocaleDateString()}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AuthorEditPostPage() {
  return (
    <Suspense fallback={<div className="p-6 text-gray-400">Loading...</div>}>
      <AuthorEditPostContent />
    </Suspense>
  );
}
