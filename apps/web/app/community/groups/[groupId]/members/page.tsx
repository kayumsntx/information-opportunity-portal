'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

interface MemberRow {
  id: string;
  userId: string;
  role: 'OWNER' | 'MODERATOR' | 'MEMBER';
  status: string;
  user: { id: string; email: string; profile?: { displayName: string | null } | null };
}

interface JoinRequestRow {
  id: string;
  userId: string;
  message: string | null;
  user: { id: string; email: string };
}

function GroupMembersContent() {
  const params = useParams();
  const groupId = params.groupId as string;

  const [members, setMembers] = useState<MemberRow[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequestRow[]>([]);
  const [inviteeId, setInviteeId] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      const m = await fetchApi<MemberRow[]>(`/api/v1/groups/${groupId}/members`);
      setMembers(m ?? []);
      try {
        const jr = await fetchApi<JoinRequestRow[]>(`/api/v1/groups/${groupId}/join-requests`);
        setJoinRequests(jr ?? []);
      } catch {
        // Non-owner/mod cannot view join requests
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load members');
    }
  }, [groupId]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadData();
    };
    void run();
    return () => { active = false; };
  }, [loadData]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteeId.trim()) return;
    try {
      await fetchApi(`/api/v1/groups/${groupId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ inviteeId: inviteeId.trim() }),
      });
      setInviteeId('');
      alert('Invitation sent!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invite failed');
    }
  };

  const handleReviewRequest = async (requestId: string, status: 'APPROVED' | 'REJECTED') => {
    await fetchApi(`/api/v1/groups/${groupId}/join-requests/${requestId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const handleAssignMod = async (userId: string) => {
    await fetchApi(`/api/v1/groups/${groupId}/moderators`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    await loadData();
  };

  const handleRemoveMod = async (userId: string) => {
    await fetchApi(`/api/v1/groups/${groupId}/moderators/${userId}`, { method: 'DELETE' });
    await loadData();
  };

  const handleMute = async (userId: string) => {
    await fetchApi(`/api/v1/groups/${groupId}/mute`, {
      method: 'POST',
      body: JSON.stringify({ userId, durationMinutes: 60 }),
    });
    await loadData();
  };

  const handleBan = async (userId: string) => {
    await fetchApi(`/api/v1/groups/${groupId}/ban`, {
      method: 'POST',
      body: JSON.stringify({ userId, reason: 'Rule violation' }),
    });
    await loadData();
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Group Members &amp; Moderation</h1>
          <Link href={`/community/groups/${groupId}`} className="text-sm text-indigo-600 hover:underline">
            Back to Group
          </Link>
        </div>

        {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}

        <form onSubmit={handleInvite} className="bg-white border border-slate-200 rounded-2xl p-4 flex gap-3">
          <input
            value={inviteeId}
            onChange={(e) => setInviteeId(e.target.value)}
            placeholder="Invite User ID (UUID)..."
            className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
          />
          <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl hover:bg-indigo-700">
            Invite
          </button>
        </form>

        {joinRequests.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h2 className="font-semibold text-sm">Pending Join Requests</h2>
            {joinRequests.map((jr) => (
              <div key={jr.id} className="flex items-center justify-between border-t pt-3 text-sm">
                <div>
                  <span className="font-medium">{jr.user.email}</span>
                  {jr.message && <p className="text-xs text-slate-500">{jr.message}</p>}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReviewRequest(jr.id, 'APPROVED')}
                    className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewRequest(jr.id, 'REJECTED')}
                    className="px-3 py-1 bg-red-600 text-white rounded-lg text-xs"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {members.map((m) => (
            <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-medium text-sm">
                  {m.user.profile?.displayName || m.user.email}
                </div>
                <div className="text-xs text-slate-500">
                  {m.role} • {m.status}
                </div>
              </div>
              {m.role !== 'OWNER' && (
                <div className="flex flex-wrap gap-2 text-xs">
                  {m.role === 'MEMBER' ? (
                    <button onClick={() => void handleAssignMod(m.userId)} className="px-2.5 py-1 border rounded-lg hover:bg-slate-50">
                      Make Moderator
                    </button>
                  ) : (
                    <button onClick={() => void handleRemoveMod(m.userId)} className="px-2.5 py-1 border rounded-lg hover:bg-slate-50">
                      Remove Mod
                    </button>
                  )}
                  <button onClick={() => void handleMute(m.userId)} className="px-2.5 py-1 border rounded-lg text-amber-700 hover:bg-amber-50">
                    Mute 1h
                  </button>
                  <button onClick={() => void handleBan(m.userId)} className="px-2.5 py-1 border border-red-200 rounded-lg text-red-600 hover:bg-red-50">
                    Ban
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function GroupMembersPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400 text-sm">Loading...</div>}>
      <GroupMembersContent />
    </Suspense>
  );
}
