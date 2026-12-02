'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Globe, Menu, X, MessageSquare, LogOut, User } from 'lucide-react';
import NotificationBell from '@/components/NotificationBell';
import { useAuth } from '@/lib/auth';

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
  const router = useRouter();
  const activeType = searchParams.get('contentType');

  const { user, isAuthenticated, isLoading, hasRole, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = hasRole('SUPER_ADMIN');
  const isAuthor = hasRole('CATEGORY_AUTHOR');

  const isActiveItem = (item: (typeof NAV_ITEMS)[number]) => {
    if (item.href === '/') return pathname === '/';
    if (item.matchType) {
      return pathname === '/search' && activeType === item.matchType;
    }
    return pathname.startsWith(item.matchPath);
  };

  const handleSignOut = async () => {
    setMobileOpen(false);
    await logout();
    router.replace('/login');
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
          {isLoading ? (
            <div className="hidden sm:block w-24 h-7 rounded-lg bg-slate-100 animate-pulse" />
          ) : isAuthenticated && user ? (
            <>
              <Link
                href="/chat"
                aria-label="Private Chat"
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-indigo-600"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Chat</span>
              </Link>

              <NotificationBell />

              <div className="hidden sm:flex items-center gap-1.5">
                <Link
                  href="/dashboard"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Dashboard
                </Link>
                <Link
                  href="/profile"
                  aria-label="My Profile"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Profile</span>
                </Link>
                {isAuthor && (
                  <Link
                    href="/author/dashboard"
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  >
                    Author Studio
                  </Link>
                )}
                {isAdmin && (
                  <Link
                    href="/admin"
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    Admin
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  aria-label="Logout"
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-600"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden lg:inline">Logout</span>
                </button>
              </div>
            </>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5">
              <Link
                href="/login"
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Register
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
            {isAuthenticated && user ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700"
                >
                  Dashboard
                </Link>
                <Link
                  href="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700"
                >
                  Profile
                </Link>
                <Link
                  href="/chat"
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700"
                >
                  Chat
                </Link>
                {isAuthor && (
                  <Link
                    href="/author/dashboard"
                    onClick={() => setMobileOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700"
                  >
                    Author Studio
                  </Link>
                )}
                {isAdmin && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white"
                  >
                    Admin Dashboard
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-700"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-700"
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white"
                >
                  Register
                </Link>
              </>
            )}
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
