'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Bell, Check, CheckCheck, Trash2, Settings, Loader2 } from 'lucide-react';
import { fetchApi } from '@/lib/api';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

const NOTIFICATION_TYPES = [
  'POST_SUBMITTED',
  'POST_APPROVED',
  'POST_REJECTED',
  'POST_PUBLISHED',
  'POST_REVISION_SUBMITTED',
  'POST_REVISION_APPROVED',
  'POST_REVISION_REJECTED',
  'AUTHOR_APPLICATION_SUBMITTED',
  'AUTHOR_APPLICATION_APPROVED',
  'AUTHOR_APPLICATION_REJECTED',
  'AUTHOR_SUSPENDED',
  'AUTHOR_REACTIVATED',
  'PRIVATE_MESSAGE',
  'UNREAD_MESSAGE',
  'GROUP_MESSAGE',
  'GROUP_INVITATION',
  'JOIN_REQUEST',
  'JOIN_REQUEST_APPROVED',
  'JOIN_REQUEST_REJECTED',
  'MEMBER_ADDED',
  'MEMBER_REMOVED',
  'MEMBER_BANNED',
  'MODERATOR_ASSIGNED',
  'MODERATOR_REMOVED',
  'GROUP_OWNERSHIP_TRANSFERRED',
  'MODERATION_ACTION',
  'WARNING_RECEIVED',
  'CONTENT_REMOVED',
];

export default function NotificationsCenterPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [tab, setTab] = useState<'all' | 'unread' | 'read'>('all');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (tab === 'unread') params.set('isRead', 'false');
      if (tab === 'read') params.set('isRead', 'true');
      if (typeFilter) params.set('type', typeFilter);

      const res = await fetchApi<{
        items: NotificationItem[];
        totalPages: number;
        unreadCount: number;
      }>(`/api/v1/notifications?${params.toString()}`);

      setItems(res.items ?? []);
      setTotalPages(Math.max(1, res.totalPages ?? 1));
      setUnreadCount(res.unreadCount ?? 0);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please sign in to view notifications');
    } finally {
      setLoading(false);
    }
  }, [page, tab, typeFilter]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadNotifications();
    };
    void run();
    return () => { active = false; };
  }, [loadNotifications]);

  const markAsRead = async (id: string) => {
    await fetchApi(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
    await loadNotifications();
  };

  const markAllAsRead = async () => {
    await fetchApi('/api/v1/notifications/read-all', { method: 'PATCH' });
    await loadNotifications();
  };

  const deleteOne = async (id: string) => {
    await fetchApi(`/api/v1/notifications/${id}`, { method: 'DELETE' });
    await loadNotifications();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Bell className="w-6 h-6 text-indigo-600" />
            <h1 className="text-xl font-bold">Notification Center</h1>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-semibold">
                {unreadCount} unread
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link
              href="/settings/notifications"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-xl hover:bg-slate-50"
            >
              <Settings className="w-4 h-4" />
              Preferences
            </Link>
            <Link href="/" className="text-slate-500 hover:text-slate-800">Home</Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 space-y-5">
        {/* Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex gap-2">
            {(['all', 'unread', 'read'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => { setTab(t); setPage(1); }}
                className={`px-3.5 py-1.5 rounded-xl text-sm font-medium capitalize ${
                  tab === t
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by notification type"
              value={typeFilter}
              onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
              className="border border-slate-300 rounded-xl px-3 py-1.5 text-sm bg-white"
            >
              <option value="">All Types</option>
              {NOTIFICATION_TYPES.map((t) => (
                <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
              ))}
            </select>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-sm text-indigo-600 hover:bg-indigo-50"
              >
                <CheckCheck className="w-4 h-4" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">{error}</div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading notifications...
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
            No notifications match your filter.
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {items.map((item) => (
              <div
                key={item.id}
                className={`p-4 flex items-start justify-between gap-4 ${
                  item.isRead ? '' : 'bg-indigo-50/30'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                      {item.type}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="font-semibold text-sm text-slate-900">{item.title}</h2>
                  <p className="text-sm text-slate-600 mt-0.5">{item.body}</p>
                  {item.actionUrl && (
                    <Link
                      href={item.actionUrl}
                      className="inline-block mt-1.5 text-xs text-indigo-600 hover:underline font-medium"
                    >
                      Open →
                    </Link>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => void markAsRead(item.id)}
                      className="p-2 rounded-lg text-indigo-600 hover:bg-indigo-50"
                      aria-label="Mark as read"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void deleteOne(item.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                    aria-label="Delete notification"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 text-sm">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 border rounded-xl bg-white disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs text-slate-500">Page {page} of {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 border rounded-xl bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
