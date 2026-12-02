'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  SlidersHorizontal,
  X,
  Calendar,
  MapPin,
  Building2,
  Star,
  Clock,
  AlertCircle,
  SearchX,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { fetchApi } from '@/lib/api';
import GlobalHeader from '@/components/GlobalHeader';
import GlobalSearchBar from '@/components/GlobalSearchBar';
import Breadcrumbs from '@/components/seo/Breadcrumbs';

interface SearchCategory {
  id: string;
  name: string;
  slug: string;
  children?: SearchCategory[];
}

interface SearchPostItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  featuredImage: string | null;
  contentType: string;
  language: string;
  country: string | null;
  organization: string | null;
  sourceName: string | null;
  applicationDeadline: string | null;
  publishedAt: string | null;
  isFeatured: boolean;
  author?: {
    id: string;
    username: string | null;
    profile?: {
      displayName: string | null;
      firstName: string | null;
      lastName: string | null;
    } | null;
  };
  postCategories?: {
    isPrimary: boolean;
    category: { id: string; name: string; slug: string };
  }[];
}

interface SearchApiResponse {
  success: boolean;
  data: {
    items: SearchPostItem[];
    pagination: {
      page: number;
      limit: number;
      totalItems: number;
      totalPages: number;
    };
    query: string;
  };
}

const CONTENT_TYPES = [
  { value: 'JOB', label: 'Jobs' },
  { value: 'EDUCATION', label: 'Education' },
  { value: 'SCHOLARSHIP', label: 'Scholarships' },
  { value: 'MIGRATION', label: 'Migration' },
  { value: 'TRAINING', label: 'Training' },
  { value: 'CAREER_GUIDE', label: 'Career Guides' },
  { value: 'GENERAL_ARTICLE', label: 'Articles' },
];

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'bn', label: 'বাংলা (Bangla)' },
  { value: 'de', label: 'Deutsch (German)' },
];

const DATE_PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'last_90_days', label: 'Last 90 days' },
];

const DEADLINE_STATUSES = [
  { value: 'closing_soon', label: 'Closing Soon' },
  { value: 'closing_today', label: 'Closing Today' },
  { value: 'closing_7_days', label: 'Closing within 7 days' },
  { value: 'closing_30_days', label: 'Closing within 30 days' },
  { value: 'expired', label: 'Expired' },
];

const SORT_OPTIONS = [
  { value: 'latest', label: 'Latest First' },
  { value: 'oldest', label: 'Oldest First' },
  { value: 'relevant', label: 'Most Relevant' },
  { value: 'deadline_soonest', label: 'Deadline: Soonest First' },
  { value: 'deadline_latest', label: 'Deadline: Latest First' },
  { value: 'title_asc', label: 'Title: A-Z' },
];

