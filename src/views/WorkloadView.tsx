import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import {
  useWorkloadQuery,
  useWorkloadSummaryQuery,
  useProjectsMinimalQuery,
  useLeaveRequestsQuery,
  useDesignatedApproverQuery,
  queryKeys,
  invalidateTaskQueries,
  invalidateLeaveQueries,
} from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { useDebounce } from '../lib/useDebounce.ts';
import { WorkloadMember, Project, LeaveRequest, LeaveType, DayType } from '../types.ts';
import {
  Users,
  Calendar,
  Clock,
  Briefcase,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  TrendingUp,
  Plus,
  X,
  Plane,
  FileText,
  ChevronDown,
  UserPlus,
  Search,
  ChevronLeft,
} from 'lucide-react';
import { UserManagementModal } from '../components/UserManagementModal.tsx';
import { SoftSelect } from '../components/SoftSelect.tsx';

const LEAVE_TYPES: LeaveType[] = ['Annual Leave', 'Sick Leave', 'Personal Leave', 'Unpaid Leave', 'Other'];

const leaveStatusStyle = (status: string) => {
  switch (status) {
    case 'Approved':
      return 'bg-[#EBF2EB] text-[#2D5A34] border-[#C6DEC7]';
    case 'Sent back':
      return 'bg-[#FFF8E6] text-[#B45309] border-[#FDE68A]';
    case 'Declined':
      return 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]';
    default:
      return 'bg-surface-hover text-muted border-line-strong';
  }
};

