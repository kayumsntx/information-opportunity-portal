'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { fetchApi } from '@/lib/api';

interface EarningsTx {
  id: string;
  type: string;
  amount: string;
  currency: string;
  conversionRate: string | null;
  description: string;
  createdAt: string;
}

export default function AuthorEarningsPage() {
  const [txs, setTxs] = useState<EarningsTx[]>([]);
  const [balance, setBalance] = useState({ totalEarnings: '0', availableEarnings: '0', currency: 'BDT' });

  const loadData = useCallback(async () => {
    try {
      const [w, e] = await Promise.all([
        fetchApi<{ wallet: { totalEarnings: string; availableEarnings: string; currency: string } }>('/api/v1/author-wallet'),
        fetchApi<{ items: EarningsTx[] }>('/api/v1/author-wallet/earnings'),
      ]);
      setBalance(w.wallet);
      setTxs(e.items ?? []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadData();
    };
    void run();
    return () => { active = false; };
  }, [loadData]);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold">Earnings Ledger</h1>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Total Earnings</p>
          <p className="text-2xl font-bold">{balance.totalEarnings} {balance.currency}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Available for Withdrawal</p>
          <p className="text-2xl font-bold text-emerald-600">{balance.availableEarnings} {balance.currency}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">Type</th>
              <th className="px-4 py-3 text-left">Amount</th>
              <th className="px-4 py-3 text-left">Rate</th>
              <th className="px-4 py-3 text-left">Description</th>
              <th className="px-4 py-3 text-left">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {txs.length === 0 ? (
              <tr><td colSpan={5} className="text-center py-8 text-slate-400">No earnings transactions yet</td></tr>
            ) : (
              txs.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium">{t.type}</td>
                  <td className="px-4 py-3 font-semibold">{t.amount} {t.currency}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{t.conversionRate ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{t.description}</td>
                  <td className="px-4 py-3 text-xs text-slate-400">{new Date(t.createdAt).toLocaleString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
