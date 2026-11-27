import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  Shield,
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  Building2,
  Calendar,
  AlertCircle,
  Plus,
  Loader2,
  Check,
  X,
  Info,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { queryClient } from '../lib/queryClient.ts';

interface PermissionItem {
  key: string;
  name: string;
  isEnabled: boolean;
  canToggle: boolean;
}

interface UserDetailData {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  roleId?: string | null;
  roleRank: number;
  department: string | null;
  managerId?: string | null;
  manager?: { id: string; name: string; email: string; role: string } | null;
  isSignupCompleted: boolean;
  createdAt?: string;
  updatedAt?: string;
  isUnrestricted: boolean;
  permissionState: {
    targetUserId: string;
    isUnrestricted: boolean;
    permissions: PermissionItem[];
  };
}

export const UserDetailView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentUser, isUnrestricted } = useAuth();

  // Add module inline form state (unrestricted only)
  const [showAddModule, setShowAddModule] = useState(false);
  const [moduleName, setModuleName] = useState('');
  const [moduleKey, setModuleKey] = useState('');
  const [keyManuallyEdited, setKeyManuallyEdited] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);

  // Key currently mutating (for granular switch spinners)
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  // Fetch target user details + permissionState
  const {
    data: user,
    isLoading,
    error,
    refetch,
  } = useQuery<UserDetailData>({
    queryKey: ['user-detail', currentUser?.id, id],
    queryFn: async ({ signal }) => {
      const res = await apiFetch(`/api/users/${id}`, { signal });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load user details');
      }
      return data;
    },
    enabled: Boolean(currentUser?.id && id),
    staleTime: 10_000,
  });

  // Toggle single permission mutation with optimistic cache update
  const toggleMutation = useMutation({
    mutationFn: async ({ key, isEnabled }: { key: string; isEnabled: boolean }) => {
      const res = await apiFetch(`/api/permissions/users/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, isEnabled }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update permission');
      }
      return data;
    },
    onMutate: async ({ key, isEnabled }) => {
      setTogglingKey(key);
      setMutationError(null);

      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['user-detail', currentUser?.id, id] });

      // Snapshot previous value
      const previous = queryClient.getQueryData<UserDetailData>(['user-detail', currentUser?.id, id]);

      // Optimistically update cache
      if (previous) {
        queryClient.setQueryData<UserDetailData>(['user-detail', currentUser?.id, id], {
          ...previous,
          permissionState: {
            ...previous.permissionState,
            permissions: (previous.permissionState?.permissions || []).map((p) =>
              p.key === key ? { ...p, isEnabled } : p
            ),
          },
        });
      }

      return { previous };
    },
    onError: (err: any, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['user-detail', currentUser?.id, id], context.previous);
      }
      setMutationError(err.message || 'Permission update failed');
    },
    onSuccess: (updatedState) => {
      if (user) {
        queryClient.setQueryData<UserDetailData>(['user-detail', currentUser?.id, id], {
          ...user,
          permissionState: updatedState,
        });
      }
    },
    onSettled: () => {
      setTogglingKey(null);
    },
  });

  // Create configuration module mutation (restricted to unrestricted users)
  const addModuleMutation = useMutation({
    mutationFn: async ({ name, key }: { name: string; key: string }) => {
      const res = await apiFetch('/api/permissions/configurations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, key }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create configuration');
      }
      return data;
    },
    onSuccess: (created) => {
      setConfigSuccess(`Module "${created.name}" created successfully.`);
      setModuleName('');
      setModuleKey('');
      setKeyManuallyEdited(false);
      setConfigError(null);
      // Invalidate target user details to pull in the new configuration
      queryClient.invalidateQueries({ queryKey: ['user-detail', currentUser?.id, id] });
      setTimeout(() => {
        setShowAddModule(false);
        setConfigSuccess(null);
      }, 2000);
    },
    onError: (err: any) => {
      setConfigError(err.message || 'Failed to create module');
    },
  });

  const handleModuleNameChange = (val: string) => {
    setModuleName(val);
    if (!keyManuallyEdited) {
      const slug = val
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      setModuleKey(slug);
    }
  };

  const handleAddModuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    setConfigSuccess(null);

    const cleanName = moduleName.trim();
    const cleanKey = moduleKey.trim().toLowerCase();

    if (!cleanName || cleanName.length > 100) {
      setConfigError('Module name must be between 1 and 100 characters.');
      return;
    }

    const keyRegex = /^[a-z][a-z0-9_]{1,63}$/;
    if (!keyRegex.test(cleanKey)) {
      setConfigError('Key must be 2–64 characters, start with a letter, and contain only lowercase letters, digits, or underscores.');
      return;
    }

    addModuleMutation.mutate({ name: cleanName, key: cleanKey });
  };

  const isSelf = currentUser?.id === user?.id;

  return (
    <div className="space-y-4 sm:space-y-6 max-w-5xl mx-auto pb-12">
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          to="/users"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#70675D] hover:text-[#C85A32] transition-colors py-1 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Users</span>
        </Link>
      </div>

      {/* Loading State: Inline Skeleton */}
      {isLoading && (
        <div className="space-y-4 animate-pulse">
          <div className="p-6 rounded-2xl bg-[#FAF8F4] border border-[#EDE7DC] space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-[#E5DDCF]" />
              <div className="space-y-2 flex-1">
                <div className="h-5 bg-[#E5DDCF] rounded-md w-1/3" />
                <div className="h-4 bg-[#E5DDCF] rounded-md w-1/4" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#EDE7DC]">
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
              <div className="h-10 bg-[#E5DDCF] rounded-xl" />
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-[#FAF8F4] border border-[#EDE7DC] space-y-3">
            <div className="h-5 bg-[#E5DDCF] rounded-md w-1/4" />
            <div className="h-16 bg-[#E5DDCF] rounded-xl" />
            <div className="h-16 bg-[#E5DDCF] rounded-xl" />
          </div>
        </div>
      )}

      {/* Error / Unauthorized State */}
      {error && !isLoading && (
        <div className="p-6 sm:p-8 rounded-2xl bg-white border border-[#FEE2E2] shadow-xs text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#231E1B]">Unable to Load User Profile</h2>
          <p className="text-xs text-[#70675D] max-w-md mx-auto">
            {(error as Error).message || 'You may not have sufficient hierarchy permissions to view this user profile.'}
          </p>
          <div className="pt-2">
            <button
              onClick={() => navigate('/users')}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#993F1C] transition-all cursor-pointer shadow-2xs"
            >
              Return to User Management
            </button>
          </div>
        </div>
      )}

      {/* User Detail Content */}
      {user && !isLoading && (
        <div className="space-y-4 sm:space-y-6">
          {/* Section 1: User Profile Summary Card */}
          <div className="p-5 sm:p-6 rounded-2xl bg-[#FAF8F4] border border-[#EDE7DC] shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#E5DDCF] border-2 border-[#DDD6C8] flex items-center justify-center text-lg sm:text-xl font-bold font-serif text-[#554E45] shrink-0 overflow-hidden shadow-2xs">
                  {user.name
                    .split(' ')
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-lg sm:text-xl font-bold font-serif text-[#231E1B] truncate">{user.name}</h1>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        user.isUnrestricted || user.roleRank === 1
                          ? 'bg-[#FBE8E2] text-[#A63C1E] border border-[#F3CEC1]'
                          : user.roleRank <= 2
                          ? 'bg-[#EBF2EB] text-[#2D5A34] border border-[#C6DEC7]'
                          : 'bg-[#EFECE4] text-[#554E45] border border-[#DDD6C8]'
                      }`}
                    >
                      {user.role} (Rank {user.roleRank})
                    </span>
                  </div>

                  <p className="text-xs text-[#70675D]">
                    {user.department || 'Operations'} &bull;{' '}
                    {user.manager ? (
                      <span>
                        Reports to <span className="font-semibold text-[#231E1B]">{user.manager.name}</span> ({user.manager.role})
                      </span>
                    ) : (
                      <span className="italic text-[#8F867A]">Top-Level / Executive</span>
                    )}
                  </p>
                </div>
              </div>

              {/* Status Badge */}
              <div className="self-start sm:self-center shrink-0">
                {user.isSignupCompleted ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#E6F4EA] text-[#137333] border border-[#C6DEC7]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Signup Completed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]">
                    <Clock className="w-3.5 h-3.5" />
                    Pending Signup
                  </span>
                )}
              </div>
            </div>

            {/* Profile Detail Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 pt-4 border-t border-[#EDE7DC]">
              <div className="p-3 rounded-xl bg-white border border-[#EDE7DC] space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8F867A]">
                  <Mail className="w-3.5 h-3.5 text-[#C85A32]" />
                  <span>Work Email</span>
                </div>
                <div className="text-xs font-semibold text-[#231E1B] truncate">{user.email}</div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-[#EDE7DC] space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8F867A]">
                  <Phone className="w-3.5 h-3.5 text-[#C85A32]" />
                  <span>Mobile Phone</span>
                </div>
                <div className="text-xs font-semibold text-[#231E1B] truncate">
                  {user.phone ? `+91 ${user.phone}` : 'Not registered'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-[#EDE7DC] space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8F867A]">
                  <Building2 className="w-3.5 h-3.5 text-[#C85A32]" />
                  <span>Department</span>
                </div>
                <div className="text-xs font-semibold text-[#231E1B] truncate">
                  {user.department || 'Unassigned'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-[#EDE7DC] space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8F867A]">
                  <Calendar className="w-3.5 h-3.5 text-[#C85A32]" />
                  <span>Account Created</span>
                </div>
                <div className="text-xs font-semibold text-[#231E1B] truncate">
                  {user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'N/A'}
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Dynamic Module Permissions Card */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-[#EDE7DC] shadow-2xs space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#C85A32]" />
                  <h2 className="text-sm sm:text-base font-bold text-[#231E1B]">Module Permissions</h2>
                </div>
                <p className="text-xs text-[#70675D]">
                  Operational privileges and action access for this member.
                </p>
              </div>

              {/* Add Module Trigger (Unrestricted Only) */}
              {isUnrestricted && (
                <button
                  onClick={() => {
                    setShowAddModule(!showAddModule);
                    setConfigError(null);
                    setConfigSuccess(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4] text-[#231E1B] text-xs font-semibold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5 text-[#C85A32]" />
                  <span>Add Module</span>
                </button>
              )}
            </div>

            {/* Mutation feedback toast */}
            {mutationError && (
              <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{mutationError}</span>
              </div>
            )}

            {/* Inline "Add Module" Form for unrestricted executive */}
            {isUnrestricted && showAddModule && (
              <form
                onSubmit={handleAddModuleSubmit}
                className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E0D9CB] space-y-3 animate-in fade-in duration-150"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#231E1B] flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#C85A32]" />
                    Register New Permission Module
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddModule(false)}
                    className="text-[#8F867A] hover:text-[#231E1B] p-1 rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#554E45] mb-1">
                      Module Display Name <span className="text-[#C85A32]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Export Reports"
                      maxLength={100}
                      value={moduleName}
                      onChange={(e) => handleModuleNameChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#DDD6C8] bg-white text-xs text-[#231E1B] placeholder-[#8F867A] focus:outline-hidden focus:border-[#C85A32]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#554E45] mb-1">
                      Module Key <span className="text-[#C85A32]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. export_reports"
                      value={moduleKey}
                      onChange={(e) => {
                        setKeyManuallyEdited(true);
                        setModuleKey(e.target.value.toLowerCase());
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-[#DDD6C8] bg-white text-xs font-mono text-[#231E1B] placeholder-[#8F867A] focus:outline-hidden focus:border-[#C85A32]"
                    />
                  </div>
                </div>

                {configError && (
                  <div className="text-[11px] text-[#DC2626] font-medium flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{configError}</span>
                  </div>
                )}

                {configSuccess && (
                  <div className="text-[11px] text-[#15803D] font-medium flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{configSuccess}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddModule(false)}
                    className="px-3 py-1.5 rounded-xl border border-[#DDD6C8] text-xs font-semibold text-[#70685F] hover:bg-[#F3EFE6] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addModuleMutation.isPending}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white bg-[#C85A32] hover:bg-[#993F1C] transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {addModuleMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Module</span>
                  </button>
                </div>
              </form>
            )}

            {/* Target is Unrestricted: Information notice */}
            {user.isUnrestricted ? (
              <div className="p-4 rounded-xl bg-[#EBF2EB] border border-[#C6DEC7] text-xs text-[#2D5A34] flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#2D5A34]" />
                <span className="font-medium">
                  Unrestricted Access &mdash; This role automatically bypasses permission checks and possesses full operational authority across all current and future modules.
                </span>
              </div>
            ) : isSelf ? (
              <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#EDE7DC] text-xs text-[#70685F] flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0 text-[#C85A32]" />
                <span>You cannot modify your own permissions.</span>
              </div>
            ) : null}

            {/* Permissions Switch List */}
            {(!user.permissionState?.permissions || user.permissionState.permissions.length === 0) && !user.isUnrestricted ? (
              <div className="py-8 text-center text-xs text-[#70685F] bg-[#FAF8F4] rounded-xl border border-dashed border-[#DDD6C8]">
                No permission modules configured yet.
                {isUnrestricted && (
                  <div className="mt-1 text-[#C85A32] font-semibold">
                    Click &ldquo;+ Add Module&rdquo; above to register your first permission key.
                  </div>
                )}
              </div>
            ) : !user.isUnrestricted ? (
              <div className="divide-y divide-[#EFECE4] border border-[#EDE7DC] rounded-xl overflow-hidden bg-white">
                {user.permissionState.permissions.map((item) => {
                  const isMutatingThis = togglingKey === item.key;
                  const isDisabled = !item.canToggle || isSelf || toggleMutation.isPending;

                  return (
                    <div
                      key={item.key}
                      className="p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:bg-[#FAF8F4] transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-[#231E1B]">{item.name}</span>
                          <code className="text-[10px] font-mono bg-[#EFECE4] text-[#70685F] px-1.5 py-0.5 rounded border border-[#DDD6C8]">
                            {item.key}
                          </code>
                        </div>
                        <p className="text-[11px] text-[#70685F]">
                          {item.key === 'add_project_member' && (
                            <span className="block text-[#554E44] mb-0.5">
                              Can add active users to projects they belong to (add-only)
                            </span>
                          )}
                          {item.isEnabled
                            ? 'Enabled for this user'
                            : 'Disabled (cannot perform this action)'}
                          {!item.canToggle && !isSelf && (
                            <span className="text-[#C85A32] ml-1.5 font-medium">
                              (Insufficient privileges to grant/revoke)
                            </span>
                          )}
                        </p>
                      </div>

                      {/* Accessible Toggle Switch */}
                      <div className="shrink-0 flex items-center gap-2">
                        {isMutatingThis && (
                          <Loader2 className="w-3.5 h-3.5 text-[#C85A32] animate-spin" />
                        )}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={item.isEnabled}
                          disabled={isDisabled}
                          title={
                            isSelf
                              ? 'You cannot modify your own permissions'
                              : !item.canToggle
                              ? 'You do not hold this permission to grant or revoke it'
                              : item.isEnabled
                              ? 'Click to revoke'
                              : 'Click to grant'
                          }
                          onClick={() => {
                            if (!isDisabled) {
                              toggleMutation.mutate({ key: item.key, isEnabled: !item.isEnabled });
                            }
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                            item.isEnabled ? 'bg-[#C85A32]' : 'bg-[#DDD6C8]'
                          } ${isDisabled ? 'opacity-60 cursor-not-allowed' : 'hover:opacity-90 active:scale-95'}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                              item.isEnabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
