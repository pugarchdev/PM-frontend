import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  Briefcase,
  Building2,
  Calendar,
  Download,
  ExternalLink,
  Eye,
  FileText,
  IdCard,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Receipt,
  RefreshCw,
  Shield,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AdminExperienceLettersPanel } from '../components/AdminExperienceLettersPanel.tsx';
import { AttendanceTabPanel } from '../components/AttendanceTabPanel.tsx';
import { PdfCanvasViewer } from '../components/PdfCanvasViewer.tsx';
import {
  SalarySlipDTO,
  getSalarySlips,
  isSafePdfUrl,
} from '../services/salarySlipService.ts';
import {
  EmployeeProfileDTO,
  ExperienceLetterDTO,
  getEmployeeProfile,
  getExperienceLetter,
  getExperienceLetterPdfBlob,
} from '../services/employeeCornerService.ts';

type EmployeeCornerTab =
  | 'profile'
  | 'salary-slips'
  | 'attendance'
  | 'experience-letter'
  | 'manage-letters';

interface PdfPreviewState {
  title: string;
  subtitle: string;
  fileName: string;
  blobUrl: string;
}

const BASE_TABS: EmployeeCornerTab[] = ['profile', 'salary-slips', 'attendance', 'experience-letter'];

function formatDisplayDate(value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return fallback;
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getInitials(name: string | null | undefined): string {
  if (!name) return 'EC';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getEmploymentStatusBadge(status: string): string {
  const normalized = status.trim().toLowerCase();
  if (normalized === 'active') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (normalized.includes('notice')) {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function getSlipStatusBadge(status: SalarySlipDTO['status']): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'AVAILABLE':
      return {
        label: 'Available',
        classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'PROCESSING':
      return {
        label: 'Processing',
        classes: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    default:
      return {
        label: 'Not Available',
        classes: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

function getExperienceStatusBadge(status: ExperienceLetterDTO['status']): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'AVAILABLE':
      return {
        label: 'Available',
        classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'PROCESSING':
      return {
        label: 'Processing',
        classes: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    default:
      return {
        label: 'Not Eligible',
        classes: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const EmployeeCornerView: React.FC = () => {
  const { currentUser, canManageUsers, isExecutive } = useAuth();
  const canManageExperienceLetters = Boolean(
    canManageUsers || isExecutive || currentUser?.bypassPermissions
  );
  const allowedTabs: EmployeeCornerTab[] = canManageExperienceLetters
    ? [...BASE_TABS, 'manage-letters']
    : BASE_TABS;

  const [searchParams, setSearchParams] = useSearchParams();
  const initialParam = searchParams.get('tab') as EmployeeCornerTab | null;
  const [activeTab, setActiveTab] = useState<EmployeeCornerTab>(
    initialParam && allowedTabs.includes(initialParam) ? initialParam : 'profile'
  );

  // Profile State
  const [profile, setProfile] = useState<EmployeeProfileDTO | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Salary Slips State
  const [selectedFy, setSelectedFy] = useState<string>('ALL');
  const [availableFys, setAvailableFys] = useState<string[]>([]);
  const [slips, setSlips] = useState<SalarySlipDTO[]>([]);
  const [slipsIsMock, setSlipsIsMock] = useState<boolean>(false);
  const [slipsLoading, setSlipsLoading] = useState<boolean>(true);
  const [slipsError, setSlipsError] = useState<string | null>(null);
  const [slipActionId, setSlipActionId] = useState<string | null>(null);
  const [slipActionType, setSlipActionType] = useState<'preview' | 'download' | null>(null);

  // Experience Letter State
  const [experienceLetter, setExperienceLetter] = useState<ExperienceLetterDTO | null>(null);
  const [expLoading, setExpLoading] = useState<boolean>(true);
  const [expError, setExpError] = useState<string | null>(null);
  const [expActionLoading, setExpActionLoading] = useState<'preview' | 'download' | null>(null);

  // Action error banner
  const [actionError, setActionError] = useState<string | null>(null);

  // Shared PDF Preview Modal State
  const [previewModal, setPreviewModal] = useState<PdfPreviewState | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);

  // Sync URL ?tab= if navigated externally
  useEffect(() => {
    const param = searchParams.get('tab') as EmployeeCornerTab | null;
    if (param && allowedTabs.includes(param) && param !== activeTab) {
      setActiveTab(param);
    } else if (param && !allowedTabs.includes(param)) {
      setActiveTab('profile');
    }
  }, [searchParams, activeTab, canManageExperienceLetters]);

  const handleSelectTab = (tab: EmployeeCornerTab) => {
    setActiveTab(tab);
    setActionError(null);
    setSearchParams({ tab }, { replace: true });
  };

  const closePreviewModal = useCallback(() => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
    setPreviewModal(null);
  }, []);

  // Lock body scroll when preview modal is open
  useEffect(() => {
    if (!previewModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [previewModal]);

  // Cleanup any open blob URL on unmount
  useEffect(() => {
    return () => {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
    };
  }, []);

  const loadProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const data = await getEmployeeProfile();
      setProfile(data);
    } catch (err: any) {
      setProfileError(err?.message || 'Failed to load employee profile.');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const loadSalarySlips = useCallback(async (fy: string) => {
    setSlipsLoading(true);
    setSlipsError(null);
    try {
      const data = await getSalarySlips(fy === 'ALL' ? undefined : fy);
      setSlips(data.slips);
      setAvailableFys(data.availableFinancialYears || []);
      setSlipsIsMock(Boolean(data.isMockData));
    } catch (err: any) {
      setSlipsError(err?.message || 'Failed to load salary slips.');
    } finally {
      setSlipsLoading(false);
    }
  }, []);

  const loadExperienceLetter = useCallback(async () => {
    setExpLoading(true);
    setExpError(null);
    try {
      const data = await getExperienceLetter();
      setExperienceLetter(data);
    } catch (err: any) {
      setExpError(err?.message || 'Failed to load experience letter details.');
    } finally {
      setExpLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
    loadExperienceLetter();
  }, [loadProfile, loadExperienceLetter]);

  useEffect(() => {
    loadSalarySlips(selectedFy);
  }, [selectedFy, loadSalarySlips]);

  const openPdfInModal = (blob: Blob, title: string, subtitle: string, fileName: string) => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
    }
    const blobUrl = URL.createObjectURL(blob);
    activeBlobUrlRef.current = blobUrl;
    setPreviewModal({ title, subtitle, fileName, blobUrl });
  };

  const handlePreviewSlip = async (slip: SalarySlipDTO) => {
    if (slip.status !== 'AVAILABLE' || slipActionId) return;
    if (!isSafePdfUrl(slip.pdfUrl)) {
      setActionError('Salary slip PDF link is unavailable or invalid.');
      return;
    }

    setActionError(null);
    setSlipActionId(slip.id);
    setSlipActionType('preview');

    const title = 'Salary Slip';
    const subtitle = `${slip.monthLabel} ${slip.year} • ${slip.financialYear}`;
    const fileName = slip.fileName || `Salary_Slip_${slip.monthLabel}_${slip.year}.pdf`;

    try {
      const res = await fetch(slip.pdfUrl);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      openPdfInModal(blob, title, subtitle, fileName);
    } catch {
      // Graceful CORS fallback: let PdfCanvasViewer / modal header handle direct URL + Open in New Tab
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
      setPreviewModal({
        title,
        subtitle,
        fileName,
        blobUrl: slip.pdfUrl,
      });
    } finally {
      setSlipActionId(null);
      setSlipActionType(null);
    }
  };

  const handleDownloadSlip = async (slip: SalarySlipDTO) => {
    if (slip.status !== 'AVAILABLE' || slipActionId) return;
    if (!isSafePdfUrl(slip.pdfUrl)) {
      setActionError('Salary slip PDF link is unavailable or invalid.');
      return;
    }

    setActionError(null);
    setSlipActionId(slip.id);
    setSlipActionType('download');

    const fileName = slip.fileName || `Salary_Slip_${slip.monthLabel}_${slip.year}.pdf`;

    try {
      const res = await fetch(slip.pdfUrl);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, fileName);
    } catch {
      // Graceful cross-origin/CORS fallback
      window.open(slip.pdfUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setSlipActionId(null);
      setSlipActionType(null);
    }
  };

  const handlePreviewExperienceLetter = async () => {
    if (!experienceLetter || experienceLetter.status !== 'AVAILABLE' || expActionLoading) return;
    setActionError(null);
    setExpActionLoading('preview');
    try {
      const { blob, fileName } = await getExperienceLetterPdfBlob(true);
      openPdfInModal(
        blob,
        'Experience Letter',
        `${experienceLetter.employeeName} • ${fileName}`,
        fileName
      );
    } catch (err: any) {
      setActionError(err?.message || 'Unable to preview experience letter PDF.');
    } finally {
      setExpActionLoading(null);
    }
  };

  const handleDownloadExperienceLetter = async () => {
    if (!experienceLetter || experienceLetter.status !== 'AVAILABLE' || expActionLoading) return;
    setActionError(null);
    setExpActionLoading('download');
    try {
      const { blob, fileName } = await getExperienceLetterPdfBlob(false);
      triggerBlobDownload(blob, fileName);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to download experience letter PDF.');
    } finally {
      setExpActionLoading(null);
    }
  };

  const tabs: Array<{ id: EmployeeCornerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'profile', label: 'Employee Profile', icon: IdCard },
    { id: 'salary-slips', label: 'Salary Slips', icon: Receipt },
    { id: 'attendance', label: 'Attendance', icon: Calendar },
    { id: 'experience-letter', label: 'Experience Letter', icon: Award },
    ...(canManageExperienceLetters
      ? [{ id: 'manage-letters' as EmployeeCornerTab, label: 'Manage Letters', icon: Shield }]
      : []),
  ];

  return (
    <div className="space-y-6 pb-20 sm:pb-24 max-w-full">
      {/* Top Identity Banner */}
      <div className="crest-surface bg-crest-ambient rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {profile?.profilePhotoUrl ? (
            <img
              src={profile.profilePhotoUrl}
              alt={profile.fullName}
              className="w-14 h-14 rounded-2xl object-cover border border-line shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl p-[1.5px] bg-gradient-to-br from-[#A8245B] via-[#D84326] to-[#D49446] shrink-0">
              <div className="w-full h-full rounded-[14px] bg-surface-subtle flex items-center justify-center text-base font-bold text-ink">
                {getInitials(profile?.fullName || currentUser?.name || 'Employee')}
              </div>
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-ink tracking-tight truncate">
                {profile?.fullName || currentUser?.name || 'Employee Corner'}
              </h1>
              {profile?.employeeId && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-accent-soft text-[#F5B7D0] border border-[#A8245B]/45 tabular-nums">
                  {profile.employeeId}
                </span>
              )}
            </div>
            <p className="text-xs text-muted truncate">
              {profile?.designation || currentUser?.role || 'Team Member'} &bull;{' '}
              {profile?.department || currentUser?.department || 'Workspace'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-subtle border border-line text-xs text-muted">
            <ShieldCheck className="w-3.5 h-3.5 text-accent" />
            Self-Service Hub
          </span>
        </div>
      </div>

      {/* Mobile Tab Strip (lg:hidden) */}
      <div className="lg:hidden overflow-x-auto no-scrollbar pb-1">
        <div className="inline-flex items-center gap-1.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'crest-btn-primary'
                    : 'bg-surface border border-line text-muted hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Shared Action Error Alert */}
      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate sm:whitespace-normal">{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="p-1 rounded-lg hover:bg-rose-500/20 shrink-0 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Two-Column Layout */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Vertical Sub-Nav (lg+) */}
        <aside className="hidden lg:flex lg:w-56 shrink-0 flex-col gap-1 crest-surface rounded-xl p-2.5 sticky top-4 self-start">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isAdminTab = tab.id === 'manage-letters';
            return (
              <React.Fragment key={tab.id}>
                {isAdminTab && <div className="my-1.5 border-t border-line" />}
                <button
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-accent-soft text-ink border-l-2 border-brand'
                      : 'text-muted hover:text-ink hover:bg-surface-subtle border-l-2 border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-accent' : 'text-muted'}`} />
                  <span className="truncate">{tab.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </aside>

        {/* Right Content Area */}
        <div className="flex-1 min-w-0 w-full">

      {/* TAB 1: EMPLOYEE PROFILE */}
      {activeTab === 'profile' && (
        <div className="space-y-4">
          {profileLoading ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="h-56 rounded-xl crest-surface" />
                <div className="h-56 rounded-xl crest-surface" />
              </div>
            </div>
          ) : profileError ? (
            <div className="crest-surface p-6 rounded-xl text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <p className="text-sm font-medium text-ink">{profileError}</p>
              <button
                type="button"
                onClick={loadProfile}
                className="crest-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : profile ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Bento Card 1: Personal Details */}
              <div className="crest-surface p-5 rounded-xl space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-line">
                  <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                    <User className="w-4 h-4 text-accent" />
                    Personal Details
                  </h3>
                  {profile.isMockData && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Sample Data
                    </span>
                  )}
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Full Name
                    </dt>
                    <dd className="mt-1 font-semibold text-ink">{profile.fullName}</dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Employee ID
                    </dt>
                    <dd className="mt-1 font-semibold text-ink tabular-nums">{profile.employeeId}</dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line sm:col-span-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Residential Address
                    </dt>
                    <dd className="mt-1 font-medium text-ink leading-relaxed">{profile.address}</dd>
                  </div>
                </dl>
              </div>

              {/* Bento Card 2: Employment & Role */}
              <div className="crest-surface p-5 rounded-xl space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-line">
                  <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-accent" />
                    Employment &amp; Role
                  </h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getEmploymentStatusBadge(
                      profile.employmentStatus
                    )}`}
                  >
                    {profile.employmentStatus}
                  </span>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Designation
                    </dt>
                    <dd className="mt-1 font-semibold text-ink">{profile.designation}</dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Employment Type
                    </dt>
                    <dd className="mt-1 font-semibold text-ink">{profile.employmentType}</dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Date of Joining
                    </dt>
                    <dd className="mt-1 font-semibold text-ink tabular-nums">
                      {formatDisplayDate(profile.dateOfJoining)}
                    </dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Reporting Manager
                    </dt>
                    <dd className="mt-1 font-semibold text-ink truncate">{profile.reportingManager}</dd>
                  </div>
                </dl>
              </div>

              {/* Bento Card 3: Organization & Contact */}
              <div className="crest-surface p-5 rounded-xl space-y-4 lg:col-span-2">
                <h3 className="text-sm font-bold text-ink flex items-center gap-2 pb-2.5 border-b border-line">
                  <Building2 className="w-4 h-4 text-accent" />
                  Organization &amp; Contact
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Department
                    </dt>
                    <dd className="mt-1 font-semibold text-ink truncate">{profile.department}</dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Office Location
                    </dt>
                    <dd className="mt-1 font-semibold text-ink truncate">{profile.officeLocation}</dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Official Email
                    </dt>
                    <dd className="mt-1 font-semibold text-ink break-all">{profile.officialEmail}</dd>
                  </div>
                  <div className="p-3 rounded-lg bg-surface-subtle border border-line">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Contact Number
                    </dt>
                    <dd className="mt-1 font-semibold text-ink tabular-nums">{profile.contactNumber}</dd>
                  </div>
                </dl>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 2: SALARY SLIPS */}
      {activeTab === 'salary-slips' && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="p-4 rounded-xl bg-surface border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <label
                htmlFor="salary-fy-filter"
                className="text-xs font-semibold text-ink whitespace-nowrap"
              >
                Financial Year:
              </label>
              <select
                id="salary-fy-filter"
                value={selectedFy}
                onChange={(e) => setSelectedFy(e.target.value)}
                className="px-3 py-2 rounded-lg bg-surface-subtle border border-line text-xs sm:text-sm font-medium text-ink focus:outline-hidden focus:border-accent min-h-[38px]"
              >
                <option value="ALL">All Years</option>
                {availableFys.map((fy) => (
                  <option key={fy} value={fy}>
                    {fy}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted tabular-nums">
                {slips.length} {slips.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            {slipsIsMock && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 w-fit">
                Sample Data &bull; Pending Payroll Portal API
              </span>
            )}
          </div>

          {slipsLoading ? (
            <div className="space-y-2.5 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 rounded-xl bg-surface border border-line" />
              ))}
            </div>
          ) : slipsError ? (
            <div className="p-6 rounded-xl bg-surface border border-line text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <p className="text-sm font-medium text-ink">{slipsError}</p>
              <button
                type="button"
                onClick={() => loadSalarySlips(selectedFy)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : slips.length === 0 ? (
            <div className="p-8 rounded-xl bg-surface border border-line text-center space-y-2">
              <Receipt className="w-8 h-8 text-muted mx-auto" />
              <p className="text-sm font-semibold text-ink">No salary slips found</p>
              <p className="text-xs text-muted">
                No payroll records are available for the selected financial year.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table (md+) */}
              <div className="hidden md:block crest-surface rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="crest-table-header">
                      <th className="py-3 px-4">Month &amp; Year</th>
                      <th className="py-3 px-4">Financial Year</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {slips.map((slip) => {
                      const badge = getSlipStatusBadge(slip.status);
                      const isAvailable = slip.status === 'AVAILABLE';
                      const isRowBusy = slipActionId === slip.id;
                      return (
                        <tr
                          key={slip.id}
                          className="hover:bg-surface-hover/50 transition-colors"
                        >
                          <td className="py-3.5 px-4 font-semibold text-ink">
                            {slip.monthLabel} {slip.year}
                          </td>
                          <td className="py-3.5 px-4 text-muted tabular-nums">
                            {slip.financialYear}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${badge.classes}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={!isAvailable || Boolean(slipActionId)}
                                onClick={() => handlePreviewSlip(slip)}
                                className="crest-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                              >
                                {isRowBusy && slipActionType === 'preview' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                disabled={!isAvailable || Boolean(slipActionId)}
                                onClick={() => handleDownloadSlip(slip)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                              >
                                {isRowBusy && slipActionType === 'download' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span>Download</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (< md) */}
              <div className="md:hidden space-y-3">
                {slips.map((slip) => {
                  const badge = getSlipStatusBadge(slip.status);
                  const isAvailable = slip.status === 'AVAILABLE';
                  const isRowBusy = slipActionId === slip.id;
                  return (
                    <div
                      key={slip.id}
                      className="p-4 rounded-xl bg-surface border border-line space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-ink">
                            {slip.monthLabel} {slip.year}
                          </h3>
                          <p className="text-xs text-muted tabular-nums mt-0.5">
                            {slip.financialYear}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border shrink-0 ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={!isAvailable || Boolean(slipActionId)}
                          onClick={() => handlePreviewSlip(slip)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[40px]"
                        >
                          {isRowBusy && slipActionType === 'preview' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>Preview</span>
                        </button>
                        <button
                          type="button"
                          disabled={!isAvailable || Boolean(slipActionId)}
                          onClick={() => handleDownloadSlip(slip)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[40px]"
                        >
                          {isRowBusy && slipActionType === 'download' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Download</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: READ-ONLY ATTENDANCE */}
      {activeTab === 'attendance' && (
        <AttendanceTabPanel rawMobile={currentUser?.phone || profile?.contactNumber} />
      )}

      {/* TAB 4: EXPERIENCE LETTER */}
      {activeTab === 'experience-letter' && (
        <div className="space-y-4">
          {expLoading ? (
            <div className="h-72 rounded-xl bg-surface border border-line animate-pulse" />
          ) : expError ? (
            <div className="p-6 rounded-xl bg-surface border border-line text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <p className="text-sm font-medium text-ink">{expError}</p>
              <button
                type="button"
                onClick={loadExperienceLetter}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : experienceLetter ? (
            <div className="max-w-3xl mx-auto crest-surface rounded-xl overflow-hidden">
              <div
                className="h-1.5 w-full"
                style={{
                  background: 'linear-gradient(90deg, #4B0E3A 0%, #A8245B 50%, #D49446 100%)',
                }}
              />
              <div className="p-5 sm:p-6 space-y-5">
              {/* Header & Status Badges */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
                <div className="space-y-1">
                  <h2 className="font-display text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                    <Award className="w-5 h-5 text-accent" />
                    <span>Experience Letter</span>
                  </h2>
                  <p className="text-xs text-muted">
                    Official employment tenure certification and downloadable letter.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {(() => {
                    const badge = getExperienceStatusBadge(experienceLetter.status);
                    return (
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold border ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                    );
                  })()}
                  {experienceLetter.status === 'AVAILABLE' && (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-accent-soft text-accent border border-line">
                      {experienceLetter.sourceType === 'UPLOADED'
                        ? 'Signed PDF'
                        : 'System Generated'}
                    </span>
                  )}
                </div>
              </div>

              {/* All 7 Required Fields */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs sm:text-sm">
                <div className="p-3.5 rounded-lg bg-surface-subtle border border-line">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Employee Name
                  </dt>
                  <dd className="mt-1 font-semibold text-ink">
                    {experienceLetter.employeeName || '—'}
                  </dd>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-subtle border border-line">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Employee ID
                  </dt>
                  <dd className="mt-1 font-semibold text-ink tabular-nums">
                    {experienceLetter.employeeId || '—'}
                  </dd>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-subtle border border-line">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Designation
                  </dt>
                  <dd className="mt-1 font-semibold text-ink">
                    {experienceLetter.designation || '—'}
                  </dd>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-subtle border border-line">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Department
                  </dt>
                  <dd className="mt-1 font-semibold text-ink">
                    {experienceLetter.department || '—'}
                  </dd>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-subtle border border-line">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Date of Joining
                  </dt>
                  <dd className="mt-1 font-semibold text-ink">
                    {formatDisplayDate(experienceLetter.dateOfJoining)}
                  </dd>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-subtle border border-line">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Last Working Date
                  </dt>
                  <dd className="mt-1 font-semibold text-ink">
                    {experienceLetter.lastWorkingDate
                      ? formatDisplayDate(experienceLetter.lastWorkingDate)
                      : '— (Currently Active)'}
                  </dd>
                </div>
                <div className="p-3.5 rounded-lg bg-surface-subtle border border-line sm:col-span-2 lg:col-span-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Letter Issue Date
                  </dt>
                  <dd className="mt-1 font-semibold text-ink">
                    {experienceLetter.letterIssueDate
                      ? formatDisplayDate(experienceLetter.letterIssueDate)
                      : '— (Not Issued)'}
                  </dd>
                </div>
              </dl>

              {/* Status Banner when NOT Available */}
              {experienceLetter.status !== 'AVAILABLE' && (
                <div className="p-4 rounded-xl bg-surface-subtle border border-line flex items-start gap-3">
                  <FileText className="w-5 h-5 text-muted shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-semibold text-ink">
                      {experienceLetter.status === 'PROCESSING'
                        ? 'Your experience letter is currently being processed.'
                        : 'Your experience letter has not been issued yet.'}
                    </p>
                    <p className="text-xs text-muted">
                      Preview and download will be enabled automatically once your letter is marked as Available.
                    </p>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={experienceLetter.status !== 'AVAILABLE' || Boolean(expActionLoading)}
                  onClick={handlePreviewExperienceLetter}
                  className="crest-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[42px] transition-colors"
                >
                  {expActionLoading === 'preview' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                  <span>Preview PDF</span>
                </button>
                <button
                  type="button"
                  disabled={experienceLetter.status !== 'AVAILABLE' || Boolean(expActionLoading)}
                  onClick={handleDownloadExperienceLetter}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer min-h-[42px] transition-colors"
                >
                  {expActionLoading === 'download' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>Download PDF</span>
                </button>
              </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 4: ADMIN MANAGE EXPERIENCE LETTERS */}
      {activeTab === 'manage-letters' && canManageExperienceLetters && (
        <AdminExperienceLettersPanel onPreviewPdf={openPdfInModal} />
      )}
        </div>
      </div>

      {/* Shared Touch-Scrollable PDF Preview Modal */}
      {previewModal && (
        <div
          className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden animate-in fade-in duration-200"
          onClick={closePreviewModal}
        >
          <div
            className="relative flex flex-col w-full max-w-4xl h-[90dvh] bg-surface border border-line rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Bar */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 bg-surface-subtle border-b border-line flex-wrap sm:flex-nowrap">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <FileText className="w-5 h-5 text-red-600 shrink-0" />
                <div className="min-w-0">
                  <h4 className="font-semibold text-sm text-ink truncate">
                    {previewModal.title}
                  </h4>
                  <p className="text-[11px] text-muted truncate">
                    {previewModal.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <a
                  href={previewModal.blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-hover text-ink border border-line flex items-center gap-1.5 min-h-[36px] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Open in New Tab</span>
                  <span className="sm:hidden">Open</span>
                </a>
                <a
                  href={previewModal.blobUrl}
                  download={previewModal.fileName}
                  className="px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover flex items-center gap-1.5 min-h-[36px] transition-colors shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </a>
                <button
                  type="button"
                  onClick={closePreviewModal}
                  className="p-1.5 text-muted hover:text-ink rounded-xl hover:bg-surface-hover min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Touch-Scrollable PDF Canvas Body */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain touch-pan-y bg-surface-subtle"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <PdfCanvasViewer src={previewModal.blobUrl} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
