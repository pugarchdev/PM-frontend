import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  AlertCircle,
  Loader2,
  Eye,
  FileText,
  Paperclip,
} from 'lucide-react';
import { apiFetch, apiUrl } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useProjectSubProjectsQuery, useProjectAssignableMembersQuery } from '../lib/queries.ts';
import { Issue, IssueAttachment, IssueSeverity } from '../types.ts';
import { IssueEvidenceViewer } from './IssueEvidenceViewer.tsx';
import { PdfCanvasViewer } from './PdfCanvasViewer.tsx';
import {
  BasketballUploader,
  MAX_EVIDENCE_FILES,
  type SelectedEvidenceFile,
} from './BasketballUploader.tsx';

interface RaiseIssueModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (issue: Issue) => void;
  projects: Array<{ id: string; name: string }>;
  initialProjectId?: string;
  fixedProjectId?: string;
  editingIssue?: Issue | null;
}

export const RaiseIssueModal: React.FC<RaiseIssueModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  projects,
  initialProjectId,
  fixedProjectId,
  editingIssue,
}) => {
  const { currentUser } = useAuth();
  const [projectId, setProjectId] = useState<string>('');
  const [subProjectId, setSubProjectId] = useState<string>('');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [severity, setSeverity] = useState<IssueSeverity>('Minor');
  const [detail, setDetail] = useState<string>('');
  const [stepsToReproduce, setStepsToReproduce] = useState<string>('');
  const [evidenceFiles, setEvidenceFiles] = useState<SelectedEvidenceFile[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [previewExistingAtt, setPreviewExistingAtt] = useState<IssueAttachment | null>(null);
  const [previewLocalFile, setPreviewLocalFile] = useState<SelectedEvidenceFile | null>(null);

  const submittingRef = useRef<boolean>(false);
  const isEditMode = Boolean(editingIssue);

  const { data: subProjects = [], isLoading: subProjectsLoading } = useProjectSubProjectsQuery(
    isOpen && projectId ? projectId : undefined,
    currentUser?.id
  );
  const { data: assignableMembers = [], isLoading: membersLoading } = useProjectAssignableMembersQuery(
    isOpen && projectId ? projectId : undefined,
    currentUser?.id
  );

  // Initialize or prefill form when modal opens or editingIssue changes
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (editingIssue) {
      setProjectId(editingIssue.projectId);
      setSubProjectId(editingIssue.subProjectId || '');
      setAssigneeId(editingIssue.assigneeId || '');
      setTitle(editingIssue.title);
      setSeverity(editingIssue.severity);
      setDetail(editingIssue.detail);
      setStepsToReproduce(editingIssue.stepsToReproduce || '');
      setEvidenceFiles([]);
    } else {
      const defaultProject = fixedProjectId || initialProjectId || projects[0]?.id || '';
      setProjectId(defaultProject);
      setSubProjectId('');
      setAssigneeId('');
      setTitle('');
      setSeverity('Minor');
      setDetail('');
      setStepsToReproduce('');
      setEvidenceFiles([]);
    }
  }, [isOpen, editingIssue, fixedProjectId, initialProjectId, projects]);

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    setSubProjectId('');
    setAssigneeId('');
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!projectId) {
      setFormError('Please select a project for this issue.');
      return;
    }
    if (!title.trim()) {
      setFormError('Issue title is required.');
      return;
    }
    if (!detail.trim()) {
      setFormError('Detailed context is required.');
      return;
    }
    if (!isEditMode && !stepsToReproduce.trim()) {
      setFormError('Steps to reproduce are required. Please describe how to trigger this bug.');
      return;
    }

    // Check if any attached files have validation errors
    if (!isEditMode) {
      const invalidFile = evidenceFiles.find((ef) => ef.error);
      if (invalidFile) {
        setFormError(`Please remove invalid attachment "${invalidFile.file.name}": ${invalidFile.error}`);
        return;
      }
    }

    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      let res: Response;
      if (isEditMode && editingIssue) {
        res = await apiFetch(`/api/issues/${editingIssue.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title.trim(),
            severity,
            detail: detail.trim(),
            ...(stepsToReproduce.trim() ? { stepsToReproduce: stepsToReproduce.trim() } : {}),
            subProjectId: subProjectId || null,
            assigneeId: assigneeId || null,
          }),
        });
      } else {
        const formData = new FormData();
        formData.append('projectId', projectId);
        formData.append('title', title.trim());
        formData.append('severity', severity);
        formData.append('detail', detail.trim());
        formData.append('stepsToReproduce', stepsToReproduce.trim());
        formData.append('subProjectId', subProjectId || '');
        formData.append('assigneeId', assigneeId || '');

        evidenceFiles.forEach((ef) => {
          formData.append('evidence', ef.file);
        });

        res = await apiFetch('/api/issues', {
          method: 'POST',
          body: formData,
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || (isEditMode ? 'Failed to update issue' : 'Failed to raise issue'));
      }

      // Cleanup preview URLs
      evidenceFiles.forEach((ef) => {
        if (ef.previewUrl) URL.revokeObjectURL(ef.previewUrl);
      });

      // Reset form
      setTitle('');
      setDetail('');
      setStepsToReproduce('');
      setEvidenceFiles([]);
      setFormError(null);

      onSuccess(data);
      onClose();
    } catch (err: any) {
      setFormError(err.message || 'An error occurred while submitting the issue.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile handle indicator */}
        <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden mb-1" />

        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <div>
            <h4 className="font-display text-xl font-bold text-ink">
              {isEditMode ? 'Edit Issue' : 'Raise New Issue'}
            </h4>
            <p className="text-xs text-muted mt-0.5">
              {isEditMode
                ? 'Update issue details, sub-project component, or assigned project member.'
                : 'Submit a project defect or operational issue with steps to reproduce and supporting evidence.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline Error Banner */}
        {formError && (
          <div className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FCA5A5] text-[#991B1B] text-xs flex items-start gap-2.5 animate-in fade-in duration-150">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div className="flex-1 font-medium leading-relaxed">{formError}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Row 1: Project & Severity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Project field */}
            <div>
              <label htmlFor="issue-project" className="block text-xs font-semibold text-ink mb-1">
                Project <span className="text-red-500">*</span>
              </label>
              <select
                id="issue-project"
                required
                disabled={!!fixedProjectId || isEditMode}
                value={projectId}
                onChange={(e) => handleProjectChange(e.target.value)}
                className={`w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px] bg-white text-ink focus:outline-none focus:border-accent ${
                  fixedProjectId || isEditMode ? 'bg-canvas text-muted cursor-not-allowed' : ''
                }`}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Severity field */}
            <div>
              <label htmlFor="issue-severity" className="block text-xs font-semibold text-ink mb-1">
                Severity
              </label>
              <select
                id="issue-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
                className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px] bg-white text-ink focus:outline-none focus:border-accent"
              >
                <option value="Minor">Minor (Informational / minor annoyance)</option>
                <option value="Major">Major (Blocks core feature or team workflow)</option>
                <option value="Critical">Critical (Immediate alert to CEO &amp; sets project Off Track)</option>
              </select>
            </div>
          </div>

          {/* Row 2: Sub-Project / App & Assign To */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="issue-subproject" className="block text-xs font-semibold text-ink mb-1">
                Sub-Project / App <span className="text-muted font-normal">(Optional)</span>
              </label>
              <select
                id="issue-subproject"
                disabled={!projectId || subProjectsLoading || subProjects.length === 0}
                value={subProjectId}
                onChange={(e) => setSubProjectId(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px] bg-white text-ink focus:outline-none focus:border-accent disabled:bg-canvas disabled:text-muted disabled:cursor-not-allowed"
              >
                {subProjectsLoading ? (
                  <option value="">Loading sub-projects...</option>
                ) : subProjects.length === 0 ? (
                  <option value="">No sub-projects configured</option>
                ) : (
                  <>
                    <option value="">Project-wide / None</option>
                    {subProjects.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name} ({sp.type})
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="issue-assignee" className="block text-xs font-semibold text-ink mb-1">
                Assign To <span className="text-muted font-normal">(Optional)</span>
              </label>
              <select
                id="issue-assignee"
                disabled={!projectId || membersLoading}
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px] bg-white text-ink focus:outline-none focus:border-accent disabled:bg-canvas disabled:text-muted"
              >
                <option value="">{membersLoading ? 'Loading members...' : 'Unassigned'}</option>
                {assignableMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Issue Title */}
          <div>
            <label htmlFor="issue-title" className="block text-xs font-semibold text-ink mb-1">
              Issue Title <span className="text-red-500">*</span>
            </label>
            <input
              id="issue-title"
              required
              type="text"
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Critical boiler pressure sensor communication failure"
              className="w-full p-2.5 rounded-xl border border-line-strong text-sm min-h-[44px] bg-white text-ink focus:outline-none focus:border-accent"
            />
          </div>

          {/* Detailed Context */}
          <div>
            <label htmlFor="issue-detail" className="block text-xs font-semibold text-ink mb-1">
              Detailed Context <span className="text-red-500">*</span>
            </label>
            <textarea
              id="issue-detail"
              required
              rows={3}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Describe the issue, what occurred, and the immediate operational consequence..."
              className="w-full p-2.5 rounded-xl border border-line-strong text-sm bg-white text-ink focus:outline-none focus:border-accent resize-y"
            />
          </div>

          {/* Steps to Reproduce */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="issue-steps" className="block text-xs font-semibold text-ink">
                Steps to Reproduce <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] text-muted">Numbered sequence of actions</span>
            </div>
            <textarea
              id="issue-steps"
              required
              rows={4}
              value={stepsToReproduce}
              onChange={(e) => setStepsToReproduce(e.target.value)}
              placeholder={`1. Open the project page\n2. Navigate to the affected module\n3. Perform the action that causes the issue\n4. Observe the unexpected result`}
              className="w-full p-2.5 rounded-xl border border-line-strong text-sm bg-white text-ink font-mono text-[13px] leading-relaxed focus:outline-none focus:border-accent resize-y"
            />
            <p className="text-[11px] text-muted mt-1">
              Provide exact steps so engineers and team members can independently reproduce and diagnose the bug.
            </p>
          </div>

          {/* 🏀 Proof / Evidence Upload — Basketball Experience (Create mode) */}
          {!isEditMode && (
            <>
              <BasketballUploader
                evidenceFiles={evidenceFiles}
                setEvidenceFiles={setEvidenceFiles}
                setFormError={setFormError}
                isSubmitting={submitting}
              />

              {evidenceFiles.length > 0 && (
                <div className="p-3 rounded-xl bg-surface-subtle border border-line space-y-2">
                  <div className="text-[11px] font-semibold text-muted uppercase tracking-wider flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-accent" />
                    Selected Proof Preview ({evidenceFiles.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {evidenceFiles.map((ef) => {
                      const isImg = ef.file.type.startsWith('image/') && Boolean(ef.previewUrl);
                      const isPdf = ef.file.type === 'application/pdf';
                      return (
                        <button
                          key={ef.id}
                          type="button"
                          onClick={() => setPreviewLocalFile(ef)}
                          className="group flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:border-accent text-xs cursor-pointer transition-colors"
                          title={`Preview ${ef.file.name}`}
                        >
                          {isImg ? (
                            <img
                              src={ef.previewUrl}
                              alt={ef.file.name}
                              className="w-8 h-8 rounded object-cover border border-line shrink-0"
                            />
                          ) : (
                            <FileText className="w-4 h-4 text-accent shrink-0" />
                          )}
                          <span className="max-w-[140px] truncate text-ink font-medium">{ef.file.name}</span>
                          {(isImg || isPdf) && <Eye className="w-3.5 h-3.5 text-muted group-hover:text-accent shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Existing Proof / Evidence Preview (Edit mode) */}
          {isEditMode && editingIssue && editingIssue.attachments && editingIssue.attachments.length > 0 && (
            <div className="p-3.5 rounded-xl bg-surface-subtle border border-line space-y-2">
              <div className="text-[11px] font-semibold text-muted uppercase tracking-wider flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-accent" />
                Proof / Evidence ({editingIssue.attachments.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {editingIssue.attachments.map((att) => {
                  const isImg = att.fileType === 'IMAGE' || att.mimeType.startsWith('image/');
                  return (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => setPreviewExistingAtt(att)}
                      className="group flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:border-accent text-xs cursor-pointer transition-colors"
                      title={`Preview ${att.fileName}`}
                    >
                      {isImg ? (
                        <img
                          src={apiUrl(`/api/issues/${editingIssue.id}/attachments/${att.id}`)}
                          alt={att.fileName}
                          className="w-8 h-8 rounded object-cover border border-line shrink-0"
                        />
                      ) : (
                        <FileText className="w-4 h-4 text-accent shrink-0" />
                      )}
                      <span className="max-w-[140px] truncate text-ink font-medium">{att.fileName}</span>
                      <Eye className="w-3.5 h-3.5 text-muted group-hover:text-accent shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Modal Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink min-h-[44px] cursor-pointer flex-1 sm:flex-none transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex-1 sm:flex-none flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isEditMode ? 'Saving...' : 'Submitting Issue...'}</span>
                </>
              ) : (
                <span>{isEditMode ? 'Save Changes' : 'Raise Issue'}</span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Existing Attachment Evidence Viewer */}
      {previewExistingAtt && editingIssue && (
        <IssueEvidenceViewer
          issueId={editingIssue.id}
          attachment={previewExistingAtt}
          onClose={() => setPreviewExistingAtt(null)}
        />
      )}

      {/* Local Selected File Preview Lightbox */}
      {previewLocalFile && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPreviewLocalFile(null);
          }}
        >
          <div
            className="w-full max-w-4xl h-[90dvh] bg-surface border border-line rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 py-3 border-b border-line flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-ink truncate">{previewLocalFile.file.name}</span>
              <button
                type="button"
                onClick={() => setPreviewLocalFile(null)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain touch-pan-y bg-surface-subtle"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {previewLocalFile.file.type.startsWith('image/') && previewLocalFile.previewUrl ? (
                <div className="p-4">
                  <img
                    src={previewLocalFile.previewUrl}
                    alt={previewLocalFile.file.name}
                    className="max-w-full h-auto block mx-auto rounded-lg"
                  />
                </div>
              ) : previewLocalFile.file.type === 'application/pdf' && previewLocalFile.previewUrl ? (
                <PdfCanvasViewer src={previewLocalFile.previewUrl} />
              ) : (
                <div className="text-center space-y-2 py-8">
                  <FileText className="w-10 h-10 text-accent mx-auto" />
                  <p className="text-xs font-medium text-ink">{previewLocalFile.file.name}</p>
                  <p className="text-[11px] text-muted">
                    Preview is available for images and PDFs. File will be attached on submit.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
