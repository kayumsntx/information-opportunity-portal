'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Send,
  Paperclip,
  ArrowLeft,
  Users,
  Settings,
  Trash2,
  ShieldAlert,
  WifiOff,
  Loader2,
} from 'lucide-react';
import { fetchApi } from '@/lib/api';
import { createRealtimeSocket } from '@/lib/socket';
import type { Socket } from 'socket.io-client';

interface GroupDetail {
  id: string;
  name: string;
  description: string | null;
  visibility: 'PUBLIC' | 'PRIVATE';
  rules: string | null;
  memberCount: number;
  members: { role: string; status: string }[];
}

interface GroupMsg {
  id: string;
  groupId: string;
  senderId: string;
  content: string;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  sender?: { id: string; email: string; profile?: { displayName: string | null } | null };
  attachments?: { id: string; fileName: string }[];
}

function GroupRoomContent() {
  const params = useParams();
  const groupId = params.groupId as string;

  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [messages, setMessages] = useState<GroupMsg[]>([]);
  const [text, setText] = useState('');
  const [connected, setConnected] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadGroupAndMessages = useCallback(async () => {
    try {
      const g = await fetchApi<GroupDetail>(`/api/v1/groups/${groupId}`);
      setGroup(g);
      const isMember = g.members?.[0] && g.members[0].status !== 'LEFT' && g.members[0].status !== 'BANNED';
      if (isMember) {
        const res = await fetchApi<{ items: GroupMsg[] }>(`/api/v1/groups/${groupId}/messages`);
        setMessages(res.items ?? []);
      }
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load group');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadGroupAndMessages();
    };
    void init();

    const socket = createRealtimeSocket();
    socketRef.current = socket;

    if (socket) {
      socket.on('connect', () => {
        setConnected(true);
        socket.emit('group:join', { groupId });
      });
      socket.on('disconnect', () => setConnected(false));
      socket.emit('group:join', { groupId });

      socket.on('group:message:new', (msg: GroupMsg) => {
        if (msg.groupId === groupId) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        }
      });

      socket.on('group:message:edit', (updated: GroupMsg) => {
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      });

      socket.on('group:message:delete', (payload: { id: string }) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === payload.id ? { ...m, isDeleted: true, content: '[Message removed]' } : m)),
        );
      });
    }

    return () => {
      active = false;
      socket?.emit('group:leave', { groupId });
      socket?.disconnect();
    };
  }, [groupId, loadGroupAndMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleJoin = async () => {
    try {
      await fetchApi(`/api/v1/groups/${groupId}/join`, { method: 'POST' });
      await loadGroupAndMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join group');
    }
  };

  const handleRequestJoin = async () => {
    try {
      await fetchApi(`/api/v1/groups/${groupId}/join-requests`, {
        method: 'POST',
        body: JSON.stringify({ message: 'Please approve my join request.' }),
      });
      alert('Join request submitted!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit join request');
    }
  };

  const handleLeave = async () => {
    try {
      await fetchApi(`/api/v1/groups/${groupId}/leave`, { method: 'POST' });
      await loadGroupAndMessages();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to leave group');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      const sent = await fetchApi<GroupMsg>(`/api/v1/groups/${groupId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: text.trim() }),
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    }
  };

  const handleDelete = async (messageId: string) => {
    await fetchApi(`/api/v1/groups/messages/${messageId}`, { method: 'DELETE' });
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, isDeleted: true, content: '[Message removed]' } : m)),
    );
  };

  const handleReport = async (msg: GroupMsg) => {
    const reason = prompt('Reason for reporting this message:');
    if (!reason) return;
    await fetchApi('/api/v1/chat/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'GROUP_MESSAGE',
        groupMessageId: msg.id,
        groupId,
        reportedUserId: msg.senderId,
        reason,
      }),
    });
    alert('Report submitted.');
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
      const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${base}/api/v1/chat/attachments`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      if (!res.ok) throw new Error('Upload failed');
      const att = await res.json();
      const sent = await fetchApi<GroupMsg>(`/api/v1/groups/${groupId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: `Attachment: ${att.fileName}`, attachmentIds: [att.id] }),
      });
      setMessages((prev) => [...prev, sent]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attachment failed');
    } finally {
      setUploading(false);
    }
  };

  const membership = group?.members?.[0];
  const isMember = Boolean(membership && membership.status !== 'LEFT' && membership.status !== 'BANNED');

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/community/groups" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-bold text-sm text-slate-900 truncate">{group?.name ?? 'Group'}</h1>
            <p className="text-xs text-slate-500">
              {group?.visibility} • {group?.memberCount ?? 0} members
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!connected && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 text-amber-700 text-xs">
              <WifiOff className="w-3.5 h-3.5" /> Reconnecting
            </span>
          )}
          <Link
            href={`/community/groups/${groupId}/members`}
            className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium hover:bg-slate-50"
          >
            <Users className="w-3.5 h-3.5" /> Members
          </Link>
          {membership?.role === 'OWNER' && (
            <Link
              href={`/community/groups/${groupId}/settings`}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium hover:bg-slate-50"
            >
              <Settings className="w-3.5 h-3.5" /> Settings
            </Link>
          )}
          {isMember ? (
            membership?.role !== 'OWNER' && (
              <button
                type="button"
                onClick={handleLeave}
                className="px-3 py-1.5 text-xs font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
              >
                Leave
              </button>
            )
          ) : group?.visibility === 'PUBLIC' ? (
            <button
              type="button"
              onClick={handleJoin}
              className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
            >
              Join Group
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRequestJoin}
              className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
            >
              Request to Join
            </button>
          )}
        </div>
      </header>

      {group?.rules && (
        <div className="bg-indigo-50 border-b border-indigo-100 px-4 py-2 text-xs text-indigo-800">
          <strong>Group Rules:</strong> {group.rules}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-700">{error}</div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading...
          </div>
        ) : !isMember ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto mt-10">
            <p className="text-sm text-slate-600 mb-4">
              Join this group to read and participate in real-time discussions.
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center py-12 text-slate-400 text-sm">
            No messages yet in this group.
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="bg-white border border-slate-200 rounded-2xl p-3.5 max-w-2xl">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-800">
                  {msg.sender?.profile?.displayName || msg.sender?.email || 'Member'}
                </span>
                <span className="text-[11px] text-slate-400">
                  {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className={`text-sm whitespace-pre-wrap ${msg.isDeleted ? 'italic text-slate-400' : 'text-slate-800'}`}>
                {msg.content}
              </p>
              {msg.attachments && msg.attachments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {msg.attachments.map((att) => (
                    <span key={att.id} className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 rounded text-xs">
                      <Paperclip className="w-3 h-3" /> {att.fileName}
                    </span>
                  ))}
                </div>
              )}
              {!msg.isDeleted && (
                <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-400">
                  <button type="button" onClick={() => void handleDelete(msg.id)} className="inline-flex items-center gap-1 hover:text-red-600">
                    <Trash2 className="w-3 h-3" /> Remove
                  </button>
                  <button type="button" onClick={() => void handleReport(msg)} className="inline-flex items-center gap-1 hover:text-amber-600">
                    <ShieldAlert className="w-3 h-3" /> Report
                  </button>
                </div>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {isMember && (
        <form onSubmit={handleSend} className="bg-white border-t border-slate-200 p-3 sm:p-4 flex items-center gap-2">
          <label className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
            <input type="file" className="hidden" onChange={handleUpload} disabled={uploading} />
          </label>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message the group..."
            className="flex-1 border border-slate-300 rounded-xl px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="p-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50"
            aria-label="Send group message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
}

export default function GroupRoomPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400 text-sm">Loading group...</div>}>
      <GroupRoomContent />
    </Suspense>
  );
}
