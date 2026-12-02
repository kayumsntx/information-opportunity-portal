import { Suspense } from 'react';
import type { Metadata } from 'next';
import SearchClient from './SearchClient';

type SearchPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: SearchPageProps): Promise<Metadata> {
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.trim() : '';
  const contentType = typeof params.contentType === 'string' ? params.contentType : '';
  const hasFilters = Object.keys(params).some((k) => k !== 'page' && params[k]);

  const title = q
    ? `Search results for "${q}" | Information & Opportunity Portal`
    : contentType
      ? `${contentType} Opportunities | Information & Opportunity Portal`
      : 'Search Opportunities & Articles | Information & Opportunity Portal';

  return {
    title,
    description:
      'Search published jobs, scholarships, education notices, migration guides, training programs, and career articles.',
    alternates: {
      canonical: '/search',
    },
    robots: hasFilters
      ? { index: false, follow: true }
      : { index: true, follow: true },
  };
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-400 text-sm">
          Loading search...
        </div>
      }
    >
      <SearchClient />
    </Suspense>
  );
}
