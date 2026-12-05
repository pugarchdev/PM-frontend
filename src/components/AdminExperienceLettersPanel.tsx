import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  PenTool,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AdminExperienceLetterUserRow,
  ExperienceLetterAssetType,
  ExperienceLetterAssetsStatus,
  ExperienceLetterDTO,
  ExperienceLetterSourceType,
  ExperienceLetterStatus,
  deleteAdminExperienceLetterAsset,
  deleteAdminExperienceLetterPdf,
  getAdminExperienceLetterAssetBlobUrl,
  getAdminExperienceLetterAssets,
  getAdminExperienceLetterPdfBlob,
  getAdminExperienceLetters,
  saveAdminExperienceLetter,
  uploadAdminExperienceLetterAsset,
  uploadAdminExperienceLetterPdf,
} from '../services/employeeCornerService.ts';

const MAX_PDF_SIZE_BYTES = Math.floor(4.5 * 1024 * 1024);

interface AdminExperienceLettersPanelProps {
  onPreviewPdf: (blob: Blob, title: string, subtitle: string, fileName: string) => void;
}

interface ManageFormState {
  employeeName: string;
  employeeId: string;
  designation: string;
  department: string;
  dateOfJoining: string;
  lastWorkingDate: string;
  letterIssueDate: string;
  status: ExperienceLetterStatus;
  sourceType: ExperienceLetterSourceType;
  remarks: string;
}

