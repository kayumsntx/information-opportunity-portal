'use client';

import React, { Suspense, useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Globe, Menu, X, MessageSquare, LogOut } from 'lucide-react';
import NotificationBell from '@/components/NotificationBell';

const NAV_ITEMS = [
  { label: 'Home', href: '/', matchPath: '/', matchType: null },
  { label: 'Jobs', href: '/search?contentType=JOB', matchPath: '/search', matchType: 'JOB' },
  { label: 'Education', href: '/search?contentType=EDUCATION', matchPath: '/search', matchType: 'EDUCATION' },
  { label: 'Scholarships', href: '/search?contentType=SCHOLARSHIP', matchPath: '/search', matchType: 'SCHOLARSHIP' },
  { label: 'Migration', href: '/search?contentType=MIGRATION', matchPath: '/search', matchType: 'MIGRATION' },
  { label: 'Training', href: '/search?contentType=TRAINING', matchPath: '/search', matchType: 'TRAINING' },
  { label: 'Career Guides', href: '/search?contentType=CAREER_GUIDE', matchPath: '/search', matchType: 'CAREER_GUIDE' },
  { label: 'Articles', href: '/search?contentType=GENERAL_ARTICLE', matchPath: '/search', matchType: 'GENERAL_ARTICLE' },
  { label: 'Community', href: '/community', matchPath: '/community', matchType: null },
];

function GlobalHeaderInner() {
  const pathname = usePathname() || '/';
  const searchParams = useSearchParams();
  const activeType = searchParams.get('contentType');

  const [mobileOpen, setMobileOpen] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      await Promise.resolve();
      if (!active || typeof window === 'undefined') return;
      setIsAuthenticated(Boolean(localStorage.getItem('access_token')));
    };
    void checkAuth();
    return () => { active = false; };
  }, [pathname]);

  const isActiveItem = (item: (typeof NAV_ITEMS)[number]) => {
    if (item.href === '/') return pathname === '/';
    if (item.matchType) {
      return pathname === '/search' && activeType === item.matchType;
    }
    return pathname.startsWith(item.matchPath);
  };

  const handleSignOut = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      setIsAuthenticated(false);
    }
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 w-full">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand Logo -> Always links to / */}
        <Link
          href="/"
          className="flex items-center gap-2.5 font-bold text-base sm:text-lg text-indigo-600 shrink-0 focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded-lg"
        >
          <Globe className="w-6 h-6 shrink-0" />
          <span className="truncate">Opportunity Portal</span>
        </Link>

        {/* Desktop Navigation */}
        <nav aria-label="Main navigation" className="hidden xl:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active = isActiveItem(item);
            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/chat"
            aria-label="Private Chat"
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-indigo-600"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Chat</span>
          </Link>

          <NotificationBell />

          {isAuthenticated ? (
            <div className="hidden sm:flex items-center gap-1.5">
              <Link
                href="/author/dashboard"
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Author
              </Link>
              <Link
                href="/admin"
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Admin
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-600"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5">
              <Link
                href="/author/dashboard"
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Author Studio
              </Link>
              <Link
                href="/admin"
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Admin
              </Link>
            </div>
          )}

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-global-nav"
            aria-label="Toggle navigation menu"
            className="xl:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          id="mobile-global-nav"
          aria-label="Mobile navigation"
          className="xl:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1"
        >
          <div className="grid grid-cols-2 gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isActiveItem(item);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3 py-2 rounded-lg text-sm font-medium ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="pt-2 mt-2 border-t border-slate-100 flex flex-wrap gap-2">
            <Link
              href="/chat"
              onClick={() => setMobileOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700"
            >
              Private Chat
            </Link>
            <Link
              href="/author/dashboard"
              onClick={() => setMobileOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700"
            >
              Author Dashboard
            </Link>
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white"
            >
              Admin Dashboard
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}

export default function GlobalHeader() {
  return (
    <Suspense
      fallback={
        <header className="bg-white border-b border-slate-200 h-16 px-4 sm:px-6 flex items-center">
          <Link href="/" className="font-bold text-lg text-indigo-600">
            Opportunity Portal
          </Link>
        </header>
      }
    >
      <GlobalHeaderInner />
    </Suspense>
  );
}
