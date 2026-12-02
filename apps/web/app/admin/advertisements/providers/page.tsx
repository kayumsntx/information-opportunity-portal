'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

interface ProviderRow {
  id: string;
  name: string;
  type: string;
  isEnabled: boolean;
  publisherId: string | null;
  adsenseClientId: string | null;
  autoAdsEnabled: boolean;
}

export default function AdminAdProvidersPage() {
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [form, setForm] = useState({
    name: 'Google AdSense',
    type: 'GOOGLE_ADSENSE',
    isEnabled: false,
    publisherId: '',
    adsenseClientId: '',
    autoAdsEnabled: false,
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadProviders = useCallback(async () => {
    try {
      const data = await fetchApi<ProviderRow[]>('/api/v1/admin/advertisements/providers');
      setProviders(data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load providers');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadProviders();
    };
    void run();
    return () => { active = false; };
  }, [loadProviders]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await fetchApi('/api/v1/admin/advertisements/providers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          publisherId: form.publisherId || undefined,
          adsenseClientId: form.adsenseClientId || undefined,
        }),
      });
      setMessage('Provider configuration saved.');
      await loadProviders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Advertisement Providers</h1>
        <Link href="/admin/advertisements" className="text-sm text-indigo-600 hover:underline">Back</Link>
      </div>

      {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}
      {message && <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm">{message}</div>}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select
            value={form.type}
            onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
            className="border rounded-xl px-3 py-2 text-sm bg-white"
          >
            <option value="GOOGLE_ADSENSE">GOOGLE_ADSENSE</option>
            <option value="DIRECT_ADVERTISEMENT">DIRECT_ADVERTISEMENT</option>
            <option value="CUSTOM_HTML">CUSTOM_HTML</option>
          </select>
          <input
            required
            placeholder="Provider Name"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            className="border rounded-xl px-3 py-2 text-sm"
          />
          <input
            placeholder="Publisher ID (pub-XXXXXXXXXXXXXXXX)"
            value={form.publisherId}
            onChange={(e) => setForm((p) => ({ ...p, publisherId: e.target.value }))}
            className="border rounded-xl px-3 py-2 text-sm"
          />
          <input
            placeholder="AdSense Client ID (ca-pub-XXXXXXXXXXXXXXXX)"
            value={form.adsenseClientId}
            onChange={(e) => setForm((p) => ({ ...p, adsenseClientId: e.target.value }))}
            className="border rounded-xl px-3 py-2 text-sm"
          />
        </div>
        <div className="flex gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.isEnabled} onChange={(e) => setForm((p) => ({ ...p, isEnabled: e.target.checked }))} />
            <span>Provider Enabled</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.autoAdsEnabled} onChange={(e) => setForm((p) => ({ ...p, autoAdsEnabled: e.target.checked }))} />
            <span>Auto Ads Enabled</span>
          </label>
        </div>
        <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl hover:bg-indigo-700">
          Save Provider
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl divide-y">
        {providers.map((p) => (
          <div key={p.id} className="p-4 flex items-center justify-between text-sm">
            <div>
              <span className="font-semibold">{p.name}</span> ({p.type})
              {p.adsenseClientId && <span className="text-xs text-slate-500 ml-2">{p.adsenseClientId}</span>}
            </div>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${p.isEnabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              {p.isEnabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
