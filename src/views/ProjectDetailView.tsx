import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch, apiUrl } from '../lib/api.ts';
import { useUsersListQuery, invalidateProjectQueries, useProjectDetailQuery, useProjectSubProjectsQuery, useProjectMemberCandidatesQuery, queryKeys } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { Project, Phase, Task, Issue, Risk, Milestone, QualityCheck, IssueAttachment, SubProject, SubProjectType } from '../types.ts';
import { StatusBadge, PriorityBadge, SeverityBadge, TaskStateBadge } from '../components/StatusBadge.tsx';
import { RaiseIssueModal } from '../components/RaiseIssueModal.tsx';
import { IssueEvidenceViewer } from '../components/IssueEvidenceViewer.tsx';
import { MultiAssigneeSelect } from '../components/MultiAssigneeSelect.tsx';
import { ProjectChatTab } from '../components/ProjectChatTab.tsx';
import { ProjectBudgetTab } from '../components/ProjectBudgetTab.tsx';
import { ProjectApprovalsTab } from '../components/ProjectApprovalsTab.tsx';
import { ProjectBaselinesTab } from '../components/ProjectBaselinesTab.tsx';
import { ProjectDocumentsTab } from '../components/ProjectDocumentsTab.tsx';
import { ProjectChangeLogTab } from '../components/ProjectChangeLogTab.tsx';
import { ProjectLogoBadge } from '../components/ProjectLogoBadge.tsx';
import { uploadProjectLogo } from '../utils/projectLogo.ts';
import { formatCurrency } from '../lib/currency.ts';
import {
  ArrowLeft,
  Calendar,
  DollarSign,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Milestone as MilestoneIcon,
  Plus,
  Edit2,
  Trash2,
  RotateCcw,
  Archive,
  Lock,
  Clock,
  ShieldCheck,
  Flag,
  ChevronDown,
  ChevronUp,
  FileText,
  FileSpreadsheet,
  FileImage,
  File as FileIcon,
  Paperclip,
  AlertOctagon,
  X,
  History,
  Users,
  Loader2,
} from 'lucide-react';

interface ProjectDetailViewProps {
  projectId: string;
  initialTab?: string;
  onBack: () => void;
}

