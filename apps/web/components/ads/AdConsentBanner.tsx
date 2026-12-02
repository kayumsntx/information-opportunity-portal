'use client';

import React, { useState, useEffect } from 'react';

export default function AdConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      await Promise.resolve();
      if (!active || typeof window === 'undefined') return;
      const existing = localStorage.getItem('ad_consent');
      if (!existing) setVisible(true);
    };
    void check();
    return () => { active = false; };
  }, []);

  if (!visible) return null;

  const choose = (choice: 'granted' | 'denied') => {
    localStorage.setItem('ad_consent', choice);
    setVisible(false);
    window.location.reload();
  };

  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-50 bg-white border border-slate-200 rounded-2xl shadow-lg p-4 text-xs text-slate-600">
      <p className="mb-3">
        We use privacy-respecting cookies to support site functionality and display relevant advertisements where enabled.
      </p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => choose('denied')}
          className="px-3 py-1.5 border border-slate-300 rounded-lg hover:bg-slate-50"
        >
          Decline Ads
        </button>
        <button
          type="button"
          onClick={() => choose('granted')}
          className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
        >
          Accept
        </button>
      </div>
    </div>
  );
}
