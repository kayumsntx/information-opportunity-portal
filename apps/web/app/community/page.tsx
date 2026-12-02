import Link from 'next/link';
import { PlusCircle, MessageSquare, Compass } from 'lucide-react';
import GlobalHeader from '@/components/GlobalHeader';
import Breadcrumbs from '@/components/seo/Breadcrumbs';

export default function CommunityHubPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <GlobalHeader />

      <main className="max-w-5xl mx-auto p-6">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Community' }]} />
        <h1 className="text-2xl font-bold mb-6">Community Hub</h1>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Link
            href="/community/groups"
            className="bg-white border border-slate-200 rounded-2xl p-6 hover:border-indigo-300 hover:shadow-sm transition-all"
          >
            <Compass className="w-8 h-8 text-indigo-600 mb-3" />
            <h2 className="font-bold text-lg mb-1">Discover Groups</h2>
            <p className="text-sm text-slate-500">
              Browse public opportunity groups and view your private group communities.
            </p>
          </Link>

          <Link
            href="/community/groups/create"
            className="bg-white border border-slate-200 rounded-2xl p-6 hover:border-emerald-300 hover:shadow-sm transition-all"
          >
            <PlusCircle className="w-8 h-8 text-emerald-600 mb-3" />
            <h2 className="font-bold text-lg mb-1">Create a Group</h2>
            <p className="text-sm text-slate-500">
              Start a new public or private community group with custom rules and moderators.
            </p>
          </Link>

          <Link
            href="/chat"
            className="bg-white border border-slate-200 rounded-2xl p-6 hover:border-blue-300 hover:shadow-sm transition-all"
          >
            <MessageSquare className="w-8 h-8 text-blue-600 mb-3" />
            <h2 className="font-bold text-lg mb-1">1-on-1 Messages</h2>
            <p className="text-sm text-slate-500">
              Chat privately with other registered members with real-time delivery and read receipts.
            </p>
          </Link>
        </div>
      </main>
    </div>
  );
}
