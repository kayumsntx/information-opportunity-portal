'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert, Home, ArrowLeft } from 'lucide-react';
import GlobalHeader from '@/components/GlobalHeader';
import { getDefaultDashboardPath, useAuth } from '@/lib/auth';

export default function UnauthorizedPage() {
  const { user, isAuthenticated } = useAuth();
  const dashboardPath = user ? getDefaultDashboardPath(user.roles) : '/login';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <GlobalHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-red-600 mb-1">
            403 Unauthorized
          </p>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Access Denied</h1>
          <p className="text-sm text-slate-600 mb-6">
            You do not have the required role or permissions to view this page.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href={dashboardPath}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isAuthenticated ? 'Go to My Dashboard' : 'Sign In'}</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Home className="w-4 h-4" />
              <span>Go to Homepage</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
