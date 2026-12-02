export function escapeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildOrganizationJsonLd(siteUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Information & Opportunity Portal',
    url: siteUrl,
  };
}

export function buildWebSiteJsonLd(siteUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Information & Opportunity Portal',
    url: siteUrl,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${siteUrl}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: { name: string; url: string }[],
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildArticleJsonLd(params: {
  title: string;
  description?: string | null;
  url: string;
  imageUrl?: string | null;
  publishedAt?: string | null;
  updatedAt?: string | null;
  authorName?: string;
  isBlog?: boolean;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': params.isBlog ? 'BlogPosting' : 'Article',
    headline: params.title,
    ...(params.description ? { description: params.description } : {}),
    mainEntityOfPage: params.url,
    ...(params.imageUrl ? { image: [params.imageUrl] } : {}),
    ...(params.publishedAt ? { datePublished: params.publishedAt } : {}),
    ...(params.updatedAt ? { dateModified: params.updatedAt } : {}),
    ...(params.authorName
      ? { author: { '@type': 'Person', name: params.authorName } }
      : {}),
  };
}

export function buildJobPostingJsonLd(params: {
  title: string;
  description: string;
  organization?: string | null;
  publishedAt?: string | null;
  applicationDeadline?: string | null;
  country?: string | null;
  url: string;
}) {
  // Only generate JobPosting when factual required fields exist & deadline is not expired
  if (!params.organization || !params.publishedAt) return null;
  if (params.applicationDeadline && new Date(params.applicationDeadline) < new Date()) {
    return null;
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: params.title,
    description: params.description,
    datePosted: params.publishedAt,
    ...(params.applicationDeadline ? { validThrough: params.applicationDeadline } : {}),
    hiringOrganization: {
      '@type': 'Organization',
      name: params.organization,
    },
    ...(params.country
      ? {
          jobLocation: {
            '@type': 'Place',
            address: {
              '@type': 'PostalAddress',
              addressCountry: params.country,
            },
          },
        }
      : {}),
    url: params.url,
  };
}
