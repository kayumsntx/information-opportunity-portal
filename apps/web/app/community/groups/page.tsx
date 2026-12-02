'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Users, Lock, Globe, Plus, Search, Loader2 } from 'lucide-react';
import { fetchApi } from '@/lib/api';
import GlobalHeader from '@/components/GlobalHeader';
import Breadcrumbs from '@/components/seo/Breadcrumbs';

interface GroupItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  visibility: 'PUBLIC' | 'PRIVATE';
  memberCount: number;
  members: { role: string; status: string }[];
}

export default function CommunityGroupsPage() {
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGroups = useCallback(async (searchQuery: string) => {
    try {
      const qs = searchQuery.trim() ? `?q=${encodeURIComponent(searchQuery.trim())}` : '';
      const res = await fetchApi<{ items: GroupItem[] }>(`/api/v1/groups${qs}`);
      setGroups(res.items ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please sign in to browse groups');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      if (active) await loadGroups(q);
    }, 250);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q, loadGroups]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <GlobalHeader />

      <main className="max-w-5xl mx-auto p-6 space-y-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Community', href: '/community' },
            { label: 'Groups' },
          ]}
        />
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-6 h-6 text-indigo-600" />
            <h1 className="text-xl font-bold">Community Groups</h1>
          </div>
          <Link
            href="/community/groups/create"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white text-sm font-medium rounded-xl hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
            Create Group
          </Link>
        </div>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search groups by name..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
          />
        </div>

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading groups...
          </div>
        ) : groups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
            No groups found.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {groups.map((g) => (
              <Link
                key={g.id}
                href={`/community/groups/${g.id}`}
                className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 hover:shadow-sm transition-all flex flex-col"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                      g.visibility === 'PRIVATE'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {g.visibility === 'PRIVATE' ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                    {g.visibility}
                  </span>
                  <span className="text-xs text-slate-400">{g.memberCount} members</span>
                </div>
                <h2 className="font-bold text-slate-900 mb-1">{g.name}</h2>
                {g.description && (
                  <p className="text-xs text-slate-500 line-clamp-2 flex-1">{g.description}</p>
                )}
                {g.members?.[0] && (
                  <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-indigo-600 font-medium">
                    Joined ({g.members[0].role})
                  </div>
                )}
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
