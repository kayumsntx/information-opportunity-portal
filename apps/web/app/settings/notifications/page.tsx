'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Settings, Save, Loader2 } from 'lucide-react';
import { fetchApi } from '@/lib/api';

interface PreferenceItem {
  notificationType: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
}

export default function NotificationPreferencesPage() {
  const [prefs, setPrefs] = useState<PreferenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadPrefs = useCallback(async () => {
    try {
      const data = await fetchApi<PreferenceItem[]>('/api/v1/notifications/preferences');
      setPrefs(data ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please sign in to manage preferences');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadPrefs();
    };
    void run();
    return () => { active = false; };
  }, [loadPrefs]);

  const togglePref = (type: string, field: 'inAppEnabled' | 'emailEnabled') => {
    setPrefs((prev) =>
      prev.map((p) => (p.notificationType === type ? { ...p, [field]: !p[field] } : p)),
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const updated = await fetchApi<PreferenceItem[]>('/api/v1/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ preferences: prefs }),
      });
      setPrefs(updated);
      setMessage('Notification preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-indigo-600" />
            <h1 className="text-xl font-bold">Notification Preferences</h1>
          </div>
          <Link href="/notifications" className="text-sm text-indigo-600 hover:underline">
            Back to Notifications
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 space-y-5">
        {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}
        {message && <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm">{message}</div>}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading preferences...
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Notification Type</th>
                  <th className="px-4 py-3 text-center">In-App</th>
                  <th className="px-4 py-3 text-center">Email</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prefs.map((p) => (
                  <tr key={p.notificationType}>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {p.notificationType.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={p.inAppEnabled}
                        onChange={() => togglePref(p.notificationType, 'inAppEnabled')}
                        aria-label={`${p.notificationType} in-app`}
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={p.emailEnabled}
                        onChange={() => togglePref(p.notificationType, 'emailEnabled')}
                        aria-label={`${p.notificationType} email`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white text-sm font-medium rounded-xl hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </main>
    </div>
  );
}
