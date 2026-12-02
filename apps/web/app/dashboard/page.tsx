'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  MessageSquare,
  Bell,
  Users,
  Settings,
  Shield,
  PenTool,
  LogOut,
  Search,
} from 'lucide-react';
import GlobalHeader from '@/components/GlobalHeader';
import Breadcrumbs from '@/components/seo/Breadcrumbs';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { useAuth } from '@/lib/auth';

function DashboardContent() {
  const { user, hasRole, logout } = useAuth();
  const router = useRouter();

  const displayName =
    user?.profile?.displayName ||
    [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ') ||
    user?.email ||
    'Member';

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <GlobalHeader />
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Dashboard' }]} />

        <div className="mt-4 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Member Dashboard
            </p>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">Welcome, {displayName}</h1>
            <p className="text-sm text-slate-500 mt-1">{user?.email}</p>
            <div className="flex flex-wrap gap-2 mt-3">
              {user?.roles.map((role) => (
                <span
                  key={role}
                  className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700"
                >
                  {role}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/profile"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <User className="w-4 h-4" />
              <span>My Profile</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-50 text-red-700 text-sm font-medium hover:bg-red-100"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
          <Link
            href="/search"
            className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 transition-colors"
          >
            <Search className="w-6 h-6 text-indigo-600 mb-3" />
            <h2 className="font-semibold text-slate-900">Browse Opportunities</h2>
            <p className="text-sm text-slate-500 mt-1">
              Search verified jobs, scholarships, education, and migration guides.
            </p>
          </Link>

          <Link
            href="/community"
            className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 transition-colors"
          >
            <Users className="w-6 h-6 text-emerald-600 mb-3" />
            <h2 className="font-semibold text-slate-900">Community &amp; Groups</h2>
            <p className="text-sm text-slate-500 mt-1">
              Connect with peers and join topic-based community groups.
            </p>
          </Link>

          <Link
            href="/chat"
            className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 transition-colors"
          >
            <MessageSquare className="w-6 h-6 text-sky-600 mb-3" />
            <h2 className="font-semibold text-slate-900">Private &amp; Group Chat</h2>
            <p className="text-sm text-slate-500 mt-1">
              View your active conversations and real-time messages.
            </p>
          </Link>

          <Link
            href="/notifications"
            className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 transition-colors"
          >
            <Bell className="w-6 h-6 text-amber-600 mb-3" />
            <h2 className="font-semibold text-slate-900">My Activity &amp; Notifications</h2>
            <p className="text-sm text-slate-500 mt-1">
              Stay updated on replies, group updates, and platform alerts.
            </p>
          </Link>

          <Link
            href="/settings/notifications"
            className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 transition-colors"
          >
            <Settings className="w-6 h-6 text-slate-600 mb-3" />
            <h2 className="font-semibold text-slate-900">Notification Settings</h2>
            <p className="text-sm text-slate-500 mt-1">
              Configure how and when you receive notifications.
            </p>
          </Link>

          {(hasRole('CATEGORY_AUTHOR') || hasRole('SUPER_ADMIN')) && (
            <Link
              href="/author/dashboard"
              className="bg-white border border-emerald-200 rounded-2xl p-5 hover:border-emerald-400 transition-colors"
            >
              <PenTool className="w-6 h-6 text-emerald-600 mb-3" />
              <h2 className="font-semibold text-slate-900">Author Studio</h2>
              <p className="text-sm text-slate-500 mt-1">
                Create and manage posts, points, and earnings.
              </p>
            </Link>
          )}

          {hasRole('SUPER_ADMIN') && (
            <Link
              href="/admin"
              className="bg-white border border-indigo-200 rounded-2xl p-5 hover:border-indigo-400 transition-colors"
            >
              <Shield className="w-6 h-6 text-indigo-600 mb-3" />
              <h2 className="font-semibold text-slate-900">Admin Portal</h2>
              <p className="text-sm text-slate-500 mt-1">
                Manage platform users, authors, posts, ads, and settings.
              </p>
            </Link>
          )}
        </div>
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  );
}
