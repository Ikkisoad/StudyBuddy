import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  Highlighter,
  Maximize2,
  MousePointer2,
  PanelLeft,
  PenLine,
  Redo2,
  Rows3,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Annotation, PdfMeta, ToolType, ViewMode, ZoomMode } from '../types';
import {
  getAllAnnotationsForPdf,
  getPdfFile,
  savePageAnnotations,
  updatePdfMeta,
} from '../lib/db';
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PEN_COLORS,
  PEN_WIDTHS,
  renderAnnotationsToCanvas,
} from '../lib/ink';
import { loadPdfDocument, type LoadedPdfHandle } from '../lib/pdf';
import { EditableTitle } from './EditableTitle';
import { PdfPageSurface } from './PdfPageSurface';
import { ReaderSidebar } from './ReaderSidebar';

interface ReaderViewProps {
  pdf: PdfMeta;
  onBack: () => void;
  onMetaUpdated: (updated: PdfMeta) => void;
  onNotify: (msg: string) => void;
}

const MAX_HISTORY = 50;

export const ReaderView: React.FC<ReaderViewProps> = ({
  pdf,
  onBack,
  onMetaUpdated,
  onNotify,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [currentPage, setCurrentPage] = useState(Math.max(1, Math.min(pdf.lastPage || 1, pdf.pageCount || 1)));
  const [pageInput, setPageInput] = useState(String(Math.max(1, Math.min(pdf.lastPage || 1, pdf.pageCount || 1))));
  const [pageAspects, setPageAspects] = useState<number[]>([]);
  const [naturalPageWidth, setNaturalPageWidth] = useState<number>(612);

  const [bookmarks, setBookmarks] = useState<number[]>(pdf.bookmarks ?? []);
  const [annotatedPages, setAnnotatedPages] = useState<number[]>(pdf.annotatedPages ?? []);
  const [annotationsByPage, setAnnotationsByPage] = useState<Map<number, Annotation[]>>(new Map());
  const [annotationsVisible, setAnnotationsVisible] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  // Tool state
  const [tool, setTool] = useState<ToolType>('pen');
  const [penColor, setPenColor] = useState(PEN_COLORS[1].color); // Vermilion default feels great for Japanese study!
  const [penWidth, setPenWidth] = useState(PEN_WIDTHS[1].value);
  const [highlighterColor, setHighlighterColor] = useState(HIGHLIGHTER_COLORS[0].color);
  const [highlighterWidth, setHighlighterWidth] = useState(HIGHLIGHTER_WIDTHS[1].value);
  const [textColor, setTextColor] = useState(PEN_COLORS[0].color);
  const [textFontSize, setTextFontSize] = useState(0.022);

  // View state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-width');
  const [customZoom, setCustomZoom] = useState<number>(1.0);
  const [viewportSize, setViewportSize] = useState({ width: 900, height: 700 });
  const [confirmClearPage, setConfirmClearPage] = useState(false);
  const [spacePanning, setSpacePanning] = useState(false);
  const [renderedRange, setRenderedRange] = useState({ start: 1, end: 1 });

  // Refs
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pageCanvasesRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const historyRef = useRef<Map<number, { past: Annotation[][]; future: Annotation[][] }>>(new Map());
  const [, bumpHistoryVersion] = useState(0);

  const pendingSavesRef = useRef<Map<number, Annotation[]>>(new Map());
  const saveTimerRef = useRef<number | null>(null);
  const metaSaveTimerRef = useRef<number | null>(null);
  const latestMetaRef = useRef<PdfMeta>(pdf);
  const programmaticScrollRef = useRef(false);
  const didInitialScrollRef = useRef(false);
  const panStateRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);

  useEffect(() => {
    latestMetaRef.current = pdf;
  }, [pdf]);

  // Flush pending IndexedDB writes immediately
  const flushSaves = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const entries = Array.from(pendingSavesRef.current.entries());
    if (entries.length === 0) return;
    pendingSavesRef.current.clear();

    setSaveState('saving');
    let lastAnnotatedList = latestMetaRef.current.annotatedPages ?? [];
    try {
      for (const [pageNum, list] of entries) {
        lastAnnotatedList = await savePageAnnotations(pdf.id, pageNum, list);
      }
      setAnnotatedPages(lastAnnotatedList);
      onMetaUpdated({ ...latestMetaRef.current, annotatedPages: lastAnnotatedList });
      setSaveState('saved');
    } catch (err) {
      console.error('Failed to save annotations', err);
      setSaveState('idle');
    }
  }, [onMetaUpdated, pdf.id]);

  // Persist current page position (debounced for fast scrolling)
  const persistCurrentPage = useCallback(
    (pageNum: number, immediate = false) => {
      const clamped = Math.max(1, Math.min(pageNum, latestMetaRef.current.pageCount || 1));
      const nextMax = Math.max(latestMetaRef.current.maxPageReached ?? 1, clamped);
      const now = Date.now();
      const updatedLocal: PdfMeta = {
        ...latestMetaRef.current,
        lastPage: clamped,
        maxPageReached: nextMax,
        lastOpenedAt: now,
      };
      latestMetaRef.current = updatedLocal;

      const doWrite = async () => {
        const res = await updatePdfMeta(pdf.id, {
          lastPage: clamped,
          maxPageReached: nextMax,
          lastOpenedAt: now,
        });
        if (res) {
          latestMetaRef.current = res;
          onMetaUpdated(res);
        }
      };

      if (metaSaveTimerRef.current) {
        window.clearTimeout(metaSaveTimerRef.current);
        metaSaveTimerRef.current = null;
      }
      if (immediate) {
        void doWrite();
      } else {
        metaSaveTimerRef.current = window.setTimeout(() => {
          metaSaveTimerRef.current = null;
          void doWrite();
        }, 250);
      }
    },
    [onMetaUpdated, pdf.id]
  );

  // Load PDF document & saved annotations
  useEffect(() => {
    let active = true;
    let loadedHandle: LoadedPdfHandle | null = null;

    setLoading(true);
    setLoadError(null);
    didInitialScrollRef.current = false;

    (async () => {
      try {
        const [buffer, savedAnnotations] = await Promise.all([
          getPdfFile(pdf.id),
          getAllAnnotationsForPdf(pdf.id),
        ]);
        if (!active) return;

        if (!buffer) {
          setLoadError('PDF file data could not be found in local storage.');
          setLoading(false);
          return;
        }

        const handle = await loadPdfDocument(buffer);
        const doc = handle.doc;
        if (!active) {
          await handle.destroy();
          return;
        }
        loadedHandle = handle;

        const firstPage = await doc.getPage(1);
        const vp1 = firstPage.getViewport({ scale: 1 });
        const defaultAspect = vp1.height / Math.max(1, vp1.width);
        setNaturalPageWidth(vp1.width);

        // Initialize all pages with page 1's aspect ratio immediately so large textbooks
        // (200–400 pages) open instantaneously; individual pages refine lazily when rendered.
        const aspects = new Array<number>(doc.numPages).fill(defaultAspect);

        if (!active) {
          await handle.destroy();
          return;
        }

        setPageAspects(aspects);
        setAnnotationsByPage(savedAnnotations);
        setPdfDoc(doc);
        const startPage = Math.max(1, Math.min(pdf.lastPage || 1, doc.numPages));
        setCurrentPage(startPage);
        setPageInput(String(startPage));
        setRenderedRange({
          start: Math.max(1, startPage - 2),
          end: Math.min(doc.numPages, startPage + 2),
        });
        setLoading(false);

        // Update lastOpenedAt right away
        const now = Date.now();
        const updated = await updatePdfMeta(pdf.id, {
          lastOpenedAt: now,
          pageCount: doc.numPages,
          lastPage: startPage,
        });
        if (updated && active) {
          latestMetaRef.current = updated;
          onMetaUpdated(updated);
        }
      } catch (err) {
        console.error('Failed to open PDF', err);
        if (active) {
          setLoadError('Unable to open this PDF. It may be corrupted or password-protected.');
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      void flushSaves();
      if (metaSaveTimerRef.current) {
        window.clearTimeout(metaSaveTimerRef.current);
      }
      if (loadedHandle) {
        void loadedHandle.destroy();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf.id]);

  // Collapse sidebar by default on narrow viewports so mobile/tablets get full writing canvas
  useEffect(() => {
    if (window.innerWidth < 900) {
      setSidebarOpen(false);
    }
  }, []);

  // Measure desk viewport for Fit Width / Fit Page
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading]);

  const pageCount = pdfDoc?.numPages ?? pdf.pageCount;
  const currentAspect = pageAspects[currentPage - 1] ?? 1.414;

  // Compute display width in CSS pixels
  const displayWidth = useMemo(() => {
    const padX = viewportSize.width < 640 ? 24 : 56;
    const padY = 48;
    const availW = Math.max(260, viewportSize.width - padX);
    const availH = Math.max(300, viewportSize.height - padY);

    if (zoomMode === 'fit-width') {
      return Math.min(availW, 1180);
    }
    if (zoomMode === 'fit-page') {
      const fitWByHeight = availH / currentAspect;
      return Math.max(240, Math.min(availW, fitWByHeight));
    }
    // Custom zoom relative to a comfortable base width (~820px or natural page width scaled nicely)
    const baseWidth = Math.min(Math.max(naturalPageWidth * 1.25, 680), 920);
    return Math.round(Math.max(280, Math.min(2400, baseWidth * customZoom)));
  }, [viewportSize.width, viewportSize.height, zoomMode, customZoom, currentAspect, naturalPageWidth]);

  const effectiveZoomPercent = useMemo(() => {
    const baseWidth = Math.min(Math.max(naturalPageWidth * 1.25, 680), 920);
    return Math.round((displayWidth / baseWidth) * 100);
  }, [displayWidth, naturalPageWidth]);

  // Keep page input in sync with currentPage
  useEffect(() => {
    setPageInput(String(currentPage));
    setConfirmClearPage(false);
  }, [currentPage]);

  // Jump to a specific page
  const goToPage = useCallback(
    (target: number, options?: { immediateSave?: boolean }) => {
      const clamped = Math.max(1, Math.min(target, pageCount));
      setCurrentPage(clamped);
      setRenderedRange({
        start: Math.max(1, clamped - 2),
        end: Math.min(pageCount, clamped + 2),
      });
      persistCurrentPage(clamped, options?.immediateSave ?? true);

      if (viewMode === 'continuous' && scrollContainerRef.current) {
        const el = scrollContainerRef.current.querySelector<HTMLElement>(
          `[data-page-number="${clamped}"]`
        );
        if (el) {
          programmaticScrollRef.current = true;
          el.scrollIntoView({ behavior: 'auto', block: 'start' });
          window.setTimeout(() => {
            programmaticScrollRef.current = false;
          }, 120);
        }
      } else if (viewMode === 'single' && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    },
    [pageCount, persistCurrentPage, viewMode]
  );

  // Scroll to lastPage when switching to Continuous mode or on initial load
  useEffect(() => {
    if (loading || !pdfDoc || viewMode !== 'continuous') return;
    if (didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;
    window.requestAnimationFrame(() => {
      const el = scrollContainerRef.current?.querySelector<HTMLElement>(
        `[data-page-number="${currentPage}"]`
      );
      if (el) {
        programmaticScrollRef.current = true;
        el.scrollIntoView({ behavior: 'auto', block: 'start' });
        window.setTimeout(() => {
          programmaticScrollRef.current = false;
        }, 120);
      }
    });
  }, [loading, pdfDoc, viewMode, currentPage]);

  // Track visible page in continuous scroll mode
  const handleDeskScroll = useCallback(() => {
    if (viewMode !== 'continuous' || programmaticScrollRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const probeY = containerRect.top + containerRect.height * 0.35;
    const pages = container.querySelectorAll<HTMLElement>('[data-page-number]');
    let detected = currentPage;

    for (const el of pages) {
      const rect = el.getBoundingClientRect();
      if (rect.top <= probeY && rect.bottom >= probeY) {
        detected = Number(el.dataset.pageNumber);
        break;
      }
    }

    if (detected !== currentPage && detected >= 1 && detected <= pageCount) {
      setCurrentPage(detected);
      setRenderedRange({
        start: Math.max(1, detected - 2),
        end: Math.min(pageCount, detected + 2),
      });
      persistCurrentPage(detected, false);
    }
  }, [viewMode, currentPage, pageCount, persistCurrentPage]);

  // Annotation change handler with per-page Undo/Redo stack
  const handleAnnotationsChange = useCallback(
    (pageNumber: number, next: Annotation[], recordHistory = true) => {
      setAnnotationsByPage((prev) => {
        const prevList = prev.get(pageNumber) ?? [];
        if (recordHistory) {
          const hist = historyRef.current.get(pageNumber) ?? { past: [], future: [] };
          hist.past.push(prevList);
          if (hist.past.length > MAX_HISTORY) hist.past.shift();
          hist.future = [];
          historyRef.current.set(pageNumber, hist);
          bumpHistoryVersion((v) => v + 1);
        }
        const updated = new Map(prev);
        if (next.length === 0) {
          updated.delete(pageNumber);
        } else {
          updated.set(pageNumber, next);
        }
        return updated;
      });

      // Keep annotatedPages indicator responsive immediately
      setAnnotatedPages((prev) => {
        const has = prev.includes(pageNumber);
        if (next.length > 0 && !has) return [...prev, pageNumber].sort((a, b) => a - b);
        if (next.length === 0 && has) return prev.filter((p) => p !== pageNumber);
        return prev;
      });

      pendingSavesRef.current.set(pageNumber, next);
      setSaveState('saving');
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void flushSaves();
      }, 300);
    },
    [flushSaves]
  );

  const currentHistory = historyRef.current.get(currentPage);
  const canUndo = (currentHistory?.past.length ?? 0) > 0;
  const canRedo = (currentHistory?.future.length ?? 0) > 0;

  const undo = useCallback(() => {
    const hist = historyRef.current.get(currentPage);
    if (!hist || hist.past.length === 0) return;
    const current = annotationsByPage.get(currentPage) ?? [];
    const previous = hist.past.pop()!;
    hist.future.push(current);
    bumpHistoryVersion((v) => v + 1);

    setAnnotationsByPage((prev) => {
      const updated = new Map(prev);
      if (previous.length === 0) updated.delete(currentPage);
      else updated.set(currentPage, previous);
      return updated;
    });
    pendingSavesRef.current.set(currentPage, previous);
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => void flushSaves(), 250);
  }, [annotationsByPage, currentPage, flushSaves]);

  const redo = useCallback(() => {
    const hist = historyRef.current.get(currentPage);
    if (!hist || hist.future.length === 0) return;
    const current = annotationsByPage.get(currentPage) ?? [];
    const next = hist.future.pop()!;
    hist.past.push(current);
    bumpHistoryVersion((v) => v + 1);

    setAnnotationsByPage((prev) => {
      const updated = new Map(prev);
      if (next.length === 0) updated.delete(currentPage);
      else updated.set(currentPage, next);
      return updated;
    });
    pendingSavesRef.current.set(currentPage, next);
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => void flushSaves(), 250);
  }, [annotationsByPage, currentPage, flushSaves]);

  const clearCurrentPage = () => {
    const current = annotationsByPage.get(currentPage) ?? [];
    if (current.length === 0) {
      setConfirmClearPage(false);
      return;
    }
    handleAnnotationsChange(currentPage, [], true);
    setConfirmClearPage(false);
    onNotify(`Cleared annotations on page ${currentPage}`);
  };

  // Toggle bookmark on current page
  const isCurrentBookmarked = bookmarks.includes(currentPage);
  const toggleBookmark = async () => {
    const next = isCurrentBookmarked
      ? bookmarks.filter((p) => p !== currentPage)
      : [...bookmarks, currentPage].sort((a, b) => a - b);
    setBookmarks(next);
    const updated = await updatePdfMeta(pdf.id, { bookmarks: next });
    if (updated) {
      latestMetaRef.current = updated;
      onMetaUpdated(updated);
    }
  };

  // Rename PDF directly from Reader toolbar
  const handleRename = async (nextTitle: string) => {
    const updated = await updatePdfMeta(pdf.id, { title: nextTitle });
    if (updated) {
      latestMetaRef.current = updated;
      onMetaUpdated(updated);
    }
  };

  // Zoom helpers
  const zoomBy = useCallback(
    (delta: number) => {
      const baseWidth = Math.min(Math.max(naturalPageWidth * 1.25, 680), 920);
      const currentFactor = displayWidth / baseWidth;
      const nextFactor = Math.max(0.4, Math.min(2.6, Math.round((currentFactor + delta) * 20) / 20));
      setCustomZoom(nextFactor);
      setZoomMode('custom');
    },
    [displayWidth, naturalPageWidth]
  );

  // Ctrl + Wheel zoom
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomBy(e.deltaY < 0 ? 0.12 : -0.12);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomBy, loading]);

  // Keyboard shortcuts
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePanning(true);
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'v':
        case 'h':
          setTool('select');
          break;
        case 'p':
          setTool('pen');
          break;
        case 'm':
          setTool('highlighter');
          break;
        case 't':
          setTool('text');
          break;
        case 'e':
          setTool('eraser');
          break;
        case 'arrowleft':
        case 'pageup':
          if (viewMode === 'single' && currentPage > 1) {
            e.preventDefault();
            goToPage(currentPage - 1);
          }
          break;
        case 'arrowright':
        case 'pagedown':
          if (viewMode === 'single' && currentPage < pageCount) {
            e.preventDefault();
            goToPage(currentPage + 1);
          }
          break;
        case 'home':
          e.preventDefault();
          goToPage(1);
          break;
        case 'end':
          e.preventDefault();
          goToPage(pageCount);
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePanning(false);
        panStateRef.current = null;
      }
    };

    const onBlur = () => {
      setSpacePanning(false);
      panStateRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [currentPage, goToPage, pageCount, redo, undo, viewMode]);

  // Space-drag panning
  const handleDeskPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!spacePanning || !scrollContainerRef.current) return;
    panStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollContainerRef.current.scrollLeft,
      scrollTop: scrollContainerRef.current.scrollTop,
    };
  };

  const handleDeskPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current || !scrollContainerRef.current) return;
    scrollContainerRef.current.scrollLeft =
      panStateRef.current.scrollLeft - (e.clientX - panStateRef.current.startX);
    scrollContainerRef.current.scrollTop =
      panStateRef.current.scrollTop - (e.clientY - panStateRef.current.startY);
  };

  const handleDeskPointerUp = () => {
    panStateRef.current = null;
  };

  // Export current page (PDF + scribbles + text notes) as PNG
  const exportCurrentPagePng = () => {
    const srcCanvas = pageCanvasesRef.current.get(currentPage);
    if (!srcCanvas) {
      onNotify('Wait for the page to finish rendering before exporting.');
      return;
    }
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(srcCanvas, 0, 0);

    const anns = annotationsByPage.get(currentPage) ?? [];
    if (anns.length > 0 && annotationsVisible) {
      const overlay = document.createElement('canvas');
      overlay.width = out.width;
      overlay.height = out.height;
      const octx = overlay.getContext('2d');
      if (octx) {
        renderAnnotationsToCanvas(octx, anns, out.width, out.height, { includeText: true });
        ctx.drawImage(overlay, 0, 0);
      }
    }

    const safeTitle = latestMetaRef.current.title.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 48);
    const link = document.createElement('a');
    link.download = `${safeTitle || 'study-page'}-p${currentPage}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    onNotify(`Exported page ${currentPage} as PNG`);
  };

  const registerCanvas = useCallback((pageNum: number, canvas: HTMLCanvasElement | null) => {
    if (canvas) pageCanvasesRef.current.set(pageNum, canvas);
    else pageCanvasesRef.current.delete(pageNum);
  }, []);

  const handleAspectRatioKnown = useCallback((pageNum: number, aspect: number) => {
    setPageAspects((prev) => {
      if (!prev[pageNum - 1] || Math.abs(prev[pageNum - 1] - aspect) <= 0.01) {
        return prev;
      }
      const next = [...prev];
      next[pageNum - 1] = aspect;
      return next;
    });
  }, []);

  const handleBackClick = async () => {
    await flushSaves();
    persistCurrentPage(currentPage, true);
    onBack();
  };

  const currentAnnotationsCount = (annotationsByPage.get(currentPage) ?? []).length;

  const commitPageInput = () => {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  return (
    <div className="h-screen flex flex-col bg-desk overflow-hidden">
      {/* Top Reader Header */}
      <header className="h-14 shrink-0 bg-paper border-b border-border-warm px-3 sm:px-4 flex items-center justify-between gap-2 z-30">
        {/* Left: Back + Sidebar + Editable Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleBackClick}
            title="Back to Library"
            className="h-8 px-2.5 rounded-lg hover:bg-washi text-ink-muted hover:text-ink inline-flex items-center gap-1.5 text-sm font-medium transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Library</span>
          </button>

          <div className="h-5 w-px bg-border-warm shrink-0" />

          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title="Toggle pages sidebar"
            aria-label="Toggle pages sidebar"
            className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              sidebarOpen
                ? 'bg-desk/80 text-ink'
                : 'text-ink-muted hover:text-ink hover:bg-washi'
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0 max-w-[260px] md:max-w-[360px]">
            <EditableTitle
              title={latestMetaRef.current.title}
              onSave={handleRename}
              alwaysShowEdit
              className="text-sm font-semibold text-ink"
              ariaLabel="Edit PDF title"
            />
          </div>

          <span
            className={`hidden xl:inline-block text-[11px] text-ink-subtle transition-opacity shrink-0 ${
              saveState === 'idle' ? 'opacity-0' : 'opacity-100'
            }`}
          >
            {saveState === 'saving' ? 'Saving…' : 'Saved'}
          </span>
        </div>

        {/* Center: Page navigation */}
        <div className="flex items-center gap-1 bg-washi border border-border-warm rounded-lg px-1 py-0.5 shrink-0">
          <button
            type="button"
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            title="Previous page (←)"
            aria-label="Previous page"
            className="h-7 w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1 px-1 text-xs font-medium text-ink-muted">
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ''))}
              onBlur={commitPageInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitPageInput();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setPageInput(String(currentPage));
                  e.currentTarget.blur();
                }
              }}
              aria-label="Current page number"
              className="w-10 h-6 text-center rounded bg-paper border border-border-warm text-ink text-xs font-semibold tabular-nums outline-none focus:border-hanko/60"
            />
            <span className="tabular-nums text-ink-subtle">/ {pageCount}</span>
          </div>

          <button
            type="button"
            onClick={() => goToPage(currentPage + 1)}
            disabled={currentPage >= pageCount}
            title="Next page (→)"
            aria-label="Next page"
            className="h-7 w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Bookmark, View mode, Zoom, Export */}
        <div className="flex items-center justify-end gap-1.5 flex-1 min-w-0">
          <button
            type="button"
            onClick={toggleBookmark}
            title={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            aria-label={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isCurrentBookmarked
                ? 'bg-hanko text-[#0a0a0a]'
                : 'text-ink-muted hover:text-white hover:bg-white/8'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isCurrentBookmarked ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              didInitialScrollRef.current = false;
              setViewMode((m) => (m === 'single' ? 'continuous' : 'single'));
            }}
            title={viewMode === 'single' ? 'Switch to continuous scroll' : 'Switch to single page view'}
            aria-label="Toggle reading mode"
            className="hidden sm:flex h-8 w-8 rounded-lg items-center justify-center text-ink-muted hover:text-ink hover:bg-washi transition-colors cursor-pointer shrink-0"
          >
            {viewMode === 'single' ? <Rows3 className="w-4 h-4" /> : <Square className="w-4 h-4" />}
          </button>

          <div className="hidden md:flex items-center gap-0.5 bg-washi border border-border-warm rounded-lg px-1 py-0.5 shrink-0">
            <button
              type="button"
              onClick={() => zoomBy(-0.15)}
              title="Zoom out"
              aria-label="Zoom out"
              className="h-7 w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setZoomMode((z) => (z === 'fit-width' ? 'fit-page' : 'fit-width'))
              }
              title={
                zoomMode === 'fit-width'
                  ? 'Fit width (click for Fit page)'
                  : 'Click to toggle Fit width / Fit page'
              }
              className="h-7 px-2 rounded-md text-[11px] font-semibold text-ink tabular-nums hover:bg-paper transition-colors cursor-pointer min-w-[46px]"
            >
              {zoomMode === 'fit-width'
                ? 'Fit'
                : zoomMode === 'fit-page'
                  ? 'Page'
                  : `${effectiveZoomPercent}%`}
            </button>
            <button
              type="button"
              onClick={() => zoomBy(0.15)}
              title="Zoom in"
              aria-label="Zoom in"
              className="h-7 w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {zoomMode === 'custom' && (
              <button
                type="button"
                onClick={() => setZoomMode('fit-width')}
                title="Reset to Fit Width"
                aria-label="Fit width"
                className="h-7 w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={exportCurrentPagePng}
            title="Export this annotated page as PNG"
            aria-label="Export page as PNG"
            className="hidden sm:flex h-8 w-8 rounded-lg items-center justify-center text-ink-muted hover:text-ink hover:bg-washi transition-colors cursor-pointer shrink-0"
          >
            <FileDown className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Annotation / Scribble Toolbar */}
      <div className="shrink-0 bg-washi/95 backdrop-blur-xs border-b border-border-warm px-3 py-1.5 flex items-center justify-between gap-2 overflow-x-auto z-20">
        {/* Tools */}
        <div className="flex items-center gap-1 bg-paper border border-border-warm rounded-xl p-1 shadow-2xs shrink-0">
          {(
            [
              { id: 'select', label: 'Read / Copy', key: 'V', Icon: MousePointer2 },
              { id: 'pen', label: 'Pen', key: 'P', Icon: PenLine },
              { id: 'highlighter', label: 'Highlight', key: 'M', Icon: Highlighter },
              { id: 'text', label: 'Text note', key: 'T', Icon: Type },
              { id: 'eraser', label: 'Eraser', key: 'E', Icon: Eraser },
            ] as const
          ).map(({ id, label, key, Icon }) => {
            const active = tool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                title={`${label} (${key})`}
                className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-hanko text-[#0a0a0a] shadow-xs'
                    : 'text-ink-muted hover:text-white hover:bg-white/8'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Contextual Tool Options (Color & Size) */}
        <div className="flex items-center gap-3 shrink-0">
          {tool === 'pen' && (
            <>
              <div className="flex items-center gap-1.5" role="group" aria-label="Pen color">
                <label
                  title={`Choose pen color (${penColor.toUpperCase()})`}
                  className="relative h-8 px-2.5 rounded-lg bg-paper border border-border-warm hover:border-border-strong inline-flex items-center gap-2 transition-colors cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-hanko has-[:focus-visible]:ring-offset-1 has-[:focus-visible]:ring-offset-[#0a0a0a]"
                >
                  <span
                    className="w-4 h-4 rounded-full shrink-0 ring-1 ring-white/30"
                    style={{ backgroundColor: penColor }}
                  />
                  <span className="text-[11px] font-mono font-medium text-ink-muted uppercase tabular-nums hidden sm:inline">
                    {penColor}
                  </span>
                  <input
                    type="color"
                    value={penColor}
                    onChange={(e) => setPenColor(e.target.value)}
                    title={`Choose pen color (${penColor.toUpperCase()})`}
                    aria-label="Pen color picker"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              </div>
              <div className="h-5 w-px bg-border-warm" />
              <div className="flex items-center gap-1" role="group" aria-label="Pen width">
                {PEN_WIDTHS.map((w) => {
                  const active = penWidth === w.value;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setPenWidth(w.value)}
                      title={`Pen size: ${w.label}`}
                      aria-label={`Pen size ${w.label}`}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                        active ? 'bg-white/15 ring-1 ring-hanko/70' : 'hover:bg-white/8'
                      }`}
                    >
                      <span
                        className="rounded-full block ring-1 ring-white/30"
                        style={{
                          width: `${w.dotPx}px`,
                          height: `${w.dotPx}px`,
                          backgroundColor: penColor,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tool === 'highlighter' && (
            <>
              <div className="flex items-center gap-1.5" role="group" aria-label="Highlighter color">
                {HIGHLIGHTER_COLORS.map((c) => {
                  const active = highlighterColor === c.color;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setHighlighterColor(c.color)}
                      title={c.label}
                      aria-label={`Highlighter color ${c.label}`}
                      className={`w-6 h-6 rounded-full transition-transform cursor-pointer ring-1 ring-white/25 ${
                        active ? 'ring-2 ring-offset-2 ring-offset-[#0a0a0a] ring-hanko scale-105' : 'hover:scale-110'
                      }`}
                      style={{ backgroundColor: c.color }}
                    />
                  );
                })}
              </div>
              <div className="h-5 w-px bg-border-warm" />
              <div className="flex items-center gap-1" role="group" aria-label="Highlighter width">
                {HIGHLIGHTER_WIDTHS.map((w) => {
                  const active = highlighterWidth === w.value;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setHighlighterWidth(w.value)}
                      title={`Highlighter width: ${w.label}`}
                      aria-label={`Highlighter width ${w.label}`}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                        active ? 'bg-white/15 ring-1 ring-hanko/70' : 'hover:bg-white/8'
                      }`}
                    >
                      <span
                        className="rounded-sm block opacity-75"
                        style={{
                          width: `${w.dotPx + 4}px`,
                          height: `${Math.max(5, Math.round(w.dotPx * 0.7))}px`,
                          backgroundColor: highlighterColor,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tool === 'text' && (
            <>
              <div className="flex items-center gap-1.5" role="group" aria-label="Text color">
                {PEN_COLORS.map((c) => {
                  const active = textColor === c.color;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setTextColor(c.color)}
                      title={c.label}
                      aria-label={`Text color ${c.label}`}
                      className={`w-6 h-6 rounded-full transition-transform cursor-pointer ring-1 ring-white/25 ${
                        active ? 'ring-2 ring-offset-2 ring-offset-[#0a0a0a] ring-hanko scale-105' : 'hover:scale-110'
                      }`}
                      style={{ backgroundColor: c.color }}
                    />
                  );
                })}
              </div>
              <div className="h-5 w-px bg-border-warm" />
              <div className="inline-flex items-center gap-0.5 bg-paper border border-border-warm rounded-lg p-0.5">
                {[
                  { label: 'S', size: 0.017 },
                  { label: 'M', size: 0.022 },
                  { label: 'L', size: 0.03 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setTextFontSize(opt.size)}
                    className={`w-7 h-6 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      textFontSize === opt.size
                        ? 'bg-hanko text-[#0a0a0a]'
                        : 'text-ink-muted hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="hidden lg:inline text-[11px] text-ink-subtle">
                Click anywhere on the page to type
              </span>
            </>
          )}

          {tool === 'eraser' && (
            <span className="text-xs text-ink-muted px-1">
              Drag over ink or click a text note to erase
            </span>
          )}

          {tool === 'select' && (
            <span className="text-xs text-ink-muted px-1">
              Select text to copy kanji & phrases · Press <kbd className="px-1 py-0.5 rounded bg-paper border border-border-warm text-[10px]">P</kbd> to draw
            </span>
          )}
        </div>

        {/* History, Visibility & Clear */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAnnotationsVisible((v) => !v)}
            title={annotationsVisible ? 'Hide ink & notes (great for self-testing!)' : 'Show ink & notes'}
            aria-label={annotationsVisible ? 'Hide annotations' : 'Show annotations'}
            className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              !annotationsVisible
                ? 'bg-hanko/12 text-hanko'
                : 'text-ink-muted hover:text-ink hover:bg-paper'
            }`}
          >
            {annotationsVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>

          <div className="h-5 w-px bg-border-warm mx-0.5" />

          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          {confirmClearPage ? (
            <div className="flex items-center gap-1 ml-1 bg-paper border border-hanko/40 rounded-lg px-1.5 py-0.5">
              <span className="text-[11px] font-medium text-hanko">Clear p.{currentPage}?</span>
              <button
                type="button"
                onClick={clearCurrentPage}
                className="px-1.5 py-0.5 rounded bg-hanko text-[#0a0a0a] text-[11px] font-semibold hover:bg-hanko-dark cursor-pointer"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearPage(false)}
                className="px-1.5 py-0.5 rounded bg-desk text-ink text-[11px] font-medium cursor-pointer"
              >
                No
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearPage(true)}
              disabled={currentAnnotationsCount === 0}
              title="Clear all ink and notes on this page"
              aria-label="Clear page annotations"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-hanko hover:bg-hanko/8 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Reader Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sidebarOpen && pdfDoc && (
          <ReaderSidebar
            pdfDoc={pdfDoc}
            pageCount={pageCount}
            currentPage={currentPage}
            bookmarks={bookmarks}
            annotatedPages={annotatedPages}
            onJumpToPage={(p) => goToPage(p)}
          />
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleDeskScroll}
          onPointerDown={handleDeskPointerDown}
          onPointerMove={handleDeskPointerMove}
          onPointerUp={handleDeskPointerUp}
          onPointerCancel={handleDeskPointerUp}
          className={`flex-1 overflow-auto px-3 sm:px-7 py-6 flex flex-col items-center ${
            spacePanning ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          {loading ? (
            <div className="m-auto flex flex-col items-center gap-3 text-ink-muted">
              <div className="w-6 h-6 rounded-full border-2 border-border-strong border-t-hanko animate-spin" />
              <span className="text-sm">Opening page {pdf.lastPage}…</span>
            </div>
          ) : loadError ? (
            <div className="m-auto max-w-md bg-paper border border-border-warm rounded-2xl p-8 text-center card-shadow">
              <p className="text-sm text-ink mb-4">{loadError}</p>
              <button
                type="button"
                onClick={handleBackClick}
                className="px-4 py-2 rounded-lg bg-hanko text-[#0a0a0a] text-sm font-semibold hover:bg-hanko-dark cursor-pointer"
              >
                Back to Library
              </button>
            </div>
          ) : pdfDoc ? (
            viewMode === 'single' ? (
              <div className="flex flex-col items-center gap-4 pb-8 my-auto">
                <PdfPageSurface
                  key={currentPage}
                  pdfDoc={pdfDoc}
                  pageNumber={currentPage}
                  displayWidth={displayWidth}
                  aspectRatio={currentAspect}
                  shouldRender
                  annotations={annotationsByPage.get(currentPage) ?? []}
                  annotationsVisible={annotationsVisible}
                  tool={tool}
                  penColor={penColor}
                  penWidth={penWidth}
                  highlighterColor={highlighterColor}
                  highlighterWidth={highlighterWidth}
                  textColor={textColor}
                  textFontSize={textFontSize}
                  spacePanning={spacePanning}
                  onAnnotationsChange={handleAnnotationsChange}
                  onAspectRatioKnown={handleAspectRatioKnown}
                  registerCanvas={registerCanvas}
                />

                {/* Subtle bottom page turn footer */}
                <div className="flex items-center gap-3 text-xs text-ink-muted pt-1">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => goToPage(currentPage - 1)}
                    className="px-3 py-1.5 rounded-lg bg-paper border border-border-warm hover:bg-washi disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer font-medium"
                  >
                    ← Prev
                  </button>
                  <span className="tabular-nums font-medium">
                    Page {currentPage} of {pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= pageCount}
                    onClick={() => goToPage(currentPage + 1)}
                    className="px-3 py-1.5 rounded-lg bg-paper border border-border-warm hover:bg-washi disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer font-medium"
                  >
                    Next →
                  </button>
                </div>
              </div>
            ) : (
              /* Continuous Scroll Mode */
              <div className="flex flex-col items-center gap-6 pb-16">
                {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => {
                  const inWindow =
                    pageNum >= renderedRange.start && pageNum <= renderedRange.end;
                  return (
                    <PdfPageSurface
                      key={pageNum}
                      pdfDoc={pdfDoc}
                      pageNumber={pageNum}
                      displayWidth={displayWidth}
                      aspectRatio={pageAspects[pageNum - 1] ?? currentAspect}
                      shouldRender={inWindow}
                      annotations={annotationsByPage.get(pageNum) ?? []}
                      annotationsVisible={annotationsVisible}
                      tool={tool}
                      penColor={penColor}
                      penWidth={penWidth}
                      highlighterColor={highlighterColor}
                      highlighterWidth={highlighterWidth}
                      textColor={textColor}
                      textFontSize={textFontSize}
                      spacePanning={spacePanning}
                      onAnnotationsChange={handleAnnotationsChange}
                      onActivePageInteract={(p) => {
                        if (p !== currentPage) {
                          setCurrentPage(p);
                          persistCurrentPage(p, false);
                        }
                      }}
                      onAspectRatioKnown={handleAspectRatioKnown}
                      registerCanvas={registerCanvas}
                    />
                  );
                })}
              </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
};
