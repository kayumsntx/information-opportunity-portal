'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { fetchApi } from '@/lib/api';

interface PaymentMethodRow {
  id: string;
  type: string;
  providerName: string;
  accountHolderName: string;
  maskedAccountNumber: string;
  isDefault: boolean;
}

export default function AuthorPaymentMethodsPage() {
  const [methods, setMethods] = useState<PaymentMethodRow[]>([]);
  const [form, setForm] = useState({
    type: 'MOBILE_FINANCIAL_SERVICE',
    providerName: '',
    accountHolderName: '',
    accountNumber: '',
    branchOrRouting: '',
    isDefault: true,
  });
  const [error, setError] = useState('');

  const loadMethods = useCallback(async () => {
    try {
      const data = await fetchApi<PaymentMethodRow[]>('/api/v1/author-wallet/payment-methods');
      setMethods(data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payment methods');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await loadMethods();
    };
    void run();
    return () => { active = false; };
  }, [loadMethods]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await fetchApi('/api/v1/author-wallet/payment-methods', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setForm({
        type: 'MOBILE_FINANCIAL_SERVICE',
        providerName: '',
        accountHolderName: '',
        accountNumber: '',
        branchOrRouting: '',
        isDefault: false,
      });
      await loadMethods();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add method');
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold">Payment Methods</h1>
      {error && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}

      <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select
            value={form.type}
            onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
            className="border border-slate-300 rounded-xl px-3 py-2 text-sm bg-white"
          >
            <option value="MOBILE_FINANCIAL_SERVICE">Mobile Financial Service (bKash/Nagad)</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
          </select>
          <input
            required
            placeholder="Provider (e.g. bKash, City Bank)"
            value={form.providerName}
            onChange={(e) => setForm((p) => ({ ...p, providerName: e.target.value }))}
            className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Account Holder Name"
            value={form.accountHolderName}
            onChange={(e) => setForm((p) => ({ ...p, accountHolderName: e.target.value }))}
            className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Account / Wallet Number (stored masked)"
            value={form.accountNumber}
            onChange={(e) => setForm((p) => ({ ...p, accountNumber: e.target.value }))}
            className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
          />
        </div>
        <button type="submit" className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-xl hover:bg-indigo-700">
          Add Payment Method
        </button>
      </form>

      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
        {methods.map((m) => (
          <div key={m.id} className="p-4 flex items-center justify-between">
            <div>
              <div className="font-semibold text-sm">{m.providerName} — {m.maskedAccountNumber}</div>
              <div className="text-xs text-slate-500">{m.accountHolderName} • {m.type}</div>
            </div>
            {m.isDefault && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium">
                Default
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
