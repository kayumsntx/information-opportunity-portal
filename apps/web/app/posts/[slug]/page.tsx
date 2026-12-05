import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import GlobalHeader from '@/components/GlobalHeader';
import AdSlot from '@/components/ads/AdSlot';
import Breadcrumbs from '@/components/seo/Breadcrumbs';
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildJobPostingJsonLd,
  escapeJsonLd,
} from '@/lib/seo/jsonld';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

interface PublicPostDetail {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  featuredImage: string | null;
  images?: Array<{
    id?: string;
    url: string;
    isFeatured?: boolean;
    order?: number;
  }>;
  ogImage: string | null;
  imageAlt: string | null;
  focusKeyword: string | null;
  contentType: string;
  language: string;
  country: string | null;
  organization: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  applicationDeadline: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  author?: {
    email: string;
    profile?: { displayName: string | null } | null;
  };
  postCategories?: { isPrimary: boolean; category: { id: string; name: string; slug: string } }[];
  postTags?: { tag: { id: string; name: string; slug: string } }[];
}

async function fetchPublicPost(slug: string): Promise<PublicPostDetail | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/public/posts/${encodeURIComponent(slug)}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await fetchPublicPost(slug);
  if (!post) {
    return {
      title: 'Post Not Found',
      robots: { index: false, follow: false },
    };
  }

  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.excerpt || undefined;
  const canonical = post.canonicalUrl || `${SITE_URL}/posts/${post.slug}`;
  const socialImage = post.ogImage || post.featuredImage || undefined;

  return {
    title,
    description,
    keywords: post.focusKeyword ? [post.focusKeyword] : undefined,
    alternates: { canonical },
    openGraph: {
      type: 'article',
      title,
      description,
      url: canonical,
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt ?? undefined,
      images: socialImage ? [{ url: socialImage, alt: post.imageAlt || post.title }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: socialImage ? [socialImage] : undefined,
    },
  };
}

async function PostDetailContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await fetchPublicPost(slug);

  if (!post) {
    notFound();
  }

  const primaryCat =
    post.postCategories?.find((c) => c.isPrimary)?.category ??
    post.postCategories?.[0]?.category;
  const postUrl = `${SITE_URL}/posts/${encodeURIComponent(post.slug)}`;
  const authorName = post.author?.profile?.displayName || 'Editorial Team';

  const breadcrumbItems = [
    { label: 'Home', href: '/' },
    { label: 'Search', href: '/search' },
    ...(primaryCat
      ? [{ label: primaryCat.name, href: `/search?category=${encodeURIComponent(primaryCat.slug)}` }]
      : []),
    { label: post.title },
  ];

  const schemas: unknown[] = [
    buildBreadcrumbJsonLd([
      { name: 'Home', url: `${SITE_URL}/` },
      { name: 'Search', url: `${SITE_URL}/search` },
      ...(primaryCat
        ? [{ name: primaryCat.name, url: `${SITE_URL}/search?category=${encodeURIComponent(primaryCat.slug)}` }]
        : []),
      { name: post.title, url: postUrl },
    ]),
    buildArticleJsonLd({
      title: post.seoTitle || post.title,
      description: post.seoDescription || post.excerpt,
      url: postUrl,
      imageUrl: post.ogImage || post.featuredImage,
      publishedAt: post.publishedAt,
      updatedAt: post.updatedAt,
      authorName,
      isBlog: post.contentType === 'CAREER_GUIDE' || post.contentType === 'GENERAL_ARTICLE',
    }),
  ];

  if (post.contentType === 'JOB') {
    const jobSchema = buildJobPostingJsonLd({
      title: post.title,
      description: post.excerpt || post.content.slice(0, 300),
      organization: post.organization || post.sourceName,
      publishedAt: post.publishedAt,
      applicationDeadline: post.applicationDeadline,
      country: post.country,
      url: postUrl,
    });
    if (jobSchema) schemas.push(jobSchema);
  }

  return (
    <article className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-sm">
      <Breadcrumbs items={breadcrumbItems} />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
          {post.contentType}
        </span>
        {post.country && (
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
            {post.country}
          </span>
        )}
        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 uppercase">
          {post.language}
        </span>
      </div>

      <h1 className="text-2xl md:text-3xl font-bold text-slate-900 mb-3">{post.title}</h1>

      <div className="flex flex-wrap gap-4 text-xs text-slate-500 mb-6 pb-4 border-b border-slate-100">
        <span>By <strong>{authorName}</strong></span>
        {post.organization && (
          <span>
            Organization: <strong>{post.organization}</strong>
          </span>
        )}
        {post.publishedAt && (
          <span>Published: {new Date(post.publishedAt).toLocaleDateString()}</span>
        )}
        {post.applicationDeadline && (
          <span className="text-red-600 font-medium">
            Deadline: {new Date(post.applicationDeadline).toLocaleDateString()}
          </span>
        )}
      </div>

      {post.featuredImage && (
        <img
          src={post.featuredImage}
          alt={post.imageAlt || post.title}
          loading="lazy"
          className="w-full max-h-80 object-cover rounded-xl mb-6"
        />
      )}

      {post.excerpt && (
        <p className="text-base text-slate-600 bg-slate-50 p-4 rounded-xl mb-6 border border-slate-100">
          {post.excerpt}
        </p>
      )}

      <div className="prose prose-slate max-w-none whitespace-pre-wrap text-slate-800 leading-relaxed">
        {post.content}
      </div>

      {post.images && post.images.filter((img) => !img.isFeatured && img.url !== post.featuredImage).length > 0 && (
        <section className="mt-8 space-y-3" aria-label="Post image gallery">
          <h2 className="text-lg font-semibold text-slate-900">Gallery</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {post.images
              .filter((img) => !img.isFeatured && img.url !== post.featuredImage)
              .map((img, idx) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={img.id || `${img.url}-${idx}`}
                  src={img.url}
                  alt={`${post.title} image ${idx + 1}`}
                  loading="lazy"
                  className="w-full h-56 object-cover rounded-xl border border-slate-200"
                />
              ))}
          </div>
        </section>
      )}

      {post.sourceUrl && (
        <div className="mt-6 text-xs text-slate-500">
          Official Source:{' '}
          <a
            href={post.sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="text-indigo-600 hover:underline"
          >
            {post.sourceName || post.sourceUrl}
          </a>
        </div>
      )}

      {post.postTags && post.postTags.length > 0 && (
        <div className="mt-8 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
          {post.postTags.map((pt) => (
            <Link
              key={pt.tag.id}
              href={`/search?q=${encodeURIComponent(pt.tag.name)}`}
              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs hover:bg-indigo-50 hover:text-indigo-700"
            >
              #{pt.tag.name}
            </Link>
          ))}
        </div>
      )}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: escapeJsonLd(schemas) }}
      />
    </article>
  );
}

export default function PublicPostDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <GlobalHeader />
      <div className="py-8 px-4 flex-1">
        <Suspense
          fallback={
            <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-slate-200 p-8 text-slate-400 text-sm">
              Loading post...
            </div>
          }
        >
          <PostDetailContent params={params} />
        </Suspense>
        <AdSlot placementKey="ARTICLE_BOTTOM" />
      </div>
    </div>
  );
}
