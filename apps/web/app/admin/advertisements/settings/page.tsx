'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

export default function AdminAdSettingsPage() {
  const [adsEnabled, setAdsEnabled] = useState(false);
  const [consentRequired, setConsentRequired] = useState(true);
  const [adsTxtContent, setAdsTxtContent] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadSettings = useCallback(async () => {
    try {
      const s = await fetchApi<{
        adsEnabled: boolean;
        consentRequired: boolean;
        adsTxtContent: string | null;
      }>('/api/v1/admin/advertisements/settings');
      setAdsEnabled(s.adsEnabled);
      setConsentRequired(s.consentRequired);
      setAdsTxtContent(s.adsTxtContent ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadSettings();
    };
    void run();
    return () => { active = false; };
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      await fetchApi('/api/v1/admin/advertisements/settings', {
        method: 'PATCH',
        body: JSON.stringify({ adsEnabled, consentRequired, adsTxtContent }),
      });
      setMessage('Advertisement settings and ads.txt updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings');
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Advertisement Settings &amp; ads.txt</h1>
        <Link href="/admin/advertisements" className="text-sm text-indigo-600 hover:underline">Back</Link>
      </div>

      {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}
      {message && <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm">{message}</div>}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={adsEnabled} onChange={(e) => setAdsEnabled(e.target.checked)} />
          <span>Enable Public Advertisements Globally</span>
        </label>

        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={consentRequired} onChange={(e) => setConsentRequired(e.target.checked)} />
          <span>Require Privacy Consent Before Rendering Ads</span>
        </label>

        <div>
          <label className="block text-sm font-medium mb-1">ads.txt Content (served at /ads.txt)</label>
          <textarea
            rows={6}
            value={adsTxtContent}
            onChange={(e) => setAdsTxtContent(e.target.value)}
            placeholder="google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0"
            className="w-full border rounded-xl p-3 font-mono text-xs"
          />
        </div>

        <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl hover:bg-indigo-700">
          Save Settings
        </button>
      </form>
    </div>
  );
}
