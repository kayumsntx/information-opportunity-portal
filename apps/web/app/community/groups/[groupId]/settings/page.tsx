'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

function GroupSettingsContent() {
  const params = useParams();
  const router = useRouter();
  const groupId = params.groupId as string;

  const [form, setForm] = useState({
    name: '',
    description: '',
    visibility: 'PUBLIC',
    rules: '',
    allowModRemoveMember: true,
  });
  const [newOwnerId, setNewOwnerId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const g = await fetchApi<{
          name: string;
          description: string | null;
          visibility: string;
          rules: string | null;
          allowModRemoveMember: boolean;
        }>(`/api/v1/groups/${groupId}`);
        if (!active) return;
        setForm({
          name: g.name ?? '',
          description: g.description ?? '',
          visibility: g.visibility ?? 'PUBLIC',
          rules: g.rules ?? '',
          allowModRemoveMember: g.allowModRemoveMember ?? true,
        });
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load settings');
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => { active = false; };
  }, [groupId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await fetchApi(`/api/v1/groups/${groupId}`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      setMessage('Group settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update');
    }
  };

  const handleTransferOwnership = async () => {
    if (!newOwnerId.trim() || !confirm('Transfer ownership to this member? You will become a regular member.')) return;
    try {
      await fetchApi(`/api/v1/groups/${groupId}/transfer-ownership`, {
        method: 'POST',
        body: JSON.stringify({ newOwnerId: newOwnerId.trim() }),
      });
      router.push(`/community/groups/${groupId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed');
    }
  };

  const handleArchive = async () => {
    if (!confirm('Archive this group?')) return;
    await fetchApi(`/api/v1/groups/${groupId}`, { method: 'DELETE' });
    router.push('/community/groups');
  };

  if (loading) return <div className="p-6 text-slate-400 text-sm">Loading settings...</div>;

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Group Settings</h1>
          <Link href={`/community/groups/${groupId}`} className="text-sm text-indigo-600 hover:underline">
            Back to Group
          </Link>
        </div>

        {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}
        {message && <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm">{message}</div>}

        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Group Name</label>
            <input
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
              <option value="PUBLIC">PUBLIC</option>
              <option value="PRIVATE">PRIVATE</option>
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
            <label className="block text-sm font-medium mb-1">Rules</label>
            <textarea
              rows={3}
              value={form.rules}
              onChange={(e) => setForm((p) => ({ ...p, rules: e.target.value }))}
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
          <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl hover:bg-indigo-700">
            Save Settings
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h2 className="font-semibold text-sm">Transfer Ownership</h2>
          <p className="text-xs text-slate-500">
            Safely transfer ownership to another active member before leaving the group.
          </p>
          <div className="flex gap-2">
            <input
              value={newOwnerId}
              onChange={(e) => setNewOwnerId(e.target.value)}
              placeholder="New Owner User ID (UUID)"
              className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={handleTransferOwnership}
              className="px-4 py-2 bg-amber-600 text-white text-sm rounded-xl hover:bg-amber-700"
            >
              Transfer
            </button>
          </div>
        </div>

        <div className="bg-white border border-red-200 rounded-2xl p-6">
          <h2 className="font-semibold text-sm text-red-700 mb-2">Danger Zone</h2>
          <button
            type="button"
            onClick={handleArchive}
            className="px-4 py-2 bg-red-600 text-white text-sm rounded-xl hover:bg-red-700"
          >
            Archive Group
          </button>
        </div>
      </div>
    </div>
  );
}

export default function GroupSettingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400 text-sm">Loading...</div>}>
      <GroupSettingsContent />
    </Suspense>
  );
}