const getTodayDateString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getTomorrowDateString = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  projectId,
  initialTab = 'phases',
  onBack,
}) => {
  const { currentUser, isCEO, isCTO, isProjectOwner, isEmployee, isUnrestricted, isExecutive, autoAddToProjects, canAccessBudget, hasPermission } = useAuth();
  const { data: usersList = [] } = useUsersListQuery(currentUser?.id);

  const {
    data: detailData,
    isLoading: detailLoading,
    error: detailError,
    refetch: refetchProjectDetail,
  } = useProjectDetailQuery(projectId, currentUser?.id);

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logoSaving, setLogoSaving] = useState(false);
  const [logoActionError, setLogoActionError] = useState<string | null>(null);
  const detailLogoInputRef = useRef<HTMLInputElement | null>(null);

  // Sub-Projects Management State
  const { data: subProjectsData = [] } = useProjectSubProjectsQuery(projectId, currentUser?.id);
  const subProjectsList: SubProject[] = subProjectsData.length > 0 ? subProjectsData : (project?.subProjects || []);
  const [showSubProjectForm, setShowSubProjectForm] = useState(false);
  const [editingSubProject, setEditingSubProject] = useState<SubProject | null>(null);
  const [spName, setSpName] = useState('');
  const [spType, setSpType] = useState<SubProjectType>('APP');
  const [spDescription, setSpDescription] = useState('');
  const [spSubmitting, setSpSubmitting] = useState(false);
  const [spError, setSpError] = useState<string | null>(null);
  const [deleteSubProjectTarget, setDeleteSubProjectTarget] = useState<SubProject | null>(null);
  const [deleteSubProjectSubmitting, setDeleteSubProjectSubmitting] = useState(false);
  const [deleteSubProjectError, setDeleteSubProjectError] = useState<string | null>(null);
  const [issueSubProjectFilter, setIssueSubProjectFilter] = useState<string>('ALL');
  const [editingIssueItem, setEditingIssueItem] = useState<Issue | null>(null);

  // Membership Management State
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [newMemberUserId, setNewMemberUserId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('Member');
  const [memberSubmitting, setMemberSubmitting] = useState(false);
  const [addMemberError, setAddMemberError] = useState<string | null>(null);
  const [editingMemberRoleId, setEditingMemberRoleId] = useState<string | null>(null);
  const [updatingMemberRoleId, setUpdatingMemberRoleId] = useState<string | null>(null);

  // Ownership Transfer Modal State
  const [showTransferOwnershipModal, setShowTransferOwnershipModal] = useState(false);
  const [transferNewOwnerId, setTransferNewOwnerId] = useState('');
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  const canAddMembersEarly = Boolean(
    isCEO ||
      isUnrestricted ||
      isCTO ||
      isExecutive ||
      (currentUser?.roleDefinition?.rank ?? 99) <= 2 ||
      (project?.ownerId && currentUser?.id && project.ownerId === currentUser.id) ||
      (hasPermission('add_project_member') &&
        Boolean(
          project?.ownerId === currentUser?.id ||
            project?.memberships?.some((m: any) => (m.userId || m.user?.id) === currentUser?.id)
        ))
  );
  const { data: memberCandidates = [], isLoading: candidatesLoading } = useProjectMemberCandidatesQuery(
    projectId,
    showAddMemberModal && canAddMembersEarly
  );

  const projectMembers = React.useMemo(() => {
    if (!project) return [];
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        roleName: string;
        roleRank?: number;
        isExecutive?: boolean;
        isIntern: boolean;
        membershipType: string;
        avatarUrl?: string | null;
        taskCount: number;
        activeTaskCount: number;
      }
    >();

    if (project.owner) {
      const isIntern =
        (project.owner as any).roleDefinition?.rank === 4 ||
        (project.owner as any).role === 'Intern';
      map.set(project.owner.id, {
        id: project.owner.id,
        name: project.owner.name,
        roleName:
          (project.owner as any).roleDefinition?.name ||
          (project.owner as any).role ||
          'Project Owner',
        roleRank: (project.owner as any).roleDefinition?.rank ?? ((project.owner as any).role === 'CEO' ? 1 : (project.owner as any).role === 'CTO' ? 2 : 3),
        isExecutive: Boolean((project.owner as any).roleDefinition?.isExecutive || (project.owner as any).role === 'CEO'),
        isIntern,
        membershipType: 'Project Owner',
        avatarUrl: project.owner.avatarUrl,
        taskCount: 0,
        activeTaskCount: 0,
      });
    }

    project.memberships?.forEach((m: any) => {
      if (m.user && !map.has(m.user.id)) {
        const isIntern =
          m.user.roleDefinition?.rank === 4 || m.user.role === 'Intern';
        map.set(m.user.id, {
          id: m.user.id,
          name: m.user.name,
          roleName: m.user.roleDefinition?.name || m.user.role || 'Member',
          roleRank: m.user.roleDefinition?.rank ?? (m.user.role === 'CEO' ? 1 : m.user.role === 'CTO' ? 2 : 3),
          isExecutive: Boolean(m.user.roleDefinition?.isExecutive || m.user.role === 'CEO'),
          isIntern,
          membershipType: m.role || 'Member',
          avatarUrl: m.user.avatarUrl,
          taskCount: 0,
          activeTaskCount: 0,
        });
      }
    });

    project.phases?.forEach((ph) => {
      ph.tasks?.forEach((t) => {
        if (t.assignee) {
          if (!map.has(t.assignee.id)) {
            const isIntern =
              (t.assignee as any).roleDefinition?.rank === 4 ||
              (t.assignee as any).role === 'Intern';
            map.set(t.assignee.id, {
              id: t.assignee.id,
              name: t.assignee.name,
              roleName:
                (t.assignee as any).roleDefinition?.name ||
                (t.assignee as any).role ||
                'Contributor',
              roleRank: (t.assignee as any).roleDefinition?.rank ?? ((t.assignee as any).role === 'CEO' ? 1 : (t.assignee as any).role === 'CTO' ? 2 : 3),
              isExecutive: Boolean((t.assignee as any).roleDefinition?.isExecutive || (t.assignee as any).role === 'CEO'),
              isIntern,
              membershipType: 'Contributor',
              avatarUrl: t.assignee.avatarUrl,
              taskCount: 0,
              activeTaskCount: 0,
            });
          }
          const entry = map.get(t.assignee.id)!;
          entry.taskCount++;
          if (t.state !== 'Completed') {
            entry.activeTaskCount++;
          }
        }
      });
    });

    return Array.from(map.values());
  }, [project]);
  const [activeTab, setActiveTab] = useState<
    | 'overview'
    | 'phases'
    | 'issues'
    | 'risks'
    | 'milestones'
    | 'budget'
    | 'approvals'
    | 'baselines'
    | 'documents'
    | 'chat'
    | 'changelog'
  >((initialTab as any) === 'tasks' ? 'phases' : (initialTab as any) || 'phases');

  useEffect(() => {
    if (activeTab === 'budget' && !canAccessBudget) {
      setActiveTab('overview');
    }
  }, [activeTab, canAccessBudget]);

  // Modals & Action states
  const [toastMessage, setToastMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideStatus, setOverrideStatus] = useState('ON_TRACK');
  const [overrideReason, setOverrideReason] = useState('');

  const [showNewPhaseModal, setShowNewPhaseModal] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseStart, setNewPhaseStart] = useState('');
  const [newPhaseEnd, setNewPhaseEnd] = useState('');

  const [showNewTaskModal, setShowNewTaskModal] = useState(false);
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<string[]>([]);
  const [newTaskPriority, setNewTaskPriority] = useState<'Low' | 'Normal' | 'High'>('Normal');
  const [newTaskPlannedStart, setNewTaskPlannedStart] = useState(getTodayDateString);
  const [newTaskPlannedEnd, setNewTaskPlannedEnd] = useState(getTomorrowDateString);
  const [newTaskPlannedHours, setNewTaskPlannedHours] = useState(8);
  const [newTaskFrequency, setNewTaskFrequency] = useState<'ONE_TIME' | 'DAILY' | 'WEEKLY'>('ONE_TIME');
  const [newTaskDailyHours, setNewTaskDailyHours] = useState<string>('4');
  const [newTaskDateError, setNewTaskDateError] = useState<string | null>(null);

  const computeInclusiveDays = (startStr: string, endStr: string): number => {
    if (!startStr || !endStr) return 1;
    const s = new Date(startStr);
    const e = new Date(endStr);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
    const sUtc = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
    const eUtc = Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate());
    return Math.max(1, Math.floor((eUtc - sUtc) / 86400000) + 1);
  };

  const [showNewIssueModal, setShowNewIssueModal] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<{ issueId: string; attachment: IssueAttachment } | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const [showNewRiskModal, setShowNewRiskModal] = useState(false);
  const [newRiskDesc, setNewRiskDesc] = useState('');
  const [newRiskSeverity, setNewRiskSeverity] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [newRiskMitigation, setNewRiskMitigation] = useState('');

  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenIssueId, setReopenIssueId] = useState<string | null>(null);
  const [reopenComment, setReopenComment] = useState('');

  const [showNewMilestoneModal, setShowNewMilestoneModal] = useState(false);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [newMilestoneBaseline, setNewMilestoneBaseline] = useState('');
  const [newMilestoneForecast, setNewMilestoneForecast] = useState('');

  const [expandedTasks, setExpandedTasks] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [deletingPhaseId, setDeletingPhaseId] = useState<string | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [togglingDailyTaskId, setTogglingDailyTaskId] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const [assignableUsers, setAssignableUsers] = useState<Array<{ id: string; name: string; role: string; isOnLeave?: boolean }>>([]);

  const showToast = (type: 'error' | 'success', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const fetchProject = async (
    showLoading = false,
    mutationScope?: {
      tasks?: boolean;
      issues?: boolean;
      risks?: boolean;
      budget?: boolean;
      baselines?: boolean;
      approvals?: boolean;
      documents?: boolean;
      statusOverride?: boolean;
      members?: boolean;
      charter?: boolean;
    }
  ) => {
    if (mutationScope) {
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, mutationScope);
    }
    const result = await refetchProjectDetail();
    if (result.data) {
      setProject(result.data);
    }
  };

  useEffect(() => {
    if (detailData) {
      setProject(detailData);
      setLoading(false);
      setError(null);
      setNewPhaseStart((prev) => prev || detailData.startDate.slice(0, 10));
      setNewPhaseEnd((prev) => prev || detailData.endDate.slice(0, 10));
      setNewMilestoneBaseline((prev) => prev || detailData.startDate.slice(0, 10));
      setNewMilestoneForecast((prev) => prev || detailData.startDate.slice(0, 10));
    } else if (detailError) {
      setError((detailError as Error).message || 'Failed to load project details');
      setLoading(false);
    }
  }, [detailData, detailError]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberUserId) return;
    setMemberSubmitting(true);
    setAddMemberError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: newMemberUserId, role: newMemberRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAddMemberError(data.error || 'Failed to add member');
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projectDetail(currentUser?.id, projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectMemberCandidates(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignableMembers(currentUser?.id, projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectMembers(currentUser?.id, projectId) }),
      ]);

      showToast('success', 'Project member added successfully');
      setShowAddMemberModal(false);
      setNewMemberUserId('');
      setNewMemberRole('Member');
      setAddMemberError(null);
      fetchProject(false, { members: true });
    } catch (err: any) {
      setAddMemberError(err?.message || 'Failed to add member');
    } finally {
      setMemberSubmitting(false);
    }
  };

  const handleTransferOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferNewOwnerId) return;
    setTransferSubmitting(true);
    setTransferError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/transfer-ownership`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newOwnerId: transferNewOwnerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTransferError(data.error || 'Failed to transfer project ownership');
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.projectDetail(currentUser?.id, projectId) }),
        queryClient.invalidateQueries({ queryKey: ['projects', currentUser?.id] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectMemberCandidates(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignableMembers(currentUser?.id, projectId) }),
      ]);

      showToast('success', 'Project ownership transferred successfully');
      setShowTransferOwnershipModal(false);
      setTransferNewOwnerId('');
      setTransferError(null);
      fetchProject(false);
    } catch (err: any) {
      setTransferError(err?.message || 'Failed to transfer project ownership');
    } finally {
      setTransferSubmitting(false);
    }
  };

  const handleUpdateMemberRole = async (memberUserId: string, memberName: string, newRole: string) => {
    setUpdatingMemberRoleId(memberUserId);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/members/${memberUserId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update member role');

      showToast('success', `Updated ${memberName}'s project role to ${newRole}`);
      setEditingMemberRoleId(null);
      fetchProject(false, { members: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to update member role');
    } finally {
      setUpdatingMemberRoleId(null);
    }
  };

  const handleDetailLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoSaving(true);
    setLogoActionError(null);
    try {
      const uploadedUrl = await uploadProjectLogo(file);
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logoUrl: uploadedUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to save project logo');

      setProject((prev) => (prev ? { ...prev, logoUrl: uploadedUrl } : prev));
      invalidateProjectQueries(queryClient, currentUser?.id, projectId);
      fetchProject(false);
      showToast('success', 'Project logo updated');
    } catch (err: any) {
      const msg = err?.message || 'Failed to update project logo';
      setLogoActionError(msg);
      showToast('error', msg);
    } finally {
      setLogoSaving(false);
      if (detailLogoInputRef.current) {
        detailLogoInputRef.current.value = '';
      }
    }
  };

  const handleRemoveDetailLogo = async () => {
    setLogoSaving(true);
    setLogoActionError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logoUrl: null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to remove project logo');

      setProject((prev) => (prev ? { ...prev, logoUrl: null } : prev));
      invalidateProjectQueries(queryClient, currentUser?.id, projectId);
      fetchProject(false);
      showToast('success', 'Project logo removed');
    } catch (err: any) {
      const msg = err?.message || 'Failed to remove project logo';
      setLogoActionError(msg);
      showToast('error', msg);
    } finally {
      setLogoSaving(false);
    }
  };

  const openAddSubProject = () => {
    setEditingSubProject(null);
    setSpName('');
    setSpType('APP');
    setSpDescription('');
    setSpError(null);
    setShowSubProjectForm(true);
  };

  const openEditSubProject = (sp: SubProject) => {
    setEditingSubProject(sp);
    setSpName(sp.name);
    setSpType((sp.type as SubProjectType) || 'APP');
    setSpDescription(sp.description || '');
    setSpError(null);
    setShowSubProjectForm(true);
  };

  const handleSaveSubProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spName.trim()) {
      setSpError('Sub-project name is required.');
      return;
    }
    setSpSubmitting(true);
    setSpError(null);
    try {
      const url = editingSubProject
        ? `/api/projects/${projectId}/sub-projects/${editingSubProject.id}`
        : `/api/projects/${projectId}/sub-projects`;
      const method = editingSubProject ? 'PATCH' : 'POST';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: spName.trim(),
          type: spType,
          description: spDescription.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSpError(data.error || 'Failed to save sub-project');
        return;
      }
      setShowSubProjectForm(false);
      setEditingSubProject(null);
      setSpName('');
      setSpDescription('');
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { subProjects: true });
      fetchProject(false);
      showToast('success', editingSubProject ? 'Sub-project updated' : 'Sub-project added');
    } catch (err: any) {
      setSpError(err?.message || 'Failed to save sub-project');
    } finally {
      setSpSubmitting(false);
    }
  };

  const handleConfirmDeleteSubProject = async () => {
    if (!deleteSubProjectTarget) return;
    setDeleteSubProjectSubmitting(true);
    setDeleteSubProjectError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/sub-projects/${deleteSubProjectTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteSubProjectError(data.error || 'Failed to delete sub-project');
        return;
      }
      setDeleteSubProjectTarget(null);
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { subProjects: true, issues: true });
      fetchProject(false);
      showToast('success', 'Sub-project deleted');
    } catch (err: any) {
      setDeleteSubProjectError(err?.message || 'Failed to delete sub-project');
    } finally {
      setDeleteSubProjectSubmitting(false);
    }
  };

  const handleRemoveMember = async (memberUserId: string, memberName: string) => {
    if (!isCEO && !isUnrestricted) {
      const targetMember = projectMembers.find((m) => m.id === memberUserId);
      if (
        targetMember &&
        (targetMember.roleName === 'CEO' ||
          targetMember.roleName === 'CTO' ||
          targetMember.isExecutive ||
          (targetMember.roleRank !== undefined && targetMember.roleRank <= 2))
      ) {
        showToast('error', 'Project owners cannot remove executive leadership (CEO / CTO) from project membership.');
        return;
      }
    }
    if (!window.confirm(`Are you sure you want to remove ${memberName} from this project?`)) return;
    try {
      const res = await apiFetch(`/api/projects/${projectId}/members/${memberUserId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove member');

      showToast('success', `${memberName} removed from project`);
      fetchProject(false, { members: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // STATUS OVERRIDE SUBMISSION
  const handleStatusOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideReason.trim()) {
      showToast('error', 'A justification reason is required for status override.');
      return;
    }

    const previousOverride = project?.statusOverride;
    const previousMetrics = project?.metrics;

    // 1. Instant local state update FIRST
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        statusOverride: overrideStatus,
        metrics: prev.metrics
          ? {
            ...prev.metrics,
            status: overrideStatus as any,
            isOverridden: true,
          }
          : prev.metrics,
      };
    });
    setShowOverrideModal(false);

    try {
      const res = await apiFetch(`/api/projects/${projectId}/status-override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: overrideStatus, reason: overrideReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Revert on error
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            statusOverride: previousOverride || null,
            metrics: previousMetrics || prev.metrics,
          };
        });
        throw new Error(data.error || 'Failed to override status');
      }

      showToast('success', `Status overridden to ${overrideStatus}`);
      setOverrideReason('');
      fetchProject(false, { statusOverride: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // REMOVE STATUS OVERRIDE
  const handleRemoveOverride = async () => {
    const previousOverride = project?.statusOverride;
    const previousMetrics = project?.metrics;

    // Instant local state update
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        statusOverride: null,
        metrics: prev.metrics
          ? {
            ...prev.metrics,
            isOverridden: false,
          }
          : prev.metrics,
      };
    });
    setShowOverrideModal(false);

    try {
      const res = await apiFetch(`/api/projects/${projectId}/status-override`, { method: 'DELETE' });
      if (!res.ok) {
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            statusOverride: previousOverride || null,
            metrics: previousMetrics || prev.metrics,
          };
        });
        throw new Error('Failed to reset override');
      }

      showToast('success', 'Status override cleared. Project status restored to automatic calculation.');
      fetchProject(false, { statusOverride: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // CREATE PHASE
  const handleCreatePhase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhaseName.trim()) {
      showToast('error', 'Phase name is required');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/phases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newPhaseName.trim(),
          plannedStart: newPhaseStart,
          plannedEnd: newPhaseEnd,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create phase');

      // Immediate local state update with API response
      const createdPhase: Phase = {
        ...data,
        tasks: data.tasks || [],
      };
      setProject((prev) => {
        if (!prev) return prev;
        const exists = (prev.phases || []).some((ph) => ph.id === createdPhase.id);
        const updatedPhases = exists
          ? prev.phases
          : [...(prev.phases || []), createdPhase].sort((a, b) => (a.order || 0) - (b.order || 0));
        return {
          ...prev,
          phases: updatedPhases,
        };
      });

      showToast('success', `Phase "${newPhaseName}" created`);
      setShowNewPhaseModal(false);
      setNewPhaseName('');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // ARCHIVE PHASE
  const handleArchivePhase = async (phaseId: string) => {
    try {
      const res = await apiFetch(`/api/phases/${phaseId}/archive`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to archive phase');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: (prev.phases || []).map((ph) =>
            ph.id === phaseId ? { ...ph, isArchived: true } : ph
          ),
        };
      });

      showToast('success', 'Phase archived successfully');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // DELETE PHASE
  const handleDeletePhase = async (phaseId: string) => {
    if (deletingPhaseId === phaseId) return;
    setDeletingPhaseId(phaseId);
    try {
      const res = await apiFetch(`/api/phases/${phaseId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cannot delete phase');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: (prev.phases || []).filter((ph) => ph.id !== phaseId),
        };
      });

      showToast('success', 'Empty phase deleted');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setDeletingPhaseId(null);
    }
  };

  // DELETE TASK
  const handleDeleteTask = async (taskId: string, phaseId: string, taskTitle: string) => {
    if (deletingTaskId === taskId) return;
    if (!window.confirm(`Delete task "${taskTitle}"?`)) return;
    setDeletingTaskId(taskId);
    try {
      const res = await apiFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete task');

      setProject((prev) => {
        if (!prev) return prev;
        const updatedPhases = (prev.phases || []).map((ph) =>
          ph.id === phaseId
            ? { ...ph, tasks: (ph.tasks || []).filter((t) => t.id !== taskId) }
            : ph
        );
        const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
        const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
        const totalTasks = allTasks.length;
        const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        return {
          ...prev,
          phases: updatedPhases,
          metrics: prev.metrics
            ? {
              ...prev.metrics,
              progress,
              completedTasks,
              totalTasks,
            }
            : prev.metrics,
        };
      });

      showToast('success', `Task "${taskTitle}" deleted`);
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setDeletingTaskId(null);
    }
  };

  // CREATE TASK
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) {
      showToast('error', 'Task title is required');
      return;
    }
    if (newTaskPlannedStart && newTaskPlannedEnd && newTaskPlannedEnd < newTaskPlannedStart) {
      setNewTaskDateError('End date cannot be earlier than start date');
      return;
    }
    setNewTaskDateError(null);

    const canAssignOthers = Boolean(
      isUnrestricted || autoAddToProjects || (project?.ownerId && currentUser?.id && project.ownerId === currentUser.id)
    );
    const effectiveAssigneeIds = canAssignOthers
      ? selectedAssigneeIds
      : currentUser?.id
        ? [currentUser.id]
        : [];

    for (const uid of effectiveAssigneeIds) {
      const assigned = assignableUsers.find((u) => u.id === uid);
      if (assigned?.isOnLeave) {
        showToast('error', `Cannot assign task to ${assigned.name}: User is currently on approved leave.`);
        return;
      }
    }

    const parsedDailyHours = newTaskFrequency === 'DAILY' ? parseFloat(newTaskDailyHours) : null;
    if (newTaskFrequency === 'DAILY' && (!parsedDailyHours || parsedDailyHours < 0.5 || parsedDailyHours > 24)) {
      showToast('error', 'Hours / Day must be between 0.5 and 24 for daily tasks.');
      return;
    }

    const inclusiveDays = computeInclusiveDays(newTaskPlannedStart, newTaskPlannedEnd);
    const computedPlannedHours =
      newTaskFrequency === 'DAILY' && parsedDailyHours
        ? Math.min(999, Math.round(inclusiveDays * parsedDailyHours))
        : Number(newTaskPlannedHours);

    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phaseId: selectedPhaseId,
          title: newTaskTitle.trim(),
          assigneeId: effectiveAssigneeIds.length === 1 ? effectiveAssigneeIds[0] : undefined,
          assigneeIds: effectiveAssigneeIds,
          priority: newTaskPriority,
          plannedStart: newTaskPlannedStart,
          plannedEnd: newTaskPlannedEnd,
          plannedHours: computedPlannedHours,
          frequency: newTaskFrequency,
          dailyHours: newTaskFrequency === 'DAILY' ? parsedDailyHours : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create task');

      const createdList: Task[] = Array.isArray(data.tasks) && data.tasks.length > 0 ? data.tasks : [data];

      // Immediate local state update with API response
      setProject((prev) => {
        if (!prev) return prev;
        const targetPhaseId = createdList[0]?.phaseId || selectedPhaseId;
        const updatedPhases = prev.phases.map((ph) => {
          if (ph.id === targetPhaseId) {
            const existingIds = new Set((ph.tasks || []).map((t) => t.id));
            const newItems = createdList.filter((t) => !existingIds.has(t.id));
            return {
              ...ph,
              tasks: [...(ph.tasks || []), ...newItems],
            };
          }
          return ph;
        });

        const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
        const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
        const totalTasks = allTasks.length;
        const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        return {
          ...prev,
          phases: updatedPhases,
          metrics: prev.metrics
            ? {
              ...prev.metrics,
              progress,
              completedTasks,
              totalTasks,
            }
            : prev.metrics,
        };
      });

      const createdCount = data.createdCount ?? createdList.length;
      showToast(
        'success',
        createdCount > 1 ? `Task assigned to ${createdCount} members` : `Task "${newTaskTitle}" created`
      );
      setShowNewTaskModal(false);
      setNewTaskTitle('');
      setSelectedAssigneeIds([]);
      setNewTaskFrequency('ONE_TIME');
      setNewTaskDailyHours('4');
      setNewTaskDateError(null);
      setNewTaskPlannedStart(getTodayDateString());
      setNewTaskPlannedEnd(getTomorrowDateString());
      invalidateProjectQueries(queryClient, currentUser?.id, projectId, { tasks: true });
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // TOGGLE DAILY TASK COMPLETION FOR TODAY
  const handleToggleDailyComplete = async (task: Task) => {
    if (togglingDailyTaskId === task.id) return;
    setTogglingDailyTaskId(task.id);
    const todayStr = getTodayDateString();
    try {
      const res = await apiFetch(`/api/tasks/${task.id}/daily-toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: todayStr }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update daily completion');

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((ph) =>
            ph.id === task.phaseId
              ? { ...ph, tasks: ph.tasks.map((t) => (t.id === task.id ? { ...t, ...data } : t)) }
              : ph
          ),
        };
      });

      const isNowDone = Array.isArray(data.completedDates) && data.completedDates.includes(todayStr);
      showToast('success', isNowDone ? 'Marked done for today' : 'Unmarked for today');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setTogglingDailyTaskId(null);
    }
  };

  // UPDATE TASK STATE (Strict completion rules!)
  const handleTaskStateChange = async (taskId: string, newState: string) => {
    // 1. Instant optimistic local state update
    let previousState: string = 'Not started';
    setProject((prev) => {
      if (!prev) return prev;
      const updatedPhases = prev.phases.map((ph) => ({
        ...ph,
        tasks: ph.tasks.map((t) => {
          if (t.id === taskId) {
            previousState = t.state;
            return { ...t, state: newState as any };
          }
          return t;
        }),
      }));

      const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
      const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
      const totalTasks = allTasks.length;
      const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        ...prev,
        phases: updatedPhases,
        metrics: prev.metrics
          ? {
            ...prev.metrics,
            progress,
            completedTasks,
            totalTasks,
          }
          : prev.metrics,
      };
    });

    try {
      const res = await apiFetch(`/api/tasks/${taskId}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: newState }),
      });
      const data = await res.json();
      if (!res.ok) {
        // Business rule failure: revert state and expand task to reveal quality checks / blocker
        setExpandedTasks((prev) => ({ ...prev, [taskId]: true }));
        setProject((prev) => {
          if (!prev) return prev;
          const updatedPhases = prev.phases.map((ph) => ({
            ...ph,
            tasks: ph.tasks.map((t) => (t.id === taskId ? { ...t, state: previousState as any } : t)),
          }));
          const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
          const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
          const totalTasks = allTasks.length;
          const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
          return {
            ...prev,
            phases: updatedPhases,
            metrics: prev.metrics
              ? { ...prev.metrics, progress, completedTasks, totalTasks }
              : prev.metrics,
          };
        });
        throw new Error(data.error || 'Failed to update task state');
      }

      // Merge verified server response into state
      setProject((prev) => {
        if (!prev) return prev;
        const updatedPhases = prev.phases.map((ph) => ({
          ...ph,
          tasks: ph.tasks.map((t) => (t.id === taskId ? { ...t, ...data } : t)),
        }));

        const allTasks = updatedPhases.flatMap((ph) => ph.tasks || []);
        const completedTasks = allTasks.filter((t) => t.state === 'Completed').length;
        const totalTasks = allTasks.length;
        const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        return {
          ...prev,
          phases: updatedPhases,
          metrics: prev.metrics
            ? {
              ...prev.metrics,
              progress,
              completedTasks,
              totalTasks,
            }
            : prev.metrics,
        };
      });

      showToast('success', `Task state updated to ${newState}`);
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // TOGGLE QUALITY CHECK
  const handleToggleQualityCheck = async (checkId: string) => {
    try {
      const res = await apiFetch(`/api/tasks/quality-checks/${checkId}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to toggle check');

      // Immediate local state update for quality check
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((ph) => ({
            ...ph,
            tasks: ph.tasks.map((t) => ({
              ...t,
              qualityChecks: (t.qualityChecks || []).map((qc) =>
                qc.id === checkId ? { ...qc, ...data } : qc
              ),
            })),
          })),
        };
      });

      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // ADD QUALITY CHECK TO TASK
  const handleAddQualityCheck = async (taskId: string, label: string, mandatory: boolean) => {
    try {
      const res = await apiFetch(`/api/tasks/${taskId}/quality-checks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, mandatory }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to add check');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          phases: prev.phases.map((ph) => ({
            ...ph,
            tasks: ph.tasks.map((t) =>
              t.id === taskId
                ? { ...t, qualityChecks: [...(t.qualityChecks || []), data] }
                : t
            ),
          })),
        };
      });

      showToast('success', 'Quality check added');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // TOGGLE TASK RISK FLAG
  const handleToggleRiskFlag = async (task: Task) => {
    try {
      if (task.hasRiskFlag) {
        await apiFetch(`/api/tasks/${task.id}/risk-flag`, { method: 'DELETE' });
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            phases: prev.phases.map((ph) => ({
              ...ph,
              tasks: ph.tasks.map((t) =>
                t.id === task.id ? { ...t, hasRiskFlag: false, riskFlagReason: null } : t
              ),
            })),
          };
        });
        showToast('success', 'Task risk flag cleared');
      } else {
        const reason = window.prompt('Provide reason for flagging risk on this task:') || 'Execution risk noted';
        await apiFetch(`/api/tasks/${task.id}/risk-flag`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        });
        setProject((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            phases: prev.phases.map((ph) => ({
              ...ph,
              tasks: ph.tasks.map((t) =>
                t.id === task.id ? { ...t, hasRiskFlag: true, riskFlagReason: reason } : t
              ),
            })),
          };
        });
        showToast('success', 'Task risk flagged');
      }
      fetchProject(false, { tasks: true, risks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // CLOSE ISSUE
  const handleCloseIssue = async (issueId: string) => {
    try {
      const res = await apiFetch(`/api/issues/${issueId}/close`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to close issue');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).map((i) =>
            i.id === issueId ? { ...i, state: 'Closed' as any, closedAt: new Date().toISOString() } : i
          ),
        };
      });

      showToast('success', 'Issue marked closed');
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // DELETE ISSUE (permanently deletes from DB and Cloudinary)
  const handleDeleteIssue = async (issueId: string, title: string, attachmentsCount: number = 0) => {
    const confirmMsg =
      attachmentsCount > 0
        ? `Are you sure you want to permanently delete issue "${title}" and its ${attachmentsCount} attachment(s)?\n\nThis will also permanently delete the files from Cloudinary storage.`
        : `Are you sure you want to permanently delete issue "${title}"?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await apiFetch(`/api/issues/${issueId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete issue');
      }
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).filter((i) => i.id !== issueId),
        };
      });
      showToast('success', 'Issue and evidence files deleted permanently from cloud storage.');
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete issue');
    }
  };

  // REOPEN ISSUE (Requires comment!)
  const handleReopenIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenComment.trim()) {
      showToast('error', 'A comment is strictly required to reopen an issue.');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/issues/${reopenIssueId}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: reopenComment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reopen issue');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          issues: (prev.issues || []).map((i) =>
            i.id === reopenIssueId
              ? { ...i, state: 'In progress' as any, closedAt: null, reopenComment: reopenComment.trim() }
              : i
          ),
        };
      });

      showToast('success', 'Issue reopened');
      setShowReopenModal(false);
      setReopenComment('');
      setReopenIssueId(null);
      fetchProject(false, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // CREATE RISK
  const handleCreateRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRiskDesc.trim()) {
      showToast('error', 'Risk description is required');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/risks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          description: newRiskDesc.trim(),
          severity: newRiskSeverity,
          mitigation: newRiskMitigation.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record risk');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          risks: [data, ...(prev.risks || [])],
        };
      });

      showToast('success', 'Risk recorded in register');
      setShowNewRiskModal(false);
      setNewRiskDesc('');
      setNewRiskMitigation('');
      fetchProject(false, { risks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // CLOSE RISK
  const handleCloseRisk = async (riskId: string) => {
    try {
      const res = await apiFetch(`/api/risks/${riskId}/close`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to close risk');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          risks: (prev.risks || []).map((r) =>
            r.id === riskId ? { ...r, closedAt: new Date().toISOString() } : r
          ),
        };
      });

      showToast('success', 'Risk closed');
      fetchProject(false, { risks: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  // CREATE MILESTONE
  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneTitle.trim() || !newMilestoneBaseline || !newMilestoneForecast) {
      showToast('error', 'All milestone fields are required');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/milestones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          title: newMilestoneTitle.trim(),
          baselineDate: newMilestoneBaseline,
          forecastDate: newMilestoneForecast,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create milestone');

      // Immediate local state update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          milestones: [...(prev.milestones || []), data].sort(
            (a, b) => new Date(a.forecastDate).getTime() - new Date(b.forecastDate).getTime()
          ),
        };
      });

      showToast('success', `Milestone "${newMilestoneTitle}" added`);
      setShowNewMilestoneModal(false);
      setNewMilestoneTitle('');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const [updatingMilestoneId, setUpdatingMilestoneId] = useState<string | null>(null);

  // Complete or revert milestone (CEO, CTO, and Project Owner)
  const handleToggleMilestoneAchieved = async (milestoneId: string, achieve: boolean) => {
    if (!canManageMilestones) {
      showToast('error', 'You do not have permission to update milestones.');
      return;
    }
    setUpdatingMilestoneId(milestoneId);
    try {
      const actualDate = achieve ? new Date().toISOString() : null;
      const res = await apiFetch(`/api/milestones/${milestoneId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actualDate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update milestone status');

      // Optimistic update
      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          milestones: (prev.milestones || []).map((m) =>
            m.id === milestoneId ? { ...m, actualDate: data.actualDate } : m
          ),
        };
      });

      showToast('success', achieve ? 'Milestone marked as Achieved!' : 'Milestone reverted to Pending.');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setUpdatingMilestoneId(null);
    }
  };

  // Delete milestone (CEO, CTO, and Project Owner)
  const handleDeleteMilestone = async (milestoneId: string, title: string) => {
    if (!canManageMilestones) {
      showToast('error', 'You do not have permission to delete milestones.');
      return;
    }
    if (!window.confirm(`Are you sure you want to delete milestone "${title}"?`)) return;
    setUpdatingMilestoneId(milestoneId);
    try {
      const res = await apiFetch(`/api/milestones/${milestoneId}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete milestone');
      }

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          milestones: (prev.milestones || []).filter((m) => m.id !== milestoneId),
        };
      });

      showToast('success', 'Milestone deleted');
      fetchProject(false, { tasks: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      setUpdatingMilestoneId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 pb-24">
        <div className="h-6 w-32 bg-[#E8E2D5] rounded-md animate-pulse" />
        <div className="h-40 w-full bg-white rounded-2xl border border-[#EAE3D5] animate-pulse" />
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="p-8 rounded-2xl bg-white border border-[#EAE3D5] text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-[#B3261E] mx-auto" />
        <h3 className="font-serif text-lg font-bold text-[#231E1B]">Unable to load project</h3>
        <p className="text-xs text-[#70675D] max-w-sm mx-auto">{error || 'Project not found'}</p>
        <button
          onClick={onBack}
          className="mt-2 px-4 py-2 rounded-full bg-[#C85A32] text-white text-xs font-semibold"
        >
          Back to Projects
        </button>
      </div>
    );
  }

  const metrics = project.metrics!;
  const isActualProjectOwner = Boolean(project?.ownerId && currentUser?.id && project.ownerId === currentUser.id);
  const canAssignOthers = Boolean(isUnrestricted || autoAddToProjects || isActualProjectOwner);
  const hasManagementRank = (currentUser?.roleDefinition?.rank ?? 99) <= 2;
  const canManage = isCEO || isUnrestricted || isCTO || hasManagementRank || isActualProjectOwner;
  // CEO, CTO, and actual project owner have full control over milestones
  const canManageMilestones = canManage;
  // Any authenticated project member can create tasks (Employee, ProjectOwner, CTO, CEO)
  const isProjectMember = project.memberships?.some((m) => m.user.id === currentUser?.id) ?? false;
  const isCurrentUserMember = Boolean(
    project.ownerId === currentUser?.id ||
      project.memberships?.some((m: any) => (m.userId || m.user?.id) === currentUser?.id)
  );
  const canAddMembers = Boolean(
    canManage ||
      isUnrestricted ||
      isExecutive ||
      (hasPermission('add_project_member') && isCurrentUserMember)
  );
  const canTransferOwnership = Boolean(
    project.ownerId === currentUser?.id || isUnrestricted || isExecutive
  );
  const canCreateTask = canManage || isProjectMember;

  const eligibleTransferMembers = (project.memberships || []).filter((m: any) => {
    const mUserId = m.userId || m.user?.id;
    return mUserId && mUserId !== project.ownerId && !m.user?.deletedAt;
  });

  return (
    <div className="space-y-6 pb-24">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-16 right-4 z-50 p-4 rounded-xl shadow-lg border max-w-md animate-in slide-in-from-top-2 text-xs flex items-center justify-between gap-3 ${toastMessage.type === 'error'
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
          <button onClick={() => setToastMessage(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Back link */}
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#70685F] hover:text-[#C85A32] transition-colors cursor-pointer min-h-[44px]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to All Projects
      </button>

      {/* Project Master Header Card */}
      <div className="p-3.5 sm:p-6 rounded-2xl lg:rounded-3xl bg-white border border-[#E8E2D5] shadow-xs lg:shadow-sm space-y-3 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
            <div className="shrink-0 flex flex-col items-center gap-1.5 pt-0.5">
              <ProjectLogoBadge
                name={project.name}
                logoUrl={project.logoUrl}
                sizeClass="w-14 h-14 sm:w-16 sm:h-16"
                imageContainerClass="h-14 sm:h-16 max-w-[150px] sm:max-w-[190px] px-2.5 py-1.5"
                roundedClass="rounded-2xl"
                textClass="text-lg sm:text-xl"
              />
              {canManage && (
                <div className="flex items-center justify-center gap-1.5">
                  <input
                    ref={detailLogoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleDetailLogoChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={logoSaving}
                    onClick={() => detailLogoInputRef.current?.click()}
                    className="text-[11px] font-medium text-[#70675D] hover:text-[#C85A32] px-1.5 py-0.5 rounded-md hover:bg-[#F5F1E8] transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
                    title="Change project logo"
                  >
                    {logoSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Change Logo'}
                  </button>
                  {project.logoUrl && !logoSaving && (
                    <button
                      type="button"
                      onClick={handleRemoveDetailLogo}
                      className="text-[11px] font-medium text-[#991B1B] hover:bg-[#FEE2E2] px-1.5 py-0.5 rounded-md transition-colors cursor-pointer"
                      title="Remove project logo"
                    >
                      Remove
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] sm:text-xs font-semibold text-[#8C6D58] uppercase tracking-wider bg-[#F5F1E8] sm:bg-transparent px-2 py-0.5 sm:px-0 sm:py-0 rounded-full">
                  {project.sponsor} • Client
                </span>
                <StatusBadge
                  status={metrics.status}
                  isOverridden={metrics.isOverridden}
                  size="md"
                />
              </div>
              <h1 className="font-serif text-xl sm:text-2xl lg:text-[26px] font-semibold text-[#231E1B] tracking-tight leading-snug break-words">
                {project.name}
              </h1>
              <p className="text-xs sm:text-sm text-[#70675D] max-w-3xl leading-relaxed break-words">
                {project.goal}
              </p>
              {logoActionError && (
                <p className="text-xs text-[#991B1B] font-medium pt-0.5">{logoActionError}</p>
              )}
            </div>
          </div>

          {/* Status Override Action Button (PO & CEO only!) */}
          {canManage && (
            <button
              id="status-override-button"
              onClick={() => setShowOverrideModal(true)}
              className="self-start px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#ECE5D6] active:scale-95 border border-[#DDD6C8] text-[#554E44] flex items-center justify-center gap-1.5 transition-all cursor-pointer min-h-[36px] sm:min-h-[44px] shrink-0"
              title="Override automatic status with recorded reason"
            >
              <Edit2 className="w-3.5 h-3.5 text-[#C85A32]" />
              Override Status
            </button>
          )}
        </div>

        {/* Progress vs Plan Dual Visual Bar */}
        <div className="pt-2 sm:pt-3 border-t border-[#F2ECE1] space-y-1.5 sm:space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#231E1B]">
              <span className="sm:hidden">Actual: </span>
              <span className="hidden sm:inline">Actual Progress: </span>
              <strong className="text-[#C85A32] text-xs sm:text-sm">{metrics.progress}%</strong>
            </span>
            <span className="text-[#70675D]">
              Scheduled Plan: <strong className="text-[#4E463E]">{metrics.plan}%</strong>
            </span>
          </div>

          <div className="relative w-full h-2.5 sm:h-3 rounded-full bg-[#EAE4D8] overflow-hidden">
            {/* Planned baseline watermark */}
            <div
              className="absolute top-0 bottom-0 left-0 bg-[#D4C8B5]"
              style={{ width: `${Math.min(100, Math.max(0, metrics.plan))}%` }}
            />
            {/* Actual progress bar */}
            <div
              className={`relative h-full rounded-full transition-all duration-500 ${metrics.status === 'OFF_TRACK'
                  ? 'bg-[#B3261E]'
                  : metrics.status === 'AT_RISK'
                    ? 'bg-[#D97706]'
                    : 'bg-[#526E55]'
                }`}
              style={{ width: `${Math.min(100, Math.max(0, metrics.progress))}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-[#7A7165]">
            <span>
              Start: {new Date(project.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </span>
            <span>
              <span className="sm:hidden">Target: </span>
              <span className="hidden sm:inline">Target End: </span>
              {new Date(project.endDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </span>
          </div>
        </div>

        {/* Executive Meta Strip */}
        <div className="pt-2 sm:pt-3 border-t border-[#F2ECE1] grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 text-xs">
          <div className="min-w-0">
            <span className="text-[10px] sm:text-xs text-[#8C8275] block">Project Owner</span>
            <span className="font-semibold text-[#231E1B] truncate block">{project.owner?.name}</span>
          </div>
          <div className="min-w-0">
            <span className="text-[10px] sm:text-xs text-[#8C8275] block">Client</span>
            <span className="font-semibold text-[#231E1B] truncate block">{project.sponsor}</span>
          </div>
          {canAccessBudget ? (
            <>
              <div className="min-w-0">
                <span className="text-[10px] sm:text-xs text-[#8C8275] block">Planned Budget</span>
                <span className="font-semibold text-[#231E1B] truncate block">
                  {formatCurrency(project.plannedBudget)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-[10px] sm:text-xs text-[#8C8275] block">Spend to Date</span>
                <span className="font-semibold text-[#C85A32] truncate block">
                  {formatCurrency(project.spendToDate)}
                </span>
              </div>
            </>
          ) : (
            <div className="col-span-2 flex items-center gap-1.5 text-[#8C8275] italic text-[10px] sm:text-[11px]">
              <span>Financial figures confidential to CEO, HR &amp; CTO</span>
            </div>
          )}
        </div>
      </div>

      {/* Tabs Bar - Smooth Edge-to-Edge Touch Scroll */}
      <div className="flex items-center gap-1 border-b border-[#E8E2D5] overflow-x-auto no-scrollbar pb-px max-w-full">
        {[
          { key: 'phases', label: 'Phases & Tasks', count: project.phases.length },
          { key: 'overview', label: 'Overview & Charter' },
          { key: 'issues', label: 'Issues', count: project.issues.filter((i) => i.state !== 'Closed').length },
          { key: 'risks', label: 'Risks', count: project.risks.filter((r) => !r.closedAt).length },
          { key: 'milestones', label: 'Milestones', count: project.milestones.length },
          ...(canAccessBudget ? [{ key: 'budget', label: 'Budget' }] : []),
          { key: 'approvals', label: 'Approvals' },
          { key: 'baselines', label: 'Baselines' },
          { key: 'documents', label: 'Documents' },
          { key: 'chat', label: 'Discussion' },
          { key: 'changelog', label: 'Change Log' },
        ].map((tab) => (
          <button
            key={tab.key}
            id={`tab-btn-${tab.key}`}
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-3 sm:px-4 py-2 sm:py-2.5 text-xs font-semibold whitespace-nowrap transition-all border-b-2 min-h-[38px] sm:min-h-[44px] cursor-pointer flex items-center gap-1.5 shrink-0 ${activeTab === tab.key
                ? 'border-[#C85A32] text-[#C85A32]'
                : 'border-transparent text-[#70685F] hover:text-[#231E1B]'
              }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeTab === tab.key
                    ? 'bg-[#C85A32] text-white'
                    : 'bg-[#EAE4D8] text-[#60564C]'
                  }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: PHASES & TASKS */}
      {activeTab === 'phases' && (
        <div className="space-y-4 sm:space-y-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base sm:text-lg font-bold text-[#231E1B]">
              Execution Phases ({project.phases.length})
            </h3>
            {canManage && (
              <button
                id="add-phase-button"
                onClick={() => setShowNewPhaseModal(true)}
                className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full bg-[#C85A32] hover:bg-[#AD4722] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[36px] sm:min-h-[44px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Phase
              </button>
            )}
          </div>

          {project.phases.length === 0 && (
            <div className="p-8 rounded-2xl bg-white border border-[#EAE3D5] text-center space-y-2">
              <p className="text-xs text-[#70675D]">No phases have been created for this project yet.</p>
            </div>
          )}

          <div className="space-y-3.5 sm:space-y-4">
            {project.phases.map((phase) => {
              const completedTasksCount = phase.tasks.filter((t) => t.state === 'Completed').length;
              const totalTasksCount = phase.tasks.length;
              const phasePct = totalTasksCount > 0 ? Math.round((completedTasksCount / totalTasksCount) * 100) : 0;

              return (
                <div
                  key={phase.id}
                  id={`phase-card-${phase.id}`}
                  className="rounded-2xl bg-white border border-[#EAE3D5] overflow-hidden shadow-xs"
                >
                  {/* Phase Header */}
                  <div className="p-3 sm:p-4 bg-[#FAF7F0] border-b border-[#EAE3D5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] sm:text-xs font-bold text-[#C85A32] bg-[#FBECE6] px-2 py-0.5 rounded-md shrink-0">
                          Phase {phase.order}
                        </span>
                        <h4 className="font-serif font-bold text-sm sm:text-base text-[#231E1B] truncate">
                          {phase.name}
                        </h4>
                        {phase.isArchived && (
                          <span className="text-[10px] bg-gray-200 text-gray-700 px-2 py-0.5 rounded-full shrink-0">
                            Archived
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] sm:text-xs text-[#70675D] flex items-center gap-1 flex-wrap">
                        <span>
                          {new Date(phase.plannedStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} –{' '}
                          {new Date(phase.plannedEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                        <span>&bull;</span>
                        <span>{completedTasksCount}/{totalTasksCount} tasks ({phasePct}%)</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-auto pt-1 sm:pt-0">
                      {canCreateTask && (
                        <button
                          id={`add-task-btn-${phase.id}`}
                          onClick={() => {
                            setSelectedPhaseId(phase.id);
                            setNewTaskTitle('');
                            setSelectedAssigneeIds(canAssignOthers ? [] : currentUser?.id ? [currentUser.id] : []);
                            setNewTaskPriority('Normal');
                            setNewTaskPlannedHours(8);
                            setNewTaskFrequency('ONE_TIME');
                            setNewTaskDailyHours('4');
                            setNewTaskDateError(null);
                            setNewTaskPlannedStart(getTodayDateString());
                            setNewTaskPlannedEnd(getTomorrowDateString());
                            setShowNewTaskModal(true);
                            setAssignableUsers(usersList as any);
                          }}
                          className="px-2.5 py-1.5 rounded-full bg-white border border-[#D5CCBC] hover:border-[#C85A32] text-xs font-semibold text-[#231E1B] flex items-center gap-1 min-h-[34px] sm:min-h-[38px] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#C85A32]" />
                          Add Task
                        </button>
                      )}
                      {canManage && (
                        <>
                          <button
                            onClick={() => handleArchivePhase(phase.id)}
                            title="Archive Phase"
                            className="p-1.5 sm:p-2 rounded-full hover:bg-[#EFECE4] text-[#7A7165] min-h-[34px] min-w-[34px] flex items-center justify-center cursor-pointer"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeletePhase(phase.id)}
                            disabled={deletingPhaseId === phase.id}
                            title="Delete Phase (only allowed if empty)"
                            className="p-1.5 sm:p-2 rounded-full hover:bg-[#FDE8E8] text-[#991B1B] min-h-[34px] min-w-[34px] flex items-center justify-center cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            {deletingPhaseId === phase.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Tasks List */}
                  <div className="divide-y divide-[#F2ECE1]">
                    {phase.tasks.length === 0 ? (
                      <div className="p-4 text-xs text-[#8C8275] italic text-center">
                        No tasks in this phase yet.
                      </div>
                    ) : (
                      phase.tasks.map((task) => {
                        const isExpanded = expandedTasks[task.id];
                        const canEditTask =
                          isCEO ||
                          isUnrestricted ||
                          (currentUser?.roleDefinition?.rank ?? 99) <= 2 ||
                          isActualProjectOwner ||
                          task.assigneeId === currentUser?.id;

                        return (
                          <div
                            key={task.id}
                            id={`task-row-${task.id}`}
                            className="p-3.5 sm:p-4 hover:bg-[#FDFBF7] transition-colors space-y-2"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              {/* Task Info: Badges -> Title -> Meta */}
                              <div className="space-y-1.5 flex-1 min-w-0">
                                {/* Badges */}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <TaskStateBadge state={task.state} />
                                  <PriorityBadge priority={task.priority} />
                                  {task.hasRiskFlag && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#991B1B]">
                                      <Flag className="w-3 h-3" />
                                      Risk Flagged
                                    </span>
                                  )}
                                  {!task.isBaselined && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E]">
                                      Post-baseline
                                    </span>
                                  )}
                                  {task.frequency === 'DAILY' && task.dailyHours && (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]">
                                      Daily · {task.dailyHours}h/day ({(task.completedDates || []).length}/
                                      {computeInclusiveDays(task.plannedStart, task.plannedEnd)}d)
                                    </span>
                                  )}
                                  {task.frequency === 'WEEKLY' && (
                                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F3E8FF] text-[#6B21A8] border border-[#E9D5FF]">
                                      Weekly
                                    </span>
                                  )}
                                </div>

                                {/* Title */}
                                <div className="font-semibold text-sm sm:text-base text-[#231E1B] leading-snug break-words">
                                  {task.title}
                                </div>

                                {/* Meta: Assignee, Hours, Due date */}
                                <div className="text-xs text-[#70675D] flex items-center gap-2 sm:gap-3 flex-wrap pt-0.5">
                                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                                    <span>Assigned:</span>
                                    <strong className="text-[#231E1B]">{task.assignee?.name || 'Unassigned'}</strong>
                                    {task.assignee && (
                                      <span
                                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${(task.assignee.roleDefinition?.rank === 4 || task.assignee.role === 'Intern')
                                            ? 'bg-[#F3E8FF] text-[#6B21A8] border border-[#E9D5FF]'
                                            : (task.assignee.roleDefinition?.rank === 2 || task.assignee.role === 'CTO')
                                              ? 'bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]'
                                              : 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                                          }`}
                                      >
                                        {task.assignee.roleDefinition?.name || task.assignee.role}
                                      </span>
                                    )}
                                  </span>
                                  <span>&bull;</span>
                                  <span>
                                    Planned: <strong>{task.plannedHours} hrs</strong>
                                  </span>
                                  <span>&bull;</span>
                                  <span>
                                    Due: {new Date(task.plannedEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                  </span>
                                  {task.qualityChecks && task.qualityChecks.length > 0 && (
                                    <span className="text-[#526E55] flex items-center gap-1 w-full sm:w-auto mt-0.5 sm:mt-0">
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      {task.qualityChecks.filter((q) => q.checkedAt).length}/{task.qualityChecks.length} checks
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Task Action Controls Row */}
                              <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#F5F1E8]">
                                {canEditTask && (
                                  <>
                                    {task.frequency === 'DAILY' ? (
                                      <label
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer min-h-[36px] sm:min-h-[44px] transition-colors shrink-0 ${
                                          (task.completedDates || []).includes(getTodayDateString())
                                            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                            : 'bg-white border-[#DDD6C8] text-[#231E1B] hover:border-[#C85A32]'
                                        }`}
                                        title="Mark task complete for today"
                                      >
                                        {togglingDailyTaskId === task.id ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C85A32]" />
                                        ) : (
                                          <input
                                            type="checkbox"
                                            checked={(task.completedDates || []).includes(getTodayDateString())}
                                            onChange={() => handleToggleDailyComplete(task)}
                                            className="w-3.5 h-3.5 accent-[#2D5A34] cursor-pointer rounded"
                                          />
                                        )}
                                        <span>Done today</span>
                                      </label>
                                    ) : (
                                      task.plannedStart?.slice(0, 10) === task.plannedEnd?.slice(0, 10) && (
                                        <label
                                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer min-h-[36px] sm:min-h-[44px] transition-colors shrink-0 ${
                                            task.state === 'Completed'
                                              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                                              : 'bg-white border-[#DDD6C8] text-[#231E1B] hover:border-[#C85A32]'
                                          }`}
                                          title="Mark 1-day task complete"
                                        >
                                          <input
                                            type="checkbox"
                                            checked={task.state === 'Completed'}
                                            onChange={() =>
                                              handleTaskStateChange(
                                                task.id,
                                                task.state === 'Completed' ? 'Not started' : 'Completed'
                                              )
                                            }
                                            className="w-3.5 h-3.5 accent-[#2D5A34] cursor-pointer rounded"
                                          />
                                          <span>Done</span>
                                        </label>
                                      )
                                    )}
                                    <select
                                      id={`task-state-select-${task.id}`}
                                      value={task.state}
                                      onChange={(e) => handleTaskStateChange(task.id, e.target.value)}
                                      className="flex-1 sm:flex-none px-2.5 py-1.5 rounded-xl border border-[#DDD6C8] bg-white text-xs font-semibold text-[#231E1B] focus:outline-hidden focus:border-[#C85A32] cursor-pointer min-h-[36px] sm:min-h-[44px]"
                                    >
                                      <option value="Not started">Not started</option>
                                      <option value="In progress">In progress</option>
                                      <option value="Blocked">Blocked</option>
                                      <option value="Completed">Completed</option>
                                    </select>

                                    <button
                                      onClick={() => handleToggleRiskFlag(task)}
                                      className={`p-2 rounded-xl border min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center cursor-pointer shrink-0 ${task.hasRiskFlag
                                          ? 'bg-[#FEE2E2] border-[#FECACA] text-[#B3261E]'
                                          : 'bg-white border-[#E0D9CC] text-[#7A7165] hover:text-[#B3261E]'
                                        }`}
                                      title="Flag / unflag execution risk"
                                    >
                                      <Flag className="w-4 h-4" />
                                    </button>
                                  </>
                                )}

                                {canManage && (
                                  <button
                                    onClick={() => handleDeleteTask(task.id, phase.id, task.title)}
                                    disabled={deletingTaskId === task.id}
                                    className="p-2 rounded-xl bg-white border border-[#E0D9CC] text-[#991B1B] hover:bg-[#FDE8E8] min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                                    title="Delete task"
                                  >
                                    {deletingTaskId === task.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-4 h-4" />
                                    )}
                                  </button>
                                )}

                                <button
                                  onClick={() =>
                                    setExpandedTasks((prev) => ({
                                      ...prev,
                                      [task.id]: !prev[task.id],
                                    }))
                                  }
                                  className="p-2 rounded-xl bg-white border border-[#E0D9CC] text-[#7A7165] hover:bg-[#F5F1E8] min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center cursor-pointer shrink-0"
                                  title="Expand quality checks and details"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Task Expanded Details: Quality Checks & Dependencies */}
                            {isExpanded && (
                              <div className="mt-3 pt-3 border-t border-[#F2ECE1] space-y-3 bg-[#FAF8F2] p-3.5 rounded-xl">
                                {task.riskFlagReason && (
                                  <div className="text-xs text-[#B3261E] bg-[#FEE2E2] p-2 rounded-lg font-medium">
                                    Risk note: {task.riskFlagReason}
                                  </div>
                                )}

                                <div className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-[#231E1B] flex items-center gap-1.5">
                                      <ShieldCheck className="w-4 h-4 text-[#526E55]" />
                                      Quality Checks (Mandatory checks block completion)
                                    </span>
                                  </div>

                                  <div className="space-y-1.5">
                                    {task.qualityChecks?.map((qc) => {
                                      const isChecked = !!qc.checkedAt;
                                      return (
                                        <div
                                          key={qc.id}
                                          className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#EBE5D8] text-xs"
                                        >
                                          <label className="flex items-center gap-2 cursor-pointer select-none">
                                            <input
                                              type="checkbox"
                                              checked={isChecked}
                                              onChange={() => handleToggleQualityCheck(qc.id)}
                                              className="w-4 h-4 rounded text-[#C85A32] accent-[#C85A32] cursor-pointer"
                                            />
                                            <span
                                              className={
                                                isChecked ? 'line-through text-[#8C8275]' : 'text-[#231E1B]'
                                              }
                                            >
                                              {qc.label}
                                            </span>
                                            {qc.mandatory && (
                                              <span className="text-[10px] font-bold text-[#B3261E] bg-[#FDE8E8] px-1.5 py-0.2 rounded-md">
                                                Mandatory
                                              </span>
                                            )}
                                          </label>

                                          {isChecked && (
                                            <span className="text-[10px] text-[#526E55] italic">
                                              Verified by {qc.checker?.name || 'team'}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {/* Quick add QC */}
                                  {canEditTask && (
                                    <div className="pt-2 flex items-center gap-2">
                                      <button
                                        onClick={() => {
                                          const label = window.prompt('Enter quality verification item:');
                                          if (label && label.trim()) {
                                            const mandatory = window.confirm(
                                              'Is this check MANDATORY for task completion?'
                                            );
                                            handleAddQualityCheck(task.id, label.trim(), mandatory);
                                          }
                                        }}
                                        className="text-xs font-semibold text-[#C85A32] hover:text-[#993F1C] flex items-center gap-1"
                                      >
                                        <Plus className="w-3.5 h-3.5" /> Add Quality Check
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: OVERVIEW & CHARTER */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="p-6 rounded-3xl bg-white border border-[#E8E2D5] space-y-4">
            <h3 className="font-serif text-xl font-bold text-[#231E1B] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#C85A32]" />
              Project Charter &amp; Governance
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF7F0] space-y-1">
                <span className="text-[#8C8275] uppercase font-bold text-[10px]">Project Goal</span>
                <p className="text-sm font-medium text-[#231E1B]">{project.goal}</p>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF7F0] space-y-1">
                <span className="text-[#8C8275] uppercase font-bold text-[10px]">Client</span>
                <p className="text-sm font-medium text-[#231E1B]">{project.sponsor}</p>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF7F0] flex items-center justify-between gap-3 flex-wrap">
                <div className="space-y-1 min-w-0">
                  <span className="text-[#8C8275] uppercase font-bold text-[10px]">Project Owner</span>
                  <p className="text-sm font-medium text-[#231E1B] truncate">
                    {project.owner?.name} ({project.owner?.email})
                  </p>
                </div>
                {canTransferOwnership && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferError(null);
                      setTransferNewOwnerId('');
                      setShowTransferOwnershipModal(true);
                    }}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FBF0EC] hover:bg-[#C85A32] text-[#C85A32] hover:text-white border border-[#F0D5C9] hover:border-[#C85A32] transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs shrink-0 active:scale-95"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Transfer Ownership</span>
                  </button>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#FAF7F0] space-y-1">
                <span className="text-[#8C8275] uppercase font-bold text-[10px]">Team Size</span>
                <p className="text-sm font-medium text-[#231E1B]">
                  {projectMembers.length} contributors ({projectMembers.filter((m) => m.isIntern).length} interns)
                </p>
              </div>
            </div>
          </div>

          {/* Project Team & Intern Assignments */}
          <div className="p-6 rounded-3xl bg-white border border-[#E8E2D5] space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#231E1B] flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#C85A32]" />
                  Project Team &amp; Intern Assignments ({projectMembers.length})
                </h3>
                <p className="text-xs text-[#70675D] mt-0.5">
                  Authorized project contributors, designation badges, and active work assignments.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#F3E8FF] text-[#6B21A8] border border-[#E9D5FF]">
                  {projectMembers.filter((m) => m.isIntern).length} Intern(s)
                </span>
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]">
                  {projectMembers.filter((m) => !m.isIntern).length} Staff
                </span>
                {canAddMembers && (
                  <button
                    onClick={() => {
                      setAddMemberError(null);
                      setNewMemberUserId('');
                      setShowAddMemberModal(true);
                    }}
                    className="px-3 py-1 rounded-full text-xs font-semibold text-white bg-[#C85A32] hover:bg-[#993F1C] flex items-center gap-1 cursor-pointer transition-all active:scale-95 shadow-2xs"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Member
                  </button>
                )}
              </div>
            </div>

            {projectMembers.length === 0 ? (
              <p className="text-xs text-[#70675D] italic">No members or assignees recorded for this project.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {projectMembers.map((member) => (
                  <div
                    key={member.id}
                    className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#EBE4D5] flex items-start justify-between gap-2.5 shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={member.avatarUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(member.name)}`}
                        alt={member.name}
                        className="w-8 h-8 rounded-full border border-white shadow-2xs shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#231E1B] truncate">{member.name}</div>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span
                            className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border ${member.isIntern
                                ? 'bg-[#F3E8FF] text-[#6B21A8] border-[#E9D5FF]'
                                : member.roleName === 'CTO' || member.roleName === 'CEO'
                                  ? 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
                                  : 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                              }`}
                          >
                            {member.roleName}
                          </span>
                          {canManage && member.id !== project?.ownerId ? (
                            editingMemberRoleId === member.id ? (
                              <select
                                autoFocus
                                disabled={updatingMemberRoleId === member.id}
                                value={member.membershipType}
                                onChange={(e) => {
                                  const nextRole = e.target.value;
                                  if (nextRole !== member.membershipType) {
                                    handleUpdateMemberRole(member.id, member.name, nextRole);
                                  } else {
                                    setEditingMemberRoleId(null);
                                  }
                                }}
                                onBlur={() => setEditingMemberRoleId(null)}
                                className="text-[10px] font-semibold text-[#231E1B] bg-white border border-[#C85A32] rounded-md px-1.5 py-0.5 focus:outline-hidden cursor-pointer disabled:opacity-50"
                              >
                                <option value="Member">Member</option>
                                <option value="Lead">Lead</option>
                                <option value="Contributor">Contributor</option>
                                <option value="Reviewer">Reviewer</option>
                              </select>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setEditingMemberRoleId(member.id)}
                                title={`Edit ${member.name}'s project role`}
                                className="inline-flex items-center gap-1 text-[10px] text-[#70675D] hover:text-[#C85A32] hover:bg-[#F5EFE6] px-1.5 py-0.5 rounded-md transition-colors cursor-pointer"
                              >
                                <span>{member.membershipType}</span>
                                <Edit2 className="w-2.5 h-2.5 opacity-70" />
                              </button>
                            )
                          ) : (
                            <span className="text-[10px] text-[#70675D]">{member.membershipType}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 flex items-center gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#231E1B]">{member.taskCount} tasks</div>
                        <div className="text-[10px] text-[#70675D]">
                          {member.activeTaskCount} active
                        </div>
                      </div>
                      {(() => {
                        const isLeadershipMember =
                          member.roleName === 'CEO' ||
                          member.roleName === 'CTO' ||
                          member.isExecutive ||
                          (member.roleRank !== undefined && member.roleRank <= 2);

                        // CTO and CEO should never be removable by a project owner or lower/peer role
                        const canRemove =
                          member.id !== project?.ownerId &&
                          (isCEO || isUnrestricted
                            ? true
                            : isCTO || hasManagementRank || isActualProjectOwner
                            ? !isLeadershipMember
                            : false);

                        if (!canRemove) return null;

                        return (
                          <button
                            onClick={() => handleRemoveMember(member.id, member.name)}
                            className="p-1 rounded-md text-[#9C9488] hover:text-[#B3261E] hover:bg-[#FDE8E8] transition-colors cursor-pointer"
                            title={`Remove ${member.name} from project`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sub-Projects / Modules */}
          <div className="p-6 rounded-3xl bg-white border border-[#E8E2D5] space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#231E1B] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#C85A32]" />
                  Sub-Projects / Modules ({subProjectsList.length})
                </h3>
                <p className="text-xs text-[#70675D] mt-0.5">
                  Apps, dashboards, or services within this project for structured issue tracking.
                </p>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={openAddSubProject}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold text-white bg-[#C85A32] hover:bg-[#993F1C] flex items-center gap-1 cursor-pointer transition-all active:scale-95 shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Sub-Project
                </button>
              )}
            </div>

            {showSubProjectForm && canManage && (
              <form
                onSubmit={handleSaveSubProject}
                className="p-4 rounded-2xl bg-[#FAF8F3] border border-[#E8E2D5] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#231E1B]">
                    {editingSubProject ? 'Edit Sub-Project' : 'New Sub-Project'}
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSubProjectForm(false);
                      setEditingSubProject(null);
                      setSpError(null);
                    }}
                    className="text-xs text-[#70675D] hover:text-[#231E1B] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {spError && (
                  <div className="p-2.5 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{spError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={spName}
                    onChange={(e) => setSpName(e.target.value)}
                    placeholder="Sub-project name (e.g., Mobile App)"
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-[#DDD6C8] bg-white text-xs text-[#231E1B] focus:outline-hidden focus:border-[#C85A32]"
                  />
                  <select
                    value={spType}
                    onChange={(e) => setSpType(e.target.value as SubProjectType)}
                    className="px-3 py-2 rounded-xl border border-[#DDD6C8] bg-white text-xs text-[#231E1B] focus:outline-hidden focus:border-[#C85A32] cursor-pointer"
                  >
                    <option value="APP">App</option>
                    <option value="DASHBOARD">Dashboard</option>
                    <option value="WEB">Web</option>
                    <option value="API">API</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <input
                  type="text"
                  maxLength={300}
                  value={spDescription}
                  onChange={(e) => setSpDescription(e.target.value)}
                  placeholder="Optional short description..."
                  className="w-full px-3 py-2 rounded-xl border border-[#DDD6C8] bg-white text-xs text-[#231E1B] focus:outline-hidden focus:border-[#C85A32]"
                />

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={spSubmitting}
                    onClick={() => {
                      setShowSubProjectForm(false);
                      setEditingSubProject(null);
                      setSpError(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#DDD6C8] bg-white text-xs font-semibold text-[#70675D] hover:bg-[#F5F1E8] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={spSubmitting}
                    className="px-4 py-1.5 rounded-xl bg-[#C85A32] hover:bg-[#993F1C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {spSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {spSubmitting ? 'Saving...' : editingSubProject ? 'Save Changes' : 'Create Sub-Project'}
                  </button>
                </div>
              </form>
            )}

            {subProjectsList.length === 0 ? (
              <p className="text-xs text-[#70675D] italic bg-[#FAF8F3] p-4 rounded-2xl border border-dashed border-[#DDD6C8] text-center">
                No sub-projects added yet — add apps or dashboards to tag issues precisely
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {subProjectsList.map((sp) => {
                  const typeLabel =
                    sp.type === 'APP'
                      ? 'App'
                      : sp.type === 'DASHBOARD'
                      ? 'Dashboard'
                      : sp.type === 'WEB'
                      ? 'Web'
                      : sp.type === 'API'
                      ? 'API'
                      : 'Other';
                  const issueCount = sp._count?.issues ?? 0;
                  return (
                    <div
                      key={sp.id}
                      className="p-3.5 rounded-2xl bg-[#FAF8F3] border border-[#EBE4D5] flex flex-col justify-between gap-2.5 shadow-2xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-[#231E1B] truncate">{sp.name}</span>
                          <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FBF0EC] text-[#C85A32] border border-[#F0D5C9]">
                            {typeLabel}
                          </span>
                        </div>
                        {sp.description && (
                          <p className="text-[11px] text-[#70675D] line-clamp-2">{sp.description}</p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[#EDE7DC] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#70675D]">
                          {issueCount} {issueCount === 1 ? 'issue' : 'issues'}
                        </span>
                        {canManage && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditSubProject(sp)}
                              className="p-1.5 rounded-lg text-[#70675D] hover:text-[#C85A32] hover:bg-white transition-colors cursor-pointer"
                              title={`Edit ${sp.name}`}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteSubProjectError(null);
                                setDeleteSubProjectTarget(sp);
                              }}
                              className="p-1.5 rounded-lg text-[#991B1B] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                              title={`Delete ${sp.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Status Override History */}
          {project.statusLogs && project.statusLogs.length > 0 && (
            <div className="p-6 rounded-3xl bg-white border border-[#E8E2D5] space-y-3">
              <h4 className="font-serif text-base font-bold text-[#231E1B] flex items-center gap-2">
                <History className="w-4 h-4 text-[#C85A32]" />
                Status Override Audit Trail
              </h4>
              <div className="divide-y divide-[#F2ECE1]">
                {project.statusLogs.map((log) => (
                  <div key={log.id} className="py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#231E1B]">
                        Changed to {log.toStatus} (from {log.fromStatus})
                      </span>
                      <span className="text-[#8C8275]">
                        {new Date(log.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-[#554E44]">Reason: "{log.reason}"</p>
                    <span className="text-[10px] text-[#70675D]">Overridden by {log.user.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Change Log Entries */}
          {project.changeLogs && project.changeLogs.length > 0 && (
            <div className="p-6 rounded-3xl bg-white border border-[#E8E2D5] space-y-3">
              <h4 className="font-serif text-base font-bold text-[#231E1B]">Project Change Log</h4>
              <div className="space-y-2 text-xs">
                {project.changeLogs.map((entry) => (
                  <div key={entry.id} className="p-2.5 rounded-xl bg-[#FAF8F2] border border-[#EBE4D5]">
                    <div className="flex items-center justify-between font-semibold text-[#231E1B]">
                      <span>{entry.action}</span>
                      <span className="text-[10px] text-[#8C8275]">{entry.changedBy}</span>
                    </div>
                    <p className="text-[#554E44] mt-0.5">{entry.details}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ISSUES */}
      {activeTab === 'issues' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-serif text-lg font-bold text-[#231E1B]">
              Issues Log ({project.issues.length})
            </h3>
            <div className="flex items-center gap-2">
              {subProjectsList.length > 0 && (
                <select
                  value={issueSubProjectFilter}
                  onChange={(e) => setIssueSubProjectFilter(e.target.value)}
                  className="px-3 py-2 rounded-full border border-[#DDD6C8] bg-white text-xs font-medium text-[#231E1B] focus:outline-hidden focus:border-[#C85A32] min-h-[40px] cursor-pointer"
                >
                  <option value="ALL">All Sub-Projects</option>
                  {subProjectsList.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.type})
                    </option>
                  ))}
                </select>
              )}
              <button
                id="raise-issue-btn"
                onClick={() => {
                  setEditingIssueItem(null);
                  setShowNewIssueModal(true);
                }}
                className="px-3.5 py-2 rounded-full bg-[#C85A32] hover:bg-[#AD4722] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[44px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Raise Issue
              </button>
            </div>
          </div>

          <div className="text-xs text-[#70675D]">
            An issue is something that has already occurred. Critical issues trigger leadership alerts
            and force project status to Off Track.
          </div>

          <div className="space-y-3">
            {project.issues
              .filter((issue) =>
                issueSubProjectFilter === 'ALL' ? true : issue.subProjectId === issueSubProjectFilter
              )
              .map((issue) => {
              const isClosed = issue.state === 'Closed';
              return (
                <div
                  key={issue.id}
                  id={`issue-card-${issue.id}`}
                  className="p-4 rounded-2xl bg-white border border-[#EAE3D5] space-y-2 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <SeverityBadge severity={issue.severity} />
                        <span
                          className={`text-xs font-medium px-2 py-0.5 rounded-full ${isClosed ? 'bg-gray-100 text-gray-600' : 'bg-[#FBECE6] text-[#C85A32]'
                            }`}
                        >
                          {issue.state}
                        </span>
                        {issue.subProject && (
                          <span className="text-[11px] font-semibold text-[#C85A32] bg-[#FBF0EC] border border-[#F0D5C9] px-2.5 py-0.5 rounded-full">
                            {issue.subProject.name}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#554E44] bg-[#FAF8F4] border border-[#E8E2D5] px-2 py-0.5 rounded-full">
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
                            <span className="text-[#8F867A]">Unassigned</span>
                          )}
                        </span>
                      </div>
                      <h4 className="font-bold text-sm text-[#231E1B]">{issue.title}</h4>
                      <p className="text-xs text-[#554E44]">{issue.detail}</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(canManage || issue.raisedBy === currentUser?.id || issue.ownerId === currentUser?.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIssueItem(issue);
                            setShowNewIssueModal(true);
                          }}
                          className="p-2 rounded-full text-[#70675D] hover:text-[#C85A32] hover:bg-[#F5F1E8] active:scale-95 transition-all cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center shrink-0"
                          title="Edit issue"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {(() => {
                        const canManageIssue = canManage || issue.raisedBy === currentUser?.id || issue.ownerId === currentUser?.id;
                        if (isClosed && canManageIssue) {
                          return (
                            <button
                              onClick={() => {
                                setReopenIssueId(issue.id);
                                setShowReopenModal(true);
                              }}
                              className="px-3 py-1.5 rounded-full bg-[#F5F1E8] hover:bg-[#EAE4D6] text-xs font-semibold text-[#231E1B] min-h-[38px] cursor-pointer"
                            >
                              Reopen
                            </button>
                          );
                        }
                        if (!isClosed && canManageIssue) {
                          return (
                            <button
                              onClick={() => handleCloseIssue(issue.id)}
                              className="px-3 py-1.5 rounded-full bg-[#EBF2EB] hover:bg-[#DCEBDD] text-xs font-semibold text-[#2D5A34] min-h-[38px] cursor-pointer"
                            >
                              Close Issue
                            </button>
                          );
                        }
                        return null;
                      })()}
                      {(canManage || issue.raisedBy === currentUser?.id || issue.ownerId === currentUser?.id) && (
                        <button
                          onClick={() => handleDeleteIssue(issue.id, issue.title, issue.attachments?.length || 0)}
                          className="p-2 rounded-full text-[#991B1B] hover:bg-[#FEE2E2] active:scale-95 transition-all cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center shrink-0"
                          title="Delete issue and files from Cloudinary"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Steps to Reproduce */}
                  {issue.stepsToReproduce && (
                    <div className="bg-[#FAF7F0] border border-[#EAE4D6] rounded-xl p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#8C6D58] uppercase text-[10px] tracking-wider">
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
                            className="text-[11px] font-semibold text-[#C85A32] hover:underline flex items-center gap-1 cursor-pointer"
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
                        className={`font-mono text-[12px] text-[#443E38] whitespace-pre-wrap leading-relaxed ${!expandedSteps[issue.id] && issue.stepsToReproduce.length > 180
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
                      <span className="font-bold text-[#8C6D58] uppercase text-[10px] tracking-wider block">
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
                              className="group flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[#E8E2D5] bg-[#FAF8F5] hover:bg-[#F2EDE2] hover:border-[#C85A32]/60 cursor-pointer transition-all text-xs"
                              title={`View or download ${att.fileName}`}
                            >
                              {isImg ? (
                                <img
                                  src={apiUrl(`/api/issues/${issue.id}/attachments/${att.id}`)}
                                  alt={att.fileName}
                                  className="w-7 h-7 rounded-md object-cover border border-[#DDD6C8] shrink-0"
                                  onError={(e) => {
                                    (e.target as HTMLElement).style.display = 'none';
                                  }}
                                />
                              ) : att.fileName.endsWith('.pdf') ? (
                                <FileText className="w-4 h-4 text-red-600 shrink-0" />
                              ) : att.fileName.endsWith('.xls') || att.fileName.endsWith('.xlsx') ? (
                                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <Paperclip className="w-4 h-4 text-[#C85A32] shrink-0" />
                              )}
                              <div className="text-left">
                                <span className="font-medium text-[#231E1B] truncate max-w-[130px] block group-hover:text-[#C85A32]">
                                  {att.fileName}
                                </span>
                                <span className="text-[10px] text-[#8C8275]">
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
                    <div className="text-xs text-[#8C6D58] bg-[#FAF6EE] p-2 rounded-lg">
                      <strong>Reopen Reason:</strong> {issue.reopenComment}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-[#8C8275] pt-1 border-t border-[#F2ECE1]">
                    <span>Raised by: {issue.raiser?.name || 'Team member'}</span>
                    <span>{new Date(issue.raisedAt).toLocaleDateString()}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: RISKS */}
      {activeTab === 'risks' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg font-bold text-[#231E1B]">
              Risk Register ({project.risks.length})
            </h3>
            <button
              id="register-risk-btn"
              onClick={() => setShowNewRiskModal(true)}
              className="px-3.5 py-2 rounded-full bg-[#C85A32] hover:bg-[#AD4722] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[44px]"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Risk
            </button>
          </div>

          <div className="text-xs text-[#70675D]">
            A risk is something that might happen. High risks trigger executive attention. Risks
            without review in over 30 days are flagged stale.
          </div>

          <div className="space-y-3">
            {project.risks.map((risk) => {
              const isClosed = !!risk.closedAt;
              return (
                <div
                  key={risk.id}
                  id={`risk-card-${risk.id}`}
                  className="p-4 rounded-2xl bg-white border border-[#EAE3D5] space-y-2 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={risk.severity} />
                        {risk.isStale && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E]">
                            Stale (&gt;30d no review)
                          </span>
                        )}
                        {isClosed && (
                          <span className="text-[10px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                            Closed
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-sm text-[#231E1B]">{risk.description}</h4>
                      <p className="text-xs text-[#554E44]">
                        <strong>Mitigation:</strong> {risk.mitigation || 'No mitigation recorded yet.'}
                      </p>
                    </div>

                    {!isClosed && (canManage || risk.ownerId === currentUser?.id) && (
                      <button
                        onClick={() => handleCloseRisk(risk.id)}
                        className="px-3 py-1.5 rounded-full bg-[#EBF2EB] hover:bg-[#DCEBDD] text-xs font-semibold text-[#2D5A34] min-h-[38px] cursor-pointer"
                      >
                        Close Risk
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[#8C8275] pt-1 border-t border-[#F2ECE1]">
                    <span>Owner: {risk.owner?.name || project.owner?.name}</span>
                    <span>
                      Last reviewed: {new Date(risk.lastReviewedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: MILESTONES */}
      {activeTab === 'milestones' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg font-bold text-[#231E1B]">
              Milestones ({project.milestones.length})
            </h3>
            {canManageMilestones && (
              <button
                id="add-milestone-btn"
                onClick={() => setShowNewMilestoneModal(true)}
                className="px-3.5 py-2 rounded-full bg-[#C85A32] hover:bg-[#AD4722] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer min-h-[44px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Milestone
              </button>
            )}
          </div>

          <div className="space-y-3">
            {project.milestones.map((m) => {
              const isAchieved = !!m.actualDate;
              return (
                <div
                  key={m.id}
                  className="p-4 rounded-2xl bg-white border border-[#EAE3D5] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <MilestoneIcon className="w-4 h-4 text-[#C85A32]" />
                      <h4 className="font-bold text-sm text-[#231E1B]">{m.title}</h4>
                      {isAchieved ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBF2EB] text-[#2D5A34]">
                          Achieved
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#FAF6EE] text-[#70675D]">
                          Pending
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#70675D]">
                      Baseline: {new Date(m.baselineDate).toLocaleDateString()} · Forecast:{' '}
                      {new Date(m.forecastDate).toLocaleDateString()}
                      {m.actualDate && (
                        <span className="text-[#2D5A34] font-semibold"> · Actual: {new Date(m.actualDate).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>

                  {canManageMilestones && (
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      {isAchieved ? (
                        <button
                          id={`revert-milestone-${m.id}`}
                          onClick={() => handleToggleMilestoneAchieved(m.id, false)}
                          disabled={updatingMilestoneId === m.id}
                          className="px-3 py-1.5 rounded-xl border border-[#EAE3D5] hover:bg-[#FAF6EE] text-[#70675D] hover:text-[#231E1B] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 min-h-[36px]"
                          title="Revert milestone status to pending"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Revert to Pending
                        </button>
                      ) : (
                        <button
                          id={`achieve-milestone-${m.id}`}
                          onClick={() => handleToggleMilestoneAchieved(m.id, true)}
                          disabled={updatingMilestoneId === m.id}
                          className="px-3.5 py-1.5 rounded-xl bg-[#2D5A34] hover:bg-[#234729] text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50 min-h-[36px]"
                          title="Mark milestone as achieved today"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Achieved
                        </button>
                      )}

                      <button
                        id={`delete-milestone-${m.id}`}
                        onClick={() => handleDeleteMilestone(m.id, m.title)}
                        disabled={updatingMilestoneId === m.id}
                        className="p-2 rounded-xl text-[#A0988A] hover:text-[#B93815] hover:bg-[#FDF2F0] transition-colors cursor-pointer disabled:opacity-50"
                        title="Delete milestone"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 6: BUDGET */}
      {activeTab === 'budget' && canAccessBudget && (
        <ProjectBudgetTab projectId={project.id} projectName={project.name} />
      )}

      {/* TAB 7: APPROVAL REQUESTS */}
      {activeTab === 'approvals' && (
        <ProjectApprovalsTab projectId={project.id} projectName={project.name} projectOwnerId={project.ownerId} />
      )}

      {/* TAB 8: BASELINES & PLAN VS ACTUAL */}
      {activeTab === 'baselines' && (
        <ProjectBaselinesTab projectId={project.id} projectName={project.name} />
      )}

      {/* TAB 9: DOCUMENTS VAULT */}
      {activeTab === 'documents' && (
        <ProjectDocumentsTab projectId={project.id} projectName={project.name} />
      )}

      {/* TAB 10: PROJECT CHAT */}
      {activeTab === 'chat' && (
        <ProjectChatTab projectId={project.id} projectName={project.name} />
      )}

      {/* TAB 11: CHANGE LOG AUDIT */}
      {activeTab === 'changelog' && (
        <ProjectChangeLogTab projectId={project.id} projectName={project.name} />
      )}

      {/* MODAL: STATUS OVERRIDE */}
      {showOverrideModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowOverrideModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#231E1B]">Override Project Status</h4>
              <button
                onClick={() => setShowOverrideModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-[#F5F1E8] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#70675D]">
              Project Owner or CEO may override the calculated status. A formal justification reason is
              strictly required and recorded in the audit log.
            </p>

            <form onSubmit={handleStatusOverride} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Target Status
                </label>
                <select
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                >
                  <option value="ON_TRACK">On Track</option>
                  <option value="AT_RISK">At Risk</option>
                  <option value="OFF_TRACK">Off Track</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Reason / Justification <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Explain why this status is being manually overridden..."
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                {project.statusOverride ? (
                  <button
                    type="button"
                    onClick={handleRemoveOverride}
                    className="text-xs text-[#B3261E] hover:underline font-semibold min-h-[44px] flex items-center cursor-pointer"
                  >
                    Clear Override (Auto)
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOverrideModal(false)}
                    className="px-4 py-2 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] min-h-[44px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#AD4722] min-h-[44px] shadow-xs cursor-pointer active:scale-95"
                  >
                    Save Override
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW PHASE */}
      {showNewPhaseModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowNewPhaseModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#231E1B]">Add New Phase</h4>
              <button
                onClick={() => setShowNewPhaseModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-[#F5F1E8] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePhase} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Phase Name <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="text"
                  value={newPhaseName}
                  onChange={(e) => setNewPhaseName(e.target.value)}
                  placeholder="e.g. Phase 3: Final Acceptance"
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">Start Date</label>
                  <input
                    required
                    type="date"
                    value={newPhaseStart}
                    onChange={(e) => setNewPhaseStart(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">End Date</label>
                  <input
                    required
                    type="date"
                    value={newPhaseEnd}
                    onChange={(e) => setNewPhaseEnd(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewPhaseModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#AD4722] min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Creating...' : 'Create Phase'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW TASK */}
      {showNewTaskModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowNewTaskModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#231E1B]">Add New Task</h4>
              <button
                onClick={() => setShowNewTaskModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-[#F5F1E8] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Title (1-120 chars) <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  maxLength={120}
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="e.g. Calibrate safety sensors"
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                    {canAssignOthers ? 'Assignees' : 'Assignee'}
                  </label>
                  {canAssignOthers ? (
                    <MultiAssigneeSelect
                      users={assignableUsers}
                      selectedIds={selectedAssigneeIds}
                      onChange={setSelectedAssigneeIds}
                      disabled={submitting}
                    />
                  ) : (
                    <div className="w-full px-3 py-2.5 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] text-sm text-[#231E1B] min-h-[44px] flex items-center justify-between gap-2">
                      <span className="font-medium truncate">{currentUser?.name || 'Current User'}</span>
                      <span className="text-[11px] font-semibold text-[#70675D] shrink-0">(Self-task)</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">Priority</label>
                  <select
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value as any)}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  >
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">Start Date</label>
                  <input
                    required
                    type="date"
                    value={newTaskPlannedStart}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setNewTaskPlannedStart(nextStart);
                      setNewTaskDateError(null);
                      const effectiveEnd = newTaskPlannedEnd && newTaskPlannedEnd < nextStart ? nextStart : newTaskPlannedEnd;
                      if (newTaskPlannedEnd && newTaskPlannedEnd < nextStart) {
                        setNewTaskPlannedEnd(nextStart);
                      }
                      if (newTaskFrequency === 'DAILY') {
                        const d = parseFloat(newTaskDailyHours);
                        if (d > 0) {
                          setNewTaskPlannedHours(Math.min(999, Math.round(computeInclusiveDays(nextStart, effectiveEnd) * d)));
                        }
                      }
                    }}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">End Date</label>
                  <input
                    required
                    type="date"
                    min={newTaskPlannedStart || undefined}
                    value={newTaskPlannedEnd}
                    onChange={(e) => {
                      const nextEnd = e.target.value;
                      setNewTaskPlannedEnd(nextEnd);
                      if (newTaskPlannedStart && nextEnd < newTaskPlannedStart) {
                        setNewTaskDateError('End date cannot be earlier than start date');
                      } else {
                        setNewTaskDateError(null);
                      }
                      if (newTaskFrequency === 'DAILY') {
                        const d = parseFloat(newTaskDailyHours);
                        if (d > 0) {
                          setNewTaskPlannedHours(Math.min(999, Math.round(computeInclusiveDays(newTaskPlannedStart, nextEnd) * d)));
                        }
                      }
                    }}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  />
                </div>
              </div>

              {newTaskDateError && (
                <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B]">
                  {newTaskDateError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">Task Frequency</label>
                  <select
                    value={newTaskFrequency}
                    onChange={(e) => {
                      const nextFreq = e.target.value as 'ONE_TIME' | 'DAILY' | 'WEEKLY';
                      setNewTaskFrequency(nextFreq);
                      if (nextFreq === 'DAILY') {
                        const d = parseFloat(newTaskDailyHours || '4') || 4;
                        if (!newTaskDailyHours) setNewTaskDailyHours('4');
                        const days = computeInclusiveDays(newTaskPlannedStart, newTaskPlannedEnd);
                        setNewTaskPlannedHours(Math.min(999, Math.round(days * d)));
                      } else {
                        setNewTaskDailyHours('');
                      }
                    }}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  >
                    <option value="ONE_TIME">One-time</option>
                    <option value="DAILY">Daily (Per Day)</option>
                    <option value="WEEKLY">Weekly</option>
                  </select>
                </div>

                {newTaskFrequency === 'DAILY' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                      Hours / Day <span className="text-red-500">*</span>
                    </label>
                    <input
                      required
                      type="number"
                      min={0.5}
                      max={24}
                      step={0.5}
                      value={newTaskDailyHours}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewTaskDailyHours(val);
                        const d = parseFloat(val);
                        if (!isNaN(d) && d > 0) {
                          const days = computeInclusiveDays(newTaskPlannedStart, newTaskPlannedEnd);
                          setNewTaskPlannedHours(Math.min(999, Math.round(days * d)));
                        }
                      }}
                      className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                      Planned Hours (0-999)
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={999}
                      value={newTaskPlannedHours}
                      onChange={(e) => setNewTaskPlannedHours(Number(e.target.value))}
                      className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                    />
                  </div>
                )}
              </div>

              {newTaskFrequency === 'DAILY' && (
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                      Total Planned Hours (Auto-calculated)
                    </label>
                    <input
                      type="number"
                      readOnly
                      value={newTaskPlannedHours}
                      className="w-full p-2.5 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] text-sm text-[#70675D] min-h-[44px] cursor-not-allowed"
                    />
                  </div>
                  <div className="px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#EBE4D5] text-xs text-[#554E44]">
                    {computeInclusiveDays(newTaskPlannedStart, newTaskPlannedEnd)} day(s) &times;{' '}
                    {parseFloat(newTaskDailyHours || '0') || 0} hrs/day ={' '}
                    <strong className="text-[#231E1B]">{newTaskPlannedHours} hrs total</strong>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewTaskModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#AD4722] min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Creating...' : 'Create Task'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW ISSUE */}
      {showNewIssueModal && project && (
        <RaiseIssueModal
          isOpen={showNewIssueModal}
          onClose={() => {
            setShowNewIssueModal(false);
            setEditingIssueItem(null);
          }}
          onSuccess={(savedIssue) => {
            setProject((prev) => {
              if (!prev) return prev;
              const existing = (prev.issues || []).some((i) => i.id === savedIssue.id);
              return {
                ...prev,
                issues: existing
                  ? (prev.issues || []).map((i) => (i.id === savedIssue.id ? savedIssue : i))
                  : [savedIssue, ...(prev.issues || [])],
              };
            });
            showToast(
              'success',
              editingIssueItem
                ? `Issue "${savedIssue.title}" updated`
                : `Issue "${savedIssue.title}" logged`
            );
            setEditingIssueItem(null);
            fetchProject(false, { issues: true });
          }}
          projects={[{ id: project.id, name: project.name }]}
          fixedProjectId={project.id}
          editingIssue={editingIssueItem}
        />
      )}

      {/* MODAL: REOPEN ISSUE */}
      {showReopenModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowReopenModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#231E1B]">Reopen Issue</h4>
              <button
                onClick={() => setShowReopenModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-[#F5F1E8] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#70675D]">
              A non-empty comment explaining why this issue is being reopened is strictly required by
              the governance system.
            </p>
            <form onSubmit={handleReopenIssueSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Reopen Justification <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={reopenComment}
                  onChange={(e) => setReopenComment(e.target.value)}
                  placeholder="State the reason the issue is recurring or unresolved..."
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReopenModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#AD4722] min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Reopening...' : 'Reopen Issue'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW RISK */}
      {showNewRiskModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowNewRiskModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#231E1B]">Record Risk in Register</h4>
              <button
                onClick={() => setShowNewRiskModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-[#F5F1E8] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRisk} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Risk Description <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="text"
                  value={newRiskDesc}
                  onChange={(e) => setNewRiskDesc(e.target.value)}
                  placeholder="e.g. Lead time for replacement motors may exceed 4 weeks"
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">Severity</label>
                <select
                  value={newRiskSeverity}
                  onChange={(e) => setNewRiskSeverity(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High (Visible to CEO alerts)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Mitigation Plan
                </label>
                <textarea
                  rows={2}
                  value={newRiskMitigation}
                  onChange={(e) => setNewRiskMitigation(e.target.value)}
                  placeholder="Defaults to: No mitigation recorded yet."
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewRiskModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#AD4722] min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Saving...' : 'Save Risk'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW MILESTONE */}
      {showNewMilestoneModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowNewMilestoneModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-[#EAE3D5] space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-[#DDD6C8] rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-serif text-lg font-bold text-[#231E1B]">Add Project Milestone</h4>
              <button
                onClick={() => setShowNewMilestoneModal(false)}
                className="p-2 text-gray-500 hover:text-black rounded-xl hover:bg-[#F5F1E8] min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#70675D]">
              Milestone date must fall within the project start (
              {new Date(project.startDate).toLocaleDateString()}) and end (
              {new Date(project.endDate).toLocaleDateString()}) dates.
            </p>
            <form onSubmit={handleCreateMilestone} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Milestone Title <span className="text-red-500">*</span>
                </label>
                <input
                  required
                  type="text"
                  value={newMilestoneTitle}
                  onChange={(e) => setNewMilestoneTitle(e.target.value)}
                  placeholder="e.g. Factory Acceptance Test (FAT)"
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">Baseline Date</label>
                  <input
                    required
                    type="date"
                    value={newMilestoneBaseline}
                    onChange={(e) => setNewMilestoneBaseline(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#231E1B] mb-1">Forecast Date</label>
                  <input
                    required
                    type="date"
                    value={newMilestoneForecast}
                    onChange={(e) => setNewMilestoneForecast(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-sm min-h-[44px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewMilestoneModal(false)}
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] min-h-[44px] cursor-pointer flex-1 sm:flex-none disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#AD4722] min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex items-center justify-center gap-2 flex-1 sm:flex-none disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Adding...' : 'Save Milestone'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD MEMBER MODAL */}
      {showAddMemberModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setShowAddMemberModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-[#EAE3D5] space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#EAE3D5]">
              <h3 className="font-serif text-lg font-bold text-[#231E1B]">Add Member to Project</h3>
              <button
                onClick={() => setShowAddMemberModal(false)}
                className="p-1 text-[#8C8275] hover:text-[#231E1B] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddMember} className="space-y-4">
              {addMemberError && (
                <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{addMemberError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Select Team Member <span className="text-red-500">*</span>
                </label>
                {candidatesLoading ? (
                  <div className="p-2.5 rounded-xl border border-[#DDD6C8] bg-[#FAF8F4] text-xs text-[#70675D] flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C85A32]" />
                    <span>Loading eligible users...</span>
                  </div>
                ) : memberCandidates.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-[#DDD6C8] bg-[#FAF8F4] text-xs text-[#70675D]">
                    All active organization users are already in this project
                  </div>
                ) : (
                  <select
                    required
                    value={newMemberUserId}
                    onChange={(e) => setNewMemberUserId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-xs sm:text-sm bg-white"
                  >
                    <option value="">-- Choose User --</option>
                    {memberCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role || 'Staff'})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  Project Role
                </label>
                <select
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-xs sm:text-sm bg-white"
                >
                  <option value="Member">Member</option>
                  <option value="Lead">Lead</option>
                  <option value="Contributor">Contributor</option>
                  <option value="Reviewer">Reviewer</option>
                </select>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddMemberModal(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={memberSubmitting || !newMemberUserId || memberCandidates.length === 0}
                  className="px-5 py-2 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#993F1C] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95 flex items-center justify-center gap-2"
                >
                  {memberSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{memberSubmitting ? 'Adding...' : 'Add Member'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TRANSFER OWNERSHIP MODAL */}
      {showTransferOwnershipModal && project && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => !transferSubmitting && setShowTransferOwnershipModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-[#EAE3D5] space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#EAE3D5]">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#231E1B]">Transfer Project Ownership</h3>
                <p className="text-xs text-[#70675D] mt-0.5">{project.name}</p>
              </div>
              <button
                type="button"
                disabled={transferSubmitting}
                onClick={() => setShowTransferOwnershipModal(false)}
                className="p-1 text-[#8C8275] hover:text-[#231E1B] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTransferOwnership} className="space-y-4">
              {transferError && (
                <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{transferError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#231E1B] mb-1">
                  New Project Owner <span className="text-red-500">*</span>
                </label>
                {eligibleTransferMembers.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-[#DDD6C8] bg-[#FAF8F4] text-xs text-[#70675D]">
                    Add at least one active project member before transferring ownership
                  </div>
                ) : (
                  <select
                    required
                    value={transferNewOwnerId}
                    onChange={(e) => setTransferNewOwnerId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#DDD6C8] text-xs sm:text-sm bg-white"
                  >
                    <option value="">-- Choose Project Member --</option>
                    {eligibleTransferMembers.map((m: any) => {
                      const mUserId = m.userId || m.user?.id;
                      const mName = m.user?.name || 'Member';
                      const mRole = m.user?.role || m.role || 'Member';
                      return (
                        <option key={mUserId} value={mUserId}>
                          {mName} ({mRole})
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              <p className="text-xs text-[#70675D] bg-[#FAF7F0] p-3 rounded-xl border border-[#EAE3D5] leading-relaxed">
                Ownership will transfer immediately to the selected member. The current owner will remain a project member.
              </p>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={transferSubmitting}
                  onClick={() => setShowTransferOwnershipModal(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold bg-[#F5F1E8] hover:bg-[#EAE4D6] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferSubmitting || !transferNewOwnerId || eligibleTransferMembers.length === 0}
                  className="px-5 py-2 rounded-full text-xs font-semibold bg-[#C85A32] text-white hover:bg-[#993F1C] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs active:scale-95 flex items-center justify-center gap-2"
                >
                  {transferSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{transferSubmitting ? 'Transferring...' : 'Transfer Ownership'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Sub-Project Confirmation Modal */}
      {deleteSubProjectTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-[#DDD6C8] shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#EDE7DC]">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#FEE2E2] text-[#991B1B] flex items-center justify-center">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#231E1B]">Delete Sub-Project</h3>
                  <p className="text-xs text-[#70675D] mt-0.5">{deleteSubProjectTarget.name}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleteSubProjectSubmitting}
                onClick={() => {
                  setDeleteSubProjectTarget(null);
                  setDeleteSubProjectError(null);
                }}
                className="text-[#70675D] hover:text-[#231E1B] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[#70675D] leading-relaxed">
              Deleting this sub-project will not delete its issues. Existing issues will be preserved without a sub-project tag.
            </p>

            {deleteSubProjectError && (
              <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteSubProjectError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#EDE7DC]">
              <button
                type="button"
                disabled={deleteSubProjectSubmitting}
                onClick={() => {
                  setDeleteSubProjectTarget(null);
                  setDeleteSubProjectError(null);
                }}
                className="px-3 py-2 rounded-xl border border-[#DDD6C8] text-xs font-semibold text-[#70675F] hover:bg-[#FAF8F4] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSubProjectSubmitting}
                onClick={handleConfirmDeleteSubProject}
                className="px-4 py-2 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {deleteSubProjectSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {deleteSubProjectSubmitting ? 'Deleting...' : 'Delete Sub-Project'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EVIDENCE VIEWER MODAL */}
      {selectedEvidence && (
        <IssueEvidenceViewer
          issueId={selectedEvidence.issueId}
          attachment={selectedEvidence.attachment}
          onClose={() => setSelectedEvidence(null)}
          onDeleteAttachment={async (issueId, attachmentId) => {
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
              fetchProject(false, { issues: true });
            } catch (err: any) {
              showToast('error', err.message || 'Failed to delete attachment');
            }
          }}
        />
      )}
    </div>
  );
};
