import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { Project, SubProjectType } from '../types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { CEOPortfolioView } from './CEOPortfolioView.tsx';
import { PermissionGate } from '../components/PermissionGate.tsx';
import {
  FolderKanban,
  Calendar,
  UserCheck,
  AlertOctagon,
  Milestone as MilestoneIcon,
  Search,
  Filter,
  ArrowRight,
  TrendingUp,
  Briefcase,
  Plus,
  X,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Upload,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useProjectsPaginatedQuery, queryKeys, invalidateProjectQueries } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { CURRENCY_SYMBOL } from '../lib/currency.ts';
import { ProjectLogoBadge } from '../components/ProjectLogoBadge.tsx';
import { SoftSelect } from '../components/SoftSelect.tsx';
import { uploadProjectLogo } from '../utils/projectLogo.ts';

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debouncedValue;
}

interface ProjectsViewProps {
  onSelectProject: (projectId: string) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({ onSelectProject }) => {
  const { currentUser, isCEO, isProjectOwner, directory, hasPermission, canAccessBudget } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ON_TRACK' | 'AT_RISK' | 'OFF_TRACK'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortBy, setSortBy] = useState<'startDate' | 'name' | 'endDate'>('startDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Reset page to 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, pageSize, sortBy, sortOrder]);

  const {
    data: paginatedData,
    isLoading: loading,
    isFetching,
    error: projectsError,
    refetch: fetchProjects,
  } = useProjectsPaginatedQuery(currentUser?.id, {
    search: debouncedSearch,
    status: statusFilter,
    page,
    limit: pageSize,
    sortBy,
    sortOrder,
  });

  const projects = paginatedData?.projects || [];
  const pagination = paginatedData?.pagination || { total: 0, page: 1, limit: pageSize, totalPages: 1 };
  const error = projectsError ? (projectsError as Error).message : null;
  const [viewMode, setViewMode] = useState<'list' | 'ceo_portfolio'>('list');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [createSubProjects, setCreateSubProjects] = useState<Array<{ name: string; type: SubProjectType }>>([]);
  const [formData, setFormData] = useState({
    name: '',
    goal: '',
    sponsor: '',
    startDate: '',
    endDate: '',
    ownerId: '',
    plannedBudget: 0,
    contingency: 0,
  });

  const resetCreateLogoState = () => {
    setLogoUrl(null);
    setLogoUploading(false);
    setLogoError(null);
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
  };

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setCreateError(null);
    setCreateSubProjects([]);
    resetCreateLogoState();
  };

  const handleCreateLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    setLogoUploading(true);
    try {
      const uploadedUrl = await uploadProjectLogo(file);
      setLogoUrl(uploadedUrl);
    } catch (err: any) {
      setLogoError(err?.message || 'Failed to upload logo.');
    } finally {
      setLogoUploading(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || createLoading) return;

    if (formData.startDate && formData.endDate && formData.endDate < formData.startDate) {
      setCreateError('End date cannot be earlier than start date.');
      return;
    }

    const cleanedSubProjects = createSubProjects
      .map((sp) => ({ name: sp.name.trim(), type: sp.type }))
      .filter((sp) => sp.name.length > 0);
    const seenSubNames = new Set<string>();
    for (const sp of cleanedSubProjects) {
      const lower = sp.name.toLowerCase();
      if (seenSubNames.has(lower)) {
        setCreateError(`Duplicate sub-project name "${sp.name}". Please use unique names.`);
        return;
      }
      seenSubNames.add(lower);
    }

    isSubmittingRef.current = true;
    setCreateLoading(true);
    setCreateError(null);

    try {
      const payload: any = {
        name: formData.name.trim(),
        goal: formData.goal.trim(),
        sponsor: formData.sponsor.trim(),
        startDate: formData.startDate,
        endDate: formData.endDate,
        ...(canAccessBudget
          ? {
              plannedBudget: Number(formData.plannedBudget) || 0,
              contingency: Number(formData.contingency) || 0,
            }
          : {}),
        ...(isCEO && formData.ownerId ? { ownerId: formData.ownerId } : {}),
        logoUrl: logoUrl || null,
        ...(cleanedSubProjects.length > 0 ? { subProjects: cleanedSubProjects } : {}),
      };

      const res = await apiFetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to create project');
      }

      closeCreateModal();
      setFormData({
        name: '',
        goal: '',
        sponsor: '',
        startDate: '',
        endDate: '',
        ownerId: '',
        plannedBudget: 0,
        contingency: 0,
      });

      // Invalidate relevant TanStack queries
      invalidateProjectQueries(queryClient, currentUser?.id);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create project');
    } finally {
      setCreateLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleInputChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (createError) setCreateError(null);
  };

  // Server-side filtered & paginated projects
  const filteredProjects = projects;

  return (
    <div className="space-y-6 pb-20 sm:pb-24 max-w-full">
      {/* Header — title + CEO mode toggle + Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Projects
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            Active strategic initiatives, health status, and delivery schedules.
          </p>
        </div>

        {(hasPermission('add_project') || isCEO) && (
          <div className="flex items-center gap-2.5 shrink-0">
            {isCEO && (
              <div className="hidden sm:inline-flex items-center p-1 bg-surface border border-line rounded-xl gap-1">
                <button
                  id="projects-view-mode-grid"
                  onClick={() => setViewMode('list')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    viewMode === 'list'
                      ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                      : 'text-muted hover:text-ink border border-transparent'
                  }`}
                >
                  Directory
                </button>
                <button
                  id="projects-view-mode-portfolio"
                  onClick={() => setViewMode('ceo_portfolio')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 ${
                    viewMode === 'ceo_portfolio'
                      ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                      : 'text-muted hover:text-ink border border-transparent'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  Executive Portfolio
                </button>
              </div>
            )}

            <PermissionGate permission="add_project">
              <button
                id="projects-add-btn"
                onClick={() => setShowCreateModal(true)}
                className="crest-btn-primary px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Project</span>
              </button>
            </PermissionGate>
          </div>
        )}
      </div>

      {/* CEO view toggle on mobile: compact select */}
      {isCEO && (
        <SoftSelect
          className="sm:hidden w-full"
          value={viewMode}
          onChange={(val) => setViewMode(val as any)}
          options={[
            { value: 'list', label: 'Directory View' },
            { value: 'ceo_portfolio', label: 'Executive Portfolio View' },
          ]}
        />
      )}

      {isCEO && viewMode === 'ceo_portfolio' ? (
        <CEOPortfolioView onSelectProject={onSelectProject} />
      ) : (
        <>
          {/* Single-Line Responsive Top Control Header */}
          <div className="crest-surface p-3 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search input */}
            <div className="relative flex-1 min-w-0 lg:max-w-sm">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="projects-search-input"
                type="text"
                placeholder="Search projects, clients, or owners..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs sm:text-sm text-ink placeholder:text-muted focus:outline-none focus:border-brand"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
              {/* Segmented Health Filter */}
              <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-line gap-1 overflow-x-auto no-scrollbar max-w-full">
                {[
                  { key: 'ALL', label: 'All' },
                  { key: 'ON_TRACK', label: 'On Track' },
                  { key: 'AT_RISK', label: 'At Risk' },
                  { key: 'OFF_TRACK', label: 'Off Track' },
                ].map((f) => (
                  <button
                    key={f.key}
                    id={`filter-btn-${f.key.toLowerCase()}`}
                    type="button"
                    onClick={() => setStatusFilter(f.key as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      statusFilter === f.key
                        ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                        : 'text-muted hover:text-ink border border-transparent'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Sort Selector */}
              <div className="flex items-center gap-1.5">
                <SoftSelect
                  value={`${sortBy}:${sortOrder}`}
                  onChange={(val) => {
                    const [field, order] = val.split(':');
                    setSortBy(field as 'startDate' | 'name' | 'endDate');
                    setSortOrder(order as 'asc' | 'desc');
                  }}
                  aria-label="Sort projects"
                  options={[
                    { value: 'startDate:asc', label: 'Start Date (Oldest)' },
                    { value: 'startDate:desc', label: 'Start Date (Newest)' },
                    { value: 'endDate:asc', label: 'End Date (Soonest)' },
                    { value: 'name:asc', label: 'Name (A–Z)' },
                    { value: 'name:desc', label: 'Name (Z–A)' },
                  ]}
                />
              </div>
            </div>
          </div>

      {/* Loading State */}
      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="crest-surface p-5 rounded-xl animate-pulse space-y-4"
            >
              <div className="flex justify-between items-center">
                <div className="h-5 w-1/2 bg-surface-hover rounded-md" />
                <div className="h-5 w-16 bg-surface-hover rounded-full" />
              </div>
              <div className="h-3 w-3/4 bg-surface-hover rounded-md" />
              <div className="h-2 w-full bg-surface-hover rounded-full" />
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-sm flex items-center justify-between">
          <span>{error}</span>
          <button
            onClick={() => fetchProjects()}
            className="px-3 py-1 rounded-lg bg-surface border border-[#F87171] text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredProjects.length === 0 && (
        <div className="p-10 rounded-2xl bg-surface border border-line text-center space-y-3">
          <FolderKanban className="w-12 h-12 text-muted mx-auto opacity-70" />
          <h3 className="font-display text-lg font-bold text-ink">No projects found</h3>
          <p className="text-xs text-muted max-w-sm mx-auto">
            {searchQuery || statusFilter !== 'ALL'
              ? 'No projects match your search query or status filter.'
              : 'You do not have access to any projects under your current account.'}
          </p>
          {(searchQuery || statusFilter !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
              className="mt-2 text-xs font-semibold text-accent underline hover:text-brand-hover"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Projects Grid */}
      {!loading && !error && filteredProjects.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredProjects.map((project) => {
            const metrics = project.metrics!;
            const progressPct = metrics.progress;
            const healthStripClass =
              metrics.status === 'OFF_TRACK'
                ? 'bg-[#C8223A]'
                : metrics.status === 'AT_RISK'
                ? 'bg-[#D49446]'
                : 'bg-emerald-500';
            const startLabel = project.startDate
              ? new Date(project.startDate).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })
              : '—';
            const endLabel = project.endDate
              ? new Date(project.endDate).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })
              : '—';
            const subProjectsCount = project.subProjects?.length ?? 0;

            return (
              <div
                key={project.id}
                id={`project-card-${project.id}`}
                onClick={() => onSelectProject(project.id)}
                className="crest-surface rounded-xl overflow-hidden flex flex-col hover:border-brand/50 transition-all cursor-pointer group"
              >
                {/* Top 2px Health Strip */}
                <div className={`h-[2px] w-full ${healthStripClass}`} />

                {/* Zone 1: Identity */}
                <div className="p-5 pb-3 space-y-2.5 flex-1">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <ProjectLogoBadge
                        name={project.name}
                        logoUrl={project.logoUrl}
                        sizeClass="w-10 h-10"
                        imageContainerClass="h-10 max-w-[96px] px-2 py-1"
                        roundedClass="rounded-xl"
                        textClass="text-xs"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm sm:text-base font-bold text-ink group-hover:text-accent transition-colors leading-snug break-words">
                          {project.name}
                        </h3>
                        <p className="text-xs text-muted leading-snug break-words mt-0.5">
                          {project.sponsor || 'Internal Initiative'}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <StatusBadge
                        status={metrics.status}
                        isOverridden={metrics.isOverridden}
                        size="sm"
                      />
                    </div>
                  </div>

                  {project.goal && (
                    <p className="text-xs text-muted line-clamp-2 leading-relaxed">
                      {project.goal}
                    </p>
                  )}
                </div>

                {/* Zone 2: Progress & Schedule */}
                <div className="px-5 pb-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-muted font-medium">Completion</span>
                    <span className="font-bold text-ink">{progressPct}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden border border-line/70">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.max(0, progressPct))}%`,
                        background: 'linear-gradient(90deg, #A8245B 0%, #D49446 100%)',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-subtle border border-line text-[11px] text-muted tabular-nums">
                      <Calendar className="w-3 h-3 text-accent" />
                      {startLabel} – {endLabel}
                    </span>
                    {metrics.hasCriticalIssueOpen && (
                      <span className="inline-flex items-center gap-1 text-rose-400 font-semibold text-[11px]">
                        <AlertOctagon className="w-3.5 h-3.5" />
                        Crit Issue
                      </span>
                    )}
                  </div>
                </div>

                {/* Zone 3: Footer Meta */}
                <div className="px-5 py-3 border-t border-line bg-surface-subtle/40 flex items-center justify-between text-xs text-muted">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={
                        project.owner?.avatarUrl ||
                        `https://api.dicebear.com/7.x/initials/svg?seed=${project.owner?.name || 'Owner'}`
                      }
                      alt={project.owner?.name}
                      className="w-5 h-5 rounded-full border border-line shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <span className="font-medium text-ink truncate max-w-[120px]">
                      {project.owner?.name || 'Unassigned'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                    {subProjectsCount > 0 && (
                      <span className="text-[11px] text-muted">
                        {subProjectsCount} {subProjectsCount === 1 ? 'module' : 'modules'}
                      </span>
                    )}
                    {metrics.nextMilestone && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted truncate max-w-[100px]">
                        <MilestoneIcon className="w-3 h-3 text-accent shrink-0" />
                        {metrics.nextMilestone.title}
                      </span>
                    )}
                    <ArrowRight className="w-3.5 h-3.5 text-muted group-hover:text-ink group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Bar */}
      {!loading && pagination.total > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-line text-xs text-muted">
          <div className="flex items-center gap-2">
            <span>
              Showing{' '}
              <strong className="text-ink">
                {Math.min((page - 1) * pageSize + 1, pagination.total)}
              </strong>{' '}
              to{' '}
              <strong className="text-ink">
                {Math.min(page * pageSize, pagination.total)}
              </strong>{' '}
              of <strong className="text-ink">{pagination.total}</strong> initiatives
            </span>
            {isFetching && !loading && (
              <span className="text-[10px] text-accent font-semibold animate-pulse">
                Updating...
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span>Show:</span>
              <SoftSelect
                value={String(pageSize)}
                onChange={(val) => setPageSize(Number(val))}
                className="[&>button]:py-1 [&>button]:px-2.5 [&>button]:rounded-lg"
                options={[
                  { value: '10', label: '10' },
                  { value: '25', label: '25' },
                  { value: '50', label: '50' },
                ]}
              />
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="px-2 font-medium text-ink">
                Page {page} of {pagination.totalPages}
              </span>

              <button
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={page >= pagination.totalPages}
                className="p-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Create Project Modal */}
      {/* Create Project Slide-Over Drawer */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="fixed inset-y-0 right-0 w-full max-w-xl crest-drawer flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Drawer Header */}
            <div className="shrink-0 flex items-center justify-between px-6 py-4 bg-surface-subtle/90 border-b border-line">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-ink">Create New Project</h2>
                <p className="text-xs text-muted mt-0.5">
                  Configure initiative scope, timeline, owner, and modules.
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <form
              id="create-project-form"
              onSubmit={handleCreateProject}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {createError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              {/* Project Logo (Optional) */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-2">
                  Project Logo <span className="font-normal normal-case">(Optional)</span>
                </label>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleCreateLogoFileChange}
                  className="hidden"
                />
                <div className="flex items-center gap-3.5">
                  {logoUrl ? (
                    <ProjectLogoBadge
                      name={formData.name || 'Project'}
                      logoUrl={logoUrl}
                      sizeClass="w-14 h-14"
                      imageContainerClass="h-14 max-w-[160px] px-2 py-1"
                      roundedClass="rounded-xl"
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={logoUploading}
                      onClick={() => logoInputRef.current?.click()}
                      className="w-14 h-14 rounded-xl border border-dashed border-line bg-surface-subtle hover:border-brand text-muted hover:text-ink flex flex-col items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {logoUploading ? (
                        <Loader2 className="w-5 h-5 animate-spin text-accent" />
                      ) : (
                        <Upload className="w-5 h-5" />
                      )}
                    </button>
                  )}
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        disabled={logoUploading}
                        onClick={() => logoInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {logoUploading ? 'Uploading...' : logoUrl ? 'Change Logo' : 'Upload Logo'}
                      </button>
                      {logoUrl && !logoUploading && (
                        <button
                          type="button"
                          onClick={resetCreateLogoState}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-300 flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-muted">
                      PNG, JPEG, or WebP up to 2 MB (resized to 256×256).
                    </p>
                    {logoError && (
                      <p className="text-xs text-rose-400 font-medium">{logoError}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Project Name */}
              <div>
                <label htmlFor="project-name" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                  Project Name <span className="text-accent">*</span>
                </label>
                <input
                  id="project-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                  placeholder="e.g., Website Redesign 2026"
                  required
                  maxLength={150}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
                />
              </div>

              {/* Goal */}
              <div>
                <label htmlFor="project-goal" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                  Strategic Goal <span className="text-accent">*</span>
                </label>
                <textarea
                  id="project-goal"
                  value={formData.goal}
                  onChange={(e) => handleInputChange('goal', e.target.value)}
                  placeholder="Describe the strategic objective and desired outcomes..."
                  required
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand resize-y"
                />
              </div>

              {/* Client */}
              <div>
                <label htmlFor="project-sponsor" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                  Client <span className="text-accent">*</span>
                </label>
                <input
                  id="project-sponsor"
                  type="text"
                  value={formData.sponsor}
                  onChange={(e) => handleInputChange('sponsor', e.target.value)}
                  placeholder="e.g., Acme Corp or Eleanor Foley"
                  required
                  maxLength={150}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
                />
              </div>

              {/* Dates Row (2-column) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="project-start" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Start Date <span className="text-accent">*</span>
                  </label>
                  <input
                    id="project-start"
                    type="date"
                    value={formData.startDate}
                    onChange={(e) => handleInputChange('startDate', e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
                <div>
                  <label htmlFor="project-end" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    End Date <span className="text-accent">*</span>
                  </label>
                  <input
                    id="project-end"
                    type="date"
                    value={formData.endDate}
                    onChange={(e) => handleInputChange('endDate', e.target.value)}
                    required
                    min={formData.startDate || undefined}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand"
                  />
                </div>
              </div>

              {/* Owner Selection (CEO only) */}
              {isCEO && (
                <div>
                  <label htmlFor="project-owner" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                    Project Owner <span className="font-normal normal-case">(optional)</span>
                  </label>
                  <SoftSelect
                    id="project-owner"
                    value={formData.ownerId}
                    onChange={(val) => handleInputChange('ownerId', val)}
                    className="w-full [&>button]:py-2.5 [&>button]:text-sm"
                    options={[
                      { value: '', label: 'I will be the owner (default)' },
                      ...directory.map((user) => ({
                        value: user.id,
                        label: `${user.name} (${user.roleDefinition?.name || user.role})`,
                      })),
                    ]}
                  />
                </div>
              )}

              {/* Budget Section (2-column, restricted to CEO, HR, CTO, view_budget) */}
              {canAccessBudget && (
                <div className="pt-3 border-t border-line space-y-3">
                  <h3 className="font-semibold text-xs uppercase tracking-wider text-muted flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-accent" />
                    Budget (Optional)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="project-budget" className="block text-xs font-semibold text-ink mb-1.5">
                        Planned Budget ({CURRENCY_SYMBOL})
                      </label>
                      <input
                        id="project-budget"
                        type="number"
                        value={formData.plannedBudget}
                        onChange={(e) => handleInputChange('plannedBudget', e.target.value)}
                        min={0}
                        max={100000000}
                        step={1000}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="project-contingency" className="block text-xs font-semibold text-ink mb-1.5">
                        Contingency ({CURRENCY_SYMBOL})
                      </label>
                      <input
                        id="project-contingency"
                        type="number"
                        value={formData.contingency}
                        onChange={(e) => handleInputChange('contingency', e.target.value)}
                        min={0}
                        max={100000000}
                        step={1000}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-brand tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-Projects / Modules (Optional) */}
              <div className="space-y-3 pt-3 border-t border-line">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
                      Sub-Projects / Modules <span className="font-normal normal-case">(Optional)</span>
                    </label>
                    <p className="text-[11px] text-muted mt-0.5">
                      Add apps, dashboards, or services to categorize project issues.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={createSubProjects.length >= 20}
                    onClick={() =>
                      setCreateSubProjects((prev) => [...prev, { name: '', type: 'APP' }])
                    }
                    className="px-3 py-1.5 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink flex items-center gap-1 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5 text-accent" />
                    Add Module
                  </button>
                </div>

                {createSubProjects.length > 0 && (
                  <div className="space-y-2">
                    {createSubProjects.map((sp, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={100}
                          value={sp.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCreateSubProjects((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, name: val } : item))
                            );
                          }}
                          placeholder="e.g., Customer App or Admin Dashboard"
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs sm:text-sm text-ink placeholder:text-muted/60 focus:outline-hidden focus:border-brand"
                        />
                        <SoftSelect
                          value={sp.type}
                          onChange={(val) => {
                            const nextType = val as SubProjectType;
                            setCreateSubProjects((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, type: nextType } : item))
                            );
                          }}
                          className="shrink-0 [&>button]:px-2.5 [&>button]:py-2 [&>button]:text-xs [&>button]:sm:text-sm"
                          options={[
                            { value: 'APP', label: 'App' },
                            { value: 'DASHBOARD', label: 'Dashboard' },
                            { value: 'WEB', label: 'Web' },
                            { value: 'API', label: 'API' },
                            { value: 'OTHER', label: 'Other' },
                          ]}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCreateSubProjects((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-2 rounded-lg text-muted hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
                          title="Remove sub-project"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>

            {/* Sticky Bottom Submit Footer */}
            <div className="shrink-0 flex justify-end gap-2.5 px-6 py-4 border-t border-line bg-surface-subtle/90">
              <button
                type="button"
                onClick={closeCreateModal}
                disabled={createLoading}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted hover:text-ink bg-surface hover:bg-surface-hover border border-line transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-project-form"
                disabled={createLoading || logoUploading}
                className="crest-btn-primary px-5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {createLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {createLoading ? 'Creating...' : logoUploading ? 'Uploading Logo...' : 'Create Project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
