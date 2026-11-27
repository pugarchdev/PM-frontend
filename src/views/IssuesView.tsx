import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch, apiUrl } from '../lib/api.ts';
import { useDebounce } from '../lib/useDebounce.ts';
import {
  useIssuesQuery,
  useIssuesSummaryQuery,
  useProjectsMinimalQuery,
  useProjectSubProjectsQuery,
  queryKeys,
  invalidateProjectQueries,
  invalidateIssueQueries,
} from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { Issue, Project, IssueAttachment } from '../types.ts';
import { SeverityBadge } from '../components/StatusBadge.tsx';
import { RaiseIssueModal } from '../components/RaiseIssueModal.tsx';
import { IssueEvidenceViewer } from '../components/IssueEvidenceViewer.tsx';
import {
  AlertCircle,
  Plus,
  Filter,
  CheckCircle2,
  Clock,
  AlertOctagon,
  ArrowRight,
  X,
  Search,
  Paperclip,
  FileText,
  FileSpreadsheet,
  FileImage,
  File as FileIcon,
  ChevronDown,
  ChevronUp,
  Trash2,
  Edit2,
} from 'lucide-react';

interface IssuesViewProps {
  onSelectProject: (projectId: string, initialTab?: string) => void;
}

export const IssuesView: React.FC<IssuesViewProps> = ({ onSelectProject }) => {
  const { currentUser, isCEO, isProjectOwner } = useAuth();

  // Filters
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [stateFilter, setStateFilter] = useState<string>('OPEN');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [selectedSubProjectId, setSelectedSubProjectId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [editingIssue, setEditingIssue] = useState<Issue | null>(null);

  const { data: projectSubProjects = [] } = useProjectSubProjectsQuery(
    selectedProjectId !== 'ALL' ? selectedProjectId : undefined,
    currentUser?.id
  );

  const {
    data: issues = [],
    isLoading: loading,
    error: issuesError,
    refetch: fetchIssues,
  } = useIssuesQuery(currentUser?.id, {
    severity: severityFilter,
    state: stateFilter,
    projectId: selectedProjectId,
    subProjectId: selectedProjectId !== 'ALL' ? selectedSubProjectId : 'ALL',
    search: debouncedSearch,
  });

  const {
    data: issueSummary,
    isLoading: summaryLoading,
  } = useIssuesSummaryQuery(currentUser?.id, selectedProjectId === 'ALL' ? undefined : selectedProjectId);

  const {
    data: projects = [],
  } = useProjectsMinimalQuery(currentUser?.id);

  const error = issuesError ? (issuesError as Error).message : null;

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, severityFilter, stateFilter, selectedProjectId]);

  const activeMobileFilterCount =
    (stateFilter !== 'OPEN' ? 1 : 0) +
    (severityFilter !== 'ALL' ? 1 : 0) +
    (selectedProjectId !== 'ALL' ? 1 : 0);

  // Modals & Toast
  const [showRaiseModal, setShowRaiseModal] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<{ issueId: string; attachment: IssueAttachment } | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenIssueId, setReopenIssueId] = useState<string | null>(null);
  const [reopenComment, setReopenComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [toastMessage, setToastMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const showToast = (type: 'error' | 'success', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleCloseIssue = async (issueId: string) => {
    try {
      const targetIssue = issues.find((i) => i.id === issueId);
      const res = await apiFetch(`/api/issues/${issueId}/close`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to close issue');
      showToast('success', 'Issue closed.');
      invalidateIssueQueries(queryClient, currentUser?.id, targetIssue?.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, targetIssue?.projectId, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  const handleReopenIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenComment.trim()) {
      showToast('error', 'A comment explaining the reason is strictly required when reopening an issue.');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const targetIssue = issues.find((i) => i.id === reopenIssueId);
      const res = await apiFetch(`/api/issues/${reopenIssueId}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: reopenComment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reopen issue');

      showToast('success', 'Issue reopened.');
      setShowReopenModal(false);
      setReopenComment('');
      setReopenIssueId(null);
      invalidateIssueQueries(queryClient, currentUser?.id, targetIssue?.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, targetIssue?.projectId, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const [deletingIssueId, setDeletingIssueId] = useState<string | null>(null);

  const handleDeleteIssue = async (issue: Issue) => {
    const attCount = issue.attachments?.length || 0;
    const confirmMsg =
      attCount > 0
        ? `Are you sure you want to permanently delete this issue and its ${attCount} image/document attachment(s)?\n\nThis will also permanently delete the files from Cloudinary storage.`
        : `Are you sure you want to permanently delete this issue?`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    try {
      setDeletingIssueId(issue.id);
      const res = await apiFetch(`/api/issues/${issue.id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete issue');
      }

      showToast('success', 'Issue and evidence files deleted permanently from cloud storage.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete issue');
    } finally {
      setDeletingIssueId(null);
    }
  };

  const handleDeleteAttachment = async (issueId: string, attachmentId: string) => {
    try {
      const res = await apiFetch(`/api/issues/${issueId}/attachments/${attachmentId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete attachment');
      }
      setSelectedEvidence(null);
      showToast('success', 'Attachment deleted permanently from cloud storage.');
      invalidateIssueQueries(queryClient, currentUser?.id);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete attachment');
    }
  };

  // If server-side filtered, issues already match; ensure client fallback match if needed
  const filteredIssues = issues;
  const totalPages = Math.ceil(filteredIssues.length / pageSize) || 1;
  const paginatedIssues = filteredIssues.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-5 sm:space-y-6 pb-20 sm:pb-24 max-w-full overflow-hidden sm:overflow-visible">
      {/* Toast */}
      {toastMessage && (
        <div
          className={`fixed top-16 right-4 left-4 sm:left-auto z-50 p-4 rounded-2xl shadow-lg border max-w-md animate-in slide-in-from-top-2 text-xs flex items-center justify-between gap-3 ${
            toastMessage.type === 'error'
              ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]'
              : 'bg-[#EBF2EB] text-[#2D5A34] border-[#C4D9C5]'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMessage.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#B3261E] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#2D5A34] shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header — title + action */}
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-ink tracking-tight">
            Issues
          </h1>
          <p className="text-xs lg:text-sm text-muted mt-0.5 break-words">
            Events that have already occurred and require operational response.
          </p>
        </div>

        <button
          id="raise-issue-main-btn"
          onClick={() => setShowRaiseModal(true)}
          className="shrink-0 px-3.5 py-2 sm:px-4 lg:py-2 rounded-xl bg-brand hover:bg-brand-hover active:scale-95 text-white text-xs lg:text-sm font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[36px] sm:min-h-[44px] transition-all"
        >
          <Plus className="w-4 h-4" />
          <span className="sm:hidden">Raise</span>
          <span className="hidden sm:inline">Raise Issue</span>
        </button>
      </div>

      {/* Decoupled Issue Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-white border border-line shadow-2xs">
          <div className="text-[11px] font-bold text-muted uppercase tracking-wider">Total Issues</div>
          <div className="text-xl sm:text-2xl font-display font-bold text-ink mt-0.5">
            {summaryLoading ? '...' : issueSummary?.total ?? 0}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white border border-line shadow-2xs">
          <div className="text-[11px] font-bold text-brand-hover uppercase tracking-wider flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-accent" /> Active / Open
          </div>
          <div className="text-xl sm:text-2xl font-display font-bold text-accent mt-0.5">
            {summaryLoading ? '...' : issueSummary?.openCount ?? 0}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white border border-line shadow-2xs">
          <div className="text-[11px] font-bold text-[#991B1B] uppercase tracking-wider flex items-center gap-1">
            <AlertOctagon className="w-3.5 h-3.5 text-[#B3261E]" /> Critical Severity
          </div>
          <div className="text-xl sm:text-2xl font-display font-bold text-[#B3261E] mt-0.5">
            {summaryLoading ? '...' : issueSummary?.criticalCount ?? 0}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white border border-line shadow-2xs">
          <div className="text-[11px] font-bold text-[#2D5A34] uppercase tracking-wider flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#2D5A34]" /> Resolved / Closed
          </div>
          <div className="text-xl sm:text-2xl font-display font-bold text-[#2D5A34] mt-0.5">
            {summaryLoading ? '...' : issueSummary?.closedCount ?? 0}
          </div>
        </div>
      </div>

      {/* Filters & Controls */}
      <div className="space-y-2.5 sm:space-y-3">
        {/* Row 1: Search input + FILTERS button on mobile */}
        <div className="flex flex-row items-center gap-2 sm:gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-muted absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="issues-search-input"
              type="text"
              placeholder="Search issues, summaries..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 sm:pl-10 pr-3 sm:pr-4 py-2 sm:py-2.5 rounded-full bg-white border border-line-strong text-xs sm:text-sm text-ink placeholder-muted focus:outline-none focus:border-accent shadow-2xs min-h-[36px] sm:min-h-[44px]"
            />
          </div>

          {/* FILTERS button — mobile only */}
          <button
            type="button"
            id="issues-mobile-filters-btn"
            onClick={() => setShowMobileFilters((prev) => !prev)}
            className={`sm:hidden shrink-0 px-3.5 py-2 rounded-full border text-xs font-bold transition-all min-h-[36px] cursor-pointer flex items-center gap-1.5 shadow-2xs ${
              showMobileFilters || activeMobileFilterCount > 0
                ? 'bg-accent text-white border-accent'
                : 'bg-white text-ink border-line-strong hover:bg-surface-subtle'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>FILTERS</span>
            {activeMobileFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-white text-accent text-[10px] font-bold flex items-center justify-center -mr-0.5">
                {activeMobileFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Compact Mobile Filter Panel */}
        {showMobileFilters && (
          <div className="sm:hidden p-3.5 rounded-2xl bg-white border border-line-strong shadow-xs space-y-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <span className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-accent" />
                Filter Issues
              </span>
              {activeMobileFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStateFilter('OPEN');
                    setSeverityFilter('ALL');
                    setSelectedProjectId('ALL');
                  }}
                  className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                >
                  Reset all
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {/* Status Filter */}
              <div>
                <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                  Status
                </label>
                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-canvas text-xs font-semibold text-ink focus:outline-none focus:border-accent min-h-[38px] cursor-pointer"
                >
                  <option value="OPEN">Active Issues</option>
                  <option value="CLOSED">Closed Issues</option>
                  <option value="ALL">All Status</option>
                </select>
              </div>

              {/* Severity Filter */}
              <div>
                <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                  Severity
                </label>
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-canvas text-xs font-semibold text-ink focus:outline-none focus:border-accent min-h-[38px] cursor-pointer"
                >
                  <option value="ALL">All Severity Levels</option>
                  <option value="Critical">Critical</option>
                  <option value="Major">Major</option>
                  <option value="Minor">Minor</option>
                </select>
              </div>

              {/* Project Filter */}
              <div>
                <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                  Project
                </label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => {
                    setSelectedProjectId(e.target.value);
                    setSelectedSubProjectId('ALL');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-canvas text-xs font-semibold text-ink focus:outline-none focus:border-accent min-h-[38px] cursor-pointer"
                >
                  <option value="ALL">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedProjectId !== 'ALL' && projectSubProjects.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                    Sub-Project
                  </label>
                  <select
                    value={selectedSubProjectId}
                    onChange={(e) => setSelectedSubProjectId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-line-strong bg-canvas text-xs font-semibold text-ink focus:outline-none focus:border-accent min-h-[38px] cursor-pointer"
                  >
                    <option value="ALL">All Sub-Projects</option>
                    {projectSubProjects.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name} ({sp.type})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Desktop: pill chips */}
        <div className="hidden sm:flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {/* State */}
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-full border border-line shrink-0">
            <button
              onClick={() => setStateFilter('OPEN')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                stateFilter === 'OPEN' ? 'bg-accent text-white shadow-2xs' : 'text-muted'
              }`}
            >
              Active
            </button>
            <button
              onClick={() => setStateFilter('CLOSED')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                stateFilter === 'CLOSED' ? 'bg-accent text-white shadow-2xs' : 'text-muted'
              }`}
            >
              Closed
            </button>
            <button
              onClick={() => setStateFilter('ALL')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                stateFilter === 'ALL' ? 'bg-accent text-white shadow-2xs' : 'text-muted'
              }`}
            >
              All
            </button>
          </div>

          {/* Severity */}
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-full border border-line shrink-0">
            {['ALL', 'Critical', 'Major', 'Minor'].map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                  severityFilter === sev ? 'bg-accent text-white shadow-2xs' : 'text-muted'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          {/* Project dropdown */}
          <select
            value={selectedProjectId}
            onChange={(e) => {
              setSelectedProjectId(e.target.value);
              setSelectedSubProjectId('ALL');
            }}
            className="px-3.5 py-1.5 rounded-full border border-line-strong bg-white text-xs font-medium text-ink focus:outline-none min-h-[44px] shrink-0 cursor-pointer"
          >
            <option value="ALL">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {/* Sub-Project dropdown when a project is selected */}
          {selectedProjectId !== 'ALL' && projectSubProjects.length > 0 && (
            <select
              value={selectedSubProjectId}
              onChange={(e) => setSelectedSubProjectId(e.target.value)}
              className="px-3.5 py-1.5 rounded-full border border-line-strong bg-white text-xs font-medium text-ink focus:outline-none min-h-[44px] shrink-0 cursor-pointer"
            >
              <option value="ALL">All Sub-Projects</option>
              {projectSubProjects.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.type})
                </option>
              ))}
            </select>
          )}

          {/* Page size dropdown */}
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="px-3.5 py-1.5 rounded-full border border-line-strong bg-white text-xs font-medium text-ink focus:outline-none min-h-[44px] shrink-0 cursor-pointer ml-auto"
          >
            <option value={10}>10 / page</option>
            <option value={20}>20 / page</option>
            <option value={50}>50 / page</option>
          </select>
        </div>
      </div>

      {/* Loading state */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="p-5 rounded-2xl bg-white/70 border border-line animate-pulse space-y-2.5"
            >
              <div className="h-4 w-1/3 bg-surface-hover rounded-md" />
              <div className="h-3 w-3/4 bg-surface-hover rounded-md" />
            </div>
          ))}
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => fetchIssues()} className="px-3 py-1 bg-white rounded-lg text-xs font-semibold">
            Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredIssues.length === 0 && (
        <div className="p-10 rounded-2xl bg-white border border-line text-center space-y-3">
          <CheckCircle2 className="w-12 h-12 text-[#526E55] mx-auto opacity-80" />
          <h3 className="font-display text-lg font-bold text-ink">No issues found</h3>
          <p className="text-xs text-muted max-w-sm mx-auto">
            {searchQuery || severityFilter !== 'ALL' || stateFilter !== 'OPEN'
              ? 'No issues match your current filters.'
              : 'All systems operational. No active issues recorded.'}
          </p>
        </div>
      )}

      {/* Issues List */}
      {!loading && !error && filteredIssues.length > 0 && (
        <div className="space-y-3">
          {paginatedIssues.map((issue) => {
            const isClosed = issue.state === 'Closed';
            const canManageIssue =
              isCEO ||
              (isProjectOwner &&
                (issue.project?.ownerId === currentUser?.id ||
                  issue.raisedBy === currentUser?.id ||
                  issue.ownerId === currentUser?.id)) ||
              issue.raisedBy === currentUser?.id ||
              issue.ownerId === currentUser?.id;
            return (
              <div
                key={issue.id}
                id={`issue-item-${issue.id}`}
                className="p-5 rounded-2xl bg-white border border-line shadow-xs hover:border-line-strong transition-all space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        onClick={() => onSelectProject(issue.projectId, 'issues')}
                        className="text-xs font-semibold text-muted bg-surface-subtle hover:bg-surface-hover px-2.5 py-0.5 rounded-full cursor-pointer transition-colors"
                      >
                        {issue.project?.name}
                      </span>
                      {issue.subProject && (
                        <span className="text-[11px] font-semibold text-accent bg-accent-soft border border-accent-border px-2.5 py-0.5 rounded-full">
                          {issue.subProject.name}
                        </span>
                      )}
                      <SeverityBadge severity={issue.severity} />
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                          isClosed ? 'bg-gray-100 text-gray-600' : 'bg-accent-soft text-accent'
                        }`}
                      >
                        {issue.state}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted bg-surface-subtle border border-line px-2 py-0.5 rounded-full">
                        {issue.assignee ? (
                          <>
                            <img
                              src={
                                issue.assignee.avatarUrl ||
                                `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(issue.assignee.name)}`
                              }
                              alt={issue.assignee.name}
                              className="w-3.5 h-3.5 rounded-full"
                            />
                            <span>{issue.assignee.name}</span>
                          </>
                        ) : (
                          <span className="text-muted">Unassigned</span>
                        )}
                      </span>
                    </div>

                    <h4 className="font-display font-bold text-base text-ink leading-snug">
                      {issue.title}
                    </h4>

                    <p className="text-xs text-muted leading-relaxed">{issue.detail}</p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canManageIssue && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingIssue(issue);
                          setShowRaiseModal(true);
                        }}
                        className="p-2 rounded-full text-muted hover:text-accent hover:bg-surface-subtle active:scale-95 transition-all cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
                        title="Edit issue"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    {isClosed && canManageIssue ? (
                      <button
                        onClick={() => {
                          setReopenIssueId(issue.id);
                          setShowReopenModal(true);
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink min-h-[40px] cursor-pointer"
                      >
                        Reopen Issue
                      </button>
                    ) : !isClosed && canManageIssue ? (
                      <button
                        onClick={() => handleCloseIssue(issue.id)}
                        className="px-3.5 py-1.5 rounded-full bg-[#EBF2EB] hover:bg-surface-hover text-xs font-semibold text-[#2D5A34] min-h-[40px] cursor-pointer"
                      >
                        Close Issue
                      </button>
                    ) : null}

                    {canManageIssue && (
                      <button
                        onClick={() => handleDeleteIssue(issue)}
                        disabled={deletingIssueId === issue.id}
                        className="p-2 rounded-full text-[#991B1B] hover:bg-[#FEE2E2] active:scale-95 transition-all cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0 disabled:opacity-50"
                        title="Delete issue and files from Cloudinary"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Steps to Reproduce */}
                {issue.stepsToReproduce && (
                  <div className="bg-surface-subtle border border-line rounded-xl p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-muted uppercase text-[10px] tracking-wider">
                        Steps to Reproduce
                      </span>
                      {issue.stepsToReproduce.length > 180 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSteps((prev) => ({
                              ...prev,
                              [issue.id]: !prev[issue.id],
                            }))
                          }
                          className="text-[11px] font-semibold text-accent hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          {expandedSteps[issue.id] ? (
                            <>
                              <span>Show less</span>
                              <ChevronUp className="w-3 h-3" />
                            </>
                          ) : (
                            <>
                              <span>Show all</span>
                              <ChevronDown className="w-3 h-3" />
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p
                      className={`font-mono text-[12px] text-ink-secondary whitespace-pre-wrap leading-relaxed ${
                        !expandedSteps[issue.id] && issue.stepsToReproduce.length > 180
                          ? 'line-clamp-3'
                          : ''
                      }`}
                    >
                      {issue.stepsToReproduce}
                    </p>
                  </div>
                )}

                {/* Proof / Evidence Attachments */}
                {issue.attachments && issue.attachments.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <span className="font-bold text-muted uppercase text-[10px] tracking-wider block">
                      Proof / Evidence ({issue.attachments.length}):
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {issue.attachments.map((att) => {
                        const isImg = att.fileType === 'IMAGE' || att.mimeType.startsWith('image/');
                        return (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => setSelectedEvidence({ issueId: issue.id, attachment: att })}
                            className="group flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-line bg-surface-subtle hover:bg-surface-hover hover:border-accent/60 cursor-pointer transition-all text-xs"
                            title={`View or download ${att.fileName}`}
                          >
                            {isImg ? (
                              <img
                                src={apiUrl(`/api/issues/${issue.id}/attachments/${att.id}`)}
                                alt={att.fileName}
                                className="w-7 h-7 rounded-md object-cover border border-line-strong shrink-0"
                                onError={(e) => {
                                  (e.target as HTMLElement).style.display = 'none';
                                }}
                              />
                            ) : att.fileName.endsWith('.pdf') ? (
                              <FileText className="w-4 h-4 text-red-600 shrink-0" />
                            ) : att.fileName.endsWith('.xls') || att.fileName.endsWith('.xlsx') ? (
                              <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <Paperclip className="w-4 h-4 text-accent shrink-0" />
                            )}
                            <div className="text-left">
                              <span className="font-medium text-ink truncate max-w-[130px] block group-hover:text-accent">
                                {att.fileName}
                              </span>
                              <span className="text-[10px] text-muted">
                                {(att.fileSize / 1024).toFixed(0)} KB &bull; Preview
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {issue.reopenComment && (
                  <div className="text-xs text-muted bg-surface-subtle p-2.5 rounded-xl border border-line">
                    <strong>Reopened with reason:</strong> {issue.reopenComment}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-muted pt-2 border-t border-line">
                  <span>
                    Raised by {issue.raiser?.name || 'team'} on{' '}
                    {new Date(issue.raisedAt).toLocaleDateString()}
                  </span>
                  <button
                    onClick={() => onSelectProject(issue.projectId, 'issues')}
                    className="text-accent hover:underline font-semibold flex items-center gap-1"
                  >
                    View in Project <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filteredIssues.length > pageSize && (
        <div className="flex items-center justify-between pt-4 border-t border-line text-xs text-muted">
          <div>
            Page <span className="font-semibold text-ink">{currentPage}</span> of{' '}
            <span className="font-semibold text-ink">{totalPages}</span> ({filteredIssues.length} total)
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3.5 py-1.5 rounded-lg border border-line-strong bg-white hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
            >
              Previous
            </button>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3.5 py-1.5 rounded-lg border border-line-strong bg-white hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* RAISE / EDIT ISSUE MODAL */}
      <RaiseIssueModal
        isOpen={showRaiseModal}
        onClose={() => {
          setShowRaiseModal(false);
          setEditingIssue(null);
        }}
        onSuccess={(savedIssue) => {
          showToast(
            'success',
            editingIssue
              ? `Issue "${savedIssue.title}" updated successfully.`
              : `Issue "${savedIssue.title}" registered successfully.`
          );
          setEditingIssue(null);
          invalidateIssueQueries(queryClient, currentUser?.id, savedIssue.projectId);
          invalidateProjectQueries(queryClient, currentUser?.id, savedIssue.projectId, { issues: true });
        }}
        projects={projects}
        initialProjectId={selectedProjectId !== 'ALL' ? selectedProjectId : undefined}
        editingIssue={editingIssue}
      />

      {/* EVIDENCE VIEWER LIGHTBOX MODAL */}
      {selectedEvidence && (
        <IssueEvidenceViewer
          issueId={selectedEvidence.issueId}
          attachment={selectedEvidence.attachment}
          onClose={() => setSelectedEvidence(null)}
          onDeleteAttachment={handleDeleteAttachment}
        />
      )}

      {/* REOPEN ISSUE MODAL */}
      {showReopenModal && (
        <div 
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowReopenModal(false)}
        >
          <div 
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-ink">Reopen Issue</h4>
              <button 
                onClick={() => setShowReopenModal(false)} 
                className="p-2 text-gray-400 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-muted">
              A non-empty comment explaining the recurrence or reason is strictly required.
            </p>
            <form onSubmit={handleReopenIssue} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Reopen Justification <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={reopenComment}
                  onChange={(e) => setReopenComment(e.target.value)}
                  placeholder="Explain why this issue is being reopened..."
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReopenModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex-1 sm:flex-none"
                >
                  Confirm Reopen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
