'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';
import ImageUploader from '@/components/upload/ImageUploader';

interface CampaignRow {
  id: string;
  title: string;
  advertiserName: string;
  bannerImageUrl: string;
  destinationUrl: string;
  status: string;
  startDate: string;
  endDate: string;
  placement?: { name: string; placementKey: string };
}

interface PlacementOpt {
  id: string;
  name: string;
  placementKey: string;
}

export default function AdminAdCampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [placements, setPlacements] = useState<PlacementOpt[]>([]);
  const [form, setForm] = useState({
    title: '',
    advertiserName: '',
    bannerImageUrl: '',
    destinationUrl: '',
    altText: '',
    placementId: '',
    startDate: '',
    endDate: '',
    status: 'ACTIVE',
  });
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [c, p] = await Promise.all([
        fetchApi<CampaignRow[]>('/api/v1/admin/advertisements/campaigns'),
        fetchApi<PlacementOpt[]>('/api/v1/admin/advertisements/placements'),
      ]);
      setCampaigns(c ?? []);
      setPlacements(p ?? []);
      if (p?.[0] && !form.placementId) setForm((prev) => ({ ...prev, placementId: p[0].id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load campaigns');
    }
  }, [form.placementId]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadAll();
    };
    void run();
    return () => { active = false; };
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await fetchApi('/api/v1/admin/advertisements/campaigns', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setForm((p) => ({ ...p, title: '', advertiserName: '', bannerImageUrl: '', destinationUrl: '', altText: '' }));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this campaign?')) return;
    await fetchApi(`/api/v1/admin/advertisements/campaigns/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Direct Ad Campaigns</h1>
        <Link href="/admin/advertisements" className="text-sm text-indigo-600 hover:underline">Back</Link>
      </div>

      {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}

      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required placeholder="Campaign Title" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <input required placeholder="Advertiser Name" value={form.advertiserName} onChange={(e) => setForm((p) => ({ ...p, advertiserName: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <input required placeholder="Banner Image URL (https:// or /uploads/...)" value={form.bannerImageUrl} onChange={(e) => setForm((p) => ({ ...p, bannerImageUrl: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <input required placeholder="Destination URL (https://...)" value={form.destinationUrl} onChange={(e) => setForm((p) => ({ ...p, destinationUrl: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <input required placeholder="Alt Text" value={form.altText} onChange={(e) => setForm((p) => ({ ...p, altText: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <select required value={form.placementId} onChange={(e) => setForm((p) => ({ ...p, placementId: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm bg-white">
            <option value="">Select Placement</option>
            {placements.map((pl) => <option key={pl.id} value={pl.id}>{pl.name} ({pl.placementKey})</option>)}
          </select>
          <input required type="datetime-local" value={form.startDate} onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
          <input required type="datetime-local" value={form.endDate} onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
        </div>
        <ImageUploader
          folder="ads"
          label="Or Upload Banner Image (Cloudinary)"
          value={form.bannerImageUrl}
          onChange={(url) => setForm((p) => ({ ...p, bannerImageUrl: url }))}
          allowExternalUrl={false}
        />
        <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl">Create Campaign</button>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl divide-y">
        {campaigns.map((c) => (
          <div key={c.id} className="p-4 flex items-center justify-between gap-4 text-sm">
            <div>
              <div className="font-semibold">{c.title} — {c.advertiserName}</div>
              <div className="text-xs text-slate-500">
                {c.placement?.placementKey} • {c.status} • {new Date(c.startDate).toLocaleDateString()} to {new Date(c.endDate).toLocaleDateString()}
              </div>
            </div>
            <button onClick={() => void handleDelete(c.id)} className="text-xs text-red-600 hover:underline">Delete</button>
          </div>
        ))}
      </div>
    </div>
  );
}
