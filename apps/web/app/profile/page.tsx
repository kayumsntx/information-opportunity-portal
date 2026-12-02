'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Phone, ShieldCheck, Calendar, LogOut, ArrowLeft } from 'lucide-react';
import GlobalHeader from '@/components/GlobalHeader';
import Breadcrumbs from '@/components/seo/Breadcrumbs';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { useAuth } from '@/lib/auth';

function ProfileContent() {
  const { user, logout, logoutAll } = useAuth();
  const router = useRouter();

  const fullName =
    [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ') || 'Not provided';

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const handleLogoutAll = async () => {
    await logoutAll();
    router.replace('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <GlobalHeader />
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Profile' },
          ]}
        />

        <div className="mt-4 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between gap-4 pb-6 border-b border-slate-100">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                {user?.profile?.displayName || fullName}
              </h1>
              <p className="text-sm text-slate-500 mt-1">Account &amp; Security Profile</p>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Dashboard</span>
            </Link>
          </div>

          <dl className="divide-y divide-slate-100 text-sm mt-2">
            <div className="py-4 flex items-center justify-between gap-4">
              <dt className="flex items-center gap-2 text-slate-500 font-medium">
                <Mail className="w-4 h-4" />
                <span>Email</span>
              </dt>
              <dd className="text-slate-900 font-medium">{user?.email}</dd>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <dt className="flex items-center gap-2 text-slate-500 font-medium">
                <Phone className="w-4 h-4" />
                <span>Phone</span>
              </dt>
              <dd className="text-slate-900">{user?.phone || 'Not provided'}</dd>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <dt className="flex items-center gap-2 text-slate-500 font-medium">
                <ShieldCheck className="w-4 h-4" />
                <span>Assigned Roles</span>
              </dt>
              <dd className="flex flex-wrap gap-1.5">
                {user?.roles.map((role) => (
                  <span
                    key={role}
                    className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700"
                  >
                    {role}
                  </span>
                ))}
              </dd>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <dt className="flex items-center gap-2 text-slate-500 font-medium">
                <Calendar className="w-4 h-4" />
                <span>Member Since</span>
              </dt>
              <dd className="text-slate-900">
                {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '-'}
              </dd>
            </div>
          </dl>

          <div className="mt-6 pt-6 border-t border-slate-100 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout Current Session</span>
            </button>
            <button
              type="button"
              onClick={handleLogoutAll}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-200 text-red-700 text-sm font-medium hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout All Devices</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <ProtectedRoute>
      <ProfileContent />
    </ProtectedRoute>
  );
}
