'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Award, Wallet, ArrowRightLeft, Banknote, Loader2 } from 'lucide-react';
import { fetchApi } from '@/lib/api';

interface WalletData {
  totalEarnedPoints: number;
  availablePoints: number;
  pendingPoints: number;
  redeemedPoints: number;
  totalEarnings: string;
  availableEarnings: string;
  pendingWithdrawal: string;
  currency: string;
}

interface ConfigData {
  pointsPerUnit: number;
  currencyPerUnit: string;
  currency: string;
  minimumWithdrawal: string;
  isActive: boolean;
}

export default function AuthorDashboardPage() {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [config, setConfig] = useState<ConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      const res = await fetchApi<{ wallet: WalletData; config: ConfigData }>('/api/v1/author-wallet');
      setWallet(res.wallet);
      setConfig(res.config);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please sign in as an Author');
    } finally {
      setLoading(false);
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

  if (loading) {
    return (
      <div className="p-8 flex items-center gap-2 text-slate-400 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading dashboard...
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Author Dashboard</h1>
          <p className="text-sm text-slate-500">Track your earned points, monetary earnings, and withdrawals.</p>
        </div>
        <Link
          href="/author/posts/create"
          className="px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-xl hover:bg-emerald-700"
        >
          + Write New Post
        </Link>
      </div>

      {error && <div className="p-4 bg-red-50 text-red-700 rounded-xl text-sm">{error}</div>}

      {wallet && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                <span>Available Points</span>
                <Award className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900">{wallet.availablePoints} pts</div>
              <p className="text-xs text-slate-400 mt-1">
                Total Earned: {wallet.totalEarnedPoints} • Pending: {wallet.pendingPoints}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                <span>Available Balance</span>
                <Wallet className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900">
                {wallet.availableEarnings} {wallet.currency}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Total Earnings: {wallet.totalEarnings} {wallet.currency}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                <span>Pending Withdrawal</span>
                <Banknote className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900">
                {wallet.pendingWithdrawal} {wallet.currency}
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Redeemed Points: {wallet.redeemedPoints} pts
              </p>
            </div>
          </div>

          {config && (
            <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-semibold text-sm text-indigo-900">Current Conversion Policy</h2>
                <p className="text-xs text-indigo-700 mt-1">
                  Rate: <strong>{config.pointsPerUnit} points = {config.currencyPerUnit} {config.currency}</strong> •
                  Minimum Withdrawal: <strong>{config.minimumWithdrawal} {config.currency}</strong> •
                  Status: {config.isActive ? 'Active' : 'Paused'}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <Link
                  href="/author/points"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white text-xs font-medium rounded-xl hover:bg-indigo-700"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Convert Points
                </Link>
                <Link
                  href="/author/withdrawals"
                  className="px-3.5 py-2 bg-white border border-indigo-200 text-indigo-700 text-xs font-medium rounded-xl hover:bg-indigo-100"
                >
                  Withdraw
                </Link>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
