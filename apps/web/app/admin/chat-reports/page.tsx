'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { fetchApi } from '@/lib/api';

interface ReportRow {
  id: string;
  targetType: string;
  reason: string;
  details: string | null;
  status: string;
  createdAt: string;
  reporter?: { email: string };
  reportedUser?: { email: string } | null;
  message?: { content: string } | null;
}

export default function AdminChatReportsPage() {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    try {
      const data = await fetchApi<ReportRow[]>('/api/v1/admin/chat-reports');
      setReports(data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadReports();
    };
    void run();
    return () => { active = false; };
  }, [loadReports]);

  const handleReview = async (id: string, status: 'RESOLVED' | 'DISMISSED') => {
    await fetchApi(`/api/v1/admin/chat-reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadReports();
  };

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-6">Private Chat Reports</h1>
      {loading ? (
        <p className="text-sm text-slate-400">Loading reports...</p>
      ) : reports.length === 0 ? (
        <p className="text-sm text-slate-500">No chat reports found.</p>
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-4">
              <div className="space-y-1 text-sm">
                <div className="font-semibold">{r.targetType} — {r.reason}</div>
                {r.message && <p className="text-xs text-slate-600">Message: {r.message.content}</p>}
                <p className="text-xs text-slate-400">
                  Reporter: {r.reporter?.email} • Status: {r.status}
                </p>
              </div>
              {r.status === 'PENDING' && (
                <div className="flex gap-2">
                  <button onClick={() => void handleReview(r.id, 'RESOLVED')} className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs">
                    Resolve
                  </button>
                  <button onClick={() => void handleReview(r.id, 'DISMISSED')} className="px-3 py-1 border rounded-lg text-xs">
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
