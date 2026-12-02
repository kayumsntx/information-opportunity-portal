'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, Settings } from 'lucide-react';
import { fetchApi } from '@/lib/api';
import { createRealtimeSocket } from '@/lib/socket';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recent, setRecent] = useState<NotificationItem[]>([]);
  const [authenticated, setAuthenticated] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadUnreadAndRecent = useCallback(async () => {
    try {
      const data = await fetchApi<{ items: NotificationItem[]; unreadCount: number }>(
        '/api/v1/notifications?page=1&limit=6',
      );
      setRecent(data.items ?? []);
      setUnreadCount(data.unreadCount ?? 0);
      setAuthenticated(true);
    } catch {
      setAuthenticated(false);
    }
  }, []);

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
    if (!token) return;

    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadUnreadAndRecent();
    };
    void init();

    const socket = createRealtimeSocket();
    if (socket) {
      socket.on('notification:new', (notif: NotificationItem) => {
        setRecent((prev) => [notif, ...prev].slice(0, 6));
      });
      socket.on('notification:unread-count', (payload: { unreadCount: number }) => {
        setUnreadCount(payload.unreadCount ?? 0);
      });
      socket.on('notification:read', (payload: { id?: string; all?: boolean }) => {
        if (payload.all) {
          setRecent((prev) => prev.map((n) => ({ ...n, isRead: true })));
        } else if (payload.id) {
          setRecent((prev) => prev.map((n) => (n.id === payload.id ? { ...n, isRead: true } : n)));
        }
      });
    }

    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [loadUnreadAndRecent]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMarkAllRead = async () => {
    await fetchApi('/api/v1/notifications/read-all', { method: 'PATCH' });
    setRecent((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  const handleMarkOneRead = async (id: string) => {
    await fetchApi(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
    setRecent((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  if (!authenticated) {
    return (
      <Link
        href="/notifications"
        aria-label="Notifications"
        className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
      >
        <Bell className="w-5 h-5" />
      </Link>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-indigo-600 transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <span className="font-semibold text-sm text-slate-900">Notifications</span>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
              <Link
                href="/settings/notifications"
                onClick={() => setOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Notification preferences"
              >
                <Settings className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {recent.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No notifications yet.</div>
            ) : (
              recent.map((item) => (
                <div
                  key={item.id}
                  className={`p-3.5 text-left transition-colors ${
                    item.isRead ? 'bg-white' : 'bg-indigo-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={item.actionUrl || '/notifications'}
                      onClick={() => {
                        if (!item.isRead) void handleMarkOneRead(item.id);
                        setOpen(false);
                      }}
                      className="flex-1 min-w-0"
                    >
                      <p className="text-xs font-semibold text-slate-900 truncate">{item.title}</p>
                      <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{item.body}</p>
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </Link>
                    {!item.isRead && (
                      <span className="w-2 h-2 rounded-full bg-indigo-600 mt-1 shrink-0" />
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 text-center">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
