'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import NotificationBell from '@/components/NotificationBell';
import Breadcrumbs from '@/components/seo/Breadcrumbs';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { useAuth } from '@/lib/auth';
import {
  FileText,
  PlusCircle,
  Menu,
  X,
  Globe,
  ChevronRight,
  PenTool,
  LayoutDashboard,
  Award,
  Wallet,
  Banknote,
  CreditCard,
  ExternalLink,
  User,
  LogOut,
} from 'lucide-react';

interface AuthorLayoutProps {
  children: React.ReactNode;
}

function AuthorNavLinks({
  isMobile,
  onItemClick,
}: {
  isMobile?: boolean;
  onItemClick?: () => void;
}) {
  const pathname = usePathname();

  const navigation = [
    { name: 'Dashboard', href: '/author/dashboard', icon: LayoutDashboard },
    { name: 'My Posts', href: '/author/posts', icon: FileText },
    { name: 'Create Post', href: '/author/posts/create', icon: PlusCircle },
    { name: 'Points', href: '/author/points', icon: Award },
    { name: 'Earnings', href: '/author/earnings', icon: Wallet },
    { name: 'Withdrawals', href: '/author/withdrawals', icon: Banknote },
    { name: 'Payment Methods', href: '/author/payment-methods', icon: CreditCard },
    { name: 'My Profile', href: '/profile', icon: User },
  ];

  if (isMobile) {
    return (
      <div className="space-y-1">
        {navigation.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/author/posts' && pathname?.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={onItemClick}
              className={`flex items-center space-x-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-emerald-50 text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-emerald-600' : 'text-slate-500'}`} />
              <span>{item.name}</span>
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <nav className="flex-1 space-y-1.5">
      {navigation.map((item) => {
        const isActive = pathname === item.href || (item.href !== '/author/posts' && pathname?.startsWith(item.href));
        const Icon = item.icon;
        return (
          <Link
            key={item.name}
            href={item.href}
            className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
              isActive
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-200'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <div className="flex items-center space-x-3">
              <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
              <span>{item.name}</span>
            </div>
            {isActive && <ChevronRight className="w-4 h-4 text-emerald-200" />}
          </Link>
        );
      })}
    </nav>
  );
}

export default function AuthorLayout({ children }: AuthorLayoutProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { user, logout } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const authorName =
    user?.profile?.displayName ||
    [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ') ||
    user?.email ||
    'Category Author';

  return (
    <ProtectedRoute allowedRoles={['CATEGORY_AUTHOR', 'SUPER_ADMIN']}>
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Mobile Topbar */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 bg-white border-b border-slate-200">
        <div className="flex items-center space-x-2">
          <PenTool className="w-6 h-6 text-emerald-600" />
          <span className="font-bold text-lg text-slate-800">Author Studio</span>
        </div>
        <button
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          aria-label="Toggle Menu"
        >
          {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </header>

      {/* Mobile Navigation Drawer */}
      {isMobileMenuOpen && (
        <div className="md:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-3">
          <Suspense fallback={<div className="h-24 bg-slate-100 animate-pulse rounded-lg" />}>
            <AuthorNavLinks isMobile onItemClick={() => setIsMobileMenuOpen(false)} />
          </Suspense>
          <div className="pt-2 border-t border-slate-100">
            <Link
              href="/"
              onClick={() => setIsMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium text-emerald-700 bg-emerald-50/70 hover:bg-emerald-50 transition-colors"
            >
              <span>Visit Website</span>
              <ExternalLink className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 bg-white border-r border-slate-200 min-h-screen p-4">
        <div className="flex items-center space-x-3 px-3 py-4 mb-6 border-b border-slate-100">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-100">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-bold text-base text-slate-800 leading-tight">Author Studio</h1>
            <p className="text-xs text-slate-500">Information & Opportunity</p>
          </div>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </div>

        <Suspense fallback={<div className="flex-1 bg-slate-100 animate-pulse rounded-xl" />}>
          <AuthorNavLinks />
        </Suspense>

        <div className="pt-4 mt-auto border-t border-slate-100 space-y-3">
          <Link
            href="/"
            className="flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium text-emerald-700 bg-emerald-50/70 hover:bg-emerald-50 transition-colors"
          >
            <span>Visit Website</span>
            <ExternalLink className="w-4 h-4" />
          </Link>
          <div className="flex items-center space-x-3 px-3 py-2 bg-slate-50 rounded-xl">
            <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center font-bold text-xs text-emerald-700">
              CA
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-800 truncate">{authorName}</p>
              <p className="text-[10px] text-emerald-600 font-medium">
                {user?.roles.includes('SUPER_ADMIN') ? 'SUPER_ADMIN' : 'CATEGORY_AUTHOR'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto">
        <div className="px-4 md:px-8 pt-4 max-w-7xl mx-auto">
          <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Author Studio', href: '/author/dashboard' }]} />
        </div>
        {children}
      </main>
    </div>
    </ProtectedRoute>
  );
}