const fmt = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const WorkloadView: React.FC = () => {
  const { currentUser, isCEO, isCTO, isProjectOwner, hasPermission, isUnrestricted, autoAddToProjects } = useAuth();
  const isLeadership =
    isCEO ||
    isCTO ||
    (currentUser?.roleRank !== undefined && currentUser.roleRank <= 2) ||
    (currentUser?.roleDefinition?.rank !== undefined && currentUser.roleDefinition.rank <= 2);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Reset page when search or status filter changes
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter]);

  // Fast independent summary query for KPI cards
  const {
    data: summaryData,
    isLoading: summaryLoading,
  } = useWorkloadSummaryQuery(currentUser?.id);

  // Filtered & paginated member workload query
  const {
    data,
    isLoading: loading,
    error: workloadError,
    refetch: fetchWorkload,
  } = useWorkloadQuery(currentUser?.id, undefined, {
    search: debouncedSearch,
    status: statusFilter,
    page,
    limit: pageSize,
  });

  const {
    data: projects = [],
  } = useProjectsMinimalQuery(currentUser?.id);

  const {
    data: allLeave = [],
    isLoading: leaveLoading,
    refetch: fetchMyLeave,
  } = useLeaveRequestsQuery(currentUser?.id, isLeadership ? undefined : 'mine');

  const [leaveTab, setLeaveTab] = useState<'current' | 'past'>('current');

  const isPastLeave = (leave: LeaveRequest) => {
    const end = new Date(leave.endDate);
    end.setHours(23, 59, 59, 999);
    return end.getTime() < Date.now();
  };

  const currentLeaves = allLeave.filter((l) => !isPastLeave(l));
  const pastLeaves = allLeave.filter((l) => isPastLeave(l));

  const error = workloadError ? (workloadError as Error).message : null;

  // Allocation modal
  const [showAllocateModal, setShowAllocateModal] = useState(false);
  const [showUserMgmtModal, setShowUserMgmtModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<WorkloadMember | null>(null);
  const [allocateProjectId, setAllocateProjectId] = useState('');
  const [allocateHours, setAllocateHours] = useState(10);
  const [toast, setToast] = useState<string | null>(null);

  // Leave request & designated approver
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const { data: designatedApprover = null } = useDesignatedApproverQuery(currentUser?.id);
  const [leaveForm, setLeaveForm] = useState({
    startDate: '',
    endDate: '',
    dayType: 'Full day' as DayType,
    leaveType: 'Annual Leave' as LeaveType,
    reason: '',
  });
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);
  const [showMyLeave, setShowMyLeave] = useState(true);

  useEffect(() => {
    if (projects.length > 0 && !allocateProjectId) {
      setAllocateProjectId(projects[0].id);
    }
  }, [projects, allocateProjectId]);

  const [allocating, setAllocating] = useState(false);
  const submittingRef = useRef(false);

  const handleAllocateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !allocateProjectId) return;
    if (submittingRef.current || allocating) return;
    submittingRef.current = true;
    setAllocating(true);

    try {
      const res = await apiFetch('/api/workload/allocate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: selectedUser.user.id,
          projectId: allocateProjectId,
          weekStartDate: data?.weekStartDate || '2026-09-14T00:00:00Z',
          allocatedHours: Number(allocateHours),
        }),
      });
      if (!res.ok) throw new Error('Failed to save allocation');
      setShowAllocateModal(false);
      setToast(`Allocated ${allocateHours}h to ${selectedUser.user.name}`);
      setTimeout(() => setToast(null), 4000);
      invalidateTaskQueries(queryClient, currentUser?.id, allocateProjectId);
    } catch (err: any) {
      setToast(err.message);
      setTimeout(() => setToast(null), 4000);
    } finally {
      submittingRef.current = false;
      setAllocating(false);
    }
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || leaveSubmitting) return;
    submittingRef.current = true;
    setLeaveSubmitting(true);

    try {
      const res = await apiFetch('/api/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leaveForm),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to submit leave request');
      }

      setShowLeaveModal(false);
      setLeaveForm({ startDate: '', endDate: '', dayType: 'Full day', leaveType: 'Annual Leave', reason: '' });
      setToast(isCEO ? 'Leave recorded successfully' : 'Leave request submitted successfully');
      setTimeout(() => setToast(null), 4000);
      invalidateLeaveQueries(queryClient, currentUser?.id);
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.badges(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: ['calendar-events', currentUser?.id] });
    } catch (err: any) {
      setToast(err.message || 'Failed to submit leave request');
      setTimeout(() => setToast(null), 4000);
    } finally {
      submittingRef.current = false;
      setLeaveSubmitting(false);
    }
  };

  const handleWithdraw = async (leaveId: string) => {
    if (!confirm('Are you sure you want to withdraw this leave request?')) return;
    try {
      const res = await apiFetch(`/api/leave/${leaveId}/withdraw`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to withdraw');
      }
      setToast('Leave request withdrawn');
      setTimeout(() => setToast(null), 3000);
      invalidateLeaveQueries(queryClient, currentUser?.id);
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.badges(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: ['calendar-events', currentUser?.id] });
    } catch (err: any) {
      setToast(err.message);
      setTimeout(() => setToast(null), 4000);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-20 sm:pb-24 max-w-full overflow-hidden sm:overflow-visible">
      {toast && (
        <div className="fixed top-16 right-4 left-4 sm:left-auto z-50 px-4 py-3 rounded-xl crest-surface border-[#A8245B]/50 text-ink text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}

      {/* Header — title + week */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Workload
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            Capacity allocation vs 37-hour standard reference for the active week.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Leave button */}
          <button
            id="btn-request-leave"
            onClick={() => setShowLeaveModal(true)}
            className="crest-btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title={isCEO ? 'I am on leave' : 'Request Leave'}
          >
            <Plane className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isCEO ? 'I am on leave' : 'Request Leave'}</span>
            <span className="sm:hidden">{isCEO ? 'On Leave' : 'Leave'}</span>
          </button>
          {/* Pre-Register User button */}
          {hasPermission('add_user') && (
            <button
              id="btn-pre-register-user"
              onClick={() => setShowUserMgmtModal(true)}
              className="px-3.5 py-2 rounded-xl bg-surface hover:bg-surface-hover text-ink border border-line text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Pre-Register User"
            >
              <UserPlus className="w-3.5 h-3.5 text-accent" />
              <span className="hidden sm:inline">Pre-Register User</span>
              <span className="sm:hidden">Pre-Register</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted bg-surface-subtle px-3 py-2 rounded-xl border border-line">
            <Calendar className="w-3.5 h-3.5 text-accent" />
            <span>Week of Sep 14, 2026</span>
          </div>
        </div>
      </div>

      {/* LEAVE RECORDS SECTION — visible to all users with Current & Past tabs */}
      <div className="bg-surface border border-line rounded-2xl shadow-xs overflow-hidden">
        <button
          onClick={() => setShowMyLeave(!showMyLeave)}
          className="w-full flex items-center justify-between px-4 sm:px-5 py-3.5 cursor-pointer hover:bg-surface-subtle transition-colors"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <Plane className="w-4 h-4 text-accent" />
            <span className="font-display font-bold text-sm text-ink">
              {isLeadership ? 'Organization Leave Records' : 'My Leave Records'}
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-subtle border border-line text-muted">
              {isLeadership ? 'All Company Roles' : 'Personal Scope'}
            </span>
            {currentLeaves.filter((l) => l.status === 'Pending').length > 0 && (
              <span className="text-[10px] font-bold bg-accent text-white px-2 py-0.5 rounded-full">
                {currentLeaves.filter((l) => l.status === 'Pending').length} pending
              </span>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-muted transition-transform duration-200 ${showMyLeave ? 'rotate-180' : ''}`}
          />
        </button>

        {showMyLeave && (
          <div className="border-t border-line px-4 sm:px-5 py-4 space-y-3.5">
            {/* Sub-tabs: Current Leave / Past Leave */}
            <div className="flex items-center gap-2 border-b border-line pb-3">
              <button
                type="button"
                onClick={() => setLeaveTab('current')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  leaveTab === 'current'
                    ? 'bg-accent text-white shadow-xs'
                    : 'bg-surface-subtle text-muted hover:text-ink border border-line'
                }`}
              >
                <span>Current Leave</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    leaveTab === 'current' ? 'bg-white/20 text-white' : 'bg-surface-hover text-muted'
                  }`}
                >
                  {currentLeaves.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLeaveTab('past')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  leaveTab === 'past'
                    ? 'bg-accent text-white shadow-xs'
                    : 'bg-surface-subtle text-muted hover:text-ink border border-line'
                }`}
              >
                <span>Past Leave</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    leaveTab === 'past' ? 'bg-white/20 text-white' : 'bg-surface-hover text-muted'
                  }`}
                >
                  {pastLeaves.length}
                </span>
              </button>
            </div>

            {leaveLoading ? (
              <div className="space-y-2">
                {[1, 2].map((i) => (
                  <div key={i} className="h-14 bg-surface-subtle rounded-xl animate-pulse" />
                ))}
              </div>
            ) : (leaveTab === 'current' ? currentLeaves : pastLeaves).length === 0 ? (
              <div className="py-6 text-center space-y-1">
                <Plane className="w-8 h-8 text-line-strong mx-auto" />
                <p className="text-xs text-muted">
                  {leaveTab === 'current'
                    ? 'No current or upcoming leave requests.'
                    : 'No past leave records found.'}
                </p>
                {leaveTab === 'current' && (
                  <button
                    onClick={() => setShowLeaveModal(true)}
                    className="mt-2 px-4 py-2 rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover active:scale-95 transition-all cursor-pointer"
                  >
                    {isCEO ? 'I am on leave' : 'Request Leave'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {(leaveTab === 'current' ? currentLeaves : pastLeaves).map((leave) => {
                  const isOwn = leave.requestedBy === currentUser?.id;
                  return (
                    <div
                      key={leave.id}
                      className="p-3.5 rounded-xl bg-surface-subtle border border-line space-y-2.5"
                    >
                      {/* Requester info for leadership or colleagues */}
                      {leave.requester && (isLeadership || !isOwn) && (
                        <div className="flex items-center gap-2 pb-2 border-b border-line/70">
                          <img
                            src={
                              leave.requester.avatarUrl ||
                              `https://api.dicebear.com/7.x/initials/svg?seed=${leave.requester.name || 'User'}`
                            }
                            alt={leave.requester.name}
                            className="w-6 h-6 rounded-full border border-white shadow-2xs shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="text-xs font-bold text-ink truncate">
                              {leave.requester.name}
                              {isOwn ? ' (You)' : ''}
                            </span>
                            <span
                              className={`text-[9px] font-semibold px-2 py-0.2 rounded-full border ${
                                (leave.requester.roleDefinition?.rank ?? 3) >= 4
                                  ? 'bg-[#F3E8FF] text-[#6B21A8] border-[#E9D5FF]'
                                  : leave.requester.roleDefinition?.isExecutive ||
                                    (leave.requester.roleDefinition?.rank ?? 3) <= 2
                                  ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
                                  : 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                              }`}
                            >
                              {leave.requester.roleDefinition?.name || leave.requester.role}
                            </span>
                            {leave.requester.department && (
                              <span className="text-[10px] text-muted">
                                • {leave.requester.department}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-ink">{leave.leaveType}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-surface-hover text-muted">
                              {leave.dayType}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted">
                            {fmt(leave.startDate)}
                            {leave.startDate !== leave.endDate ? ` – ${fmt(leave.endDate)}` : ''}
                          </p>
                          {leave.reason && (
                            <p className="text-[11px] text-muted italic line-clamp-1">"{leave.reason}"</p>
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap shrink-0 ${leaveStatusStyle(leave.status)}`}
                        >
                          {leave.status}
                        </span>
                      </div>

                      {/* Approved Note & Reviewer */}
                      {leave.status === 'Approved' && (leave.reviewNote || leave.reviewer?.name) && (
                        <div className="text-[11px] bg-[#EBF2EB] border border-[#C6DEC7] rounded-lg px-3 py-2 text-[#2D5A34] space-y-0.5">
                          {leave.reviewNote && (
                            <div>
                              <strong>Note:</strong> {leave.reviewNote}
                            </div>
                          )}
                          {leave.reviewer?.name && (
                            <div className="text-[10px] text-[#4A724E]">
                              Decided by {leave.reviewer.name} ({leave.reviewer.role})
                            </div>
                          )}
                        </div>
                      )}

                      {/* Sent back note */}
                      {leave.status === 'Sent back' && leave.reviewNote && (
                        <div className="text-[11px] bg-[#FFF8E6] border border-[#FDE68A] rounded-lg px-3 py-2 text-[#92400E]">
                          <strong>Note from reviewer:</strong> {leave.reviewNote}
                        </div>
                      )}

                      {/* Declined note & Reviewer */}
                      {leave.status === 'Declined' && (
                        <div className="text-[11px] bg-[#FEE2E2] border border-[#FECACA] rounded-lg px-3 py-2 text-[#991B1B] space-y-0.5">
                          <div>
                            <strong>Reason:</strong> {leave.reviewNote || 'Request declined.'}
                          </div>
                          {leave.reviewer?.name && (
                            <div className="text-[10px] text-[#991B1B]">
                              Decided by {leave.reviewer.name} ({leave.reviewer.role})
                            </div>
                          )}
                        </div>
                      )}

                      {/* Withdraw / Cancel button: Pending requests for all, or active leave for CEO */}
                      {isOwn && (leave.status === 'Pending' || (isCEO && leaveTab === 'current')) && (
                        <div className="pt-1">
                          <button
                            onClick={() => handleWithdraw(leave.id)}
                            className="text-[11px] font-semibold text-[#8C3A27] hover:text-accent flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            {isCEO && leave.status === 'Approved' ? 'Cancel Leave' : 'Withdraw'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  onClick={() => setShowLeaveModal(true)}
                  className="w-full py-2.5 rounded-xl border border-dashed border-accent/40 text-xs font-semibold text-accent hover:bg-[#FDF2ED] active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isCEO ? 'I am on leave' : 'New Leave Request'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Summary KPI cards (Independent loading state) */}
      {(() => {
        const activeSummary = summaryData?.summary || data?.summary;
        const activeScope = summaryData?.scope || data?.scope;

        if (summaryLoading && !activeSummary) {
          return (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="p-4 rounded-2xl bg-surface border border-line shadow-xs animate-pulse h-24" />
              ))}
            </div>
          );
        }

        if (!activeSummary) return null;

        const showTeamView =
          isUnrestricted ||
          isCEO ||
          autoAddToProjects ||
          Boolean((activeScope as any)?.hasTeamVisibility) ||
          (activeScope?.subordinatesCount ?? 0) > 0;

        return !showTeamView ? (
          /* Personal Capacity Strip for Individual Contributors (Employees / Interns) */
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#A8245B] flex flex-col justify-between">
              <span className="text-[11px] uppercase font-semibold text-muted tracking-wider block truncate">
                Your Allocated Load
              </span>
              <div className="mt-1.5 text-2xl font-bold text-ink tabular-nums">
                {data?.workload?.[0]?.allocatedHours ?? 0} hrs
              </div>
              <span className="text-[11px] text-muted truncate tabular-nums">
                {data?.workload?.[0]?.workloadPercentage ?? 0}% capacity
              </span>
            </div>

            <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#D49446] flex flex-col justify-between">
              <span className="text-[11px] uppercase font-semibold text-muted tracking-wider block truncate">
                Weekly Reference
              </span>
              <div className="mt-1.5 text-2xl font-bold text-ink tabular-nums">
                37 hrs
              </div>
              <span className="text-[11px] text-muted truncate">Full-time standard</span>
            </div>

            <div className="crest-surface p-4 rounded-xl border-t-2 border-t-emerald-500/80 flex flex-col justify-between">
              <span className="text-[11px] uppercase font-semibold tracking-wider block truncate text-muted">
                Capacity Status
              </span>
              <div className={`mt-1.5 text-2xl font-bold ${
                data?.workload?.[0]?.status === 'OVER'
                  ? 'text-rose-300'
                  : data?.workload?.[0]?.status === 'BALANCED'
                  ? 'text-amber-300'
                  : 'text-emerald-300'
              }`}>
                {data?.workload?.[0]?.statusLabel ?? 'Available'}
              </div>
              <span className="text-[11px] text-muted truncate">Standard reference</span>
            </div>

            <div className="crest-surface p-4 rounded-xl border-t-2 border-t-sky-500/80 flex flex-col justify-between">
              <span className="text-[11px] uppercase font-semibold text-muted tracking-wider block truncate">
                Active Tasks
              </span>
              <div className="mt-1.5 text-2xl font-bold text-ink tabular-nums">
                {data?.workload?.[0]?.activeTasksCount ?? 0}
              </div>
              <span className="text-[11px] text-muted truncate">
                In authorized projects
              </span>
            </div>
          </div>
        ) : (
          /* Team Workload Summary Strip for CEO and Managers */
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#A8245B] flex flex-col justify-between">
                <span className="text-[11px] uppercase font-semibold text-muted tracking-wider block truncate">
                  Active Team
                </span>
                <div className="mt-1.5 text-2xl font-bold text-ink tabular-nums">
                  {activeSummary.totalTeam}
                </div>
                <span className="text-[11px] text-muted truncate">Staff members</span>
              </div>

              <div className="crest-surface p-4 rounded-xl border-t-2 border-t-rose-500/80 flex flex-col justify-between">
                <span className="text-[11px] uppercase font-semibold text-rose-300 tracking-wider block truncate">
                  Overallocated
                </span>
                <div className="mt-1.5 text-2xl font-bold text-rose-300 tabular-nums">
                  {activeSummary.overallocatedCount}
                </div>
                <span className="text-[11px] text-rose-300/80 truncate">&gt; 100% capacity</span>
              </div>

              <div className="crest-surface p-4 rounded-xl border-t-2 border-t-amber-500/80 flex flex-col justify-between">
                <span className="text-[11px] uppercase font-semibold text-amber-300 tracking-wider block truncate">
                  Balanced
                </span>
                <div className="mt-1.5 text-2xl font-bold text-amber-300 tabular-nums">
                  {activeSummary.balancedCount}
                </div>
                <span className="text-[11px] text-amber-300/80 truncate">70% – 100% load</span>
              </div>

              <div className="crest-surface p-4 rounded-xl border-t-2 border-t-emerald-500/80 flex flex-col justify-between">
                <span className="text-[11px] uppercase font-semibold text-emerald-300 tracking-wider block truncate">
                  Available
                </span>
                <div className="mt-1.5 text-2xl font-bold text-emerald-300 tabular-nums">
                  {activeSummary.availableCount}
                </div>
                <span className="text-[11px] text-emerald-300/80 truncate">&lt; 70% capacity</span>
              </div>
            </div>

            {(activeSummary.teamOnLeaveCount !== undefined && (activeSummary.teamOnLeaveCount > 0 || (activeSummary.schedulingConflictsCount ?? 0) > 0)) && (
              <div className="crest-surface flex flex-wrap items-center gap-2.5 p-3 rounded-xl text-xs">
                {activeSummary.teamOnLeaveCount > 0 && (
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-300 bg-emerald-500/15 px-3 py-1 rounded-lg border border-emerald-500/30">
                    <Plane className="w-3.5 h-3.5 text-emerald-400" />
                    {activeSummary.teamOnLeaveCount} member(s) with approved leave this week
                  </span>
                )}
                {(activeSummary.schedulingConflictsCount ?? 0) > 0 && (
                  <span className="flex items-center gap-1.5 font-semibold text-rose-300 bg-rose-500/15 px-3 py-1 rounded-lg border border-rose-500/30">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                    {activeSummary.schedulingConflictsCount} scheduling conflict(s) detected with active tasks
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Search and Filters Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3.5 bg-surface rounded-2xl border border-line shadow-xs">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id="workload-search-input"
            type="text"
            placeholder="Search by member name, email, or department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-surface-subtle border border-line-strong text-xs text-ink placeholder-muted focus:outline-hidden focus:border-accent focus:bg-surface transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
          <SoftSelect
            id="workload-status-filter"
            value={statusFilter}
            onChange={(val) => setStatusFilter(val)}
            className="flex-1 sm:flex-none min-w-0"
            aria-label="Filter by workload status"
            options={[
              { value: 'ALL', label: 'All Workload Statuses' },
              { value: 'OVER', label: 'Overallocated (> 100%)' },
              { value: 'BALANCED', label: 'Balanced (70% – 100%)' },
              { value: 'AVAILABLE', label: 'Available (< 70%)' },
              { value: 'ON_LEAVE', label: 'On Approved Leave' },
            ]}
          />

          <SoftSelect
            id="workload-page-size-select"
            value={String(pageSize)}
            onChange={(val) => {
              setPageSize(Number(val));
              setPage(1);
            }}
            className="shrink-0"
            aria-label="Members per page"
            options={[
              { value: '10', label: '10 / page' },
              { value: '25', label: '25 / page' },
              { value: '50', label: '50 / page' },
            ]}
          />
        </div>
      </div>

      {/* Loading state for member cards */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="p-5 rounded-2xl bg-surface/70 border border-line animate-pulse space-y-3"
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
          <button onClick={() => fetchWorkload()} className="px-3 py-1 bg-surface rounded-lg text-xs font-semibold">
            Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && data?.workload && data.workload.length === 0 && (
        <div className="p-8 rounded-2xl bg-surface border border-line text-center space-y-2">
          <Users className="w-8 h-8 text-line-strong mx-auto" />
          <p className="text-xs text-muted">No workload members match the selected criteria.</p>
          {(searchQuery || statusFilter !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
              className="text-xs font-semibold text-accent hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Workload Sticky-Column Matrix (md+) & Mobile Cards (< md) */}
      {!loading && !error && data?.workload && data.workload.length > 0 && (
        <div className="space-y-4">
          {/* Desktop Sticky-Column Allocation Matrix */}
          <div className="hidden md:block crest-surface rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[780px]">
                <thead>
                  <tr className="crest-table-header">
                    <th className="py-3 px-4 sticky left-0 z-10 bg-surface-subtle border-r border-line min-w-[230px]">
                      Team Member
                    </th>
                    <th className="py-3 px-4">Load %</th>
                    <th className="py-3 px-4">Allocated / Ref</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Assigned Projects</th>
                    {(isCEO || isProjectOwner) && (
                      <th className="py-3 px-4 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {data.workload.map((member) => {
                    const isOver = member.status === 'OVER';
                    const isBalanced = member.status === 'BALANCED';
                    const statusPillClass = isOver
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30 font-bold'
                      : isBalanced
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 font-semibold'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
                    const barColor = isOver
                      ? 'bg-rose-500'
                      : isBalanced
                      ? 'bg-[#D49446]'
                      : 'bg-emerald-500';

                    return (
                      <tr
                        key={member.user.id}
                        id={`workload-card-${member.user.id}`}
                        className="hover:bg-surface-hover/50 transition-colors"
                      >
                        {/* Sticky Left User Column */}
                        <td className="py-3 px-4 sticky left-0 z-10 bg-surface border-r border-line">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={
                                member.user.avatarUrl ||
                                `https://api.dicebear.com/7.x/initials/svg?seed=${member.user.name}`
                              }
                              alt={member.user.name}
                              className="w-8 h-8 rounded-full border border-line shrink-0"
                              referrerPolicy="no-referrer"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-ink truncate">
                                {member.user.name}
                              </div>
                              <div className="text-[11px] text-muted truncate">
                                {member.user.role}
                                {member.user.department ? ` • ${member.user.department}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Load % Bar */}
                        <td className="py-3 px-4 tabular-nums min-w-[140px]">
                          <div className="space-y-1">
                            <div className="font-bold text-ink">{member.workloadPercentage}%</div>
                            <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden border border-line">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.min(100, member.workloadPercentage)}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Hours */}
                        <td className="py-3 px-4 tabular-nums text-ink whitespace-nowrap">
                          <span className="font-semibold">{member.allocatedHours}h</span>
                          <span className="text-muted">
                            {' '}
                            / {member.effectiveReferenceHours ?? member.referenceHours}h
                          </span>
                          {member.leaveDeductionHours ? (
                            <div className="text-[10px] text-emerald-300">
                              -{member.leaveDeductionHours}h leave
                            </div>
                          ) : null}
                        </td>

                        {/* Status */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] border ${statusPillClass}`}>
                            {member.statusLabel}
                          </span>
                        </td>

                        {/* Assigned Projects */}
                        <td className="py-3 px-4">
                          {member.projects.length === 0 ? (
                            <span className="text-muted italic">No hours assigned</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {member.projects.map((p) => (
                                <span
                                  key={p.id}
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-[11px]"
                                >
                                  <span className="text-ink truncate max-w-[120px]">{p.name}</span>
                                  <span className="text-accent font-bold tabular-nums">{p.hours}h</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>

                        {/* Actions */}
                        {(isCEO || isProjectOwner) && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              onClick={() => {
                                setSelectedUser(member);
                                setShowAllocateModal(true);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink border border-line cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5 text-accent" />
                              Allocate
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {data.workload.map((member) => {
              const isOver = member.status === 'OVER';
              const isBalanced = member.status === 'BALANCED';
              const statusPillClass = isOver
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30 font-bold'
                : isBalanced
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 font-semibold'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
              const barColor = isOver
                ? 'bg-rose-500'
                : isBalanced
                ? 'bg-[#D49446]'
                : 'bg-emerald-500';

              return (
                <div
                  key={member.user.id}
                  className="crest-surface p-4 rounded-xl space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={
                          member.user.avatarUrl ||
                          `https://api.dicebear.com/7.x/initials/svg?seed=${member.user.name}`
                        }
                        alt={member.user.name}
                        className="w-9 h-9 rounded-full border border-line shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <h4 className="font-bold text-xs text-ink truncate">{member.user.name}</h4>
                        <div className="text-[11px] text-muted truncate">{member.user.role}</div>
                      </div>
                    </div>
                    <span className={`text-[10px] px-2.5 py-0.5 rounded-full border ${statusPillClass}`}>
                      {member.workloadPercentage}%
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden border border-line">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(100, member.workloadPercentage)}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-muted">
                      <strong className="text-ink">{member.allocatedHours}h</strong> /{' '}
                      {member.effectiveReferenceHours ?? member.referenceHours}h
                    </span>
                    {(isCEO || isProjectOwner) && (
                      <button
                        onClick={() => {
                          setSelectedUser(member);
                          setShowAllocateModal(true);
                        }}
                        className="px-3 py-1 rounded-lg bg-surface-subtle border border-line text-xs font-semibold text-ink flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3 text-accent" />
                        Allocate
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {data?.pagination && data.pagination.totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-line">
              <span className="text-xs text-muted">
                Showing <strong className="text-ink">{(page - 1) * pageSize + 1}</strong> –{' '}
                <strong className="text-ink">{Math.min(page * pageSize, data.pagination.total)}</strong> of{' '}
                <strong className="text-ink">{data.pagination.total}</strong> team members
              </span>
              <div className="flex items-center gap-2">
                <button
                  id="workload-prev-page-btn"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <span className="text-xs font-semibold text-ink px-2">
                  Page {page} of {data.pagination.totalPages}
                </span>
                <button
                  id="workload-next-page-btn"
                  onClick={() => setPage((p) => Math.min(data.pagination!.totalPages, p + 1))}
                  disabled={page >= data.pagination.totalPages}
                  className="px-3 py-1.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ALLOCATE MODAL */}
      {showAllocateModal && selectedUser && (
        <div 
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowAllocateModal(false)}
        >
          <div 
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-ink">
                Allocate Project Hours
              </h4>
              <button 
                onClick={() => setShowAllocateModal(false)} 
                className="p-2 text-gray-400 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-muted">
              Assign dedicated hours for <strong>{selectedUser.user.name}</strong> on a project for the
              active reference week.
            </p>

            <form onSubmit={handleAllocateSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Project</label>
                <select
                  required
                  value={allocateProjectId}
                  onChange={(e) => setAllocateProjectId(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Weekly Allocated Hours (Ref: 37h total)
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={60}
                  value={allocateHours}
                  onChange={(e) => setAllocateHours(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAllocateModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex-1 sm:flex-none"
                >
                  Confirm Allocation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REQUEST LEAVE MODAL */}
      {showLeaveModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowLeaveModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />

            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-display text-lg font-bold text-ink flex items-center gap-2">
                  <Plane className="w-5 h-5 text-accent" />
                  {isCEO ? 'I am on leave' : 'Request Leave'}
                </h4>
                <p className="text-xs text-muted mt-0.5">
                  {isCEO
                    ? 'Record your planned leave. As CEO, this will be automatically confirmed without requiring approval.'
                    : designatedApprover
                    ? `Designated Approver: ${designatedApprover.name} (${designatedApprover.role})`
                    : 'Submit leave request through the organizational reporting hierarchy.'}
                </p>
              </div>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="p-2 text-gray-400 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isCEO && designatedApprover && (
              <div className="bg-surface-subtle border border-line rounded-xl p-2.5 text-xs text-muted flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#2D5A34] shrink-0" />
                <span>
                  Your request will be routed directly to your manager <strong>{designatedApprover.name}</strong> ({designatedApprover.role}).
                </span>
              </div>
            )}

            <form onSubmit={handleLeaveSubmit} className="space-y-3.5">
              {/* Leave Type */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Leave Type *</label>
                <select
                  required
                  value={leaveForm.leaveType}
                  onChange={(e) => setLeaveForm((f) => ({ ...f, leaveType: e.target.value as LeaveType }))}
                  className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                >
                  {LEAVE_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              {/* Day Type */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Day Type *</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Full day', 'Half day'] as DayType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setLeaveForm((f) => ({ ...f, dayType: t }))}
                      className={`py-2.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 cursor-pointer min-h-[44px] ${
                        leaveForm.dayType === t
                          ? 'bg-accent text-white border-accent'
                          : 'bg-surface-subtle text-muted border-line-strong hover:bg-surface-subtle'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.startDate}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, startDate: e.target.value }))}
                    className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3 py-2.5 text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={leaveForm.endDate}
                    min={leaveForm.startDate}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, endDate: e.target.value }))}
                    className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3 py-2.5 text-sm text-ink focus:ring-1 focus:ring-accent min-h-[44px]"
                  />
                </div>
              </div>

              {/* Reason (optional) */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Reason <span className="text-muted font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder={isCEO ? "Note or reason for leave..." : "Brief reason for your leave request..."}
                  className="w-full bg-surface-subtle border border-line-strong rounded-xl px-3.5 py-2.5 text-sm text-ink focus:ring-1 focus:ring-accent resize-none"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer border border-line-strong"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={leaveSubmitting}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 disabled:opacity-60"
                >
                  {leaveSubmitting ? 'Saving...' : isCEO ? 'I am on leave' : 'Submit Leave Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* User Management & Pre-Registration Modal */}
      <UserManagementModal
        isOpen={showUserMgmtModal && hasPermission('add_user')}
        onClose={() => setShowUserMgmtModal(false)}
      />
    </div>
  );
};
