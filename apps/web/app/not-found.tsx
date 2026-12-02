import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 text-center">
      <h1 className="text-4xl font-bold text-slate-900 mb-2">404 — Page Not Found</h1>
      <p className="text-sm text-slate-600 max-w-md mb-6">
        The opportunity or page you are looking for may have been moved, expired, or removed.
      </p>
      <div className="flex gap-3">
        <Link
          href="/"
          className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-xl hover:bg-indigo-700"
        >
          Go Home
        </Link>
        <Link
          href="/search"
          className="px-4 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50"
        >
          Search Opportunities
        </Link>
      </div>
    </div>
  );
}
