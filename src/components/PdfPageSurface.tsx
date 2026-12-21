import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripHorizontal, Trash2 } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type {
  Annotation,
  AnnotationPage,
  StrokeAnnotation,
  StrokePoint,
  TextAnnotation,
  ToolType,
} from '../types';
import { createId } from '../lib/format';
import {
  drawStroke,
  hitTestStroke,
  renderAnnotationsToCanvas,
} from '../lib/ink';
import { clampViewportScale, renderTextLayerContent } from '../lib/pdf';

interface PdfPageSurfaceProps {
  /** Omit to draw on the blank answer sheet for this page. */
  pdfDoc?: PDFDocumentProxy;
  pageNumber: number;
  /** CSS display width in pixels */
  displayWidth: number;
  /** Natural page aspect ratio (height / width) */
  aspectRatio: number;
  /** Whether this page should actively render its PDF canvas (used for lazy virtualization) */
  shouldRender?: boolean;
  annotations: Annotation[];
  annotationsVisible: boolean;
  tool: ToolType;
  penColor: string;
  penWidth: number;
  highlighterColor: string;
  highlighterWidth: number;
  textColor: string;
  textFontSize: number;
  spacePanning: boolean;
  onAnnotationsChange: (page: AnnotationPage, next: Annotation[], recordHistory?: boolean) => void;
  onActivePageInteract?: (pageNumber: number) => void;
  onAspectRatioKnown?: (pageNumber: number, aspectRatio: number) => void;
  /** Optional ref registration for PNG export */
  registerCanvas?: (pageNumber: number, canvas: HTMLCanvasElement | null) => void;
}

