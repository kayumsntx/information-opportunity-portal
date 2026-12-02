'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Download } from 'lucide-react';
import { fetchApi } from '@/lib/api';

interface WithdrawalAdminRow {
  id: string;
  amount: string;
  currency: string;
  status: string;
  createdAt: string;
  author: { id: string; email: string };
  paymentMethod: { providerName: string; maskedAccountNumber: string };
}

interface PointRuleRow {
  id: string;
  name: string;
  code: string;
  contentType: string | null;
  points: number;
  isActive: boolean;
}

interface WalletAdminRow {
  id: string;
  totalEarnedPoints: number;
  availablePoints: number;
  totalEarnings: string;
  availableEarnings: string;
  pendingWithdrawal: string;
  currency: string;
  user: { email: string; authorProfile?: { displayName: string } | null };
}

export default function AdminWalletManagementPage() {
  const [tab, setTab] = useState<'withdrawals' | 'rules' | 'wallets' | 'config'>('withdrawals');
  const [withdrawals, setWithdrawals] = useState<WithdrawalAdminRow[]>([]);
  const [rules, setRules] = useState<PointRuleRow[]>([]);
  const [wallets, setWallets] = useState<WalletAdminRow[]>([]);
  const [config, setConfig] = useState({
    pointsPerUnit: 10,
    currencyPerUnit: 50,
    currency: 'BDT',
    minimumWithdrawal: 500,
  });
  const [newRule, setNewRule] = useState({ name: '', code: '', contentType: 'JOB', points: 5 });
  const [message, setMessage] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [w, r, aw, cfg] = await Promise.all([
        fetchApi<WithdrawalAdminRow[]>('/api/v1/admin/withdrawals'),
        fetchApi<PointRuleRow[]>('/api/v1/admin/point-rules'),
        fetchApi<WalletAdminRow[]>('/api/v1/admin/author-wallets'),
        fetchApi<{ pointsPerUnit: number; currencyPerUnit: string; currency: string; minimumWithdrawal: string }>(
          '/api/v1/admin/earnings/config',
        ),
      ]);
      setWithdrawals(w ?? []);
      setRules(r ?? []);
      setWallets(aw ?? []);
      if (cfg) {
        setConfig({
          pointsPerUnit: cfg.pointsPerUnit,
          currencyPerUnit: Number(cfg.currencyPerUnit),
          currency: cfg.currency,
          minimumWithdrawal: Number(cfg.minimumWithdrawal),
        });
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadAll();
    };
    void run();
    return () => { active = false; };
  }, [loadAll]);

  const handleApprove = async (id: string) => {
    if (!confirm('Approve this withdrawal request?')) return;
    await fetchApi(`/api/v1/admin/withdrawals/${id}/approve`, { method: 'PATCH' });
    await loadAll();
  };

  const handleReject = async (id: string) => {
    const reason = prompt('Enter rejection reason:');
    if (!reason) return;
    await fetchApi(`/api/v1/admin/withdrawals/${id}/reject`, {
      method: 'PATCH',
      body: JSON.stringify({ rejectionReason: reason }),
    });
    await loadAll();
  };

  const handleMarkPaid = async (id: string) => {
    const ref = prompt('Enter payment transaction reference:');
    if (!ref) return;
    await fetchApi(`/api/v1/admin/withdrawals/${id}/paid`, {
      method: 'PATCH',
      body: JSON.stringify({ paymentReference: ref }),
    });
    await loadAll();
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchApi('/api/v1/admin/point-rules', {
      method: 'POST',
      body: JSON.stringify(newRule),
    });
    setNewRule({ name: '', code: '', contentType: 'JOB', points: 5 });
    await loadAll();
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchApi('/api/v1/admin/earnings/config', {
      method: 'PATCH',
      body: JSON.stringify(config),
    });
    setMessage('Earnings conversion policy updated.');
    await loadAll();
  };

  const exportCsv = () => {
    const rows = [
      ['Author', 'Email', 'Total Points', 'Available Points', 'Total Earnings', 'Available Earnings', 'Currency'],
      ...wallets.map((w) => [
        w.user?.authorProfile?.displayName || 'Author',
        w.user?.email || '',
        String(w.totalEarnedPoints),
        String(w.availablePoints),
        String(w.totalEarnings),
        String(w.availableEarnings),
        w.currency,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'author-earnings-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Author Points, Earnings &amp; Withdrawals</h1>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white rounded-xl text-sm hover:bg-slate-50"
        >
          <Download className="w-4 h-4" /> Export CSV Report
        </button>
      </div>

      {message && <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm">{message}</div>}

      <div className="flex gap-2">
        {(['withdrawals', 'rules', 'wallets', 'config'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-xl text-sm font-medium capitalize ${
              tab === t ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'withdrawals' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Author</th>
                <th className="px-4 py-3 text-left">Amount</th>
                <th className="px-4 py-3 text-left">Method</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {withdrawals.map((w) => (
                <tr key={w.id}>
                  <td className="px-4 py-3">{w.author?.email}</td>
                  <td className="px-4 py-3 font-semibold">{w.amount} {w.currency}</td>
                  <td className="px-4 py-3 text-xs">{w.paymentMethod?.providerName} ({w.paymentMethod?.maskedAccountNumber})</td>
                  <td className="px-4 py-3 font-medium">{w.status}</td>
                  <td className="px-4 py-3 flex gap-2 text-xs">
                    {w.status === 'PENDING' && (
                      <>
                        <button onClick={() => void handleApprove(w.id)} className="text-indigo-600 hover:underline">Approve</button>
                        <button onClick={() => void handleReject(w.id)} className="text-red-600 hover:underline">Reject</button>
                      </>
                    )}
                    {w.status === 'APPROVED' && (
                      <button onClick={() => void handleMarkPaid(w.id)} className="text-emerald-600 hover:underline">Mark Paid</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'rules' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateRule} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap gap-3">
            <input required placeholder="Rule Name" value={newRule.name} onChange={(e) => setNewRule((p) => ({ ...p, name: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
            <input required placeholder="Code (e.g. POST_JOB)" value={newRule.code} onChange={(e) => setNewRule((p) => ({ ...p, code: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm" />
            <select value={newRule.contentType} onChange={(e) => setNewRule((p) => ({ ...p, contentType: e.target.value }))} className="border rounded-xl px-3 py-2 text-sm bg-white">
              {['JOB', 'EDUCATION', 'SCHOLARSHIP', 'MIGRATION', 'TRAINING', 'CAREER_GUIDE', 'GENERAL_ARTICLE'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input type="number" min={0} value={newRule.points} onChange={(e) => setNewRule((p) => ({ ...p, points: Number(e.target.value) }))} className="border rounded-xl px-3 py-2 text-sm w-24" />
            <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl">Add Rule</button>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl divide-y">
            {rules.map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between text-sm">
                <div>
                  <span className="font-semibold">{r.name}</span> ({r.code}) • {r.contentType ?? 'ALL'}
                </div>
                <span className="font-bold text-indigo-600">{r.points} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'wallets' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Author</th>
                <th className="px-4 py-3 text-left">Points (Avail / Total)</th>
                <th className="px-4 py-3 text-left">Earnings (Avail / Total)</th>
                <th className="px-4 py-3 text-left">Pending Withdrawal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {wallets.map((w) => (
                <tr key={w.id}>
                  <td className="px-4 py-3">{w.user?.email}</td>
                  <td className="px-4 py-3">{w.availablePoints} / {w.totalEarnedPoints}</td>
                  <td className="px-4 py-3">{w.availableEarnings} / {w.totalEarnings} {w.currency}</td>
                  <td className="px-4 py-3">{w.pendingWithdrawal} {w.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'config' && (
        <form onSubmit={handleSaveConfig} className="bg-white border border-slate-200 rounded-2xl p-6 max-w-lg space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Points Per Unit</label>
            <input type="number" min={1} value={config.pointsPerUnit} onChange={(e) => setConfig((p) => ({ ...p, pointsPerUnit: Number(e.target.value) }))} className="w-full border rounded-xl px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Currency Amount Per Unit</label>
            <input type="number" step="0.01" min={0.01} value={config.currencyPerUnit} onChange={(e) => setConfig((p) => ({ ...p, currencyPerUnit: Number(e.target.value) }))} className="w-full border rounded-xl px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Currency</label>
            <input value={config.currency} onChange={(e) => setConfig((p) => ({ ...p, currency: e.target.value }))} className="w-full border rounded-xl px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Minimum Withdrawal</label>
            <input type="number" min={1} value={config.minimumWithdrawal} onChange={(e) => setConfig((p) => ({ ...p, minimumWithdrawal: Number(e.target.value) }))} className="w-full border rounded-xl px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl hover:bg-indigo-700">
            Save Conversion Policy
          </button>
        </form>
      )}
    </div>
  );
}
