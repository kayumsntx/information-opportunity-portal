import type { MetadataRoute } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface SitemapPayload {
  posts: { slug: string; updatedAt: string; publishedAt: string | null }[];
  categories: { slug: string; updatedAt: string }[];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseEntries: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/search`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.8,
    },
  ];

  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/public/seo/sitemap`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return baseEntries;

    const data: SitemapPayload = await res.json();

    const categoryEntries: MetadataRoute.Sitemap = (data.categories ?? []).map((cat) => ({
      url: `${SITE_URL}/search?category=${encodeURIComponent(cat.slug)}`,
      lastModified: new Date(cat.updatedAt),
      changeFrequency: 'weekly',
      priority: 0.7,
    }));

    const postEntries: MetadataRoute.Sitemap = (data.posts ?? []).map((post) => ({
      url: `${SITE_URL}/posts/${encodeURIComponent(post.slug)}`,
      lastModified: new Date(post.updatedAt || post.publishedAt || Date.now()),
      changeFrequency: 'weekly',
      priority: 0.9,
    }));

    return [...baseEntries, ...categoryEntries, ...postEntries];
  } catch {
    return baseEntries;
  }
}
