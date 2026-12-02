'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { fetchApi } from '@/lib/api';

interface PointTx {
  id: string;
  type: string;
  points: number;
  sourceEntityType: string;
  description: string;
  createdAt: string;
}

export default function AuthorPointsPage() {
  const [availablePoints, setAvailablePoints] = useState(0);
  const [pointsToConvert, setPointsToConvert] = useState('');
  const [txs, setTxs] = useState<PointTx[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [walletRes, txRes] = await Promise.all([
        fetchApi<{ wallet: { availablePoints: number } }>('/api/v1/author-wallet'),
        fetchApi<{ items: PointTx[] }>('/api/v1/author-wallet/transactions'),
      ]);
      setAvailablePoints(walletRes.wallet?.availablePoints ?? 0);
      setTxs(txRes.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load points');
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

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      await fetchApi('/api/v1/author-wallet/convert', {
        method: 'POST',
        body: JSON.stringify({ points: Number(pointsToConvert) }),
      });
      setPointsToConvert('');
      setMessage('Points converted to earnings successfully!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold">Points &amp; Ledger</h1>

      {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}
      {message && <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm">{message}</div>}

      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">Available Points</p>
          <p className="text-2xl font-bold text-indigo-600">{availablePoints} pts</p>
        </div>
        <form onSubmit={handleConvert} className="flex gap-2">
          <input
            type="number"
            min={1}
            max={availablePoints}
            value={pointsToConvert}
            onChange={(e) => setPointsToConvert(e.target.value)}
            placeholder="Points to convert"
            className="border border-slate-300 rounded-xl px-3 py-2 text-sm w-44"
          />
          <button
            type="submit"
            disabled={!pointsToConvert}
            className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl hover:bg-indigo-700 disabled:opacity-50"
          >
            Convert to Earnings
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">Type</th>
              <th className="px-4 py-3 text-left">Points</th>
              <th className="px-4 py-3 text-left">Description</th>
              <th className="px-4 py-3 text-left">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {txs.length === 0 ? (
              <tr><td colSpan={4} className="text-center py-8 text-slate-400">No point transactions yet</td></tr>
            ) : (
              txs.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-medium">{t.type}</td>
                  <td className={`px-4 py-3 font-semibold ${t.points >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {t.points >= 0 ? `+${t.points}` : t.points}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{t.description}</td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{new Date(t.createdAt).toLocaleString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
