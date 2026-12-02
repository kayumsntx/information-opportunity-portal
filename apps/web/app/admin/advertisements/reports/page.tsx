'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

interface AdReports {
  providersCount: number;
  enabledProvidersCount: number;
  placementsCount: number;
  enabledPlacementsCount: number;
  campaignsByStatus: Record<string, number>;
}

export default function AdminAdReportsPage() {
  const [report, setReport] = useState<AdReports | null>(null);

  const loadReport = useCallback(async () => {
    try {
      const data = await fetchApi<AdReports>('/api/v1/admin/advertisements/reports');
      setReport(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadReport();
    };
    void run();
    return () => { active = false; };
  }, [loadReport]);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Advertisement Configuration Report</h1>
        <Link href="/admin/advertisements" className="text-sm text-indigo-600 hover:underline">Back</Link>
      </div>

      {report ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border rounded-2xl p-5">
            <p className="text-xs text-slate-500">Providers (Enabled / Total)</p>
            <p className="text-2xl font-bold">{report.enabledProvidersCount} / {report.providersCount}</p>
          </div>
          <div className="bg-white border rounded-2xl p-5">
            <p className="text-xs text-slate-500">Placements (Enabled / Total)</p>
            <p className="text-2xl font-bold">{report.enabledPlacementsCount} / {report.placementsCount}</p>
          </div>
          <div className="bg-white border rounded-2xl p-5">
            <p className="text-xs text-slate-500">Campaigns by Status</p>
            <div className="text-xs mt-1 space-y-1">
              {Object.entries(report.campaignsByStatus).map(([status, count]) => (
                <div key={status} className="flex justify-between">
                  <span>{status}</span>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-400">Loading report...</p>
      )}
    </div>
  );
}
