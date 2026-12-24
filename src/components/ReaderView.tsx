import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPlus,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  Highlighter,
  Maximize2,
  MousePointer2,
  PanelLeft,
  PanelRight,
  Pointer,
  PenLine,
  Redo2,
  Rows3,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Annotation, AnnotationPage, PdfMeta, ToolType, ViewMode } from '../types';
import {
  getAllAnnotationsForPdf,
  getDocumentFile,
  getPdfMeta,
  saveAnnotations,
  saveUnsavedWork,
  updatePdfMeta,
} from '../lib/db';
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PEN_COLORS,
  PEN_WIDTHS,
  renderAnnotationsToCanvas,
} from '../lib/ink';
import { holdBook } from '../lib/bookLock';
import { openImageDocument } from '../lib/imageDocument';
import { MAX_READER_ZOOM, MIN_READER_ZOOM, type ReaderZoom } from '../lib/readerZoom';
import { clampViewportScale, type ReadingDocument } from '../lib/readingDocument';
import { selectionInside } from '../lib/selection';
import { openTextDocument, readText } from '../lib/textDocument';
import { leaveUnsaved, saveLeftWork } from '../lib/unsaved';
import { DictionarySidebar, type DictionaryLookup } from './DictionarySidebar';
import { EditableTitle } from './EditableTitle';
import { PdfPageSurface, type Hand } from './PdfPageSurface';
import { ReaderSidebar } from './ReaderSidebar';

const FINGER_KEY = 'studybuddy.reader.finger';

/** What a finger does on the page. It draws until a pen is used here; after that it scrolls, unless changed. */
function useFinger() {
  const [finger, setFinger] = useState<'draws' | 'scrolls' | null>(() => {
    try {
      const saved = window.localStorage.getItem(FINGER_KEY);
      return saved === 'draws' || saved === 'scrolls' ? saved : null;
    } catch {
      return null;
    }
  });
  const change = (next: 'draws' | 'scrolls') => {
    setFinger(next);
    try {
      window.localStorage.setItem(FINGER_KEY, next);
    } catch {
      // Kept for this reader session.
    }
  };
  return [finger, change] as const;
}

export interface HomeworkPageRequest {
  page: number;
}

/** The page the reader has on screen. */
export interface ShownPage {
  pdfId: string;
  page: number;
}

export interface ReaderNavigation {
  prepareToLeave: () => Promise<boolean>;
}

interface ReaderViewProps {
  pdf: PdfMeta;
  zoom: ReaderZoom;
  onZoomChange: (zoom: ReaderZoom) => void;
  renshuuKey: string;
  onOpenRenshuuSettings: () => void;
  homeworkPageRequest?: HomeworkPageRequest;
  navigationRef: React.Ref<ReaderNavigation>;
  onSaveHomeworkPage: (pdfId: string, page: number) => void;
  onCompleteHomeworkPage: (pdfId: string, page: number) => Promise<void>;
  /** Told which page is on screen, and null when none is. */
  onPageShown: (shown: ShownPage | null) => void;
  onOpenHomework: () => void;
  onBack: () => void;
  onMetaUpdated: (updated: PdfMeta) => void;
  onNotify: (msg: string) => void;
}

const MAX_HISTORY = 50;
const EMPTY_ANNOTATIONS: Annotation[] = [];

function useToolColor(tool: 'pen' | 'highlighter' | 'text', defaultColor: string) {
  const storageKey = `studybuddy.tool-color.${tool}`;
  const [color, setColor] = useState(() => {
    try {
      const savedColor = window.localStorage.getItem(storageKey);
      if (savedColor && /^#[0-9a-f]{6}$/i.test(savedColor)) {
        return savedColor.toLowerCase();
      }
    } catch {
      // The picker still works when browser storage is unavailable.
    }
    return defaultColor;
  });

  const changeColor = (nextColor: string) => {
    setColor(nextColor);
    try {
      window.localStorage.setItem(storageKey, nextColor);
    } catch {
      // Keep the selected color for this reader session.
    }
  };

  return [color, changeColor] as const;
}

interface ToolColorPickerProps {
  label: string;
  color: string;
  onChange: (color: string) => void;
}

