import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, ExternalLink, Loader2, Minus, Plus, RotateCcw } from 'lucide-react';
import { getAuthToken } from '../lib/api.ts';
import { isSafePdfUrl } from '../services/salarySlipService.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

interface PdfCanvasViewerProps {
  src: string;
  onErrorFallback?: () => void;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.25;

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  src,
  onErrorFallback,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const pagesContainerRef = useRef<HTMLDivElement>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [rendering, setRendering] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Track available container width so pages auto-fit mobile/tablet/desktop viewports
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) {
        setContainerWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev));
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateWidth());
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Load PDF bytes and create PDFDocumentProxy
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const loadPdf = async () => {
      setLoading(true);
      setError(null);
      setNumPages(0);

      if (pdfDocRef.current) {
        try {
          await ((pdfDocRef.current as any).destroy?.() ?? pdfDocRef.current.cleanup?.());
        } catch {
          // Ignore destroy errors
        }
        pdfDocRef.current = null;
      }

      try {
        const isBlobUrl = src.startsWith('blob:') || src.startsWith('data:');
        let isSameOrigin = false;
        if (!isBlobUrl && typeof window !== 'undefined') {
          try {
            const parsed = new URL(src, window.location.href);
            isSameOrigin = parsed.origin === window.location.origin;
          } catch {
            isSameOrigin = false;
          }
        }

        const headers: Record<string, string> = {};
        if (!isBlobUrl && isSameOrigin) {
          const token = getAuthToken();
          if (token) {
            headers.Authorization = `Bearer ${token}`;
          }
        }

        const res = await fetch(src, {
          credentials: !isBlobUrl && isSameOrigin ? 'include' : 'omit',
          headers,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const arrayBuffer = await res.arrayBuffer();
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
        const doc = await loadingTask.promise;

        if (cancelled) {
          await Promise.resolve((doc as any).destroy?.() ?? doc.cleanup?.()).catch(() => {});
          return;
        }

        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          console.error('[PdfCanvasViewer] Failed to load PDF:', err);
          const isExternalUrl = !src.startsWith('blob:') && !src.startsWith('data:');
          setError(
            isExternalUrl
              ? "Direct preview is blocked by the external file host's security policy. Use Open in New Tab to view the PDF."
              : 'Unable to render PDF preview. Use Open or Download in the header above.'
          );
          onErrorFallback?.();
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
      if (pdfDocRef.current) {
        Promise.resolve((pdfDocRef.current as any).destroy?.() ?? pdfDocRef.current.cleanup?.()).catch(() => {});
        pdfDocRef.current = null;
      }
    };
  }, [src]);

  // Render all PDF pages to canvases whenever doc, containerWidth, or zoom changes
  useEffect(() => {
    const doc = pdfDocRef.current;
    const container = pagesContainerRef.current;
    if (!doc || !container || numPages === 0 || containerWidth <= 0) return;

    let cancelled = false;
    const activeRenderTasks: Array<{ cancel: () => void }> = [];

    const renderPages = async () => {
      setRendering(true);
      container.innerHTML = '';

      const horizontalPadding = 24; // p-3 = 12px * 2
      const targetLogicalWidth = Math.max(240, containerWidth - horizontalPadding);
      const outputScale = Math.min(window.devicePixelRatio || 1, 2);

      try {
        for (let pageNum = 1; pageNum <= numPages; pageNum++) {
          if (cancelled) return;

          const page = await doc.getPage(pageNum);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = targetLogicalWidth / baseViewport.width;
          const logicalScale = fitScale * zoom;
          const logicalViewport = page.getViewport({ scale: logicalScale });

          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (!context) continue;

          canvas.width = Math.floor(logicalViewport.width * outputScale);
          canvas.height = Math.floor(logicalViewport.height * outputScale);
          canvas.style.width = `${Math.floor(logicalViewport.width)}px`;
          canvas.style.height = `${Math.floor(logicalViewport.height)}px`;
          canvas.className =
            'block bg-white rounded-lg border border-white/10 shadow-xl max-w-none';

          const wrapper = document.createElement('div');
          wrapper.className = 'flex flex-col items-center gap-1';
          wrapper.appendChild(canvas);

          if (numPages > 1) {
            const pageLabel = document.createElement('span');
            pageLabel.className = 'text-[10px] font-medium text-muted';
            pageLabel.textContent = `Page ${pageNum} of ${numPages}`;
            wrapper.appendChild(pageLabel);
          }

          container.appendChild(wrapper);

          const transform =
            outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

          const renderTask = page.render({
            canvasContext: context,
            canvas,
            viewport: logicalViewport,
            transform,
          });
          activeRenderTasks.push(renderTask);

          await renderTask.promise;
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          console.error('[PdfCanvasViewer] Page render error:', err);
          setError('Unable to render PDF preview. Use Open or Download in the header above.');
          onErrorFallback?.();
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    renderPages();

    return () => {
      cancelled = true;
      for (const task of activeRenderTasks) {
        try {
          task.cancel();
        } catch {
          // Ignore cancellation errors
        }
      }
    };
  }, [numPages, containerWidth, zoom]);

  return (
    <div ref={outerRef} className="w-full min-h-full flex flex-col bg-[#0E0B11]">
      {/* Sticky Zoom & Page Count Sub-bar */}
      <div className="sticky top-0 z-10 bg-surface-subtle/95 backdrop-blur-sm border-b border-line px-3 py-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">
          {numPages > 0 ? `${numPages} ${numPages === 1 ? 'page' : 'pages'}` : 'PDF'}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={zoom <= MIN_ZOOM || loading}
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
            aria-label="Zoom out"
            className="p-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover text-ink disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => setZoom(1)}
            title="Reset zoom to 100%"
            className="px-2 py-1 rounded-lg border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink min-w-[52px] text-center cursor-pointer disabled:opacity-40"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            disabled={zoom >= MAX_ZOOM || loading}
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
            aria-label="Zoom in"
            className="p-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover text-ink disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {zoom !== 1 && (
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label="Reset zoom"
              className="p-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover text-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex-1 min-h-[45dvh] flex flex-col items-center justify-center gap-2 text-xs text-muted p-6">
          <Loader2 className="w-6 h-6 animate-spin text-accent" />
          <span>Rendering PDF document...</span>
        </div>
      ) : error ? (
        <div className="max-w-md mx-auto my-8 p-5 rounded-xl bg-surface border border-line text-center space-y-3 shadow-2xs">
          <AlertCircle className="w-7 h-7 text-amber-600 mx-auto" />
          <p className="text-xs sm:text-sm text-ink leading-relaxed">{error}</p>
          {isSafePdfUrl(src) && (
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open PDF in New Tab</span>
            </a>
          )}
        </div>
      ) : (
        <div className="relative flex-1">
          {rendering && (
            <div className="flex items-center justify-center gap-1.5 py-1.5 text-[11px] text-muted">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              <span>Updating pages...</span>
            </div>
          )}
          <div
            ref={pagesContainerRef}
            className="flex flex-col items-center gap-3 p-3"
          />
        </div>
      )}
    </div>
  );
};
