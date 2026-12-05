import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderKanban,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { evaluatePassword } from '../lib/passwordValidation.ts';
import {
  CompanyStatus,
  SuperAdminCompaniesSummary,
  SuperAdminCompany,
  SuperAdminCompanyDetailResponse,
  createCompany,
  createCompanyAdmin,
  getCompanies,
  getCompanyDetail,
  updateCompany,
} from '../services/superAdminService.ts';

function slugifyCompanyName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

function EmployeeCornerBadge({ enabled }: { enabled: boolean }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${enabled
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
        : 'bg-surface-subtle text-muted border-line'
        }`}
    >
      {enabled ? 'Enabled' : 'Restricted'}
    </span>
  );
}

function StatusBadge({ status }: { status: CompanyStatus | string }) {
  const isActive = status === 'ACTIVE';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${isActive
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
        : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
        }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-emerald-400' : 'bg-rose-400'}`}
      />
      {isActive ? 'Active' : 'Suspended'}
    </span>
  );
}

export const SuperAdminCompaniesView: React.FC = () => {
  const [companies, setCompanies] = useState<SuperAdminCompany[]>([]);
  const [summary, setSummary] = useState<SuperAdminCompaniesSummary>({
    totalCompanies: 0,
    activeCompanies: 0,
    suspendedCompanies: 0,
    totalUsers: 0,
    totalProjects: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [onboardErrors, setOnboardErrors] = useState({
    contactEmail: "",
    contactPhone: "",
    adminPhone: "",
  });



  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Onboard Company Modal State
  const [isOnboardOpen, setIsOnboardOpen] = useState<boolean>(false);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState<boolean>(false);
  const [onboardForm, setOnboardForm] = useState({
    name: '',
    slug: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    maxUsers: '',
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    adminPassword: '',
    employeeCornerEnabled: true,
  });
  const [showOnboardPassword, setShowOnboardPassword] = useState<boolean>(false);
  const [onboardSubmitting, setOnboardSubmitting] = useState<boolean>(false);
  const [onboardError, setOnboardError] = useState<string | null>(null);

  // Company Detail & Management Drawer State
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(null);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'admins'>('overview');
  const [detailData, setDetailData] = useState<SuperAdminCompanyDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [editForm, setEditForm] = useState({
    name: '',
    slug: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    maxUsers: '',
  });
  const [editSaving, setEditSaving] = useState<boolean>(false);
  const [editMessage, setEditMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [confirmSuspendId, setConfirmSuspendId] = useState<number | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<number | null>(null);
  const [ecUpdatingId, setEcUpdatingId] = useState<number | null>(null);

  const [showAddAdminForm, setShowAddAdminForm] = useState<boolean>(false);
  const [addAdminForm, setAddAdminForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
  });
  const [showAddAdminPassword, setShowAddAdminPassword] = useState<boolean>(false);
  const [addAdminSubmitting, setAddAdminSubmitting] = useState<boolean>(false);
  const [addAdminMessage, setAddAdminMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getCompanies({
        search: debouncedSearch,
        status: statusFilter,
        page,
        limit: 20,
      });
      setCompanies(data.items);
      setSummary(data.summary);
      setTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setError(err?.message || 'Failed to load tenant companies.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const openCompanyDetail = useCallback(async (companyId: number) => {
    setSelectedCompanyId(companyId);
    setDetailLoading(true);
    setDetailError(null);
    setEditMessage(null);
    setAddAdminMessage(null);
    setConfirmSuspendId(null);
    setShowAddAdminForm(false);
    try {
      const res = await getCompanyDetail(companyId);
      setDetailData(res);
      setEditForm({
        name: res.company.name,
        slug: res.company.slug,
        contactEmail: res.company.contactEmail || '',
        contactPhone: res.company.contactPhone || '',
        address: res.company.address || '',
        maxUsers: res.company.maxUsers != null ? String(res.company.maxUsers) : '',
      });
    } catch (err: any) {
      setDetailError(err?.message || 'Failed to load company details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const onboardPasswordState = useMemo(
    () => evaluatePassword(onboardForm.adminPassword),
    [onboardForm.adminPassword]
  );

  const addAdminPasswordState = useMemo(
    () => evaluatePassword(addAdminForm.password),
    [addAdminForm.password]
  );

  const handleOpenOnboardModal = () => {
    setOnboardForm({
      name: '',
      slug: '',
      contactEmail: '',
      contactPhone: '',
      address: '',
      maxUsers: '',
      adminName: '',
      adminEmail: '',
      adminPhone: '',
      adminPassword: '',
      employeeCornerEnabled: true,
    });
    setSlugManuallyEdited(false);
    setShowOnboardPassword(false);
    setOnboardError(null);
    setIsOnboardOpen(true);
  };

  const handleOnboardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (onboardSubmitting) return;
    setOnboardError(null);

    if (!onboardForm.name.trim() || !onboardForm.slug.trim()) {
      setOnboardError('Company name and slug are required.');
      return;
    }
    if (!onboardForm.adminName.trim() || !onboardForm.adminEmail.trim()) {
      setOnboardError('Initial Company Admin name and email are required.');
      return;
    }
    if (!onboardPasswordState.allSatisfied) {
      setOnboardError('Admin password does not meet all security requirements.');
      return;
    }

    const parsedMaxUsers = onboardForm.maxUsers.trim()
      ? Number.parseInt(onboardForm.maxUsers.trim(), 10)
      : null;
    if (parsedMaxUsers !== null && (!Number.isFinite(parsedMaxUsers) || parsedMaxUsers < 1)) {
      setOnboardError('Max Users seat limit must be a positive integer.');
      return;
    }

    setOnboardSubmitting(true);
    try {
      await createCompany({
        name: onboardForm.name.trim(),
        slug: onboardForm.slug.trim().toLowerCase(),
        contactEmail: onboardForm.contactEmail.trim() || null,
        contactPhone: onboardForm.contactPhone.trim() || null,
        address: onboardForm.address.trim() || null,
        maxUsers: parsedMaxUsers,
        adminName: onboardForm.adminName.trim(),
        adminEmail: onboardForm.adminEmail.trim(),
        adminPhone: onboardForm.adminPhone.trim() || null,
        adminPassword: onboardForm.adminPassword,
        employeeCornerEnabled: onboardForm.employeeCornerEnabled,
      });
      setOnboardForm((prev) => ({ ...prev, employeeCornerEnabled: true }));
      setIsOnboardOpen(false);
      await loadCompanies();
    } catch (err: any) {
      setOnboardError(err?.message || 'Failed to onboard company.');
    } finally {
      setOnboardSubmitting(false);
    }
  };

  const handleSaveCompanyMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || editSaving) return;
    setEditMessage(null);

    const parsedMaxUsers = editForm.maxUsers.trim()
      ? Number.parseInt(editForm.maxUsers.trim(), 10)
      : null;
    if (parsedMaxUsers !== null && (!Number.isFinite(parsedMaxUsers) || parsedMaxUsers < 1)) {
      setEditMessage({ type: 'error', text: 'Max Users seat limit must be a positive integer.' });
      return;
    }

    setEditSaving(true);
    try {
      const res = await updateCompany(selectedCompanyId, {
        name: editForm.name.trim(),
        slug: editForm.slug.trim().toLowerCase(),
        contactEmail: editForm.contactEmail.trim() || null,
        contactPhone: editForm.contactPhone.trim() || null,
        address: editForm.address.trim() || null,
        maxUsers: parsedMaxUsers,
      });
      setDetailData((prev) => (prev ? { ...prev, company: res.company } : prev));
      setEditMessage({ type: 'success', text: 'Company metadata updated.' });
      await loadCompanies();
    } catch (err: any) {
      setEditMessage({ type: 'error', text: err?.message || 'Failed to update company.' });
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleEmployeeCorner = async (company: SuperAdminCompany) => {
    if (ecUpdatingId === company.id) return;
    setEcUpdatingId(company.id);
    setEditMessage(null);
    try {
      const nextEnabled = !company.employeeCornerEnabled;
      const res = await updateCompany(company.id, { employeeCornerEnabled: nextEnabled });
      if (detailData && detailData.company.id === company.id) {
        setDetailData({ ...detailData, company: res.company });
      }
      setEditMessage({
        type: 'success',
        text: `Employee Corner ${nextEnabled ? 'enabled' : 'restricted'} for ${company.name}.`,
      });
      await loadCompanies();
    } catch (err: any) {
      setEditMessage({
        type: 'error',
        text: err?.message || 'Failed to update Employee Corner access.',
      });
    } finally {
      setEcUpdatingId(null);
    }
  };

  const handleToggleCompanyStatus = async (company: SuperAdminCompany) => {
    const nextStatus: CompanyStatus = company.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    if (nextStatus === 'SUSPENDED' && confirmSuspendId !== company.id) {
      setConfirmSuspendId(company.id);
      return;
    }

    setStatusUpdatingId(company.id);
    try {
      const res = await updateCompany(company.id, { status: nextStatus });
      setConfirmSuspendId(null);
      if (detailData && detailData.company.id === company.id) {
        setDetailData({ ...detailData, company: res.company });
      }
      await loadCompanies();
    } catch (err: any) {
      setError(err?.message || 'Failed to update company status.');
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || addAdminSubmitting) return;
    setAddAdminMessage(null);

    if (!addAdminForm.name.trim() || !addAdminForm.email.trim()) {
      setAddAdminMessage({ type: 'error', text: 'Name and email are required.' });
      return;
    }
    if (!addAdminPasswordState.allSatisfied) {
      setAddAdminMessage({
        type: 'error',
        text: 'Password does not meet all security requirements.',
      });
      return;
    }

    setAddAdminSubmitting(true);
    try {
      await createCompanyAdmin(selectedCompanyId, {
        name: addAdminForm.name.trim(),
        email: addAdminForm.email.trim(),
        phone: addAdminForm.phone.trim() || null,
        password: addAdminForm.password,
      });
      setAddAdminForm({ name: '', email: '', phone: '', password: '' });
      setShowAddAdminForm(false);
      setAddAdminMessage({ type: 'success', text: 'Company Admin created successfully.' });
      await openCompanyDetail(selectedCompanyId);
      await loadCompanies();
    } catch (err: any) {
      setAddAdminMessage({ type: 'error', text: err?.message || 'Failed to create company admin.' });
    } finally {
      setAddAdminSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-accent-soft text-accent text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Platform Control Plane</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Tenant Companies
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            Onboard organizations, manage seat caps, inspect provisioned roles, and control tenant access.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenOnboardModal}
          className="crest-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer min-h-[42px]"
        >
          <Plus className="w-4 h-4" />
          <span>Onboard Company</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#A8245B] space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted">
            <span>Total Companies</span>
            <Building2 className="w-4 h-4 text-accent" />
          </div>
          <div className="text-2xl font-bold text-ink tabular-nums tracking-tight">{summary.totalCompanies}</div>
        </div>

        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-emerald-500/80 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted">
            <span>Active Companies</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-300 tabular-nums tracking-tight">
            {summary.activeCompanies}
          </div>
        </div>

        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-rose-500/80 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted">
            <span>Suspended</span>
            <PauseCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-rose-300 tabular-nums tracking-tight">
            {summary.suspendedCompanies}
          </div>
        </div>

        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#D49446] space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-muted">
            <span>Users &amp; Projects</span>
            <FolderKanban className="w-4 h-4 text-accent" />
          </div>
          <div className="text-lg sm:text-xl font-bold text-ink tabular-nums tracking-tight">
            {summary.totalUsers}{' '}
            <span className="text-xs font-medium text-muted">users</span>
            <span className="mx-1.5 text-muted">&bull;</span>
            {summary.totalProjects}{' '}
            <span className="text-xs font-medium text-muted">projects</span>
          </div>
        </div>
      </div>

      {/* Unified Action Toolbar */}
      <div className="crest-surface p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by company name, slug, or contact email..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs sm:text-sm text-ink placeholder:text-muted focus:outline-hidden focus:border-brand min-h-[38px]"
          />
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-line gap-1 self-start sm:self-auto">
          {(['ALL', 'ACTIVE', 'SUSPENDED'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => {
                setStatusFilter(status);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${statusFilter === status
                ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                : 'text-muted hover:text-ink border border-transparent'
                }`}
            >
              {status === 'ALL' ? 'All' : status === 'ACTIVE' ? 'Active' : 'Suspended'}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Suspension Confirmation Banner (list level) */}
      {confirmSuspendId && !selectedCompanyId && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Suspending immediately blocks all users in this company from logging in or accessing data. Confirm suspension?
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmSuspendId(null)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface border border-line text-ink hover:bg-surface-hover cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const target = companies.find((c) => c.id === confirmSuspendId);
                if (target) handleToggleCompanyStatus(target);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer"
            >
              Confirm Suspend
            </button>
          </div>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-16 rounded-xl bg-surface border border-line" />
          ))}
        </div>
      ) : error ? (
        <div className="p-8 rounded-xl bg-surface border border-line text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
          <p className="text-sm font-medium text-ink">{error}</p>
          <button
            type="button"
            onClick={loadCompanies}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : companies.length === 0 ? (
        <div className="p-10 rounded-xl bg-surface border border-line text-center space-y-2">
          <Building2 className="w-8 h-8 text-muted mx-auto" />
          <p className="text-sm font-semibold text-ink">No companies found</p>
          <p className="text-xs text-muted">
            {debouncedSearch || statusFilter !== 'ALL'
              ? 'Try adjusting your search or status filter.'
              : 'Onboard your first tenant company to get started.'}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block crest-surface rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="crest-table-header">
                  <th className="py-3 px-4">Company &amp; Slug</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Employee Corner</th>
                  <th className="py-3 px-4">Users / Seat Cap</th>
                  <th className="py-3 px-4">Projects</th>
                  <th className="py-3 px-4">Roles</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {companies.map((company) => {
                  const isBusy = statusUpdatingId === company.id;
                  const usersCount = company._count?.users ?? 0;
                  const projectsCount = company._count?.projects ?? 0;
                  const rolesCount = company._count?.roles ?? 0;
                  const seatPct =
                    company.maxUsers && company.maxUsers > 0
                      ? Math.min(100, Math.round((usersCount / company.maxUsers) * 100))
                      : null;
                  return (
                    <tr
                      key={company.id}
                      className="hover:bg-surface-hover/50 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-ink">{company.name}</div>
                        <div className="text-xs text-muted font-mono">/{company.slug}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={company.status} />
                      </td>
                      <td className="py-3.5 px-4">
                        <EmployeeCornerBadge enabled={company.employeeCornerEnabled !== false} />
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-ink">
                        <div className="space-y-1.5 min-w-[110px]">
                          <div className="text-xs font-medium">
                            <span className="text-ink font-semibold">{usersCount}</span>
                            <span className="text-muted">
                              {' '}
                              / {company.maxUsers != null ? company.maxUsers : '∞'}
                            </span>
                          </div>
                          {seatPct !== null && (
                            <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden border border-line/60">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  seatPct >= 90
                                    ? 'bg-rose-500'
                                    : seatPct >= 70
                                      ? 'bg-[#D49446]'
                                      : 'bg-gradient-to-r from-[#A8245B] to-[#D84326]'
                                }`}
                                style={{ width: `${seatPct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-ink">{projectsCount}</td>
                      <td className="py-3.5 px-4 tabular-nums text-ink">{rolesCount}</td>
                      <td className="py-3.5 px-4 text-xs text-muted tabular-nums">
                        {formatDate(company.createdAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setDrawerTab('overview');
                              openCompanyDetail(company.id);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer transition-colors"
                          >
                            Inspect / Edit
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleCompanyStatus(company)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors disabled:opacity-50 ${company.status === 'ACTIVE'
                              ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
                              : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : company.status === 'ACTIVE' ? (
                              <PauseCircle className="w-3.5 h-3.5" />
                            ) : (
                              <PlayCircle className="w-3.5 h-3.5" />
                            )}
                            <span>{company.status === 'ACTIVE' ? 'Suspend' : 'Activate'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden space-y-3">
            {companies.map((company) => {
              const isBusy = statusUpdatingId === company.id;
              const usersCount = company._count?.users ?? 0;
              const projectsCount = company._count?.projects ?? 0;
              const rolesCount = company._count?.roles ?? 0;
              const seatPct =
                company.maxUsers && company.maxUsers > 0
                  ? Math.min(100, Math.round((usersCount / company.maxUsers) * 100))
                  : null;
              return (
                <div
                  key={company.id}
                  className="crest-surface p-4 rounded-xl space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-ink truncate">{company.name}</h3>
                      <p className="text-xs text-muted font-mono truncate">/{company.slug}</p>
                    </div>
                    <StatusBadge status={company.status} />
                  </div>

                  <div className="flex items-center flex-wrap gap-3 text-xs text-muted tabular-nums">
                    <span>
                      Users: <strong className="text-ink">{usersCount}</strong> /{' '}
                      {company.maxUsers != null ? company.maxUsers : '∞'}
                    </span>
                    <span>
                      Projects: <strong className="text-ink">{projectsCount}</strong>
                    </span>
                    <span>
                      Roles: <strong className="text-ink">{rolesCount}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      Employee Corner: <EmployeeCornerBadge enabled={company.employeeCornerEnabled !== false} />
                    </span>
                  </div>

                  {seatPct !== null && (
                    <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden border border-line/60">
                      <div
                        className={`h-full rounded-full transition-all ${
                          seatPct >= 90
                            ? 'bg-rose-500'
                            : seatPct >= 70
                              ? 'bg-[#D49446]'
                              : 'bg-gradient-to-r from-[#A8245B] to-[#D84326]'
                        }`}
                        style={{ width: `${seatPct}%` }}
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerTab('overview');
                        openCompanyDetail(company.id);
                      }}
                      className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer min-h-[40px]"
                    >
                      Inspect / Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleCompanyStatus(company)}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer min-h-[40px] flex items-center justify-center gap-1.5 ${company.status === 'ACTIVE'
                        ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        }`}
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : company.status === 'ACTIVE' ? (
                        <PauseCircle className="w-3.5 h-3.5" />
                      ) : (
                        <PlayCircle className="w-3.5 h-3.5" />
                      )}
                      <span>{company.status === 'ACTIVE' ? 'Suspend' : 'Activate'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-muted tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface border border-line text-ink hover:bg-surface-hover disabled:opacity-45 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface border border-line text-ink hover:bg-surface-hover disabled:opacity-45 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Onboard Company Modal */}
      {isOnboardOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setIsOnboardOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-surface border border-line rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-surface-subtle border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-accent" />
                <h2 className="text-base font-bold text-ink">Onboard New Company</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsOnboardOpen(false)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleOnboardSubmit} className="p-5 space-y-5 overflow-y-auto">
              {onboardError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{onboardError}</span>
                </div>
              )}

              {/* Company Details */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Company Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Company Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={onboardForm.name}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setOnboardForm((prev) => ({
                          ...prev,
                          name: nextName,
                          slug: slugManuallyEdited ? prev.slug : slugifyCompanyName(nextName),
                        }));
                      }}
                      placeholder="Acme Construction"
                      className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      URL Slug *
                    </label>
                    <input
                      type="text"
                      required
                      value={onboardForm.slug}
                      onChange={(e) => {
                        setSlugManuallyEdited(true);
                        setOnboardForm((prev) => ({
                          ...prev,
                          slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                        }));
                      }}
                      placeholder="acme-construction"
                      className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm font-mono text-ink focus:outline-hidden focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Contact Email
                    </label>

                    <input
                      type="email"
                      value={onboardForm.contactEmail}
                      onChange={(e) => {
                        const value = e.target.value;
                        setOnboardForm((prev) => ({
                          ...prev,
                          contactEmail: value,
                        }));
                      }}
                      onBlur={() => {
                        const email = onboardForm.contactEmail.trim();
                        const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

                        setOnboardErrors((prev) => ({
                          ...prev,
                          contactEmail:
                            email && !isValid
                              ? "Please enter a valid email address."
                              : "",
                        }));
                      }}
                      placeholder="ops@acme.com"
                      className={`w-full px-3 py-2 rounded-lg bg-surface-subtle border text-sm text-ink focus:outline-hidden focus:border-accent ${onboardErrors.contactEmail
                        ? "border-red-500"
                        : "border-line"
                        }`}
                    />

                    {onboardErrors.contactEmail && (
                      <p className="text-xs text-red-500 mt-1">
                        {onboardErrors.contactEmail}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Contact Phone
                    </label>

                    <input
                      type="tel"
                      value={onboardForm.contactPhone}
                      onChange={(e) => {
                        const value = e.target.value.replace(/[^\d+]/g, "");

                        setOnboardForm((prev) => ({
                          ...prev,
                          contactPhone: value,
                        }));
                      }}
                      onBlur={() => {
                        const phone = onboardForm.contactPhone.trim();
                        const normalized = phone.replace(/^\+91/, "").replace(/^91/, "");

                        const isValid = /^[6-9]\d{9}$/.test(normalized);

                        setOnboardErrors((prev) => ({
                          ...prev,
                          contactPhone:
                            phone && !isValid
                              ? "Please enter a valid 10-digit Indian mobile number."
                              : "",
                        }));
                      }}
                      maxLength={10}
                      placeholder="9876543210"
                      className={`w-full px-3 py-2 rounded-lg bg-surface-subtle border text-sm text-ink focus:outline-hidden focus:border-accent ${onboardErrors.contactPhone
                        ? "border-red-500"
                        : "border-line"
                        }`}
                    />

                    {onboardErrors.contactPhone && (
                      <p className="text-xs text-red-500 mt-1">
                        {onboardErrors.contactPhone}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Address
                    </label>
                    <input
                      type="text"
                      value={onboardForm.address}
                      onChange={(e) =>
                        setOnboardForm((prev) => ({ ...prev, address: e.target.value }))
                      }
                      placeholder="City, State"
                      className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Max Users Seat Limit (optional)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={onboardForm.maxUsers}
                      onChange={(e) =>
                        setOnboardForm((prev) => ({ ...prev, maxUsers: e.target.value }))
                      }
                      placeholder="Unlimited"
                      className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-subtle border border-line cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onboardForm.employeeCornerEnabled}
                  onChange={(e) =>
                    setOnboardForm((prev) => ({
                      ...prev,
                      employeeCornerEnabled: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-line text-accent focus:ring-accent"
                />
                <span className="text-xs text-ink font-medium leading-snug">
                  Enable Employee Corner (Profile, Attendance, Salary Slips, Experience Letters)
                </span>
              </label>

              {/* Initial Company Admin */}
              <div className="space-y-3 pt-2 border-t border-line">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Initial Company Admin
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Admin Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={onboardForm.adminName}
                      onChange={(e) =>
                        setOnboardForm((prev) => ({ ...prev, adminName: e.target.value }))
                      }
                      placeholder="Jane Doe"
                      className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Admin Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={onboardForm.adminEmail}
                      onChange={(e) =>
                        setOnboardForm((prev) => ({ ...prev, adminEmail: e.target.value }))
                      }
                      placeholder="jane@acme.com"
                      className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Admin Phone (optional)
                    </label>

                    <input
                      type="tel"
                      value={onboardForm.adminPhone}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, "");

                        setOnboardForm((prev) => ({ ...prev, adminPhone: value }));
                      }}
                      onBlur={() => {
                        const phone = onboardForm.adminPhone.trim();
                        const isValid = /^[6-9]\d{9}$/.test(phone);

                        setOnboardErrors((prev) => ({
                          ...prev,
                          adminPhone:
                            phone && !isValid
                              ? "Please enter a valid 10-digit mobile number."
                              : "",
                        }));
                      }}
                      maxLength={10}
                      placeholder="9876543210"
                      className={`w-full px-3 py-2 rounded-lg bg-surface-subtle border text-sm text-ink focus:outline-hidden focus:border-accent ${onboardErrors.adminPhone ? "border-red-500" : "border-line"
                        }`}
                    />

                    {onboardErrors.adminPhone && (
                      <p className="text-xs text-red-500 mt-1">
                        {onboardErrors.adminPhone}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Admin Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showOnboardPassword ? 'text' : 'password'}
                        required
                        value={onboardForm.adminPassword}
                        onChange={(e) =>
                          setOnboardForm((prev) => ({ ...prev, adminPassword: e.target.value }))
                        }
                        placeholder="Min 12 chars, mixed case, digit & symbol"
                        className="w-full pl-3 pr-9 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOnboardPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                        aria-label="Toggle password visibility"
                      >
                        {showOnboardPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {onboardForm.adminPassword.length > 0 && (
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-muted">Password Strength</span>
                      <span className="font-semibold text-ink">
                        {onboardPasswordState.strengthLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                      {onboardPasswordState.rules.map((r) => (
                        <div
                          key={r.id}
                          className={r.satisfied ? 'text-emerald-700 font-medium' : 'text-muted'}
                        >
                          {r.satisfied ? '✓ ' : '• '}
                          {r.label}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsOnboardOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={onboardSubmitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-brand hover:bg-brand-hover text-white disabled:opacity-50 cursor-pointer"
                >
                  {onboardSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Create Company</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Company Detail & Management Slide-Over Inspector Drawer */}
      {selectedCompanyId && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex justify-end"
          onClick={() => setSelectedCompanyId(null)}
        >
          <div
            className="fixed inset-y-0 right-0 w-full max-w-2xl crest-drawer flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Drawer Header */}
            <div className="shrink-0 px-6 py-4 bg-surface-subtle/90 border-b border-line flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-accent-soft border border-[#A8245B]/45 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4 text-[#F5B7D0]" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-ink truncate">
                    {detailData?.company.name || 'Company Inspector'}
                  </h2>
                  {detailData?.company && (
                    <p className="text-xs text-muted font-mono truncate">
                      /{detailData.company.slug} &bull; {detailData.projectCount} projects
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {detailData?.company && <StatusBadge status={detailData.company.status} />}
                <button
                  type="button"
                  onClick={() => setSelectedCompanyId(null)}
                  className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
                  aria-label="Close drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Internal Tab Bar */}
            <div className="shrink-0 px-6 pt-3 border-b border-line bg-surface flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDrawerTab('overview')}
                className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  drawerTab === 'overview'
                    ? 'border-[#A8245B] text-ink'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                Overview &amp; Access
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('admins')}
                className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                  drawerTab === 'admins'
                    ? 'border-[#A8245B] text-ink'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                <span>Company Admins</span>
                {detailData && (
                  <span className="px-1.5 py-0.5 rounded-full bg-surface-subtle border border-line text-[10px] tabular-nums text-muted">
                    {detailData.admins.length}
                  </span>
                )}
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {detailLoading ? (
                <div className="py-16 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-accent" />
                </div>
              ) : detailError ? (
                <div className="p-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-center space-y-2">
                  <p className="text-sm font-medium text-rose-300">{detailError}</p>
                  <button
                    type="button"
                    onClick={() => openCompanyDetail(selectedCompanyId)}
                    className="crest-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : detailData ? (
                drawerTab === 'overview' ? (
                  <>
                    {/* Aggregate Metrics */}
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3.5 rounded-xl bg-surface-subtle border border-line">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Active Users
                        </div>
                        <div className="text-base sm:text-lg font-bold text-ink tabular-nums mt-0.5">
                          {detailData._count?.users ?? detailData.company._count?.users ?? 0}
                          <span className="text-xs font-medium text-muted">
                            {' '}
                            / {detailData.company.maxUsers != null ? detailData.company.maxUsers : '∞'}
                          </span>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-surface-subtle border border-line">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Projects
                        </div>
                        <div className="text-base sm:text-lg font-bold text-ink tabular-nums mt-0.5">
                          {detailData._count?.projects ?? detailData.projectCount ?? 0}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-surface-subtle border border-line">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Roles
                        </div>
                        <div className="text-base sm:text-lg font-bold text-ink tabular-nums mt-0.5">
                          {detailData._count?.roles ?? detailData.roles.length}
                        </div>
                      </div>
                    </div>

                    {/* Edit Metadata Form */}
                    <form
                      id="company-metadata-form"
                      onSubmit={handleSaveCompanyMetadata}
                      className="space-y-3"
                    >
                      <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                        Company Metadata
                      </h3>
                      {editMessage && (
                        <div
                          className={`p-3 rounded-xl text-xs font-medium border ${
                            editMessage.type === 'success'
                              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {editMessage.text}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">Name</label>
                          <input
                            type="text"
                            required
                            value={editForm.name}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, name: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">Slug</label>
                          <input
                            type="text"
                            required
                            value={editForm.slug}
                            onChange={(e) =>
                              setEditForm((prev) => ({
                                ...prev,
                                slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-sm font-mono text-ink focus:outline-hidden focus:border-brand"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">
                            Contact Email
                          </label>
                          <input
                            type="email"
                            value={editForm.contactEmail}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, contactEmail: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">
                            Contact Phone
                          </label>
                          <input
                            type="text"
                            value={editForm.contactPhone}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, contactPhone: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">Address</label>
                          <input
                            type="text"
                            value={editForm.address}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, address: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-ink mb-1">
                            Max Users Seat Limit
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={editForm.maxUsers}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, maxUsers: e.target.value }))
                            }
                            placeholder="Unlimited"
                            className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                        </div>
                      </div>
                    </form>

                    {/* Employee Corner Access Control */}
                    <div className="p-4 rounded-xl bg-surface-subtle border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-ink">
                            Employee Corner Access
                          </span>
                          <EmployeeCornerBadge enabled={detailData.company.employeeCornerEnabled !== false} />
                        </div>
                        <p className="text-xs text-muted">
                          Disabling immediately hides Employee Corner in the UI and blocks all /api/employee-corner/* API routes for this company.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={ecUpdatingId === detailData.company.id}
                        onClick={() => handleToggleEmployeeCorner(detailData.company)}
                        className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors shrink-0 disabled:opacity-50 ${
                          detailData.company.employeeCornerEnabled !== false
                            ? 'bg-surface hover:bg-surface-hover text-ink border-line'
                            : 'crest-btn-primary border-transparent'
                        }`}
                      >
                        {ecUpdatingId === detailData.company.id && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>
                          {detailData.company.employeeCornerEnabled !== false
                            ? 'Restrict Employee Corner'
                            : 'Enable Employee Corner'}
                        </span>
                      </button>
                    </div>

                    {/* Provisioned Roles Overview */}
                    <div className="space-y-2.5 pt-2 border-t border-line">
                      <div className="flex items-center gap-2">
                        <Shield className="w-4 h-4 text-accent" />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                          Provisioned Roles ({detailData.roles.length})
                        </h3>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {detailData.roles.map((r) => (
                          <div
                            key={r.id}
                            className="px-3 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs flex items-center gap-2"
                          >
                            <span className="font-semibold text-ink">{r.name}</span>
                            <span className="text-muted tabular-nums">Rank {r.rank}</span>
                            {r.isSystemRole && (
                              <span className="px-1.5 py-0.5 rounded bg-accent-soft text-[#F5B7D0] text-[10px] font-semibold">
                                System
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Danger Zone: Tenant Access Status */}
                    <div className="space-y-3 pt-2 border-t border-line">
                      <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                            Tenant Access Status
                          </h3>
                          <p className="text-xs text-muted mt-0.5">
                            {detailData.company.status === 'ACTIVE'
                              ? 'Active companies can log in and access their workspace.'
                              : 'Suspended companies are blocked from logging in or calling tenant APIs.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={statusUpdatingId === detailData.company.id}
                          onClick={() => handleToggleCompanyStatus(detailData.company)}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors shrink-0 ${
                            detailData.company.status === 'ACTIVE'
                              ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/35'
                              : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                          }`}
                        >
                          {statusUpdatingId === detailData.company.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : detailData.company.status === 'ACTIVE' ? (
                            <PauseCircle className="w-3.5 h-3.5" />
                          ) : (
                            <PlayCircle className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {detailData.company.status === 'ACTIVE'
                              ? 'Suspend Company'
                              : 'Activate Company'}
                          </span>
                        </button>
                      </div>

                      {confirmSuspendId === detailData.company.id && (
                        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-2 text-xs text-amber-200">
                            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              Suspending immediately blocks all users in this company from logging in or accessing data.
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmSuspendId(null)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface border border-line text-ink cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleCompanyStatus(detailData.company)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                            >
                              Confirm Suspend
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* Tab 2: Company Admins */
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2">
                          <Users className="w-4 h-4 text-accent" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                            Company Admins ({detailData.admins.length})
                          </h3>
                        </div>
                        <p className="text-xs text-muted mt-1">
                          Only Company Admins are visible at the platform level. Regular employee directories remain isolated inside the company workspace.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddAdminForm((v) => !v);
                          setAddAdminMessage(null);
                        }}
                        className="crest-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add Company Admin</span>
                      </button>
                    </div>

                    {addAdminMessage && (
                      <div
                        className={`p-3 rounded-xl text-xs font-medium border ${
                          addAdminMessage.type === 'success'
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                        }`}
                      >
                        {addAdminMessage.text}
                      </div>
                    )}

                    {showAddAdminForm && (
                      <form
                        onSubmit={handleCreateAdmin}
                        className="p-4 rounded-xl bg-surface-subtle border border-line space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required
                            value={addAdminForm.name}
                            onChange={(e) =>
                              setAddAdminForm((prev) => ({ ...prev, name: e.target.value }))
                            }
                            placeholder="Admin Full Name *"
                            className="px-3 py-2 rounded-xl bg-surface border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                          <input
                            type="email"
                            required
                            value={addAdminForm.email}
                            onChange={(e) =>
                              setAddAdminForm((prev) => ({ ...prev, email: e.target.value }))
                            }
                            placeholder="Admin Email *"
                            className="px-3 py-2 rounded-xl bg-surface border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                          <input
                            type="text"
                            value={addAdminForm.phone}
                            onChange={(e) =>
                              setAddAdminForm((prev) => ({ ...prev, phone: e.target.value }))
                            }
                            placeholder="Phone (optional)"
                            className="px-3 py-2 rounded-xl bg-surface border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                          />
                          <div className="relative">
                            <input
                              type={showAddAdminPassword ? 'text' : 'password'}
                              required
                              value={addAdminForm.password}
                              onChange={(e) =>
                                setAddAdminForm((prev) => ({ ...prev, password: e.target.value }))
                              }
                              placeholder="Password (min 12 chars) *"
                              className="w-full pl-3 pr-9 py-2 rounded-xl bg-surface border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                            />
                            <button
                              type="button"
                              onClick={() => setShowAddAdminPassword((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                            >
                              {showAddAdminPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowAddAdminForm(false)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface border border-line text-ink cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={addAdminSubmitting}
                            className="crest-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                          >
                            {addAdminSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>Create Admin</span>
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="rounded-xl border border-line overflow-hidden bg-surface-subtle/50">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="crest-table-header">
                            <th className="py-2.5 px-3">Name</th>
                            <th className="py-2.5 px-3">Email</th>
                            <th className="py-2.5 px-3">Role</th>
                            <th className="py-2.5 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {detailData.admins.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-6 px-3 text-center text-muted">
                                No designated Company Admins yet.
                              </td>
                            </tr>
                          ) : (
                            detailData.admins.map((admin) => (
                              <tr key={admin.id} className="hover:bg-surface-hover/40">
                                <td className="py-2.5 px-3 font-semibold text-ink">{admin.name}</td>
                                <td className="py-2.5 px-3 text-muted">{admin.email}</td>
                                <td className="py-2.5 px-3 text-ink">
                                  {admin.roleDefinition?.name || 'Admin'}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                      admin.isSignupCompleted
                                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                    }`}
                                  >
                                    {admin.isSignupCompleted ? 'Active' : 'Pending'}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              ) : null}
            </div>

            {/* Sticky Drawer Footer */}
            <div className="shrink-0 px-6 py-4 bg-surface-subtle/90 border-t border-line flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedCompanyId(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface hover:bg-surface-hover text-muted hover:text-ink border border-line cursor-pointer"
              >
                Close
              </button>
              {drawerTab === 'overview' && detailData && (
                <button
                  type="submit"
                  form="company-metadata-form"
                  disabled={editSaving}
                  className="crest-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {editSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Metadata</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
