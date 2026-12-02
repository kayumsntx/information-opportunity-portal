'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { fetchApi } from '@/lib/api';

interface PaymentMethod {
  id: string;
  providerName: string;
  maskedAccountNumber: string;
}

interface WithdrawalRow {
  id: string;
  amount: string;
  currency: string;
  status: string;
  rejectionReason: string | null;
  paymentReference: string | null;
  createdAt: string;
  paymentMethod: PaymentMethod;
}

export default function AuthorWithdrawalsPage() {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[]>([]);
  const [amount, setAmount] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [m, w] = await Promise.all([
        fetchApi<PaymentMethod[]>('/api/v1/author-wallet/payment-methods'),
        fetchApi<WithdrawalRow[]>('/api/v1/author-wallet/withdrawals'),
      ]);
      setMethods(m ?? []);
      setWithdrawals(w ?? []);
      if (m?.[0] && !paymentMethodId) setPaymentMethodId(m[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load withdrawals');
    }
  }, [paymentMethodId]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadData();
    };
    void run();
    return () => { active = false; };
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await fetchApi('/api/v1/author-wallet/withdrawals', {
        method: 'POST',
        body: JSON.stringify({ amount: Number(amount), paymentMethodId }),
      });
      setAmount('');
      setMessage('Withdrawal request submitted!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal failed');
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Withdrawals</h1>
        <Link href="/author/payment-methods" className="text-sm text-indigo-600 hover:underline">
          Manage Payment Methods
        </Link>
      </div>

      {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}
      {message && <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl text-sm">{message}</div>}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row gap-3">
        <input
          type="number"
          min={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
          className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm w-44"
          required
        />
        <select
          value={paymentMethodId}
          onChange={(e) => setPaymentMethodId(e.target.value)}
          className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2 text-sm bg-white"
          required
        >
          <option value="">Select Payment Method</option>
          {methods.map((m) => (
            <option key={m.id} value={m.id}>
              {m.providerName} ({m.maskedAccountNumber})
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-xl hover:bg-emerald-700"
        >
          Request Withdrawal
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3 text-left">Amount</th>
              <th className="px-4 py-3 text-left">Method</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Reference / Note</th>
              <th className="px-4 py-3 text-left">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {withdrawals.length === 0 ? (
              <tr><td colSpan={5} className="text-center py-8 text-slate-400">No withdrawals yet</td></tr>
            ) : (
              withdrawals.map((w) => (
                <tr key={w.id}>
                  <td className="px-4 py-3 font-semibold">{w.amount} {w.currency}</td>
                  <td className="px-4 py-3">{w.paymentMethod?.providerName} ({w.paymentMethod?.maskedAccountNumber})</td>
                  <td className="px-4 py-3 font-medium">{w.status}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {w.paymentReference || w.rejectionReason || '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{new Date(w.createdAt).toLocaleDateString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
