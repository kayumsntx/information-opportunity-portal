'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

const PLACEMENT_KEYS = [
  'HEADER', 'HOMEPAGE_TOP', 'HOMEPAGE_MIDDLE', 'HOMEPAGE_BOTTOM',
  'SIDEBAR', 'ARTICLE_TOP', 'ARTICLE_MIDDLE', 'ARTICLE_BOTTOM',
  'SEARCH_RESULTS', 'FOOTER',
];

interface PlacementRow {
  id: string;
  name: string;
  placementKey: string;
  providerType: string;
  adsenseSlotId: string | null;
  isEnabled: boolean;
  desktopVisible: boolean;
  mobileVisible: boolean;
  priority: number;
}

export default function AdminAdPlacementsPage() {
  const [placements, setPlacements] = useState<PlacementRow[]>([]);
  const [form, setForm] = useState({
    name: '',
    placementKey: 'HOMEPAGE_TOP',
    providerType: 'DIRECT_ADVERTISEMENT',
    adsenseSlotId: '',
    isEnabled: true,
    desktopVisible: true,
    mobileVisible: true,
    priority: 10,
  });
  const [error, setError] = useState('');

  const loadPlacements = useCallback(async () => {
    try {
      const data = await fetchApi<PlacementRow[]>('/api/v1/admin/advertisements/placements');
      setPlacements(data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load placements');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadPlacements();
    };
    void run();
    return () => { active = false; };
  }, [loadPlacements]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await fetchApi('/api/v1/admin/advertisements/placements', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          adsenseSlotId: form.adsenseSlotId || undefined,
        }),
      });
      setForm((p) => ({ ...p, name: '', adsenseSlotId: '' }));
      await loadPlacements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  };

  const toggleEnabled = async (row: PlacementRow) => {
    await fetchApi(`/api/v1/admin/advertisements/placements/${row.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isEnabled: !row.isEnabled }),
    });
    await loadPlacements();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this placement?')) return;
    await fetchApi(`/api/v1/admin/advertisements/placements/${id}`, { method: 'DELETE' });
    await loadPlacements();
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Ad Placements</h1>
        <Link href="/admin/advertisements" className="text-sm text-indigo-600 hover:underline">Back</Link>
      </div>

      {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}

      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input required placeholder="Placement Name" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <select value={form.placementKey} onChange={(e) => setForm((p) => ({ ...p, placementKey: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm bg-white">
            {PLACEMENT_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <select value={form.providerType} onChange={(e) => setForm((p) => ({ ...p, providerType: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm bg-white">
            <option value="DIRECT_ADVERTISEMENT">DIRECT_ADVERTISEMENT</option>
            <option value="GOOGLE_ADSENSE">GOOGLE_ADSENSE</option>
            <option value="CUSTOM_HTML">CUSTOM_HTML</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <input placeholder="AdSense Slot ID (optional)" value={form.adsenseSlotId} onChange={(e) => setForm((p) => ({ ...p, adsenseSlotId: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.desktopVisible} onChange={(e) => setForm((p) => ({ ...p, desktopVisible: e.target.checked }))} /> Desktop</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.mobileVisible} onChange={(e) => setForm((p) => ({ ...p, mobileVisible: e.target.checked }))} /> Mobile</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.isEnabled} onChange={(e) => setForm((p) => ({ ...p, isEnabled: e.target.checked }))} /> Enabled</label>
          <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl">Add Placement</button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl divide-y">
        {placements.map((p) => (
          <div key={p.id} className="p-4 flex items-center justify-between text-sm">
            <div>
              <div className="font-semibold">{p.name} ({p.placementKey})</div>
              <div className="text-xs text-slate-500">{p.providerType} • Desktop: {p.desktopVisible ? 'Yes' : 'No'} • Mobile: {p.mobileVisible ? 'Yes' : 'No'}</div>
            </div>
            <div className="flex gap-3 text-xs">
              <button onClick={() => void toggleEnabled(p)} className="text-indigo-600 hover:underline">
                {p.isEnabled ? 'Disable' : 'Enable'}
              </button>
              <button onClick={() => void handleDelete(p.id)} className="text-red-600 hover:underline">Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