export default function SearchClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Read state from URL
  const q = searchParams.get('q') ?? '';
  const category = searchParams.get('category') ?? '';
  const contentType = searchParams.get('contentType') ?? '';
  const country = searchParams.get('country') ?? '';
  const organization = searchParams.get('organization') ?? '';
  const language = searchParams.get('language') ?? '';
  const datePreset = searchParams.get('datePreset') ?? '';
  const dateFrom = searchParams.get('dateFrom') ?? '';
  const dateTo = searchParams.get('dateTo') ?? '';
  const deadlineStatus = searchParams.get('deadlineStatus') ?? '';
  const deadlineFrom = searchParams.get('deadlineFrom') ?? '';
  const deadlineTo = searchParams.get('deadlineTo') ?? '';
  const featured = searchParams.get('featured') ?? '';
  const sortBy = searchParams.get('sortBy') ?? (q ? 'relevant' : 'latest');
  const page = Number(searchParams.get('page') ?? '1') || 1;

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [categories, setCategories] = useState<SearchCategory[]>([]);
  const [items, setItems] = useState<SearchPostItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Local debounced text inputs for country & organization
  const [countryInput, setCountryInput] = useState(country);
  const [orgInput, setOrgInput] = useState(organization);

  // Update URL helper
  const updateParams = useCallback(
    (updates: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(updates)) {
        if (val === null || val === '') {
          next.delete(key);
        } else {
          next.set(key, val);
        }
      }
      if (resetPage) {
        next.set('page', '1');
      }
      const qs = next.toString();
      router.push(qs ? `/search?${qs}` : '/search');
    },
    [router, searchParams],
  );

  // Debounce country & organization text inputs
  useEffect(() => {
    const t = setTimeout(() => {
      if (countryInput.trim() !== country) {
        updateParams({ country: countryInput.trim() || null });
      }
    }, 400);
    return () => clearTimeout(t);
  }, [countryInput, country, updateParams]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (orgInput.trim() !== organization) {
        updateParams({ organization: orgInput.trim() || null });
      }
    }, 400);
    return () => clearTimeout(t);
  }, [orgInput, organization, updateParams]);

  // Fetch category tree once
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetchApi<{ data?: SearchCategory[] } | SearchCategory[]>('/api/v1/categories/tree');
        const list = Array.isArray(res) ? res : (res.data ?? []);
        setCategories(list);
      } catch {
        // Non-blocking
      }
    })();
  }, []);

  // Fetch search results whenever URL query params change
  const loadResults = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category) params.set('category', category);
      if (contentType) params.set('contentType', contentType);
      if (country) params.set('country', country);
      if (organization) params.set('organization', organization);
      if (language) params.set('language', language);
      if (datePreset) params.set('datePreset', datePreset);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (deadlineStatus) params.set('deadlineStatus', deadlineStatus);
      if (deadlineFrom) params.set('deadlineFrom', deadlineFrom);
      if (deadlineTo) params.set('deadlineTo', deadlineTo);
      if (featured === 'true') params.set('featured', 'true');
      if (sortBy) params.set('sortBy', sortBy);
      params.set('page', String(page));
      params.set('limit', '12');

      const res = await fetchApi<SearchApiResponse>(`/api/v1/search?${params.toString()}`);
      setItems(res.data?.items ?? []);
      setTotalItems(res.data?.pagination?.totalItems ?? 0);
      setTotalPages(res.data?.pagination?.totalPages ?? 0);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load search results');
    } finally {
      setLoading(false);
    }
  }, [
    q,
    category,
    contentType,
    country,
    organization,
    language,
    datePreset,
    dateFrom,
    dateTo,
    deadlineStatus,
    deadlineFrom,
    deadlineTo,
    featured,
    sortBy,
    page,
  ]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (!active) return;
      setLoading(true);
      await loadResults();
    };
    void run();
    return () => {
      active = false;
    };
  }, [loadResults]);

  const clearAllFilters = () => {
    setCountryInput('');
    setOrgInput('');
    router.push('/search');
  };

  // Active filter chips
  const activeChips: { key: string; label: string; clear: () => void }[] = [];
  if (q) activeChips.push({ key: 'q', label: `Search: "${q}"`, clear: () => updateParams({ q: null }) });
  if (category) activeChips.push({ key: 'category', label: `Category: ${category}`, clear: () => updateParams({ category: null }) });
  if (contentType) activeChips.push({ key: 'contentType', label: `Type: ${contentType}`, clear: () => updateParams({ contentType: null }) });
  if (country) activeChips.push({ key: 'country', label: `Country: ${country}`, clear: () => { setCountryInput(''); updateParams({ country: null }); } });
  if (organization) activeChips.push({ key: 'organization', label: `Org: ${organization}`, clear: () => { setOrgInput(''); updateParams({ organization: null }); } });
  if (language) activeChips.push({ key: 'language', label: `Language: ${language.toUpperCase()}`, clear: () => updateParams({ language: null }) });
  if (datePreset) activeChips.push({ key: 'datePreset', label: `Date: ${datePreset.replace(/_/g, ' ')}`, clear: () => updateParams({ datePreset: null }) });
  if (dateFrom || dateTo) activeChips.push({ key: 'dateRange', label: `Published: ${dateFrom || '...'} to ${dateTo || '...'}`, clear: () => updateParams({ dateFrom: null, dateTo: null }) });
  if (deadlineStatus) activeChips.push({ key: 'deadlineStatus', label: `Deadline: ${deadlineStatus.replace(/_/g, ' ')}`, clear: () => updateParams({ deadlineStatus: null }) });
  if (deadlineFrom || deadlineTo) activeChips.push({ key: 'deadlineRange', label: `Deadline: ${deadlineFrom || '...'} to ${deadlineTo || '...'}`, clear: () => updateParams({ deadlineFrom: null, deadlineTo: null }) });
  if (featured === 'true') activeChips.push({ key: 'featured', label: 'Featured Only', clear: () => updateParams({ featured: null }) });

  const renderFilterSidebar = () => (
    <div className="space-y-5">
      {/* Content Type */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Content Type
        </label>
        <select
          aria-label="Filter by content type"
          value={contentType}
          onChange={(e) => updateParams({ contentType: e.target.value || null })}
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
        >
          <option value="">All Content Types</option>
          {CONTENT_TYPES.map((ct) => (
            <option key={ct.value} value={ct.value}>{ct.label}</option>
          ))}
        </select>
      </div>

      {/* Category */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Category
        </label>
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => updateParams({ category: e.target.value || null })}
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <React.Fragment key={cat.id}>
              <option value={cat.slug}>{cat.name}</option>
              {cat.children?.map((sub) => (
                <option key={sub.id} value={sub.slug}>— {sub.name}</option>
              ))}
            </React.Fragment>
          ))}
        </select>
      </div>

      {/* Country */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Country
        </label>
        <input
          type="text"
          aria-label="Filter by country"
          value={countryInput}
          onChange={(e) => setCountryInput(e.target.value)}
          placeholder="e.g. Germany, Japan, Bangladesh"
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
        />
      </div>

      {/* Organization */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Organization / Institution
        </label>
        <input
          type="text"
          aria-label="Filter by organization"
          value={orgInput}
          onChange={(e) => setOrgInput(e.target.value)}
          placeholder="e.g. DAAD, Ministry, University"
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
        />
      </div>

      {/* Language */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Language
        </label>
        <select
          aria-label="Filter by language"
          value={language}
          onChange={(e) => updateParams({ language: e.target.value || null })}
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
        >
          <option value="">All Languages</option>
          {LANGUAGES.map((l) => (
            <option key={l.value} value={l.value}>{l.label}</option>
          ))}
        </select>
      </div>

      {/* Publication Date */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Publication Date
        </label>
        <select
          aria-label="Filter by publication date"
          value={datePreset}
          onChange={(e) => updateParams({ datePreset: e.target.value || null, dateFrom: null, dateTo: null })}
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white mb-2"
        >
          <option value="">Any Time</option>
          {DATE_PRESETS.map((dp) => (
            <option key={dp.value} value={dp.value}>{dp.label}</option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            aria-label="Published from"
            value={dateFrom}
            onChange={(e) => updateParams({ dateFrom: e.target.value || null, datePreset: null })}
            className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
          />
          <input
            type="date"
            aria-label="Published to"
            value={dateTo}
            onChange={(e) => updateParams({ dateTo: e.target.value || null, datePreset: null })}
            className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
          />
        </div>
      </div>

      {/* Application Deadline */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Application Deadline
        </label>
        <select
          aria-label="Filter by deadline status"
          value={deadlineStatus}
          onChange={(e) => updateParams({ deadlineStatus: e.target.value || null, deadlineFrom: null, deadlineTo: null })}
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white mb-2"
        >
          <option value="">Any Deadline</option>
          {DEADLINE_STATUSES.map((ds) => (
            <option key={ds.value} value={ds.value}>{ds.label}</option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            aria-label="Deadline from"
            value={deadlineFrom}
            onChange={(e) => updateParams({ deadlineFrom: e.target.value || null, deadlineStatus: null })}
            className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
          />
          <input
            type="date"
            aria-label="Deadline to"
            value={deadlineTo}
            onChange={(e) => updateParams({ deadlineTo: e.target.value || null, deadlineStatus: null })}
            className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
          />
        </div>
      </div>

      {/* Featured */}
      <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          checked={featured === 'true'}
          onChange={(e) => updateParams({ featured: e.target.checked ? 'true' : null })}
          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
        />
        <span>Featured opportunities only</span>
      </label>

      {activeChips.length > 0 && (
        <button
          type="button"
          onClick={clearAllFilters}
          className="w-full py-2 text-xs font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
        >
          Clear All Filters
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <GlobalHeader />

      {/* Search Bar Strip */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex-1 max-w-2xl">
            <GlobalSearchBar
              key={q}
              initialQuery={q}
              onSearchSubmit={(nextQ) => updateParams({ q: nextQ || null })}
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            className="md:hidden inline-flex items-center justify-center gap-2 px-4 py-2 border border-slate-300 rounded-xl text-sm font-medium bg-white"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filters</span>
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Search', href: '/search' },
            ...(contentType ? [{ label: contentType }] : []),
            ...(category ? [{ label: category }] : []),
          ]}
        />
        {/* Mobile Collapsible Filters */}
        {mobileFiltersOpen && (
          <div className="md:hidden bg-white border border-slate-200 rounded-2xl p-4 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-sm">Filters</h2>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {renderFilterSidebar()}
          </div>
        )}

        <div className="flex flex-col md:flex-row gap-6">
          {/* Desktop Filter Sidebar */}
          <aside className="hidden md:block w-72 shrink-0">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sticky top-24">
              <h2 className="font-semibold text-sm text-slate-800 mb-4 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                <span>Filter Opportunities</span>
              </h2>
              {renderFilterSidebar()}
            </div>
          </aside>

          {/* Main Results Column */}
          <main className="flex-1 min-w-0">
            {/* Top Bar: Result count + Sort */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <p className="text-sm text-slate-600">
                {loading ? 'Searching...' : (
                  <>
                    Found <strong className="text-slate-900">{totalItems}</strong>{' '}
                    {totalItems === 1 ? 'result' : 'results'}
                    {q ? <> for <strong className="text-slate-900">&ldquo;{q}&rdquo;</strong></> : null}
                  </>
                )}
              </p>

              <div className="flex items-center gap-2">
                <label htmlFor="sortBy" className="text-xs text-slate-500">Sort by:</label>
                <select
                  id="sortBy"
                  aria-label="Sort results"
                  value={sortBy}
                  onChange={(e) => updateParams({ sortBy: e.target.value })}
                  className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Active Filter Chips */}
            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 mb-5">
                {activeChips.map((chip) => (
                  <span
                    key={chip.key}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-medium"
                  >
                    <span>{chip.label}</span>
                    <button
                      type="button"
                      onClick={chip.clear}
                      aria-label={`Remove ${chip.label}`}
                      className="hover:text-indigo-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-xs text-slate-500 hover:text-slate-800 underline ml-1"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {loading && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200 rounded-2xl p-4 animate-pulse space-y-3"
                  >
                    <div className="h-36 bg-slate-200 rounded-xl" />
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-100 rounded w-full" />
                    <div className="h-3 bg-slate-100 rounded w-2/3" />
                  </div>
                ))}
              </div>
            )}

            {/* Error State */}
            {!loading && error && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center">
                <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
                <h3 className="font-semibold text-red-800 mb-1">Unable to load results</h3>
                <p className="text-sm text-red-600 mb-4">{error}</p>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    void loadResults();
                  }}
                  className="px-4 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700"
                >
                  Try Again
                </button>
              </div>
            )}

            {/* Empty State */}
            {!loading && !error && items.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                <SearchX className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                <h3 className="font-semibold text-slate-800 mb-1">No matching opportunities found</h3>
                <p className="text-sm text-slate-500 mb-4">
                  Try adjusting your keywords or clearing some active filters.
                </p>
                {activeChips.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700"
                  >
                    Clear All Filters
                  </button>
                )}
              </div>
            )}

            {/* Result Cards */}
            {!loading && !error && items.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {items.map((item) => {
                  const primaryCategory =
                    item.postCategories?.find((c) => c.isPrimary)?.category ??
                    item.postCategories?.[0]?.category;
                  const authorName =
                    item.author?.profile?.displayName ||
                    item.author?.username ||
                    'Editorial Team';

                  return (
                    <Link
                      key={item.id}
                      href={`/posts/${encodeURIComponent(item.slug)}`}
                      className="group bg-white border border-slate-200 rounded-2xl overflow-hidden hover:shadow-md hover:border-indigo-200 transition-all flex flex-col"
                    >
                      {item.featuredImage ? (
                        <img
                          src={item.featuredImage}
                          alt={item.title}
                          className="w-full h-40 object-cover bg-slate-100"
                        />
                      ) : (
                        <div className="w-full h-28 bg-gradient-to-br from-indigo-50 to-slate-100 flex items-center justify-center text-xs font-semibold text-indigo-400">
                          {item.contentType}
                        </div>
                      )}

                      <div className="p-4 flex-1 flex flex-col">
                        <div className="flex flex-wrap items-center gap-1.5 mb-2">
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
                            {item.contentType}
                          </span>
                          {primaryCategory && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
                              {primaryCategory.name}
                            </span>
                          )}
                          {item.isFeatured && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-amber-50 text-amber-700 text-[11px] font-medium">
                              <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                              Featured
                            </span>
                          )}
                        </div>

                        <h3 className="font-semibold text-slate-900 group-hover:text-indigo-600 line-clamp-2 mb-1.5">
                          {item.title}
                        </h3>

                        {item.excerpt && (
                          <p className="text-xs text-slate-600 line-clamp-2 mb-3">
                            {item.excerpt}
                          </p>
                        )}

                        <div className="mt-auto pt-3 border-t border-slate-100 space-y-1 text-[11px] text-slate-500">
                          {(item.organization || item.sourceName) && (
                            <div className="flex items-center gap-1.5 truncate">
                              <Building2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{item.organization || item.sourceName}</span>
                            </div>
                          )}
                          {item.country && (
                            <div className="flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.country}</span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5" />
                              {item.publishedAt
                                ? new Date(item.publishedAt).toLocaleDateString()
                                : 'Published'}
                            </span>
                            <span>By {authorName}</span>
                          </div>
                          {item.applicationDeadline && (
                            <div className="flex items-center gap-1 text-red-600 font-medium pt-0.5">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Deadline: {new Date(item.applicationDeadline).toLocaleDateString()}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {!loading && !error && totalPages > 1 && (
              <div className="flex items-center justify-between mt-8 pt-4 border-t border-slate-200">
                <span className="text-xs text-slate-500">
                  Page {page} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => updateParams({ page: String(page - 1) }, false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => updateParams({ page: String(page + 1) }, false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
