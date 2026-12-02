'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Search, X, Loader2, Folder, FileText } from 'lucide-react';
import { fetchApi } from '@/lib/api';

interface SuggestionPost {
  id: string;
  title: string;
  slug: string;
  contentType: string;
}

interface SuggestionCategory {
  id: string;
  name: string;
  slug: string;
}

interface SuggestionsResponse {
  success: boolean;
  data: {
    posts: SuggestionPost[];
    categories: SuggestionCategory[];
  };
}

interface GlobalSearchBarProps {
  initialQuery?: string;
  placeholder?: string;
  className?: string;
  onSearchSubmit?: (query: string) => void;
}

export default function GlobalSearchBar({
  initialQuery = '',
  placeholder = 'Search jobs, scholarships, migration, Bangla or English...',
  className = '',
  onSearchSubmit,
}: GlobalSearchBarProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [posts, setPosts] = useState<SuggestionPost[]>([]);
  const [categories, setCategories] = useState<SuggestionCategory[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim().replace(/\s+/g, ' ');
    if (trimmed.length < 2) {
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetchApi<SuggestionsResponse>(
          `/api/v1/search/suggestions?q=${encodeURIComponent(trimmed)}&limit=6`,
        );
        setPosts(res.data?.posts ?? []);
        setCategories(res.data?.categories ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load suggestions');
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = query.trim().replace(/\s+/g, ' ');
    setOpen(false);
    if (onSearchSubmit) {
      onSearchSubmit(normalized);
    } else {
      router.push(normalized ? `/search?q=${encodeURIComponent(normalized)}` : '/search');
    }
  };

  const handleClear = () => {
    setQuery('');
    setPosts([]);
    setCategories([]);
    setOpen(false);
    if (onSearchSubmit) {
      onSearchSubmit('');
    }
  };

  const hasResults = posts.length > 0 || categories.length > 0;

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <form onSubmit={handleSubmit} className="relative flex items-center" role="search">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            const val = e.target.value;
            setQuery(val);
            if (val.trim().length < 2) {
              setPosts([]);
              setCategories([]);
              setError('');
              setOpen(false);
            } else {
              setOpen(true);
            }
          }}
          onFocus={() => {
            if (query.trim().length >= 2) setOpen(true);
          }}
          placeholder={placeholder}
          aria-label="Global search"
          className="w-full pl-10 pr-24 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="absolute right-20 p-1 text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="submit"
          className="absolute right-1.5 px-3 py-1.5 bg-indigo-600 text-white text-xs font-medium rounded-lg hover:bg-indigo-700 transition-colors"
        >
          Search
        </button>
      </form>

      {open && query.trim().length >= 2 && (
        <div className="absolute z-50 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          {loading ? (
            <div className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Searching...</span>
            </div>
          ) : error ? (
            <div className="px-4 py-3 text-sm text-red-600">{error}</div>
          ) : !hasResults ? (
            <div className="px-4 py-3 text-sm text-slate-500">No matching suggestions</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {categories.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Categories
                  </div>
                  {categories.map((cat) => (
                    <Link
                      key={cat.id}
                      href={`/search?category=${encodeURIComponent(cat.slug)}`}
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      <Folder className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span>{cat.name}</span>
                    </Link>
                  ))}
                </div>
              )}

              {posts.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Posts
                  </div>
                  {posts.map((post) => (
                    <Link
                      key={post.id}
                      href={`/posts/${encodeURIComponent(post.slug)}`}
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="truncate">{post.title}</span>
                      </div>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {post.contentType}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
