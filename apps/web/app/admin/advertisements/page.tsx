import Link from 'next/link';
import { Megaphone, Layers, Calendar, Settings, BarChart3, ShieldCheck } from 'lucide-react';

export default function AdminAdvertisementsOverviewPage() {
  const cards = [
    { href: '/admin/advertisements/providers', title: 'Ad Providers', desc: 'Configure Google AdSense, Direct Ads & HTML providers', icon: ShieldCheck },
    { href: '/admin/advertisements/placements', title: 'Ad Placements', desc: 'Manage HEADER, HOMEPAGE, SIDEBAR, ARTICLE & FOOTER slots', icon: Layers },
    { href: '/admin/advertisements/campaigns', title: 'Direct Campaigns', desc: 'Schedule banner creatives, URLs & device targeting', icon: Calendar },
    { href: '/admin/advertisements/settings', title: 'Settings & ads.txt', desc: 'Global ad toggle, consent policy & /ads.txt editor', icon: Settings },
    { href: '/admin/advertisements/reports', title: 'Reports', desc: 'View active providers, placements & campaign statuses', icon: BarChart3 },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Megaphone className="w-7 h-7 text-indigo-600" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Advertisement Management</h1>
          <p className="text-sm text-slate-500">Manage Google AdSense, Direct Banner Campaigns, Placements &amp; ads.txt</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.href}
              href={c.href}
              className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-indigo-300 hover:shadow-sm transition-all"
            >
              <Icon className="w-7 h-7 text-indigo-600 mb-3" />
              <h2 className="font-bold text-slate-900 mb-1">{c.title}</h2>
              <p className="text-xs text-slate-500">{c.desc}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
