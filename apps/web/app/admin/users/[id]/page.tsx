'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Shield,
  Clock,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  FolderTree,
} from 'lucide-react';
import { fetchApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';

interface RoleItem {
  id: string;
  name: string;
  description: string | null;
  isSystem?: boolean;
}

interface UserDetail {
  id: string;
  email: string;
  phone: string | null;
  status: string;
  emailVerified: boolean;
  profile: {
    firstName: string | null;
    lastName: string | null;
    displayName: string | null;
    bio: string | null;
    country: string | null;
    location: string | null;
  } | null;
  roles: RoleItem[];
  authorProfile: {
    id: string;
    displayName: string;
    authorType: string;
    status: string;
    assignedCategories: Array<{ id: string; name: string; slug: string }>;
  } | null;
  activeSessionCount: number;
  createdAt: string;
  updatedAt: string;
}

interface RoleHistoryItem {
  id: string;
  action: 'ASSIGNED' | 'REVOKED';
  role: { id: string; name: string; description: string | null } | null;
  performedBy: { id: string; email: string; displayName: string } | null;
  reason: string | null;
  createdAt: string;
}

export default function AdminUserDetailPage() {
  const params = useParams<{ id: string }>();
  const userId = params?.id;
  const { user: currentUser, hasRole } = useAuth();
  const canManageUsers = hasRole('SUPER_ADMIN');

  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [allRoles, setAllRoles] = useState<RoleItem[]>([]);
  const [history, setHistory] = useState<RoleHistoryItem[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadUser = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    setError(null);
    try {
      const [userRes, rolesRes, historyRes] = await Promise.all([
        fetchApi<UserDetail>(`/api/v1/admin/users/${userId}`),
        fetchApi<RoleItem[]>('/api/v1/admin/roles'),
        fetchApi<{ items: RoleHistoryItem[] }>(`/api/v1/admin/users/${userId}/role-history`),
      ]);
      setDetail(userRes);
      setAllRoles(rolesRes);
      setHistory(historyRes.items);
      setSelectedRoleIds(userRes.roles.map((r) => r.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load user details');
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  const toggleRoleSelection = (roleId: string) => {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId],
    );
  };

  const handleSaveRoles = async () => {
    if (!userId || selectedRoleIds.length === 0) return;
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetchApi<{ message: string }>(`/api/v1/admin/users/${userId}/roles`, {
        method: 'PUT',
        body: JSON.stringify({
          roleIds: selectedRoleIds,
          reason: reason.trim() || undefined,
        }),
      });
      setSuccessMsg(res.message);
      setReason('');
      setShowConfirmModal(false);
      await loadUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update roles');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (nextStatus: string) => {
    if (!userId) return;
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetchApi<{ message: string }>(`/api/v1/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSuccessMsg(res.message);
      await loadUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading user details...</div>;
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Users</span>
        </Link>
        <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error || 'User not found'}
        </div>
      </div>
    );
  }

  const isSelf = currentUser?.id === detail.id;
  const fullName =
    detail.profile?.displayName ||
    [detail.profile?.firstName, detail.profile?.lastName].filter(Boolean).join(' ') ||
    detail.email;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Users</span>
        </Link>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">
          {successMsg}
        </div>
      )}

      {/* User Overview */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{fullName}</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
              {detail.status}
            </span>
          </div>
          <p className="text-sm text-slate-600">{detail.email}</p>
          <p className="text-xs text-slate-500">
            Joined {new Date(detail.createdAt).toLocaleString()} · Active Sessions:{' '}
            {detail.activeSessionCount}
          </p>
        </div>

        {canManageUsers && !isSelf && (
          <div className="flex flex-wrap gap-2">
            {detail.status === 'ACTIVE' ? (
              <button
                type="button"
                onClick={() => void handleStatusChange('SUSPENDED')}
                className="px-4 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-700 text-sm font-semibold hover:bg-amber-100"
              >
                Suspend Account
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStatusChange('ACTIVE')}
                className="px-4 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold hover:bg-emerald-100"
              >
                Activate Account
              </button>
            )}
          </div>
        )}
      </div>

      {/* Role Management */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Platform Roles</h2>
          </div>

          {isSelf && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Security policy prevents modifying your own roles or account status.
            </div>
          )}

          <div className="space-y-2.5">
            {allRoles.map((role) => {
              const checked = selectedRoleIds.includes(role.id);
              return (
                <label
                  key={role.id}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    checked
                      ? 'border-indigo-300 bg-indigo-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  } ${!canManageUsers || isSelf ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="checkbox"
                    disabled={!canManageUsers || isSelf}
                    checked={checked}
                    onChange={() => toggleRoleSelection(role.id)}
                    className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{role.name}</div>
                    {role.description && (
                      <div className="text-xs text-slate-500 mt-0.5">{role.description}</div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>

          {canManageUsers && !isSelf && (
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={selectedRoleIds.length === 0}
                onClick={() => setShowConfirmModal(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                Update Assigned Roles
              </button>
            </div>
          )}
        </div>

        {/* Author Profile & Categories */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Author Profile &amp; Categories</h2>
          </div>

          {detail.authorProfile ? (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-500">Author Display Name</span>
                <span className="font-medium text-slate-900">
                  {detail.authorProfile.displayName || '—'}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="text-slate-500">Author Type / Status</span>
                <span className="font-medium text-slate-900">
                  {detail.authorProfile.authorType} · {detail.authorProfile.status}
                </span>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase mb-2 flex items-center gap-1.5">
                  <FolderTree className="w-3.5 h-3.5" />
                  <span>Assigned Categories</span>
                </p>
                {detail.authorProfile.assignedCategories.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {detail.authorProfile.assignedCategories.map((cat) => (
                      <span
                        key={cat.id}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                      >
                        {cat.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No categories assigned yet.</p>
                )}
              </div>
              <div className="pt-2">
                <Link
                  href={`/admin/authors/${detail.authorProfile.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Manage author categories &amp; permissions →
                </Link>
              </div>
            </div>
          ) : (
            <div className="text-sm text-slate-500 space-y-2">
              <p>This user does not have an author profile.</p>
              <Link
                href="/admin/authors"
                className="inline-block text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Promote to Author &amp; Assign Categories →
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Role Assignment History */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">Role Assignment History</h2>
        </div>

        {history.length === 0 ? (
          <p className="text-sm text-slate-500">No role assignment history recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {history.map((item) => (
              <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      item.action === 'ASSIGNED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {item.action}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {item.role?.name || 'Unknown Role'}
                    </div>
                    <div className="text-xs text-slate-500">
                      By:{' '}
                      {item.performedBy
                        ? `${item.performedBy.displayName} (${item.performedBy.email})`
                        : 'System (Registration)'}
                      {item.reason ? ` · Reason: ${item.reason}` : ''}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-slate-400">
                  {new Date(item.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Confirm Role Update</h3>
                <p className="text-sm text-slate-600 mt-1">
                  Save updated roles for <span className="font-semibold">{detail.email}</span>?
                  Active sessions will be revoked immediately.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Audit Reason (optional)
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for role update"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSaveRoles()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSaving ? 'Saving...' : 'Confirm'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
