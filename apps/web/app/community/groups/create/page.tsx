'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

export default function CreateGroupPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: '',
    description: '',
    visibility: 'PUBLIC',
    rules: '',
    allowModRemoveMember: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const group = await fetchApi<{ id: string }>('/api/v1/groups', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      router.push(`/community/groups/${group.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-xl font-bold">Create Community Group</h1>
          <Link href="/community/groups" className="text-sm text-slate-500 hover:text-slate-800">
            Cancel
          </Link>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Group Name *</label>
            <input
              required
              minLength={3}
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Visibility</label>
            <select
              value={form.visibility}
              onChange={(e) => setForm((p) => ({ ...p, visibility: e.target.value }))}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm bg-white"
            >
              <option value="PUBLIC">PUBLIC (Anyone registered can discover and join)</option>
              <option value="PRIVATE">PRIVATE (Requires invitation or join approval)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Group Rules</label>
            <textarea
              rows={3}
              value={form.rules}
              onChange={(e) => setForm((p) => ({ ...p, rules: e.target.value }))}
              placeholder="e.g. Be respectful, no spam, verify job sources..."
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.allowModRemoveMember}
              onChange={(e) => setForm((p) => ({ ...p, allowModRemoveMember: e.target.checked }))}
            />
            <span>Allow Moderators to remove members</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 bg-indigo-600 text-white font-medium rounded-xl hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? 'Creating...' : 'Create Group'}
          </button>
        </form>
      </div>
    </div>
  );
}
