import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
import {
  X,
  ExternalLink,
  FolderOpen,
  FileText,
  RefreshCw,
  Trash2,
  ZoomIn,
  ZoomOut,
  AlertCircle,
} from 'lucide-react';
import ModalBackdrop from '../ModalBackdrop';
import IosSpinner from '../icons/IosSpinner';

if (typeof window !== 'undefined') {
  const gwo = (pdfjsLib as any).GlobalWorkerOptions || (pdfjsLib as any).default?.GlobalWorkerOptions;
  if (gwo) {
    gwo.workerSrc = pdfWorkerUrl;
  }
}

interface DesktopPdfPreviewModalProps {
  isOpen: boolean;
  fileName: string;
  filePath: string;
  clientName?: string;
  vehicleNumber?: string;
  pdfBuffer: ArrayBuffer | null;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  onOpenExternal: () => void;
  onShowInFolder: () => void;
  onChangePdf: () => void;
  onUnlinkPdf?: () => void;
}

export default function DesktopPdfPreviewModal({
  isOpen,
  fileName,
  filePath,
  clientName,
  vehicleNumber,
  pdfBuffer,
  loading = false,
  error = null,
  onClose,
  onOpenExternal,
  onShowInFolder,
  onChangePdf,
  onUnlinkPdf,
}: DesktopPdfPreviewModalProps) {
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [zoom, setZoom] = useState(1.15);
  const pagesHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const node = document.createElement('div');
    node.className = 'desktop-pdf-preview-portal';
    document.body.appendChild(node);
    setPortalNode(node);
    return () => {
      document.body.removeChild(node);
      setPortalNode(null);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setZoom(1.15);
      setPageCount(0);
      setRenderError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !pdfBuffer || !pagesHostRef.current) return;

    let cancelled = false;
    let loadedDoc: any = null;
    const host = pagesHostRef.current;
    host.innerHTML = '';
    setRenderError(null);
    setRendering(true);

    const renderAllPages = async () => {
      try {
        const rawPdfData = pdfBuffer as ArrayBuffer | Uint8Array;
        const bufferCopy =
          rawPdfData instanceof Uint8Array
            ? new Uint8Array(rawPdfData.slice())
            : new Uint8Array(rawPdfData.slice(0));
        const getDoc =
          (pdfjsLib as any).getDocument ||
          (pdfjsLib as any).default?.getDocument ||
          (pdfjsLib as any).default;
        if (typeof getDoc !== 'function') {
          throw new Error('PDF preview engine could not be initialized.');
        }
        const loadingTask = getDoc({
          data: bufferCopy,
          disableFontFace: true,
          disableAutoFetch: true,
          disableStream: true,
          isEvalSupported: false,
          useSystemFonts: false,
          verbosity: 0,
        });
        loadedDoc = await loadingTask.promise;
        if (cancelled) return;

        const total = loadedDoc.numPages || 0;
        setPageCount(total);

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let pageNum = 1; pageNum <= total; pageNum++) {
          if (cancelled) return;
          const page = await loadedDoc.getPage(pageNum);
          if (cancelled) return;

          const viewport = page.getViewport({ scale: zoom });
          const wrapper = document.createElement('div');
          wrapper.className = 'glass-pdf-page-sheet';

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
          canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          await page.render({
            canvasContext: ctx,
            viewport,
            transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          }).promise;

          if (cancelled) return;
          wrapper.appendChild(canvas);

          if (total > 1) {
            const label = document.createElement('span');
            label.className = 'glass-pdf-page-num';
            label.textContent = `Page ${pageNum} of ${total}`;
            wrapper.appendChild(label);
          }
          host.appendChild(wrapper);
        }
      } catch (err: any) {
        if (!cancelled) {
          setRenderError(err?.message || 'Unable to render PDF preview in app.');
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    };

    void renderAllPages();

    return () => {
      cancelled = true;
      try {
        loadedDoc?.destroy?.();
      } catch {
        // ignore cleanup failure
      }
    };
  }, [isOpen, pdfBuffer, zoom]);

  if (!portalNode) return null;

  const activeError = error || renderError;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <ModalBackdrop
          className="fixed inset-0 z-[150] flex items-center justify-center p-4"
          onClick={onClose}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Policy PDF Preview: ${fileName}`}
            onClick={(e) => e.stopPropagation()}
            className="glass-pdf-preview-modal w-full max-w-5xl rounded-3xl border border-black/10 bg-white shadow-2xl dark:border-white/10 dark:bg-[#1c1c1e]"
          >
            <header className="glass-pdf-preview-header">
              <div className="flex items-center gap-3 min-w-0">
                <span className="glass-tile-icon !w-10 !h-10 flex-none">
                  <FileText size={20} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-[16px] font-semibold text-black dark:text-white truncate max-w-[340px]">
                      {fileName || 'Insurance Policy PDF'}
                    </h2>
                    {vehicleNumber && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#007aff]/12 text-[#007aff]">
                        {vehicleNumber}
                      </span>
                    )}
                    {pageCount > 0 && (
                      <span className="text-[11px] text-[#8e8e93]">
                        {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                      </span>
                    )}
                  </div>
                  {clientName && (
                    <p className="text-xs text-[#8e8e93] truncate">{clientName}</p>
                  )}
                </div>
              </div>

              <div className="glass-pdf-preview-actions">
                <div className="glass-pdf-zoom-group" role="group" aria-label="PDF zoom">
                  <button
                    type="button"
                    className="glass-icon-action"
                    onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
                    title="Zoom out"
                    aria-label="Zoom out"
                  >
                    <ZoomOut size={15} />
                  </button>
                  <span>{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    className="glass-icon-action"
                    onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                    title="Zoom in"
                    aria-label="Zoom in"
                  >
                    <ZoomIn size={15} />
                  </button>
                </div>

                <button
                  type="button"
                  className="glass-button primary !py-1.5 !px-3 text-xs"
                  onClick={onOpenExternal}
                  title="Open in default Windows PDF reader"
                >
                  <ExternalLink size={14} />
                  <span>Open App</span>
                </button>
                <button
                  type="button"
                  className="glass-button secondary !py-1.5 !px-3 text-xs"
                  onClick={onShowInFolder}
                  title="Highlight file in Windows Explorer"
                >
                  <FolderOpen size={14} />
                  <span>Folder</span>
                </button>
                <button
                  type="button"
                  className="glass-icon-action"
                  onClick={onChangePdf}
                  title="Link a different local PDF"
                  aria-label="Change linked PDF"
                >
                  <RefreshCw size={15} />
                </button>
                {onUnlinkPdf && (
                  <button
                    type="button"
                    className="glass-icon-action rose"
                    onClick={onUnlinkPdf}
                    title="Unlink PDF from client record"
                    aria-label="Unlink PDF"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="glass-icon-action"
                  onClick={onClose}
                  aria-label="Close PDF preview"
                >
                  <X size={18} />
                </button>
              </div>
            </header>

            <div className="glass-pdf-preview-body">
              {(loading || rendering) && !activeError && (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#8e8e93]">
                  <IosSpinner size={18} />
                  <span>Loading local policy PDF…</span>
                </div>
              )}

              {activeError ? (
                <div className="flex flex-col items-center justify-center gap-3 py-14 text-center px-6">
                  <AlertCircle size={32} className="text-[#ff9500]" />
                  <strong className="text-sm text-black dark:text-white">{activeError}</strong>
                  <div className="flex items-center gap-2.5">
                    <button type="button" className="glass-button primary" onClick={onOpenExternal}>
                      <ExternalLink size={15} />
                      Open with Windows Viewer
                    </button>
                    <button type="button" className="glass-button secondary" onClick={onChangePdf}>
                      <RefreshCw size={15} />
                      Locate PDF
                    </button>
                  </div>
                </div>
              ) : (
                <div ref={pagesHostRef} className="glass-pdf-pages-stack" />
              )}
            </div>

            <footer className="glass-pdf-preview-footer">
              <span className="truncate" title={filePath}>
                Local file on this PC (not uploaded to cloud): <strong>{filePath}</strong>
              </span>
            </footer>
          </div>
        </ModalBackdrop>
      )}
    </AnimatePresence>,
    portalNode,
  );
}
