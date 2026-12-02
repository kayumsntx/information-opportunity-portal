'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Send,
  Paperclip,
  ArrowLeft,
  CheckCheck,
  Edit2,
  Trash2,
  ShieldAlert,
  WifiOff,
  Loader2,
} from 'lucide-react';
import { fetchApi } from '@/lib/api';
import { createRealtimeSocket } from '@/lib/socket';
import type { Socket } from 'socket.io-client';

interface PrivateMessage {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  deliveryStatus: string;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  sender?: {
    id: string;
    email: string;
    profile?: { displayName: string | null } | null;
  };
  replyTo?: { id: string; content: string; isDeleted: boolean } | null;
  attachments?: { id: string; fileName: string; mimeType: string }[];
}

function ChatRoomContent() {
  const params = useParams();
  const conversationId = params.conversationId as string;

  const [messages, setMessages] = useState<PrivateMessage[]>([]);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<PrivateMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [connected, setConnected] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async () => {
    try {
      const res = await fetchApi<{ items: PrivateMessage[] }>(
        `/api/v1/chat/conversations/${conversationId}/messages`,
      );
      setMessages(res.items ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load messages');
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (active) await loadMessages();
    };
    void init();

    const socket = createRealtimeSocket();
    socketRef.current = socket;

    if (socket) {
      socket.on('connect', () => {
        setConnected(true);
        socket.emit('conversation:join', { conversationId });
      });
      socket.on('disconnect', () => setConnected(false));
      socket.emit('conversation:join', { conversationId });

      socket.on('message:new', (msg: PrivateMessage) => {
        if (msg.conversationId === conversationId) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          socket.emit('message:read', { messageId: msg.id, conversationId });
        }
      });

      socket.on('message:edit', (updated: PrivateMessage) => {
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      });

      socket.on('message:delete', (payload: { id: string }) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === payload.id ? { ...m, isDeleted: true, content: '[Message deleted]' } : m)),
        );
      });

      socket.on('typing:start', (data: { conversationId: string; userId: string }) => {
        if (data.conversationId === conversationId) {
          setTypingUsers((prev) => Array.from(new Set([...prev, data.userId])));
        }
      });

      socket.on('typing:stop', (data: { conversationId: string; userId: string }) => {
        if (data.conversationId === conversationId) {
          setTypingUsers((prev) => prev.filter((id) => id !== data.userId));
        }
      });
    }

    return () => {
      active = false;
      socket?.emit('conversation:leave', { conversationId });
      socket?.disconnect();
    };
  }, [conversationId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;

    try {
      if (editingId) {
        const updated = await fetchApi<PrivateMessage>(`/api/v1/chat/messages/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({ content: text.trim() }),
        });
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingId(null);
      } else {
        const sent = await fetchApi<PrivateMessage>(`/api/v1/chat/conversations/${conversationId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            content: text.trim(),
            replyToId: replyTo?.id,
          }),
        });
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
        socketRef.current?.emit('typing:stop', { conversationId });
      }
      setText('');
      setReplyTo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    }
  };

  const handleDelete = async (id: string) => {
    await fetchApi(`/api/v1/chat/messages/${id}`, { method: 'DELETE' });
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, isDeleted: true, content: '[Message deleted]' } : m)),
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      if (!res.ok) throw new Error('Attachment upload failed');
      const att = await res.json();
      const sent = await fetchApi<PrivateMessage>(`/api/v1/chat/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: `Sent attachment: ${att.fileName}`,
          attachmentIds: [att.id],
        }),
      });
      setMessages((prev) => [...prev, sent]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleReportMessage = async (msg: PrivateMessage) => {
    const reason = prompt('Reason for reporting this message:');
    if (!reason) return;
    await fetchApi('/api/v1/chat/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'PRIVATE_MESSAGE',
        messageId: msg.id,
        reportedUserId: msg.senderId,
        reason,
      }),
    });
    alert('Report submitted for moderation review.');
  };

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/chat" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="font-semibold text-sm text-slate-900">Conversation</h1>
            {typingUsers.length > 0 && (
              <p className="text-xs text-indigo-600">Typing...</p>
            )}
          </div>
        </div>
        {!connected && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-medium">
            <WifiOff className="w-3.5 h-3.5" />
            Reconnecting...
          </span>
        )}
      </header>

      {error && (
        <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading messages...
          </div>
        ) : messages.length === 0 ? (
          <div className="text-center py-12 text-slate-400 text-sm">
            No messages yet. Start the conversation below!
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="bg-white border border-slate-200 rounded-2xl p-3.5 max-w-2xl">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-800">
                  {msg.sender?.profile?.displayName || msg.sender?.email || 'User'}
                </span>
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  {msg.isEdited && <span>(edited)</span>}
                  <CheckCheck className="w-3.5 h-3.5 text-indigo-500" />
                </div>
              </div>

              {msg.replyTo && (
                <div className="mb-1.5 pl-2.5 border-l-2 border-indigo-300 text-xs text-slate-500 truncate">
                  Replying to: {msg.replyTo.isDeleted ? '[Message deleted]' : msg.replyTo.content}
                </div>
              )}

              <p className={`text-sm whitespace-pre-wrap ${msg.isDeleted ? 'italic text-slate-400' : 'text-slate-800'}`}>
                {msg.content}
              </p>

              {msg.attachments && msg.attachments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {msg.attachments.map((att) => (
                    <span
                      key={att.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-700"
                    >
                      <Paperclip className="w-3 h-3" />
                      {att.fileName}
                    </span>
                  ))}
                </div>
              )}

              {!msg.isDeleted && (
                <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-400">
                  <button type="button" onClick={() => setReplyTo(msg)} className="hover:text-indigo-600">
                    Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(msg.id);
                      setText(msg.content);
                    }}
                    className="inline-flex items-center gap-1 hover:text-indigo-600"
                  >
                    <Edit2 className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(msg.id)}
                    className="inline-flex items-center gap-1 hover:text-red-600"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReportMessage(msg)}
                    className="inline-flex items-center gap-1 hover:text-amber-600"
                  >
                    <ShieldAlert className="w-3 h-3" /> Report
                  </button>
                </div>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSend} className="bg-white border-t border-slate-200 p-3 sm:p-4">
        {replyTo && (
          <div className="mb-2 px-3 py-1.5 bg-indigo-50 rounded-lg text-xs text-indigo-700 flex items-center justify-between">
            <span className="truncate">Replying to: {replyTo.content}</span>
            <button type="button" onClick={() => setReplyTo(null)} className="font-semibold ml-2">
              Cancel
            </button>
          </div>
        )}
        <div className="flex items-center gap-2">
          <label className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
            <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
          </label>
          <input
            type="text"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              socketRef.current?.emit('typing:start', { conversationId });
            }}
            placeholder={editingId ? 'Edit your message...' : 'Type a message...'}
            className="flex-1 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="p-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ChatRoomPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate-400 text-sm">Loading chat...</div>}>
      <ChatRoomContent />
    </Suspense>
  );
}
