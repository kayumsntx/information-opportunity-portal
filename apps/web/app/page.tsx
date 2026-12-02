import Link from 'next/link';
import GlobalHeader from '@/components/GlobalHeader';
import GlobalSearchBar from '@/components/GlobalSearchBar';
import AdSlot from '@/components/ads/AdSlot';
import AdConsentBanner from '@/components/ads/AdConsentBanner';
import {
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
  escapeJsonLd,
} from '@/lib/seo/jsonld';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export default function Home() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <GlobalHeader />

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-16 text-center">
        <h1 className="text-3xl sm:text-5xl font-bold text-slate-900 max-w-3xl mb-4">
          Find Verified Jobs, Scholarships, Migration &amp; Career Opportunities
        </h1>
        <p className="text-slate-600 max-w-xl mb-8">
          Search across published opportunities in English, বাংলা, and German by category, country, organization, and deadline.
        </p>

        <div className="w-full max-w-2xl mb-8">
          <GlobalSearchBar />
        </div>

        <AdSlot placementKey="HOMEPAGE_TOP" />

        <div className="flex flex-wrap justify-center gap-2 text-xs">
          {['JOB', 'SCHOLARSHIP', 'MIGRATION', 'EDUCATION', 'TRAINING', 'CAREER_GUIDE'].map((type) => (
            <Link
              key={type}
              href={`/search?contentType=${type}`}
              className="px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 hover:text-indigo-600 font-medium"
            >
              {type.replace('_', ' ')}
            </Link>
          ))}
        </div>
      </main>
      <AdConsentBanner />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: escapeJsonLd([
            buildOrganizationJsonLd(SITE_URL),
            buildWebSiteJsonLd(SITE_URL),
          ]),
        }}
      />
    </div>
  );
}