export const PdfPageSurface: React.FC<PdfPageSurfaceProps> = ({
  pdfDoc,
  pageNumber,
  displayWidth,
  aspectRatio,
  shouldRender = true,
  annotations,
  annotationsVisible,
  tool,
  penColor,
  penWidth,
  highlighterColor,
  highlighterWidth,
  textColor,
  textFontSize,
  spacePanning,
  onAnnotationsChange,
  onActivePageInteract,
  onAspectRatioKnown,
  registerCanvas,
}) => {
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [renderedKey, setRenderedKey] = useState<string>('');
  const renderedKeyRef = useRef<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draggingNote, setDraggingNote] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Active stroke drawing refs (kept in refs for 60–120fps zero-react-overhead drawing)
  const activeStrokeRef = useRef<StrokeAnnotation | null>(null);
  const erasingRef = useRef(false);
  const workingAnnotationsRef = useRef<Annotation[]>(annotations);
  const erasedDuringDragRef = useRef(false);

  useEffect(() => {
    workingAnnotationsRef.current = annotations;
  }, [annotations]);

  const displayHeight = Math.max(1, Math.round(displayWidth * aspectRatio));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const annotationPage: AnnotationPage = pdfDoc ? pageNumber : `answer:${pageNumber}`;

  useEffect(() => {
    if (registerCanvas) {
      registerCanvas(pageNumber, pdfCanvasRef.current);
      return () => registerCanvas(pageNumber, null);
    }
  }, [pageNumber, registerCanvas]);

  // Render PDF page content onto pdfCanvas
  useEffect(() => {
    if (!pdfDoc || !shouldRender) return;
    const canvas = pdfCanvasRef.current;
    if (!canvas) return;

    const targetKey = `${pageNumber}:${Math.round(displayWidth)}:${dpr.toFixed(2)}:${retryToken}`;
    if (renderedKeyRef.current === targetKey) return;

    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    setRenderError(null);

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const trueAspect = baseViewport.height / Math.max(1, baseViewport.width);
        if (Math.abs(trueAspect - aspectRatio) > 0.01) {
          onAspectRatioKnown?.(pageNumber, trueAspect);
        }

        const cssScale = displayWidth / Math.max(1, baseViewport.width);
        const viewport = page.getViewport({ scale: cssScale });
        const safeRenderScale = clampViewportScale(
          baseViewport.width,
          baseViewport.height,
          cssScale * dpr
        );
        const scaledViewport = page.getViewport({ scale: safeRenderScale });

        const targetW = Math.max(1, Math.floor(scaledViewport.width));
        const targetH = Math.max(1, Math.floor(scaledViewport.height));

        // Render onto an offscreen canvas first so resizing doesn't flash blank white
        const offscreen = document.createElement('canvas');
        offscreen.width = targetW;
        offscreen.height = targetH;

        const task = page.render({
          canvas: offscreen,
          viewport: scaledViewport,
          intent: 'display',
          background: '#ffffff',
        });
        renderTask = task;
        await task.promise;
        if (cancelled) return;

        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(offscreen, 0, 0);
        }

        // Render selectable text layer (non-blocking for scanned textbooks)
        if (textLayerRef.current) {
          void renderTextLayerContent(page, viewport, textLayerRef.current);
        }

        if (!cancelled) {
          renderedKeyRef.current = targetKey;
          setRenderedKey(targetKey);
        }
      } catch (err) {
        // Ignore cancellation errors triggered during rapid zoom/page flips
        const name = (err as { name?: string })?.name;
        if (name !== 'RenderingCancelledException' && !cancelled) {
          const message = err instanceof Error ? err.message : 'Unexpected PDF rendering error.';
          console.error(`Failed to render page ${pageNumber}`, err);
          setRenderError(message);
        }
      }
      // Note: intentionally do NOT call page.cleanup() here, because the sidebar
      // thumbnail queue may share the same PDFPageProxy simultaneously.
    })();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageNumber, displayWidth, dpr, shouldRender, retryToken, aspectRatio, onAspectRatioKnown]);

  // Size & repaint committed annotations canvas
  useEffect(() => {
    const canvas = inkCanvasRef.current;
    const live = liveCanvasRef.current;
    if (!canvas || !live) return;

    const pixelW = Math.max(1, Math.round(displayWidth * dpr));
    const pixelH = Math.max(1, Math.round(displayHeight * dpr));

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    if (live.width !== pixelW || live.height !== pixelH) {
      live.width = pixelW;
      live.height = pixelH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (!annotationsVisible) {
      ctx.clearRect(0, 0, pixelW, pixelH);
      return;
    }
    renderAnnotationsToCanvas(ctx, annotations, pixelW, pixelH, { includeText: false });
  }, [annotations, annotationsVisible, displayWidth, displayHeight, dpr]);

  const getNormalizedPoint = useCallback((e: React.PointerEvent): StrokePoint => {
    const rect = containerRef.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const p = e.pointerType === 'pen' ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
    return { x, y, p };
  }, []);

  const drawLiveStroke = useCallback(
    (stroke: StrokeAnnotation | null) => {
      const live = liveCanvasRef.current;
      if (!live) return;
      const ctx = live.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, live.width, live.height);
      if (stroke) {
        drawStroke(ctx, stroke, live.width, live.height);
      }
    },
    []
  );

  const eraseAtPoint = useCallback(
    (pt: StrokePoint) => {
      const current = workingAnnotationsRef.current;
      const next = current.filter((ann) => {
        if (ann.type !== 'stroke') return true;
        return !hitTestStroke(ann, pt.x, pt.y, aspectRatio, 0.018);
      });
      if (next.length !== current.length) {
        workingAnnotationsRef.current = next;
        erasedDuringDragRef.current = true;
        onAnnotationsChange(annotationPage, next, false);
      }
    },
    [annotationPage, aspectRatio, onAnnotationsChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || spacePanning) return;
    onActivePageInteract?.(pageNumber);

    if (tool === 'text') {
      if (!annotationsVisible) return;
      // Keep the canvas press from blurring the textarea as it autofocuses.
      e.preventDefault();
      const pt = getNormalizedPoint(e);
      const id = createId();
      const now = Date.now();
      const note: TextAnnotation = {
        id,
        type: 'text',
        x: Math.max(0.01, Math.min(0.85, pt.x)),
        y: Math.max(0.01, Math.min(0.92, pt.y)),
        text: '',
        color: textColor,
        fontSize: textFontSize,
        createdAt: now,
        updatedAt: now,
      };
      const next = [...workingAnnotationsRef.current, note];
      workingAnnotationsRef.current = next;
      onAnnotationsChange(annotationPage, next, false);
      setEditingNoteId(id);
      return;
    }

    if (tool === 'eraser') {
      if (!annotationsVisible) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      erasingRef.current = true;
      erasedDuringDragRef.current = false;
      eraseAtPoint(getNormalizedPoint(e));
      return;
    }

    if (tool === 'pen' || tool === 'highlighter') {
      if (!annotationsVisible) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = getNormalizedPoint(e);
      const stroke: StrokeAnnotation = {
        id: createId(),
        type: 'stroke',
        tool,
        color: tool === 'pen' ? penColor : highlighterColor,
        width: tool === 'pen' ? penWidth : highlighterWidth,
        opacity: tool === 'pen' ? 0.96 : 0.34,
        points: [pt],
        createdAt: Date.now(),
      };
      activeStrokeRef.current = stroke;
      drawLiveStroke(stroke);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (erasingRef.current) {
      e.preventDefault();
      eraseAtPoint(getNormalizedPoint(e));
      return;
    }
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    e.preventDefault();

    // Use coalesced events when available for ultra-smooth stylus handwriting
    const nativeEvt = e.nativeEvent as PointerEvent;
    const coalesced = nativeEvt.getCoalescedEvents?.();
    const events = coalesced?.length ? coalesced : [nativeEvt];

    const rect = containerRef.current!.getBoundingClientRect();
    let changed = false;

    for (const ev of events) {
      const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      const p = ev.pointerType === 'pen' ? (ev.pressure > 0 ? ev.pressure : 0.5) : 0.5;
      const last = stroke.points[stroke.points.length - 1];
      if (!last || Math.hypot(x - last.x, y - last.y) >= 0.0012) {
        stroke.points.push({ x, y, p });
        changed = true;
      }
    }

    if (changed) {
      drawLiveStroke(stroke);
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (erasingRef.current) {
      erasingRef.current = false;
      if (erasedDuringDragRef.current) {
        erasedDuringDragRef.current = false;
        onAnnotationsChange(annotationPage, workingAnnotationsRef.current);
      }
      return;
    }

    const stroke = activeStrokeRef.current;
    if (stroke) {
      activeStrokeRef.current = null;
      drawLiveStroke(null);
      const next = [...workingAnnotationsRef.current, stroke];
      workingAnnotationsRef.current = next;
      onAnnotationsChange(annotationPage, next);
    }
  };

  // Handle dragging existing text notes
  useEffect(() => {
    if (!draggingNote) return;

    const handleMove = (e: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dx = (e.clientX - draggingNote.startX) / rect.width;
      const dy = (e.clientY - draggingNote.startY) / rect.height;
      const nextX = Math.max(0.01, Math.min(0.92, draggingNote.origX + dx));
      const nextY = Math.max(0.01, Math.min(0.96, draggingNote.origY + dy));
      const next = workingAnnotationsRef.current.map((ann) =>
        ann.id === draggingNote.id && ann.type === 'text'
          ? { ...ann, x: nextX, y: nextY, updatedAt: Date.now() }
          : ann
      );
      workingAnnotationsRef.current = next;
      onAnnotationsChange(annotationPage, next, false);
    };

    const handleUp = () => {
      setDraggingNote(null);
      onAnnotationsChange(annotationPage, workingAnnotationsRef.current);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [annotationPage, draggingNote, onAnnotationsChange]);

  const updateNoteText = (id: string, text: string) => {
    const next = workingAnnotationsRef.current.map((ann) =>
      ann.id === id && ann.type === 'text' ? { ...ann, text, updatedAt: Date.now() } : ann
    );
    workingAnnotationsRef.current = next;
    onAnnotationsChange(annotationPage, next, false);
  };

  const commitNote = (id: string, text: string) => {
    setEditingNoteId((curr) => (curr === id ? null : curr));
    const current = workingAnnotationsRef.current;
    const next = text.trim() ? current : current.filter((ann) => ann.id !== id);
    workingAnnotationsRef.current = next;
    onAnnotationsChange(annotationPage, next);
  };

  const deleteNote = (id: string) => {
    if (editingNoteId === id) setEditingNoteId(null);
    const next = workingAnnotationsRef.current.filter((ann) => ann.id !== id);
    workingAnnotationsRef.current = next;
    onAnnotationsChange(annotationPage, next);
  };

  const isInteractiveInk = !spacePanning && tool !== 'select';
  const cursorClass = spacePanning
    ? 'cursor-grab'
    : tool === 'pen' || tool === 'highlighter'
      ? 'cursor-pen'
      : tool === 'eraser'
        ? 'cursor-eraser'
        : tool === 'text'
          ? 'cursor-text-tool'
          : '';

  const textNotes = annotationsVisible
    ? annotations.filter((a): a is TextAnnotation => a.type === 'text')
    : [];

  return (
    <div
      ref={containerRef}
      data-page-number={pdfDoc ? pageNumber : undefined}
      aria-label={pdfDoc ? undefined : `Answer sheet for page ${pageNumber}`}
      role={pdfDoc ? undefined : 'group'}
      style={{
        width: `${displayWidth}px`,
        height: `${displayHeight}px`,
      }}
      className="relative bg-white paper-shadow rounded-[3px] select-none shrink-0 overflow-hidden"
    >
      {pdfDoc && (
        <>
          <canvas
            ref={pdfCanvasRef}
            style={{ width: '100%', height: '100%' }}
            className="block pointer-events-none"
          />
          <div
            ref={textLayerRef}
            className={`pdf-text-layer ${isInteractiveInk ? 'disabled' : ''}`}
            style={{ width: '100%', height: '100%' }}
          />
        </>
      )}

      {/* Committed annotations ink canvas */}
      <canvas
        ref={inkCanvasRef}
        style={{ width: '100%', height: '100%' }}
        className="absolute inset-0 pointer-events-none z-[3]"
      />

      {/* Live in-progress stroke + pointer input capture canvas */}
      <canvas
        ref={liveCanvasRef}
        style={{
          width: '100%',
          height: '100%',
          touchAction: isInteractiveInk ? 'none' : 'auto',
        }}
        className={`absolute inset-0 z-[4] ${isInteractiveInk ? 'pointer-events-auto' : 'pointer-events-none'} ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
      />

      {/* Text Note Annotations Overlay */}
      {textNotes.length > 0 && (
        <div className="absolute inset-0 z-[5] pointer-events-none">
          {textNotes.map((note) => {
            const isEditing = editingNoteId === note.id;
            const fontSizePx = Math.max(11, note.fontSize * (pdfDoc ? displayWidth : Math.max(550, displayWidth)));
            const noteWidth = (1 - note.x - 0.02) * displayWidth;
            const acceptsPointer = pdfDoc || isEditing || (tool !== 'pen' && tool !== 'highlighter');

            return (
              <div
                key={note.id}
                style={{
                  left: `${note.x * 100}%`,
                  top: `${note.y * 100}%`,
                  maxWidth: `${pdfDoc ? Math.max(140, noteWidth) : noteWidth}px`,
                }}
                onClick={(e) => {
                  if (tool === 'eraser') {
                    e.stopPropagation();
                    deleteNote(note.id);
                  } else if (!isEditing && (tool === 'text' || tool === 'select')) {
                    e.stopPropagation();
                    setEditingNoteId(note.id);
                  }
                }}
                className={`group/note absolute rounded-md transition-shadow ${acceptsPointer ? 'pointer-events-auto' : 'pointer-events-none'} ${
                  isEditing
                    ? 'bg-white/95 ring-2 ring-hanko shadow-md p-1.5 z-[7]'
                    : tool === 'eraser'
                      ? 'hover:bg-hanko/25 hover:ring-1 hover:ring-hanko cursor-pointer px-1 py-0.5'
                      : 'hover:bg-white/80 hover:ring-1 hover:ring-black/25 px-1 py-0.5 cursor-text'
                }`}
              >
                {/* Floating drag & delete handle */}
                <div
                  className={`flex items-center justify-between gap-1 -top-6 left-0 absolute rounded-md px-1 py-0.5 bg-[#0a0a0a] border border-hanko/60 shadow-md transition-opacity ${
                    isEditing ? 'opacity-100' : 'opacity-0 group-hover/note:opacity-100'
                  }`}
                >
                  <button
                  type="button"
                  title="Drag to move note"
                  onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setDraggingNote({
                        id: note.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: note.x,
                        origY: note.y,
                      });
                    }}
                    className="text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing p-0.5"
                  >
                    <GripHorizontal className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Delete note"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      deleteNote(note.id);
                    }}
                    className="text-ink-subtle hover:text-hanko p-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                {isEditing ? (
                  <textarea
                    autoFocus
                    value={note.text}
                    aria-label="Text note"
                    placeholder="Type note or 日本語…"
                    rows={Math.max(1, note.text.split('\n').length)}
                    style={{
                      fontSize: `${fontSizePx}px`,
                      lineHeight: 1.38,
                      color: note.color,
                      minWidth: `${pdfDoc ? 140 : Math.min(140, Math.max(1, noteWidth - 12))}px`,
                      maxWidth: '100%',
                    }}
                    onChange={(e) => updateNoteText(note.id, e.target.value)}
                    onBlur={() => commitNote(note.id, note.text)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        commitNote(note.id, note.text);
                      }
                    }}
                    className="bg-transparent outline-none resize font-medium font-sans block"
                  />
                ) : (
                  <div
                    style={{
                      fontSize: `${fontSizePx}px`,
                      lineHeight: 1.38,
                      color: note.color,
                    }}
                    className="whitespace-pre-wrap break-words font-medium select-text"
                  >
                    {note.text}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Subtle loading shimmer or error retry state while PDF page renders */}
      {renderError ? (
        <div className="absolute inset-0 bg-[#1a1a1a] flex flex-col items-center justify-center gap-3 p-6 text-center z-[6]">
          <span className="text-sm font-medium text-white">
            Could not render page {pageNumber}
          </span>
          <span className="text-xs text-ink-muted max-w-xs break-words">
            {renderError}
          </span>
          <button
            type="button"
            onClick={() => {
              renderedKeyRef.current = '';
              setRetryToken((t) => t + 1);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-hanko text-[#0a0a0a] text-xs font-semibold hover:bg-hanko-dark cursor-pointer"
          >
            Retry page
          </button>
        </div>
      ) : pdfDoc && !renderedKey ? (
        <div className="absolute inset-0 bg-[#1a1a1a] flex items-center justify-center z-[1]">
          <span className="text-xs text-ink-subtle tabular-nums">Loading page {pageNumber}…</span>
        </div>
      ) : null}
    </div>
  );
};
