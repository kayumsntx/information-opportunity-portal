'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageSquare, Search, Plus, Users, Loader2, AlertCircle } from 'lucide-react';
import { fetchApi } from '@/lib/api';
import { createRealtimeSocket } from '@/lib/socket';

interface ConversationMember {
  userId: string;
  user: {
    id: string;
    email: string;
    profile?: {
      displayName: string | null;
      avatarUrl: string | null;
      lastSeenAt: string | null;
    } | null;
  };
}

interface ConversationItem {
  id: string;
  lastMessageAt: string | null;
  unreadCount: number;
  members: ConversationMember[];
  lastMessage: {
    id: string;
    content: string;
    senderId: string;
    isDeleted: boolean;
    createdAt: string;
  } | null;
}

export default function ChatListPage() {
  const router = useRouter();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  const loadConversations = useCallback(async () => {
    try {
      const data = await fetchApi<ConversationItem[]>('/api/v1/chat/conversations');
      setConversations(data ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please sign in to access private chat');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadConversations();
    };
    void run();

    const socket = createRealtimeSocket();
    if (socket) {
      socket.on('presence:update', (data: { onlineUserIds: string[] }) => {
        setOnlineUserIds(data.onlineUserIds ?? []);
      });
      socket.on('presence:online', (data: { userId: string }) => {
        setOnlineUserIds((prev) => Array.from(new Set([...prev, data.userId])));
      });
      socket.on('presence:offline', (data: { userId: string }) => {
        setOnlineUserIds((prev) => prev.filter((id) => id !== data.userId));
      });
      socket.on('notification:new', () => {
        void loadConversations();
      });
    }

    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [loadConversations]);

  const handleStartChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientId.trim()) return;
    setStarting(true);
    setError('');
    try {
      const conv = await fetchApi<{ id: string }>('/api/v1/chat/conversations', {
        method: 'POST',
        body: JSON.stringify({ recipientId: recipientId.trim() }),
      });
      router.push(`/chat/${conv.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start conversation');
    } finally {
      setStarting(false);
    }
  };

  const filtered = conversations.filter((conv) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return conv.members.some(
      (m) =>
        m.user.email.toLowerCase().includes(q) ||
        (m.user.profile?.displayName ?? '').toLowerCase().includes(q),
    );
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <MessageSquare className="w-6 h-6 text-indigo-600" />
            <h1 className="text-xl font-bold">Private Chat</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/community" className="inline-flex items-center gap-1.5 text-slate-600 hover:text-indigo-600 font-medium">
              <Users className="w-4 h-4" />
              Community Groups
            </Link>
            <Link href="/" className="text-slate-500 hover:text-slate-800">Home</Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Start New Conversation */}
        <form onSubmit={handleStartChat} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={recipientId}
            onChange={(e) => setRecipientId(e.target.value)}
            placeholder="Enter recipient User ID (UUID) to start a 1-on-1 chat..."
            className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={starting || !recipientId.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-xl hover:bg-indigo-700 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Start Chat
          </button>
        </form>

        {/* Search Conversations */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm"
          />
        </div>

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Loading conversations...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
            No conversations found.
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {filtered.map((conv) => {
              const title = conv.members
                .map((m) => m.user.profile?.displayName || m.user.email)
                .join(' & ');
              const isAnyOnline = conv.members.some((m) => onlineUserIds.includes(m.userId));

              return (
                <Link
                  key={conv.id}
                  href={`/chat/${conv.id}`}
                  className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          isAnyOnline ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      <h2 className="font-semibold text-sm text-slate-900 truncate">{title}</h2>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-1">
                      {conv.lastMessage ? conv.lastMessage.content : 'No messages yet'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {conv.unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-xs font-semibold">
                        {conv.unreadCount}
                      </span>
                    )}
                    {conv.lastMessageAt && (
                      <span className="text-[11px] text-slate-400">
                        {new Date(conv.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