function ToolColorPicker({ label, color, onChange }: ToolColorPickerProps) {
  const title = `Choose ${label.toLowerCase()} color (${color.toUpperCase()})`;

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={`${label} color`}>
      <label
        title={title}
        className="relative h-8 px-2.5 rounded-lg bg-paper border border-border-warm hover:border-border-strong inline-flex items-center gap-2 transition-colors cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-hanko has-[:focus-visible]:ring-offset-1 has-[:focus-visible]:ring-offset-[#0a0a0a]"
      >
        <span
          className="w-4 h-4 rounded-full shrink-0 ring-1 ring-white/30"
          style={{ backgroundColor: color }}
        />
        <span className="text-[11px] font-mono font-medium text-ink-muted uppercase tabular-nums hidden sm:inline">
          {color}
        </span>
        <input
          type="color"
          value={color}
          onChange={(e) => onChange(e.target.value)}
          title={title}
          aria-label={`${label} color picker`}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </label>
    </div>
  );
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  pdf,
  zoom,
  onZoomChange,
  renshuuKey,
  onOpenRenshuuSettings,
  homeworkPageRequest,
  navigationRef,
  onSaveHomeworkPage,
  onCompleteHomeworkPage,
  onPageShown,
  onOpenHomework,
  onBack,
  onMetaUpdated,
  onNotify,
}) => {
  const [pageDocument, setPageDocument] = useState<ReadingDocument | null>(null);
  const hasImagePages = pdf.sourceType === 'images';
  const isTextFile = pdf.sourceType === 'text';
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const initialPageRef = useRef(homeworkPageRequest?.page ?? (pdf.lastPage || 1));
  const handledHomeworkRequest = useRef(homeworkPageRequest);
  const initialPage = Math.max(1, Math.min(initialPageRef.current, pdf.pageCount || 1));
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [completingHomework, setCompletingHomework] = useState(false);
  const [pageInput, setPageInput] = useState(String(initialPage));
  const [pageAspects, setPageAspects] = useState<number[]>([]);
  const [naturalPageWidth, setNaturalPageWidth] = useState<number>(612);

  const [bookmarks, setBookmarks] = useState<number[]>(pdf.bookmarks ?? []);
  const [annotationsByPage, setAnnotationsByPage] = useState<Map<AnnotationPage, Annotation[]>>(new Map());
  const [annotationsVisible, setAnnotationsVisible] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  // Tool state
  // A text is there to be read: extensions that show readings under the mouse need to reach its words.
  const [tool, setTool] = useState<ToolType>(isTextFile ? 'select' : 'pen');
  const [penColor, setPenColor] = useToolColor('pen', PEN_COLORS[1].color);
  const [penWidth, setPenWidth] = useState(PEN_WIDTHS[1].value);
  const [highlighterColor, setHighlighterColor] = useToolColor('highlighter', HIGHLIGHTER_COLORS[0].color);
  const [highlighterWidth, setHighlighterWidth] = useState(HIGHLIGHTER_WIDTHS[1].value);
  const [textColor, setTextColor] = useToolColor('text', PEN_COLORS[0].color);
  const [textFontSize, setTextFontSize] = useState(0.022);

  // View state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [dictionarySource, setDictionarySource] = useState<'toolbar' | 'selection' | null>(null);
  const dictionaryOpen = dictionarySource !== null;
  const dictionaryButtonRef = useRef<HTMLButtonElement>(null);
  const dictionaryLookupRef = useRef<DictionaryLookup>(null);
  const [answersOpen, setAnswersOpen] = useState(false);
  const [answersActive, setAnswersActive] = useState(false);
  const [answerWidth, setAnswerWidth] = useState(360);
  // Scrolling has the whole text on the page at once, so an extension adds all its furigana in one go.
  const [viewMode, setViewMode] = useState<ViewMode>(isTextFile ? 'continuous' : 'single');
  const [viewportSize, setViewportSize] = useState({ width: 900, height: 700 });
  const [confirmClearPage, setConfirmClearPage] = useState(false);
  const [spacePanning, setSpacePanning] = useState(false);
  const [finger, setFinger] = useFinger();
  const [openElsewhere, setOpenElsewhere] = useState(false);
  const [renderedRange, setRenderedRange] = useState({ start: 1, end: 1 });

  // Refs
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const answerScrollRef = useRef<HTMLDivElement>(null);
  const answersButtonRef = useRef<HTMLButtonElement>(null);
  const handRef = useRef<Hand>({ penAt: -Infinity, penOn: null, pan: null });
  const pageCanvasesRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const annotationsRef = useRef(annotationsByPage);
  const historyRef = useRef(new Map<AnnotationPage, { past: Annotation[][]; future: Annotation[][] }>());
  const editStartRef = useRef(new Map<AnnotationPage, Annotation[]>());

  const pendingSavesRef = useRef(new Map<AnnotationPage, Annotation[]>());
  const saveTimerRef = useRef<number | null>(null);
  const metaSaveTimerRef = useRef<number | null>(null);
  const pendingMetaWriteRef = useRef<(() => Promise<void>) | null>(null);
  /** When the page position that isn't in the database yet was reached. */
  const unsavedProgressRef = useRef<number | null>(null);
  const latestMetaRef = useRef<PdfMeta>(pdf);
  const programmaticScrollRef = useRef(false);
  const didInitialScrollRef = useRef(false);
  const panStateRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);

  useEffect(() => {
    // The library's copy may change, such as with a homework time, before a new page position is saved.
    const { lastPage, maxPageReached, lastOpenedAt } = latestMetaRef.current;
    latestMetaRef.current = unsavedProgressRef.current === null ? pdf : { ...pdf, lastPage, maxPageReached, lastOpenedAt };
  }, [pdf]);

  useEffect(() => {
    if (!pageDocument) return;
    onPageShown({ pdfId: pdf.id, page: currentPage });
    return () => onPageShown(null);
  }, [currentPage, onPageShown, pageDocument, pdf.id]);

  // Flush pending IndexedDB writes immediately
  const flushSaves = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const entries = new Map(pendingSavesRef.current);
    if (entries.size === 0) return;

    setSaveState('saving');
    try {
      const annotatedPages = await saveAnnotations(pdf.id, entries);
      if (!annotatedPages) {
        pendingSavesRef.current.clear();
        setSaveState('idle');
        onNotify('This book was removed from your library in another tab, so nothing more can be saved in it.');
        return;
      }
      for (const [page, saved] of entries) {
        if (pendingSavesRef.current.get(page) === saved) pendingSavesRef.current.delete(page);
      }
      latestMetaRef.current = { ...latestMetaRef.current, annotatedPages };
      onMetaUpdated(latestMetaRef.current);
      if (pendingSavesRef.current.size === 0) setSaveState('saved');
    } catch (err) {
      console.error('Failed to save annotations', err);
      setSaveState('idle');
      onNotify('Could not save your annotations. Changes are still open in the reader.');
    }
  }, [onMetaUpdated, onNotify, pdf.id]);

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
      unsavedProgressRef.current = now;

      const doWrite = async () => {
        pendingMetaWriteRef.current = null;
        let res: PdfMeta | undefined;
        try {
          res = await updatePdfMeta(pdf.id, { lastPage: clamped, maxPageReached: nextMax, lastOpenedAt: now });
        } catch (error) {
          // Closing the page tries once more.
          console.error('Failed to save the page position', error);
          return;
        }
        if (unsavedProgressRef.current === now) unsavedProgressRef.current = null;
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
        pendingMetaWriteRef.current = doWrite;
        metaSaveTimerRef.current = window.setTimeout(() => {
          metaSaveTimerRef.current = null;
          void doWrite();
        }, 250);
      }
    },
    [onMetaUpdated, pdf.id]
  );

  // Don't leave the last changes waiting when the tab is hidden or closed.
  useEffect(() => {
    const saveNow = () => {
      if (metaSaveTimerRef.current) {
        window.clearTimeout(metaSaveTimerRef.current);
        metaSaveTimerRef.current = null;
      }
      void pendingMetaWriteRef.current?.();
      void flushSaves();
    };
    const onVisibilityChange = () => {
      if (document.hidden) saveNow();
    };
    const onPageHide = () => {
      const pages = [...pendingSavesRef.current];
      if (pages.length === 0 && unsavedProgressRef.current === null) return;
      const { lastPage, maxPageReached } = latestMetaRef.current;
      leaveUnsaved({
        pdfId: pdf.id, at: Date.now(), pages,
        progress: unsavedProgressRef.current === null ? undefined : { lastPage, maxPageReached },
      });
      saveNow();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushSaves, pdf.id]);

  // Load pages and saved annotations.
  useEffect(() => {
    let active = true;
    let loadedDocument: ReadingDocument | null = null;
    let problem = 'StudyBuddy could not read this book from your library. Reload the page and try again.';
    const lock = new AbortController();

    setLoading(true);
    setLoadError(null);
    didInitialScrollRef.current = false;

    (async () => {
      try {
        await holdBook(pdf.id, lock.signal, () => setOpenElsewhere(true));
        if (!active) return;
        setOpenElsewhere(false);
        // Another tab may have had it open until now: start from what is saved, not from what the library showed.
        await saveLeftWork(saveUnsavedWork);
        const fresh = await getPdfMeta(pdf.id);
        if (!active) return;
        if (fresh) {
          latestMetaRef.current = fresh;
          setBookmarks(fresh.bookmarks ?? []);
          if (!handledHomeworkRequest.current) initialPageRef.current = fresh.lastPage || 1;
        }

        const [data, savedAnnotations] = await Promise.all([
          getDocumentFile(pdf.id),
          getAllAnnotationsForPdf(pdf.id),
        ]);
        if (!active) return;

        if (!data) {
          setLoadError('This book could not be found in local storage.');
          setLoading(false);
          return;
        }

        let doc: ReadingDocument;
        if (data instanceof Blob && isTextFile) {
          problem = 'Unable to open this text file.';
          doc = openTextDocument(await readText(data));
        } else if (data instanceof Blob) {
          problem = 'A part of StudyBuddy could not be loaded. Check that StudyBuddy is still running, then reload the page.';
          const { loadPdfDocument } = await import('../lib/pdf');
          problem = 'Unable to open this PDF. It may be corrupted or password-protected.';
          doc = await loadPdfDocument(data);
        } else {
          problem = 'Unable to open these pages.';
          doc = openImageDocument(data);
        }
        if (!active) {
          await doc.destroy?.();
          return;
        }
        loadedDocument = doc;

        const firstPage = await doc.getPage(1);
        if (!active) return;

        const defaultAspect = firstPage.height / Math.max(1, firstPage.width);
        // PDF page sizes refine lazily. Image page sizes were recorded at import.
        const aspects = doc.pageAspects ?? new Array<number>(doc.numPages).fill(defaultAspect);

        setNaturalPageWidth(firstPage.width);
        setPageAspects(aspects);
        annotationsRef.current = savedAnnotations;
        setAnnotationsByPage(savedAnnotations);
        setPageDocument(doc);
        const startPage = Math.max(1, Math.min(initialPageRef.current, doc.numPages));
        setCurrentPage(startPage);
        setPageInput(String(startPage));
        setRenderedRange({
          start: Math.max(1, startPage - 2),
          end: Math.min(doc.numPages, startPage + 2),
        });
        setLoading(false);

        // Update lastOpenedAt right away
        const now = Date.now();
        // The book is open by now: failing to note that must not pass for a damaged file.
        try {
          const updated = await updatePdfMeta(pdf.id, {
            lastOpenedAt: now,
            pageCount: doc.numPages,
            lastPage: startPage,
            maxPageReached: Math.max(latestMetaRef.current.maxPageReached ?? 1, startPage),
          });
          if (updated && active) {
            latestMetaRef.current = updated;
            onMetaUpdated(updated);
          }
        } catch (error) {
          console.error('Failed to save the page position', error);
        }
      } catch (err) {
        console.error('Failed to open book', err);
        if (active) {
          setLoadError(problem);
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      void flushSaves().finally(() => lock.abort());
      if (metaSaveTimerRef.current) {
        window.clearTimeout(metaSaveTimerRef.current);
      }
      void loadedDocument?.destroy?.();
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

  useEffect(() => {
    const el = answerScrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setAnswerWidth(Math.max(1, Math.floor(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [answersOpen]);

  useEffect(() => {
    if (answerScrollRef.current) answerScrollRef.current.scrollTop = 0;
  }, [currentPage]);

  const pageCount = pageDocument?.numPages ?? pdf.pageCount;
  const currentAspect = pageAspects[currentPage - 1] ?? 1.414;
  const answerPage: AnnotationPage = `answer:${currentPage}`;
  const activeAnnotationPage = answersOpen && answersActive ? answerPage : currentPage;
  const activeAnnotationLabel = answersOpen && answersActive ? 'answer sheet' : 'page';
  const annotatedPages = useMemo(() => {
    const pages = Array.from(annotationsByPage.keys(), (page) =>
      typeof page === 'number' ? page : Number(page.slice('answer:'.length))
    );
    return [...new Set(pages)];
  }, [annotationsByPage]);

  // Compute display width in CSS pixels
  const displayWidth = useMemo(() => {
    const padX = viewportSize.width < 640 ? 24 : 56;
    const padY = 48;
    const availW = Math.max(260, viewportSize.width - padX);
    const availH = Math.max(300, viewportSize.height - padY);

    if (zoom === 'fit-width') {
      return Math.min(availW, 1180);
    }
    if (zoom === 'fit-page') {
      const fitWByHeight = availH / currentAspect;
      return Math.max(240, Math.min(availW, fitWByHeight));
    }
    // Custom zoom relative to a comfortable base width (~820px or natural page width scaled nicely)
    const baseWidth = Math.min(Math.max(naturalPageWidth * 1.25, 680), 920);
    return Math.round(Math.max(280, Math.min(2400, baseWidth * zoom)));
  }, [viewportSize.width, viewportSize.height, zoom, currentAspect, naturalPageWidth]);

  const effectiveZoomPercent = useMemo(() => {
    const baseWidth = Math.min(Math.max(naturalPageWidth * 1.25, 680), 920);
    return Math.round((displayWidth / baseWidth) * 100);
  }, [displayWidth, naturalPageWidth]);

  // Keep page input in sync with currentPage
  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    setConfirmClearPage(false);
  }, [activeAnnotationPage]);

  /** Scrolls to a page. This isn't the user turning pages, so for a moment it doesn't count as that. */
  const scrollToPage = useCallback((page: number) => {
    const desk = scrollContainerRef.current;
    const target = desk?.querySelector<HTMLElement>(`[data-page-number="${page}"]`);
    if (!desk || !target) return;
    programmaticScrollRef.current = true;
    target.scrollIntoView({ behavior: 'auto', block: 'start' });
    const settledAt = desk.scrollTop;
    window.setTimeout(() => {
      programmaticScrollRef.current = false;
      // The user has scrolled on meanwhile: find their page now.
      if (desk.scrollTop !== settledAt) desk.dispatchEvent(new Event('scroll'));
    }, 120);
  }, []);

  // Jump to a specific page
  const goToPage = useCallback(
    (target: number, options?: { immediateSave?: boolean }) => {
      // A book that hasn't opened, such as one waiting for another tab, writes nothing.
      if (!pageDocument) return;
      const clamped = Math.max(1, Math.min(target, pageCount));
      setCurrentPage(clamped);
      setRenderedRange({
        start: Math.max(1, clamped - 2),
        end: Math.min(pageCount, clamped + 2),
      });
      persistCurrentPage(clamped, options?.immediateSave ?? true);

      if (viewMode === 'continuous') {
        scrollToPage(clamped);
      } else if (viewMode === 'single' && scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    },
    [pageCount, pageDocument, persistCurrentPage, scrollToPage, viewMode]
  );

  useEffect(() => {
    if (loading || !pageDocument || !homeworkPageRequest || handledHomeworkRequest.current === homeworkPageRequest) return;
    handledHomeworkRequest.current = homeworkPageRequest;
    goToPage(homeworkPageRequest.page);
  }, [goToPage, homeworkPageRequest, loading, pageDocument]);

  // Scroll to lastPage when switching to Continuous mode or on initial load
  useEffect(() => {
    if (loading || !pageDocument || viewMode !== 'continuous') return;
    if (didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;
    window.requestAnimationFrame(() => scrollToPage(currentPage));
  }, [loading, pageDocument, viewMode, currentPage, scrollToPage]);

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

  const applyAnnotations = useCallback(
    (page: AnnotationPage, next: Annotation[], finished = true) => {
      const updated = new Map(annotationsRef.current);
      if (next.length === 0) updated.delete(page);
      else updated.set(page, next);
      annotationsRef.current = updated;
      setAnnotationsByPage(updated);

      pendingSavesRef.current.set(page, next);
      setSaveState('saving');
      // A finished change is saved at once. Typing, dragging and erasing are saved as they go.
      if (finished) void flushSaves();
      else saveTimerRef.current ??= window.setTimeout(() => void flushSaves(), 300);
    },
    [flushSaves]
  );

  const handleAnnotationsChange = useCallback(
    (page: AnnotationPage, next: Annotation[], recordHistory = true) => {
      const current = annotationsRef.current.get(page) ?? [];
      const before = editStartRef.current.get(page) ?? current;
      if (!recordHistory) {
        editStartRef.current.set(page, before);
      } else {
        editStartRef.current.delete(page);
        if (before.length !== next.length || before.some((item, index) => item !== next[index])) {
          const history = historyRef.current.get(page) ?? { past: [], future: [] };
          history.past.push(before);
          if (history.past.length > MAX_HISTORY) history.past.shift();
          history.future = [];
          historyRef.current.set(page, history);
        }
      }
      applyAnnotations(page, next, recordHistory);
    },
    [applyAnnotations]
  );

  const currentHistory = historyRef.current.get(activeAnnotationPage);
  const canUndo = (currentHistory?.past.length ?? 0) > 0;
  const canRedo = (currentHistory?.future.length ?? 0) > 0;

  const undo = useCallback(() => {
    const history = historyRef.current.get(activeAnnotationPage);
    const previous = history?.past.pop();
    if (!history || !previous) return;
    history.future.push(annotationsRef.current.get(activeAnnotationPage) ?? []);
    applyAnnotations(activeAnnotationPage, previous);
  }, [activeAnnotationPage, applyAnnotations]);

  const redo = useCallback(() => {
    const history = historyRef.current.get(activeAnnotationPage);
    const next = history?.future.pop();
    if (!history || !next) return;
    history.past.push(annotationsRef.current.get(activeAnnotationPage) ?? []);
    applyAnnotations(activeAnnotationPage, next);
  }, [activeAnnotationPage, applyAnnotations]);

  const clearCurrentPage = () => {
    if (annotationsRef.current.has(activeAnnotationPage)) {
      handleAnnotationsChange(activeAnnotationPage, []);
      onNotify(`Cleared ${activeAnnotationLabel} annotations for page ${currentPage}`);
    }
    setConfirmClearPage(false);
  };

  // Toggle bookmark on current page
  const isCurrentBookmarked = bookmarks.includes(currentPage);
  const toggleBookmark = async () => {
    const next = isCurrentBookmarked
      ? bookmarks.filter((p) => p !== currentPage)
      : [...bookmarks, currentPage].sort((a, b) => a - b);
    try {
      const updated = await updatePdfMeta(pdf.id, { bookmarks: next });
      if (!updated) return;
      setBookmarks(next);
      latestMetaRef.current = updated;
      onMetaUpdated(updated);
    } catch (error) {
      console.error('Failed to save the bookmark', error);
      onNotify('Could not save the bookmark.');
    }
  };

  // Rename the book from the reader toolbar.
  const handleRename = async (nextTitle: string) => {
    try {
      const updated = await updatePdfMeta(pdf.id, { title: nextTitle });
      if (!updated) return;
      latestMetaRef.current = updated;
      onMetaUpdated(updated);
    } catch (error) {
      console.error('Failed to rename the book', error);
      onNotify('Could not save the new title.');
    }
  };

  // Zoom helpers
  const zoomBy = useCallback(
    (delta: number) => {
      const baseWidth = Math.min(Math.max(naturalPageWidth * 1.25, 680), 920);
      const currentFactor = displayWidth / baseWidth;
      const nextFactor = Math.max(
        MIN_READER_ZOOM,
        Math.min(MAX_READER_ZOOM, Math.round((currentFactor + delta) * 20) / 20),
      );
      onZoomChange(nextFactor);
    },
    [displayWidth, naturalPageWidth, onZoomChange]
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

  const lookUpSelection = useCallback((word: string) => {
    setDictionarySource('selection');
    dictionaryLookupRef.current?.lookUp(word);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || document.querySelector('dialog[open]')) return;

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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space') {
        if (e.target instanceof HTMLElement && e.target.closest('button, a')) return;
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
        case 'd': {
          e.preventDefault();
          const selected = selectionInside(scrollContainerRef.current) ?? selectionInside(answerScrollRef.current);
          if (selected) lookUpSelection(selected.text);
          else setDictionarySource('toolbar');
          break;
        }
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
  }, [currentPage, goToPage, lookUpSelection, pageCount, redo, undo, viewMode]);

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

  // Export the current page with its annotations.
  const exportCurrentPagePng = async () => {
    await document.fonts.ready;
    let srcCanvas = pageCanvasesRef.current.get(currentPage);
    if (pageDocument?.placeText) {
      // A text page has no picture of its own: it is drawn as it looks now, with its furigana.
      const page = await pageDocument.getPage(currentPage);
      const scale = clampViewportScale(page.width, page.height, displayWidth / page.width * Math.max(2, window.devicePixelRatio));
      srcCanvas = document.createElement('canvas');
      srcCanvas.width = Math.floor(page.width * scale);
      srcCanvas.height = Math.floor(page.height * scale);
      await page.render(srcCanvas, scale).promise;
    }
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
        renderAnnotationsToCanvas(octx, anns, out.width, out.height, { textAtWidth: displayWidth });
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

  const prepareToLeave = useCallback(async () => {
    await flushSaves();
    if (pendingSavesRef.current.size > 0) return false;
    if (pageDocument) persistCurrentPage(currentPage, true);
    return true;
  }, [currentPage, flushSaves, pageDocument, persistCurrentPage]);

  useImperativeHandle(navigationRef, () => ({ prepareToLeave }), [prepareToLeave]);

  const handleBackClick = async () => {
    if (await prepareToLeave()) onBack();
  };

  const currentHomework = pdf.homeworkPages?.find((item) => item.page === currentPage);
  const completeCurrentHomeworkPage = async () => {
    setCompletingHomework(true);
    try {
      await onCompleteHomeworkPage(pdf.id, currentPage);
    } finally {
      setCompletingHomework(false);
    }
  };

  const currentAnnotationsCount = (annotationsByPage.get(activeAnnotationPage) ?? []).length;
  const surfaceTools = {
    annotationsVisible, tool, penColor, penWidth, highlighterColor, highlighterWidth,
    textColor, textFontSize, spacePanning, onAnnotationsChange: handleAnnotationsChange,
    onLookupWord: lookUpSelection, fingerScrolls: finger === 'scrolls', onPenUsed: () => { if (!finger) setFinger('scrolls'); },
    handRef,
  };

  const toggleAnswers = () => {
    setAnswersOpen(!answersOpen);
    setAnswersActive(!answersOpen);
  };

  const closeAnswers = () => {
    setAnswersOpen(false);
    setAnswersActive(false);
    answersButtonRef.current?.focus();
  };

  const closeDictionary = () => {
    setDictionarySource(null);
    if (dictionarySource === 'toolbar' || document.activeElement?.closest('#reader-dictionary')) {
      dictionaryButtonRef.current?.focus();
    }
  };

  const commitPageInput = () => {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      goToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  return (
    <div className="h-dvh flex flex-col bg-desk overflow-hidden">
      {/* Top Reader Header */}
      <header className="min-h-14 shrink-0 bg-paper border-b border-border-warm px-3 sm:px-4 lg:h-14 flex items-center justify-between gap-2 max-lg:flex-wrap max-lg:py-2 z-30">
        {/* Left: Back + Sidebar + Editable Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleBackClick}
            title="Back to Library"
            aria-label="Back to Library"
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
            aria-pressed={sidebarOpen}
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
              ariaLabel="Edit book title"
            />
          </div>

          <span
            className={`hidden xl:inline-block text-[11px] text-ink-subtle transition-opacity shrink-0 ${
              saveState === 'idle' ? 'opacity-0' : 'opacity-100'
            }`}
          >
            {saveState === 'idle' ? '' : saveState === 'saving' ? 'Saving…' : 'Saved'}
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
        <div className="flex items-center justify-end gap-1.5 max-sm:gap-1 flex-1 max-lg:basis-full max-lg:flex-wrap lg:min-w-max">
          <button
            ref={dictionaryButtonRef}
            type="button"
            onClick={() => setDictionarySource((source) => source ? null : 'toolbar')}
            title={dictionaryOpen ? 'Hide dictionary' : 'Open dictionary'}
            aria-label="Dictionary"
            aria-expanded={dictionaryOpen}
            aria-controls="reader-dictionary"
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
              dictionaryOpen ? 'bg-hanko text-washi' : 'text-ink-muted hover:text-ink hover:bg-washi'
            }`}
          >
            <BookOpen className="size-4" aria-hidden="true" />
            <span className="hidden 2xl:inline">Dictionary</span>
          </button>
          <button
            type="button"
            disabled={!pageDocument}
            onClick={() => currentHomework ? onOpenHomework() : onSaveHomeworkPage(pdf.id, currentPage)}
            title={currentHomework ? 'Page saved · Open homework' : 'Save this page to homework'}
            aria-label={currentHomework ? 'Open homework' : 'Save page to homework'}
            className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-colors disabled:opacity-35 ${
              currentHomework ? 'bg-hanko/15 text-hanko' : 'text-ink-muted hover:bg-washi hover:text-ink'
            }`}
          >
            <ClipboardPlus className="w-4 h-4" />
          </button>
          {currentHomework && !currentHomework.done && (
            <button
              type="button"
              disabled={!pageDocument || completingHomework}
              onClick={() => void completeCurrentHomeworkPage()}
              title="Mark this homework page complete"
              aria-label="Complete homework page"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-hanko px-2 text-xs font-semibold text-washi transition-colors hover:bg-hanko-dark disabled:cursor-default disabled:opacity-50"
            >
              <Check className="size-4" aria-hidden="true" />
              Complete
            </button>
          )}
          <button
            ref={answersButtonRef}
            type="button"
            onClick={toggleAnswers}
            disabled={!pageDocument}
            title={answersOpen ? 'Hide answer sheet' : 'Open answer sheet'}
            aria-label="Answer sheet"
            aria-expanded={answersOpen}
            aria-controls={answersOpen ? 'reader-answers' : undefined}
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors cursor-pointer disabled:opacity-35 ${
              answersOpen ? 'bg-hanko text-[#0a0a0a]' : 'text-ink-muted hover:text-ink hover:bg-washi'
            }`}
          >
            <PanelRight className="w-4 h-4" />
            <span className="hidden lg:inline">Answers</span>
          </button>
          <button
            type="button"
            onClick={toggleBookmark}
            disabled={!pageDocument}
            title={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            aria-label={isCurrentBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-35 ${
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
            aria-label={viewMode === 'single' ? 'Switch to continuous scroll' : 'Switch to single page view'}
            className="flex h-8 w-8 rounded-lg items-center justify-center text-ink-muted hover:text-ink hover:bg-washi transition-colors cursor-pointer shrink-0"
          >
            {viewMode === 'single' ? <Rows3 className="w-4 h-4" /> : <Square className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-0.5 bg-washi border border-border-warm rounded-lg px-1 py-0.5 shrink-0">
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
              onClick={() => onZoomChange(zoom === 'fit-width' ? 'fit-page' : 'fit-width')}
              aria-label={zoom === 'fit-width' ? 'Zoom: fit width' : zoom === 'fit-page' ? 'Zoom: fit page' : `Zoom: ${effectiveZoomPercent}%`}
              title={
                zoom === 'fit-width'
                  ? 'Fit width (click for Fit page)'
                  : 'Click to toggle Fit width / Fit page'
              }
              className="h-7 px-2 rounded-md text-[11px] font-semibold text-ink tabular-nums hover:bg-paper transition-colors cursor-pointer min-w-[46px]"
            >
              {zoom === 'fit-width'
                ? 'Fit'
                : zoom === 'fit-page'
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
            {typeof zoom === 'number' && (
              <button
                type="button"
                onClick={() => onZoomChange('fit-width')}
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
            onClick={() => void exportCurrentPagePng()}
            title="Export this annotated page as PNG"
            aria-label="Export page as PNG"
            className="flex h-8 w-8 rounded-lg items-center justify-center text-ink-muted hover:text-ink hover:bg-washi transition-colors cursor-pointer shrink-0"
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
                aria-pressed={active}
                onClick={() => setTool(id)}
                title={`${label} (${key})`}
                aria-label={label}
                aria-keyshortcuts={key}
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
              <ToolColorPicker label="Pen" color={penColor} onChange={setPenColor} />
              <div className="h-5 w-px bg-border-warm" />
              <div className="flex items-center gap-1" role="group" aria-label="Pen width">
                {PEN_WIDTHS.map((w) => {
                  const active = penWidth === w.value;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      aria-pressed={active}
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
              <ToolColorPicker label="Highlighter" color={highlighterColor} onChange={setHighlighterColor} />
              <div className="h-5 w-px bg-border-warm" />
              <div className="flex items-center gap-1" role="group" aria-label="Highlighter width">
                {HIGHLIGHTER_WIDTHS.map((w) => {
                  const active = highlighterWidth === w.value;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      aria-pressed={active}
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
              <ToolColorPicker label="Text note" color={textColor} onChange={setTextColor} />
              <div className="h-5 w-px bg-border-warm" />
              <div className="inline-flex items-center gap-0.5 bg-paper border border-border-warm rounded-lg p-0.5">
                {[
                  { label: 'S', name: 'small', size: 0.017 },
                  { label: 'M', name: 'medium', size: 0.022 },
                  { label: 'L', name: 'large', size: 0.03 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={textFontSize === opt.size}
                    aria-label={`Note size ${opt.name}`}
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
              {hasImagePages ? 'Select text in your notes' : 'Select text to copy kanji & phrases'} · Press <kbd className="px-1 py-0.5 rounded bg-paper border border-border-warm text-[10px]">P</kbd> to draw
            </span>
          )}
        </div>

        {/* History, Visibility & Clear */}
        <div className="flex items-center gap-1 shrink-0">
          {finger && (
            <button
              type="button"
              aria-pressed={finger === 'draws'}
              onClick={() => setFinger(finger === 'draws' ? 'scrolls' : 'draws')}
              title={finger === 'draws' ? 'A finger draws (click to make it scroll)' : 'A finger scrolls (click to draw with it)'}
              aria-label="Draw with a finger"
              className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                finger === 'draws' ? 'bg-hanko/12 text-hanko' : 'text-ink-muted hover:text-ink hover:bg-paper'
              }`}
            >
              <Pointer className="w-4 h-4" />
            </button>
          )}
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
            title={`Undo on ${activeAnnotationLabel} (Ctrl+Z)`}
            aria-label="Undo"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title={`Redo on ${activeAnnotationLabel} (Ctrl+Shift+Z)`}
            aria-label="Redo"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          {confirmClearPage ? (
            <div className="flex items-center gap-1 ml-1 bg-paper border border-hanko/40 rounded-lg px-1.5 py-0.5">
              <span className="text-[11px] font-medium text-hanko">Clear {activeAnnotationLabel}?</span>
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
              title={`Clear all ink and notes on this ${activeAnnotationLabel}`}
              aria-label={`Clear ${activeAnnotationLabel} annotations`}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-hanko hover:bg-hanko/8 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Reader Area */}
      <div className={`relative flex-1 grid grid-cols-[auto_minmax(0,1fr)] lg:grid-cols-[auto_minmax(0,1fr)_auto_auto] min-h-0 overflow-hidden ${
        answersOpen ? 'grid-rows-[minmax(0,1fr)_54%] lg:grid-rows-[minmax(0,1fr)]' : 'grid-rows-[minmax(0,1fr)]'
      }`}>
        {sidebarOpen && pageDocument && (
          <ReaderSidebar
            pageDocument={pageDocument}
            pageCount={pageCount}
            currentPage={currentPage}
            bookmarks={bookmarks}
            annotatedPages={annotatedPages}
            onJumpToPage={(p) => goToPage(p)}
          />
        )}

        <div
          ref={scrollContainerRef}
          data-page-scroller
          onScroll={handleDeskScroll}
          onPointerDown={handleDeskPointerDown}
          onPointerMove={handleDeskPointerMove}
          onPointerUp={handleDeskPointerUp}
          onPointerCancel={handleDeskPointerUp}
          onPointerDownCapture={() => setAnswersActive(false)}
          className={`col-start-2 row-start-1 overflow-auto px-3 sm:px-7 py-6 max-sm:pb-16 flex flex-col items-safe-center ${
            spacePanning ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          {loading && openElsewhere ? (
            <div role="status" className="m-auto max-w-md bg-paper border border-border-warm rounded-2xl p-8 text-center card-shadow">
              <div aria-hidden="true" className="mx-auto mb-4 w-6 h-6 rounded-full border-2 border-border-strong border-t-hanko animate-spin" />
              <p className="text-sm text-ink mb-4">This book is open in another StudyBuddy tab. Close it there and it opens here, with everything you wrote.</p>
              <button
                type="button"
                onClick={handleBackClick}
                className="px-4 py-2 rounded-lg bg-hanko text-[#0a0a0a] text-sm font-semibold hover:bg-hanko-dark cursor-pointer"
              >
                Back to Library
              </button>
            </div>
          ) : loading ? (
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
          ) : pageDocument ? (
            viewMode === 'single' ? (
              <div className="flex flex-col items-center gap-4 pb-8 my-auto">
                <PdfPageSurface
                  key={currentPage}
                  pageDocument={pageDocument}
                  pageNumber={currentPage}
                  displayWidth={displayWidth}
                  aspectRatio={currentAspect}
                  annotations={annotationsByPage.get(currentPage) ?? EMPTY_ANNOTATIONS}
                  {...surfaceTools}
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
                  const aspect = pageAspects[pageNum - 1] ?? currentAspect;
                  // Only pages near the screen get canvases: a whole book of them needs gigabytes.
                  // A text page keeps its text, so furigana added to it stays.
                  if (!inWindow && !pageDocument.placeText) {
                    return (
                      <div
                        key={pageNum}
                        data-page-number={pageNum}
                        className="bg-white paper-shadow rounded-[3px] shrink-0"
                        style={{ width: displayWidth, height: Math.max(1, Math.round(displayWidth * aspect)) }}
                      />
                    );
                  }
                  return (
                    <PdfPageSurface
                      key={pageNum}
                      pageDocument={pageDocument}
                      pageNumber={pageNum}
                      near={inWindow}
                      displayWidth={displayWidth}
                      aspectRatio={aspect}
                      annotations={annotationsByPage.get(pageNum) ?? EMPTY_ANNOTATIONS}
                      {...surfaceTools}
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

        {answersOpen && pageDocument && (
          <aside
            id="reader-answers"
            aria-labelledby="reader-answers-heading"
            onPointerDownCapture={() => setAnswersActive(true)}
            onFocusCapture={() => setAnswersActive(true)}
            className="col-span-2 col-start-1 row-start-2 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:w-[clamp(320px,42vw,600px)] min-h-0 flex flex-col bg-paper border-t lg:border-t-0 lg:border-l border-border-warm"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border-warm bg-washi">
              <h2 id="reader-answers-heading" className="text-sm font-semibold text-ink">
                Answers <span className="ml-1.5 text-xs font-normal text-ink-muted tabular-nums">Page {currentPage}</span>
              </h2>
              <button
                type="button"
                onClick={closeAnswers}
                title="Close answer sheet"
                aria-label="Close answer sheet"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div ref={answerScrollRef} data-page-scroller className="min-h-0 flex-1 overflow-auto flex flex-col items-center p-3 sm:p-4">
              <PdfPageSurface
                key={answerPage}
                pageNumber={currentPage}
                displayWidth={answerWidth}
                aspectRatio={1.414}
                annotations={annotationsByPage.get(answerPage) ?? EMPTY_ANNOTATIONS}
                {...surfaceTools}
              />
            </div>
          </aside>
        )}

        <DictionarySidebar
          ref={dictionaryLookupRef}
          apiKey={renshuuKey}
          open={dictionaryOpen}
          focusOnOpen={dictionarySource === 'toolbar'}
          onClose={closeDictionary}
          onConfigure={onOpenRenshuuSettings}
          className={`absolute inset-y-0 right-0 z-50 min-h-0 w-[min(100%,22rem)] shadow-xl ${
            answersOpen
              ? '2xl:static 2xl:col-start-4 2xl:row-start-1 2xl:w-80 2xl:shadow-none'
              : 'lg:static lg:col-start-3 lg:row-start-1 lg:w-80 lg:shadow-none'
          }`}
        />
      </div>
    </div>
  );
};
