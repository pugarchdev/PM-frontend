import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { invalidateUserQueries } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';

interface DryRunRow {
  rowNumber: number;
  name: string;
  email: string;
  phone: string;
  role: string;
  department: string;
  managerEmail: string;
  status: 'valid' | 'invalid';
  errors: string[];
}

interface DryRunResponse {
  dryRun: true;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  rows: DryRunRow[];
}

interface CommitResultRow {
  rowNumber: number;
  name: string;
  email: string;
  phone: string;
  role: string;
  status: 'created' | 'failed';
  errors: string[];
}

interface CommitResponse {
  dryRun: false;
  totalRows: number;
  createdCount: number;
  failedCount: number;
  emailsSent: number;
  emailsFailed: number;
  emailsSkippedReason: string | null;
  results: CommitResultRow[];
}

interface BulkUserUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId?: string;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.xls', '.xlsx', '.csv'];

export const BulkUserUploadModal: React.FC<BulkUserUploadModalProps> = ({
  isOpen,
  onClose,
  currentUserId,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);

  const [validating, setValidating] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<DryRunResponse | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [sendEmails, setSendEmails] = useState(false);

  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<CommitResponse | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const resetAll = () => {
    setStep(1);
    setSelectedFile(null);
    setFileError(null);
    setTemplateError(null);
    setDryRunResult(null);
    setPreviewFilter('all');
    setSendEmails(false);
    setCommitError(null);
    setCommitResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (validating || committing) return;
    resetAll();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    setTemplateError(null);
    try {
      const res = await apiFetch('/api/users/bulk-template');
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to download Excel template');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bulk-users-template.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setTemplateError(err?.message || 'Failed to download template');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    setFileError(null);
    if (!file) return;

    const lower = file.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!hasValidExt) {
      setSelectedFile(null);
      setFileError('Unsupported file format. Please select a .xls, .xlsx, or .csv file.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSelectedFile(null);
      setFileError('File size exceeds the 2 MB limit.');
      return;
    }

    setSelectedFile(file);
  };

  const handleValidatePreview = async () => {
    if (!selectedFile) return;
    setValidating(true);
    setFileError(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('dryRun', 'true');

      const res = await apiFetch('/api/users/bulk-pre-register', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to validate spreadsheet');
      }

      setDryRunResult(data as DryRunResponse);
      setPreviewFilter('all');
      setSendEmails(false);
      setCommitError(null);
      setStep(2);
    } catch (err: any) {
      setFileError(err?.message || 'Failed to validate spreadsheet');
    } finally {
      setValidating(false);
    }
  };

  const handleCommitImport = async () => {
    if (!selectedFile || !dryRunResult || dryRunResult.validCount === 0) return;
    setCommitting(true);
    setCommitError(null);
    try {
      const allowEmails = sendEmails && dryRunResult.validCount <= 15;
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('dryRun', 'false');
      formData.append('sendEmails', allowEmails ? 'true' : 'false');
      formData.append('portalUrl', window.location.origin);

      const res = await apiFetch('/api/users/bulk-pre-register', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to import users');
      }

      setCommitResult(data as CommitResponse);
      setStep(3);
      invalidateUserQueries(queryClient, currentUserId);
    } catch (err: any) {
      setCommitError(err?.message || 'Failed to import users');
    } finally {
      setCommitting(false);
    }
  };

  const filteredPreviewRows = (dryRunResult?.rows || []).filter((r) => {
    if (previewFilter === 'valid') return r.status === 'valid';
    if (previewFilter === 'invalid') return r.status === 'invalid';
    return true;
  });

  const failedCommitRows = (commitResult?.results || []).filter((r) => r.status === 'failed');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-surface border border-line rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto mt-3 sm:hidden" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent-soft border border-accent-border flex items-center justify-center text-accent shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-ink truncate">
                Bulk User Pre-Registration
              </h3>
              <p className="text-xs text-muted">
                Step {step} of 3 —{' '}
                {step === 1
                  ? 'Download template & select spreadsheet'
                  : step === 2
                  ? 'Review dry-run validation results'
                  : 'Import summary'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={validating || committing}
            onClick={handleClose}
            className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {step === 1 && (
            <div className="space-y-5">
              {/* Template Download */}
              <div className="p-4 rounded-xl bg-surface-subtle border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-ink">1. Download Dynamic Excel Template</div>
                  <p className="text-xs text-muted">
                    Includes required columns and a reference sheet of assignable roles for your hierarchy level.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={downloadingTemplate}
                  onClick={handleDownloadTemplate}
                  className="px-3.5 py-2 rounded-lg bg-surface hover:bg-surface-hover text-ink border border-line text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 min-h-[40px]"
                >
                  {downloadingTemplate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-accent" />
                  )}
                  {downloadingTemplate ? 'Downloading...' : 'Download Template'}
                </button>
              </div>

              {templateError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{templateError}</span>
                </div>
              )}

              {/* File Selection */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-ink">2. Select Completed Spreadsheet (.xls, .xlsx, .csv)</div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xls,.xlsx,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full p-6 rounded-xl border-2 border-dashed border-line-strong bg-surface-subtle hover:border-accent hover:bg-accent-soft/40 transition-colors flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
                >
                  <Upload className="w-6 h-6 text-accent" />
                  {selectedFile ? (
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-ink">{selectedFile.name}</p>
                      <p className="text-[11px] text-muted tabular-nums">
                        {(selectedFile.size / 1024).toFixed(1)} KB — Click to choose a different file
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-ink">Click to choose spreadsheet</p>
                      <p className="text-[11px] text-muted">Max 2 MB, up to 200 user rows</p>
                    </div>
                  )}
                </button>
              </div>

              {fileError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{fileError}</span>
                </div>
              )}
            </div>
          )}

          {step === 2 && dryRunResult && (
            <div className="space-y-4">
              {/* Summary Pills + Filter */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap tabular-nums">
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-surface-subtle text-ink border border-line">
                    Total Rows: {dryRunResult.totalRows}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Valid: {dryRunResult.validCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                    Errors: {dryRunResult.invalidCount}
                  </span>
                </div>

                {dryRunResult.invalidCount > 0 && (
                  <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-lg border border-line">
                    {[
                      { key: 'all', label: 'All' },
                      { key: 'valid', label: 'Valid Only' },
                      { key: 'invalid', label: 'Errors Only' },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setPreviewFilter(tab.key as any)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                          previewFilter === tab.key
                            ? 'bg-brand text-white'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Validation Preview Table */}
              <div className="border border-line rounded-xl overflow-hidden">
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-surface-subtle border-b border-line sticky top-0 text-[11px] text-muted uppercase">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Row #</th>
                        <th className="px-3 py-2.5 font-semibold">Name</th>
                        <th className="px-3 py-2.5 font-semibold">Email</th>
                        <th className="px-3 py-2.5 font-semibold">Phone</th>
                        <th className="px-3 py-2.5 font-semibold">Role</th>
                        <th className="px-3 py-2.5 font-semibold">Manager</th>
                        <th className="px-3 py-2.5 font-semibold">Status / Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {filteredPreviewRows.map((row) => (
                        <tr key={row.rowNumber} className="hover:bg-surface-subtle/60 align-top">
                          <td className="px-3 py-2 font-medium text-muted tabular-nums">{row.rowNumber}</td>
                          <td className="px-3 py-2 font-medium text-ink">{row.name || '—'}</td>
                          <td className="px-3 py-2 text-muted">{row.email || '—'}</td>
                          <td className="px-3 py-2 text-muted tabular-nums">{row.phone || '—'}</td>
                          <td className="px-3 py-2 text-ink">{row.role || '—'}</td>
                          <td className="px-3 py-2 text-muted">{row.managerEmail || '—'}</td>
                          <td className="px-3 py-2 space-y-1">
                            {row.status === 'valid' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" />
                                Valid
                              </span>
                            ) : (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
                                  <AlertCircle className="w-3 h-3" />
                                  Invalid
                                </span>
                                <ul className="list-disc pl-4 text-[11px] text-red-700 space-y-0.5">
                                  {row.errors.map((err, i) => (
                                    <li key={i}>{err}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Send Invitation Emails Toggle */}
              <div className="p-3.5 rounded-xl bg-surface-subtle border border-line space-y-2">
                <label className="flex items-center gap-2.5 text-xs font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={dryRunResult.validCount > 15 || dryRunResult.validCount === 0}
                    checked={dryRunResult.validCount <= 15 && sendEmails}
                    onChange={(e) => setSendEmails(e.target.checked)}
                    className="w-4 h-4 rounded border-line-strong text-accent cursor-pointer disabled:opacity-50"
                  />
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-accent" />
                    Send Invitation Emails
                  </span>
                </label>

                {dryRunResult.validCount > 15 && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Automatic emails are disabled for batches over 15 users to prevent timeouts. You can send invites individually from the Pending tab.
                  </p>
                )}
              </div>

              {commitError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{commitError}</span>
                </div>
              )}
            </div>
          )}

          {step === 3 && commitResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[11px] font-medium text-emerald-700">Created</div>
                  <div className="text-xl font-bold text-emerald-800 mt-0.5">{commitResult.createdCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200">
                  <div className="text-[11px] font-medium text-red-700">Skipped / Failed</div>
                  <div className="text-xl font-bold text-red-800 mt-0.5">{commitResult.failedCount}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-accent-soft border border-accent-border">
                  <div className="text-[11px] font-medium text-accent">Emails Sent</div>
                  <div className="text-xl font-bold text-ink mt-0.5">{commitResult.emailsSent}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-subtle border border-line">
                  <div className="text-[11px] font-medium text-muted">Emails Failed</div>
                  <div className="text-xl font-bold text-ink mt-0.5">{commitResult.emailsFailed}</div>
                </div>
              </div>

              {commitResult.emailsSkippedReason && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{commitResult.emailsSkippedReason}</span>
                </div>
              )}

              {failedCommitRows.length > 0 && (
                <div className="border border-red-200 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2 bg-red-50 border-b border-red-200 text-xs font-semibold text-red-800">
                    Failed / Skipped Rows ({failedCommitRows.length})
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-line bg-surface">
                    {failedCommitRows.map((r) => (
                      <div key={r.rowNumber} className="px-3.5 py-2 text-xs flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="font-semibold text-ink tabular-nums">Row {r.rowNumber}:</span>{' '}
                          <span className="text-ink">{r.name || r.email || 'Unknown'}</span>
                        </div>
                        <span className="text-red-700 text-right">{r.errors.join('; ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-surface-subtle border-t border-line flex items-center justify-end gap-2.5">
          {step === 1 && (
            <>
              <button
                type="button"
                disabled={validating}
                onClick={handleClose}
                className="px-4 py-2 rounded-lg bg-surface hover:bg-surface-hover text-ink border border-line text-xs font-medium cursor-pointer min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedFile || validating}
                onClick={handleValidatePreview}
                className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[40px]"
              >
                {validating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {validating ? 'Validating...' : 'Validate & Preview'}
              </button>
            </>
          )}

          {step === 2 && dryRunResult && (
            <>
              <button
                type="button"
                disabled={committing}
                onClick={() => {
                  setStep(1);
                  setCommitError(null);
                }}
                className="px-4 py-2 rounded-lg bg-surface hover:bg-surface-hover text-ink border border-line text-xs font-medium cursor-pointer disabled:opacity-50 min-h-[40px]"
              >
                Choose Different File
              </button>
              <button
                type="button"
                disabled={committing || dryRunResult.validCount === 0}
                onClick={handleCommitImport}
                className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[40px] tabular-nums"
              >
                {committing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {committing
                  ? 'Importing...'
                  : `Import ${dryRunResult.validCount} Valid ${dryRunResult.validCount === 1 ? 'User' : 'Users'}`}
              </button>
            </>
          )}

          {step === 3 && (
            <button
              type="button"
              onClick={handleClose}
              className="px-5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-medium cursor-pointer min-h-[40px]"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
