import React, { useEffect } from 'react';
import { X, Download, ExternalLink, FileText, FileSpreadsheet, FileImage, File, Trash2 } from 'lucide-react';
import { IssueAttachment } from '../types.ts';
import { apiUrl } from '../lib/api.ts';
import { PdfCanvasViewer } from './PdfCanvasViewer.tsx';

interface IssueEvidenceViewerProps {
  issueId: string;
  attachment: IssueAttachment | null;
  onClose: () => void;
  onDeleteAttachment?: (issueId: string, attachmentId: string) => Promise<void>;
}

export const IssueEvidenceViewer: React.FC<IssueEvidenceViewerProps> = ({
  issueId,
  attachment,
  onClose,
  onDeleteAttachment,
}) => {
  useEffect(() => {
    if (!attachment) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [attachment]);

  if (!attachment) return null;

  const isImage = attachment.fileType === 'IMAGE' || attachment.mimeType.startsWith('image/');
  const isPdf =
    attachment.mimeType === 'application/pdf' ||
    attachment.fileName.toLowerCase().endsWith('.pdf');
  const fileUrl = apiUrl(`/api/issues/${issueId}/attachments/${attachment.id}`);
  const downloadUrl = apiUrl(`/api/issues/${issueId}/attachments/${attachment.id}?download=true`);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div
      className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col w-full max-w-4xl h-[90dvh] bg-surface border border-line rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header bar */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 bg-surface-subtle border-b border-line flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {isImage ? (
              <FileImage className="w-5 h-5 text-accent shrink-0" />
            ) : isPdf ? (
              <FileText className="w-5 h-5 text-red-600 shrink-0" />
            ) : attachment.fileName.endsWith('.xls') || attachment.fileName.endsWith('.xlsx') ? (
              <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <File className="w-5 h-5 text-muted shrink-0" />
            )}
            <div className="min-w-0">
              <h4 className="font-semibold text-sm text-ink truncate">{attachment.fileName}</h4>
              <p className="text-[11px] text-muted truncate">
                {formatFileSize(attachment.fileSize)} &bull; {attachment.mimeType}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-surface-hover text-ink border border-line flex items-center gap-1.5 min-h-[36px] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open in New Tab</span>
              <span className="sm:hidden">Open</span>
            </a>
            <a
              href={downloadUrl}
              download={attachment.fileName}
              className="px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover flex items-center gap-1.5 min-h-[36px] transition-colors shadow-2xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </a>
            {onDeleteAttachment && (
              <button
                onClick={async () => {
                  if (
                    window.confirm(
                      `Are you sure you want to permanently delete "${attachment.fileName}"?\n\nThis will also permanently remove the file from Cloudinary storage.`
                    )
                  ) {
                    await onDeleteAttachment(issueId, attachment.id);
                  }
                }}
                className="px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 flex items-center gap-1.5 min-h-[36px] transition-colors cursor-pointer"
                title="Delete this attachment from Cloudinary"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-muted hover:text-ink rounded-xl hover:bg-surface-hover min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Viewer */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overflow-x-auto overscroll-contain touch-pan-y bg-surface-subtle"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {isImage ? (
            <div className="p-3 sm:p-4">
              <img
                src={fileUrl}
                alt={attachment.fileName}
                className="max-w-full h-auto block mx-auto rounded-xl shadow-md border border-line"
              />
            </div>
          ) : isPdf ? (
            <PdfCanvasViewer src={fileUrl} />
          ) : (
            <div className="p-8 sm:p-10 mx-auto my-4 rounded-2xl bg-surface border border-line text-center max-w-md shadow-xs space-y-4">
              <div className="w-16 h-16 rounded-full bg-surface-subtle text-accent mx-auto flex items-center justify-center">
                {attachment.fileName.endsWith('.xls') || attachment.fileName.endsWith('.xlsx') ? (
                  <FileSpreadsheet className="w-8 h-8 text-emerald-600" />
                ) : (
                  <File className="w-8 h-8 text-muted" />
                )}
              </div>
              <div>
                <h5 className="font-display font-bold text-base text-ink break-words">{attachment.fileName}</h5>
                <p className="text-xs text-muted mt-1">
                  Document attachments can be previewed or opened in your browser or downloaded locally.
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 pt-2 flex-wrap">
                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-line text-ink flex items-center gap-1.5 min-h-[40px] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in New Tab</span>
                </a>
                <a
                  href={downloadUrl}
                  download={attachment.fileName}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover flex items-center gap-1.5 min-h-[40px] transition-colors shadow-2xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