function toDateInputValue(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function formatDisplayDate(value: string | null | undefined): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getStatusBadge(status: ExperienceLetterStatus | undefined) {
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

function getSourceBadge(letter: ExperienceLetterDTO | null) {
  if (!letter) return { label: '—', classes: 'text-muted' };
  if (letter.sourceType === 'UPLOADED') {
    return {
      label: 'Signed PDF',
      classes:
        'inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-accent-soft text-accent border border-line',
    };
  }
  return {
    label: 'Generated',
    classes:
      'inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-surface-subtle text-ink border border-line',
  };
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

export const AdminExperienceLettersPanel: React.FC<AdminExperienceLettersPanelProps> = ({
  onPreviewPdf,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [rows, setRows] = useState<AdminExperienceLetterUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Manage modal state
  const [selectedUser, setSelectedUser] = useState<AdminExperienceLetterUserRow | null>(null);
  const [currentLetter, setCurrentLetter] = useState<ExperienceLetterDTO | null>(null);
  const [form, setForm] = useState<ManageFormState>({
    employeeName: '',
    employeeId: '',
    designation: '',
    department: '',
    dateOfJoining: '',
    lastWorkingDate: '',
    letterIssueDate: '',
    status: 'NOT_ELIGIBLE',
    sourceType: 'GENERATED',
    remarks: '',
  });
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingPdf, setDeletingPdf] = useState(false);
  const [previewLoading, setPreviewLoading] = useState<'preview' | 'download' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Signature & Stamp asset state
  const [assetsExpanded, setAssetsExpanded] = useState(true);
  const [assetsStatus, setAssetsStatus] = useState<ExperienceLetterAssetsStatus>({
    hasSignature: false,
    hasStamp: false,
  });
  const [sigPreviewUrl, setSigPreviewUrl] = useState<string | null>(null);
  const [stampPreviewUrl, setStampPreviewUrl] = useState<string | null>(null);
  const [assetBusy, setAssetBusy] = useState<ExperienceLetterAssetType | null>(null);
  const sigInputRef = useRef<HTMLInputElement>(null);
  const stampInputRef = useRef<HTMLInputElement>(null);
  const assetUrlsRef = useRef<{ sig: string | null; stamp: string | null }>({
    sig: null,
    stamp: null,
  });

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Lock body scroll when Manage modal is open
  useEffect(() => {
    if (!selectedUser) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedUser]);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const res = await getAdminExperienceLetters({
        search: debouncedSearch,
        page,
        limit: 20,
      });
      setRows(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err: any) {
      setListError(err?.message || 'Failed to load employee experience letters.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const loadAssets = useCallback(async () => {
    try {
      const status = await getAdminExperienceLetterAssets();
      setAssetsStatus(status);

      const [nextSig, nextStamp] = await Promise.all([
        status.hasSignature ? getAdminExperienceLetterAssetBlobUrl('signature') : Promise.resolve(null),
        status.hasStamp ? getAdminExperienceLetterAssetBlobUrl('stamp') : Promise.resolve(null),
      ]);

      if (assetUrlsRef.current.sig) URL.revokeObjectURL(assetUrlsRef.current.sig);
      if (assetUrlsRef.current.stamp) URL.revokeObjectURL(assetUrlsRef.current.stamp);
      assetUrlsRef.current = { sig: nextSig, stamp: nextStamp };
      setSigPreviewUrl(nextSig);
      setStampPreviewUrl(nextStamp);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadAssets();
    return () => {
      if (assetUrlsRef.current.sig) URL.revokeObjectURL(assetUrlsRef.current.sig);
      if (assetUrlsRef.current.stamp) URL.revokeObjectURL(assetUrlsRef.current.stamp);
    };
  }, [loadAssets]);

  const handleAssetUpload = async (
    assetType: ExperienceLetterAssetType,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (assetType === 'signature' && sigInputRef.current) sigInputRef.current.value = '';
    if (assetType === 'stamp' && stampInputRef.current) stampInputRef.current.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.png') && !lower.endsWith('.jpg') && !lower.endsWith('.jpeg')) {
      const msg = 'Only PNG or JPG/JPEG images are supported for Signature and Stamp.';
      setModalError(msg);
      setToast({ type: 'error', message: msg });
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      const msg = 'Image exceeds the 4.5 MB maximum upload limit.';
      setModalError(msg);
      setToast({ type: 'error', message: msg });
      return;
    }

    setAssetBusy(assetType);
    setModalError(null);
    try {
      await uploadAdminExperienceLetterAsset(assetType, file);
      await loadAssets();
      setToast({
        type: 'success',
        message: `${assetType === 'signature' ? 'Signature' : 'Company stamp'} uploaded. Auto-generated PDFs will now include it.`,
      });
    } catch (err: any) {
      const msg = err?.message || `Failed to upload ${assetType}.`;
      setModalError(msg);
      setToast({ type: 'error', message: msg });
    } finally {
      setAssetBusy(null);
    }
  };

  const handleAssetDelete = async (assetType: ExperienceLetterAssetType) => {
    if (assetBusy) return;
    if (
      !window.confirm(
        `Remove the uploaded ${assetType === 'signature' ? 'signature' : 'company stamp'} from auto-generated letters?`
      )
    ) {
      return;
    }
    setAssetBusy(assetType);
    setModalError(null);
    try {
      await deleteAdminExperienceLetterAsset(assetType);
      await loadAssets();
      setToast({
        type: 'success',
        message: `${assetType === 'signature' ? 'Signature' : 'Company stamp'} removed.`,
      });
    } catch (err: any) {
      const msg = err?.message || `Failed to remove ${assetType}.`;
      setModalError(msg);
      setToast({ type: 'error', message: msg });
    } finally {
      setAssetBusy(null);
    }
  };

  const openManageModal = (row: AdminExperienceLetterUserRow) => {
    const existing = row.experienceLetter;
    setSelectedUser(row);
    setCurrentLetter(existing);
    setModalError(null);
    setForm({
      employeeName: existing?.employeeName || row.name || '',
      employeeId: existing?.employeeId || '',
      designation: existing?.designation || row.role || '',
      department: existing?.department || row.department || '',
      dateOfJoining: toDateInputValue(existing?.dateOfJoining),
      lastWorkingDate: toDateInputValue(existing?.lastWorkingDate),
      letterIssueDate: toDateInputValue(existing?.letterIssueDate),
      status: existing?.status || 'NOT_ELIGIBLE',
      sourceType: existing?.sourceType || 'GENERATED',
      remarks: existing?.remarks || '',
    });
  };

  const closeManageModal = () => {
    if (saving || uploading || deletingPdf) return;
    setSelectedUser(null);
    setCurrentLetter(null);
    setModalError(null);
  };

  const validateMetadataForm = (): string | null => {
    if (!form.employeeName.trim()) return 'Employee Name is required.';
    if (!form.employeeId.trim()) return 'Employee ID is required.';
    if (!form.designation.trim()) return 'Designation is required.';
    if (!form.department.trim()) return 'Department is required.';
    if (!form.dateOfJoining) return 'Date of Joining is required.';
    if (form.lastWorkingDate && form.lastWorkingDate < form.dateOfJoining) {
      return 'Last Working Date cannot be earlier than Date of Joining.';
    }
    if (
      form.sourceType === 'UPLOADED' &&
      form.status === 'AVAILABLE' &&
      !currentLetter?.hasUploadedFile
    ) {
      return 'Upload a signed PDF before marking an uploaded letter as Available, or switch to Auto-Generate PDF.';
    }
    return null;
  };

  const persistMetadata = async (
    overrideSourceType?: ExperienceLetterSourceType,
    overrideStatus?: ExperienceLetterStatus
  ): Promise<ExperienceLetterDTO | null> => {
    if (!selectedUser) return null;
    const payload = {
      employeeName: form.employeeName.trim(),
      employeeId: form.employeeId.trim(),
      designation: form.designation.trim(),
      department: form.department.trim(),
      dateOfJoining: form.dateOfJoining,
      lastWorkingDate: form.lastWorkingDate || null,
      letterIssueDate: form.letterIssueDate || null,
      status: overrideStatus ?? form.status,
      sourceType: overrideSourceType ?? form.sourceType,
      remarks: form.remarks.trim() || null,
    };
    const saved = await saveAdminExperienceLetter(selectedUser.id, payload);
    setCurrentLetter(saved);
    return saved;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || saving) return;

    const validationError = validateMetadataForm();
    if (validationError) {
      setModalError(validationError);
      return;
    }

    setSaving(true);
    setModalError(null);
    try {
      await persistMetadata();
      setToast({
        type: 'success',
        message: `Experience letter settings saved for ${form.employeeName.trim()}.`,
      });
      await fetchList();
    } catch (err: any) {
      setModalError(err?.message || 'Failed to save experience letter details.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (!file || !selectedUser) return;

    setModalError(null);

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setModalError('Only PDF (.pdf) files are allowed.');
      return;
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      setModalError('PDF file exceeds the 4.5 MB maximum upload limit.');
      return;
    }

    // Ensure metadata is saved first (if not saved yet, validate & save with PROCESSING/NOT_ELIGIBLE or current non-conflicting status)
    if (!currentLetter?.id) {
      if (
        !form.employeeName.trim() ||
        !form.employeeId.trim() ||
        !form.designation.trim() ||
        !form.department.trim() ||
        !form.dateOfJoining
      ) {
        setModalError(
          'Please fill in Employee Name, Employee ID, Designation, Department, and Date of Joining before uploading a PDF.'
        );
        return;
      }
      if (form.lastWorkingDate && form.lastWorkingDate < form.dateOfJoining) {
        setModalError('Last Working Date cannot be earlier than Date of Joining.');
        return;
      }
    }

    setUploading(true);
    try {
      if (!currentLetter?.id) {
        const safeInitialStatus: ExperienceLetterStatus =
          form.status === 'AVAILABLE' ? 'PROCESSING' : form.status;
        await persistMetadata('GENERATED', safeInitialStatus);
      }

      const uploaded = await uploadAdminExperienceLetterPdf(selectedUser.id, file);
      setCurrentLetter(uploaded);
      setForm((prev) => ({
        ...prev,
        sourceType: 'UPLOADED',
      }));
      setToast({
        type: 'success',
        message: `Signed PDF "${uploaded.fileName || file.name}" uploaded successfully.`,
      });
      await fetchList();
    } catch (err: any) {
      setModalError(err?.message || 'Failed to upload signed PDF.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteUploadedPdf = async () => {
    if (!selectedUser || !currentLetter?.hasUploadedFile || deletingPdf) return;
    if (
      !window.confirm(
        'Remove the uploaded signed PDF and revert to System Auto-Generate mode?'
      )
    ) {
      return;
    }

    setDeletingPdf(true);
    setModalError(null);
    try {
      const updated = await deleteAdminExperienceLetterPdf(selectedUser.id);
      setCurrentLetter(updated);
      setForm((prev) => ({ ...prev, sourceType: 'GENERATED' }));
      setToast({
        type: 'success',
        message: 'Uploaded PDF removed. Switched to System Auto-Generate mode.',
      });
      await fetchList();
    } catch (err: any) {
      setModalError(err?.message || 'Failed to remove uploaded PDF.');
    } finally {
      setDeletingPdf(false);
    }
  };

  const handleAdminPreviewPdf = async () => {
    if (!selectedUser || !currentLetter?.id || previewLoading) return;
    setModalError(null);
    setPreviewLoading('preview');
    try {
      const { blob, fileName } = await getAdminExperienceLetterPdfBlob(
        selectedUser.id,
        true
      );
      onPreviewPdf(
        blob,
        currentLetter.sourceType === 'UPLOADED'
          ? 'Signed Experience Letter (Preview)'
          : 'Experience Letter Draft (Preview)',
        `${currentLetter.employeeName} • ${fileName}`,
        fileName
      );
    } catch (err: any) {
      setModalError(err?.message || 'Failed to preview experience letter PDF.');
    } finally {
      setPreviewLoading(null);
    }
  };

  const handleAdminDownloadPdf = async () => {
    if (!selectedUser || !currentLetter?.id || previewLoading) return;
    setModalError(null);
    setPreviewLoading('download');
    try {
      const { blob, fileName } = await getAdminExperienceLetterPdfBlob(
        selectedUser.id,
        false
      );
      triggerBlobDownload(blob, fileName);
    } catch (err: any) {
      setModalError(err?.message || 'Failed to download experience letter PDF.');
    } finally {
      setPreviewLoading(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Summary Toolbar */}
      <div className="p-4 rounded-xl bg-surface border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search employee by name, email, or Employee ID..."
            className="w-full pl-9 pr-9 py-2 rounded-lg bg-surface-subtle border border-line text-xs sm:text-sm text-ink placeholder-muted focus:outline-hidden focus:border-accent min-h-[40px]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted hover:text-ink cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-accent" />
            <span>Admin Management</span>
          </span>
          <span className="tabular-nums">
            {total} {total === 1 ? 'employee' : 'employees'}
          </span>
        </div>
      </div>

      {/* Global Signature & Stamp Assets Bar */}
      <input
        ref={sigInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,image/png,image/jpeg"
        onChange={(e) => handleAssetUpload('signature', e)}
        className="hidden"
      />
      <input
        ref={stampInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,image/png,image/jpeg"
        onChange={(e) => handleAssetUpload('stamp', e)}
        className="hidden"
      />

      <div className="crest-surface rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setAssetsExpanded((v) => !v)}
          className="w-full px-4 py-3.5 bg-surface-subtle/70 border-b border-line flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-surface-hover/50 transition-colors"
        >
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-ink">
              Signatory Signature &amp; Company Stamp (Auto-Generated PDFs)
            </h3>
            <p className="text-[11px] text-muted">
              Upload PNG/JPG images to embed automatically in all system-generated Experience Letters.
            </p>
          </div>
          <span className="text-[11px] font-semibold text-accent shrink-0">
            {assetsExpanded ? 'Collapse' : 'Expand'}
          </span>
        </button>

        {assetsExpanded && (
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Signature Card */}
          <div className="p-3 rounded-xl bg-surface-subtle border border-line flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {sigPreviewUrl ? (
                <img
                  src={sigPreviewUrl}
                  alt="Signature"
                  className="w-16 h-10 object-contain rounded-lg bg-white border border-line p-1 shrink-0"
                />
              ) : (
                <div className="w-16 h-10 rounded-lg bg-surface border border-dashed border-line flex items-center justify-center text-muted shrink-0">
                  <PenTool className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink">Authorized Signature</div>
                <div className="text-[11px] text-muted">
                  {assetsStatus.hasSignature ? 'Uploaded (PNG/JPG)' : 'Not uploaded'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={Boolean(assetBusy)}
                onClick={() => sigInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-hover text-ink border border-line cursor-pointer disabled:opacity-50"
              >
                {assetBusy === 'signature' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{assetsStatus.hasSignature ? 'Replace' : 'Upload'}</span>
              </button>
              {assetsStatus.hasSignature && (
                <button
                  type="button"
                  disabled={Boolean(assetBusy)}
                  onClick={() => handleAssetDelete('signature')}
                  className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer disabled:opacity-50"
                  title="Remove signature"
                  aria-label="Remove signature"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Stamp Card */}
          <div className="p-3 rounded-xl bg-surface-subtle border border-line flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {stampPreviewUrl ? (
                <img
                  src={stampPreviewUrl}
                  alt="Company Stamp"
                  className="w-12 h-10 object-contain rounded-lg bg-white border border-line p-1 shrink-0"
                />
              ) : (
                <div className="w-12 h-10 rounded-lg bg-surface border border-dashed border-line flex items-center justify-center text-muted shrink-0">
                  <Stamp className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink">Company Stamp / Seal</div>
                <div className="text-[11px] text-muted">
                  {assetsStatus.hasStamp ? 'Uploaded (PNG/JPG)' : 'Not uploaded'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={Boolean(assetBusy)}
                onClick={() => stampInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-hover text-ink border border-line cursor-pointer disabled:opacity-50"
              >
                {assetBusy === 'stamp' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{assetsStatus.hasStamp ? 'Replace' : 'Upload'}</span>
              </button>
              {assetsStatus.hasStamp && (
                <button
                  type="button"
                  disabled={Boolean(assetBusy)}
                  onClick={() => handleAssetDelete('stamp')}
                  className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer disabled:opacity-50"
                  title="Remove company stamp"
                  aria-label="Remove company stamp"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Employee List */}
      {loading ? (
        <div className="space-y-2.5 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-16 rounded-xl bg-surface border border-line" />
          ))}
        </div>
      ) : listError ? (
        <div className="p-6 rounded-xl bg-surface border border-line text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
          <p className="text-sm font-medium text-ink">{listError}</p>
          <button
            type="button"
            onClick={fetchList}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="p-8 rounded-xl bg-surface border border-line text-center space-y-2">
          <FileText className="w-8 h-8 text-muted mx-auto" />
          <p className="text-sm font-semibold text-ink">No matching employees found</p>
          <p className="text-xs text-muted">
            Try adjusting your search query.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table (md+) */}
          <div className="hidden md:block crest-surface rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="crest-table-header">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Employee ID</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Issue Date</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {rows.map((row) => {
                  const letter = row.experienceLetter;
                  const statusBadge = getStatusBadge(letter?.status);
                  const sourceBadge = getSourceBadge(letter);
                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-surface-hover/50 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-ink">{row.name}</div>
                        <div className="text-xs text-muted">{row.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold text-ink tabular-nums">
                        {letter?.employeeId || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${statusBadge.classes}`}
                        >
                          {statusBadge.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={sourceBadge.classes}>{sourceBadge.label}</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted">
                        {formatDisplayDate(letter?.letterIssueDate)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openManageModal(row)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-white cursor-pointer transition-colors"
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                          <span>Manage</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3">
            {rows.map((row) => {
              const letter = row.experienceLetter;
              const statusBadge = getStatusBadge(letter?.status);
              const sourceBadge = getSourceBadge(letter);
              return (
                <div
                  key={row.id}
                  className="p-4 rounded-xl bg-surface border border-line space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-ink truncate">{row.name}</h3>
                      <p className="text-xs text-muted truncate">{row.email}</p>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border shrink-0 ${statusBadge.classes}`}
                    >
                      {statusBadge.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-muted pt-1 border-t border-line">
                    <div className="space-y-0.5">
                      <div>
                        ID:{' '}
                        <span className="font-semibold text-ink tabular-nums">
                          {letter?.employeeId || '—'}
                        </span>
                      </div>
                      <div>Issue: {formatDisplayDate(letter?.letterIssueDate)}</div>
                    </div>
                    <span className={sourceBadge.classes}>{sourceBadge.label}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openManageModal(row)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-white cursor-pointer min-h-[40px]"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Manage</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface border border-line text-ink hover:bg-surface-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <span className="text-xs text-muted tabular-nums">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface border border-line text-ink hover:bg-surface-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </>
      )}

      {/* Manage / Issue Experience Letter Slide-Over Drawer */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex justify-end"
          onClick={closeManageModal}
        >
          <div
            className="fixed inset-y-0 right-0 w-full max-w-2xl crest-drawer flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Drawer Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-4 bg-surface-subtle/90 border-b border-line">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-ink truncate">
                  Manage Experience Letter
                </h3>
                <p className="text-xs text-muted truncate">
                  {selectedUser.name} ({selectedUser.email})
                </p>
              </div>
              <button
                type="button"
                onClick={closeManageModal}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <form
              id="manage-letter-drawer-form"
              onSubmit={handleSave}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-6 space-y-5"
            >
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Metadata Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Employee Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={form.employeeName}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({ ...p, employeeName: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Employee ID <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    placeholder="e.g. EMP001"
                    value={form.employeeId}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({ ...p, employeeId: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Designation <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={form.designation}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({ ...p, designation: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Department <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={form.department}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({ ...p, department: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Date of Joining <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={form.dateOfJoining}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({ ...p, dateOfJoining: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Last Working Date
                  </label>
                  <input
                    type="date"
                    min={form.dateOfJoining || undefined}
                    value={form.lastWorkingDate}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({ ...p, lastWorkingDate: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Letter Issue Date
                  </label>
                  <input
                    type="date"
                    value={form.letterIssueDate}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({ ...p, letterIssueDate: e.target.value }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Availability Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => {
                      setModalError(null);
                      setForm((p) => ({
                        ...p,
                        status: e.target.value as ExperienceLetterStatus,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink focus:outline-hidden focus:border-accent min-h-[40px]"
                  >
                    <option value="NOT_ELIGIBLE">Not Eligible</option>
                    <option value="PROCESSING">Processing</option>
                    <option value="AVAILABLE">Available</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Remarks <span className="text-muted font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={form.remarks}
                  onChange={(e) => {
                    setModalError(null);
                    setForm((p) => ({ ...p, remarks: e.target.value }));
                  }}
                  placeholder="Optional remarks to include on generated letter or internal note..."
                  className="w-full px-3 py-2 rounded-lg bg-surface-subtle border border-line text-sm text-ink placeholder-muted focus:outline-hidden focus:border-accent"
                />
              </div>

              {/* Document Mode Switch (Option 1 + Option 2) */}
              <div className="p-4 rounded-xl bg-surface-subtle border border-line space-y-3.5">
                <div className="text-xs font-bold uppercase tracking-wider text-muted">
                  Document Mode
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setForm((p) => ({ ...p, sourceType: 'GENERATED' }));
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      form.sourceType === 'GENERATED'
                        ? 'bg-surface border-accent ring-1 ring-accent'
                        : 'bg-surface border-line hover:bg-surface-hover'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-ink">
                      <Sparkles className="w-4 h-4 text-accent shrink-0" />
                      <span>Auto-Generate PDF (System)</span>
                    </div>
                    <p className="text-[11px] text-muted mt-1">
                      Generates formal A4 letter PDF from the metadata above.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setForm((p) => ({ ...p, sourceType: 'UPLOADED' }));
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      form.sourceType === 'UPLOADED'
                        ? 'bg-surface border-accent ring-1 ring-accent'
                        : 'bg-surface border-line hover:bg-surface-hover'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-ink">
                      <Upload className="w-4 h-4 text-accent shrink-0" />
                      <span>Upload Signed PDF</span>
                    </div>
                    <p className="text-[11px] text-muted mt-1">
                      Upload a wet-signed or stamped PDF (max 4.5 MB).
                    </p>
                  </button>
                </div>

                {/* Mode-Specific Controls */}
                {form.sourceType === 'GENERATED' ? (
                  <div className="pt-2 border-t border-line space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="p-2.5 rounded-lg bg-surface border border-line flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PenTool className="w-3.5 h-3.5 text-accent shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-ink truncate">
                              Signature
                            </div>
                            <div className="text-[10px] text-muted">
                              {assetsStatus.hasSignature ? 'Active on PDF' : 'Not set'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(assetBusy)}
                            onClick={() => sigInputRef.current?.click()}
                            className="px-2 py-1 rounded-md text-[11px] font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                          >
                            {assetsStatus.hasSignature ? 'Replace' : 'Upload'}
                          </button>
                          {assetsStatus.hasSignature && (
                            <button
                              type="button"
                              disabled={Boolean(assetBusy)}
                              onClick={() => handleAssetDelete('signature')}
                              className="p-1 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                              title="Remove signature"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg bg-surface border border-line flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Stamp className="w-3.5 h-3.5 text-accent shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-ink truncate">
                              Company Stamp
                            </div>
                            <div className="text-[10px] text-muted">
                              {assetsStatus.hasStamp ? 'Active on PDF' : 'Not set'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(assetBusy)}
                            onClick={() => stampInputRef.current?.click()}
                            className="px-2 py-1 rounded-md text-[11px] font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                          >
                            {assetsStatus.hasStamp ? 'Replace' : 'Upload'}
                          </button>
                          {assetsStatus.hasStamp && (
                            <button
                              type="button"
                              disabled={Boolean(assetBusy)}
                              onClick={() => handleAssetDelete('stamp')}
                              className="p-1 rounded-md bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                              title="Remove stamp"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <p className="text-xs text-muted">
                        {currentLetter?.id
                          ? 'Preview or download draft PDF anytime (even while Processing).'
                          : 'Save metadata first to preview or download the generated draft.'}
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={!currentLetter?.id || Boolean(previewLoading)}
                          onClick={handleAdminPreviewPdf}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-hover text-ink border border-line disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {previewLoading === 'preview' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>Preview Draft PDF</span>
                        </button>
                        <button
                          type="button"
                          disabled={!currentLetter?.id || Boolean(previewLoading)}
                          onClick={handleAdminDownloadPdf}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-hover text-ink border border-line disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {previewLoading === 'download' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>Download Draft</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-line space-y-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleFileUpload}
                      className="hidden"
                    />

                    {currentLetter?.hasUploadedFile ? (
                      <div className="p-3 rounded-xl bg-surface border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileCheck2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink truncate">
                              {currentLetter.fileName || 'Signed_Experience_Letter.pdf'}
                            </div>
                            <div className="text-[11px] text-muted">
                              Signed PDF uploaded
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(previewLoading)}
                            onClick={handleAdminPreviewPdf}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                          >
                            {previewLoading === 'preview' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                            <span>Preview Uploaded PDF</span>
                          </button>
                          <button
                            type="button"
                            disabled={uploading}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                          >
                            {uploading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>Replace PDF</span>
                          </button>
                          <button
                            type="button"
                            disabled={deletingPdf}
                            onClick={handleDeleteUploadedPdf}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 cursor-pointer"
                          >
                            {deletingPdf ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            <span>Remove Uploaded PDF</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <p className="text-xs text-muted">
                          No signed PDF uploaded yet. Upload a PDF (max 4.5 MB).
                        </p>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-white cursor-pointer shrink-0"
                        >
                          {uploading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>{uploading ? 'Uploading...' : 'Select & Upload PDF'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

            </form>

            {/* Sticky Drawer Footer */}
            <div className="shrink-0 flex items-center justify-end gap-2.5 px-6 py-4 bg-surface-subtle/90 border-t border-line">
              <button
                type="button"
                onClick={closeManageModal}
                disabled={saving || uploading || deletingPdf}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-surface hover:bg-surface-hover text-muted hover:text-ink border border-line cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                form="manage-letter-drawer-form"
                disabled={saving || uploading || deletingPdf}
                className="crest-btn-primary inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
