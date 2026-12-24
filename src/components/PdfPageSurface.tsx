import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, GripHorizontal, Search, Trash2 } from 'lucide-react';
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
  NOTE_LINE_HEIGHT,
  noteLayout,
  renderAnnotationsToCanvas,
} from '../lib/ink';
import { clampViewportScale, type ReadingDocument } from '../lib/readingDocument';
import { selectionInside } from '../lib/selection';

/** The writing hand. Every surface shares it: a palm may rest on another page than the one the pen is on. */
export interface Hand {
  penAt: number;
  /** The canvas the pen is drawing or erasing on. */
  penOn: Element | null;
  /** The finger that is scrolling, where it started, and what it scrolls. */
  pan: {
    id: number; x: number; y: number; left: number; top: number; moving: boolean; on: Element; scroller: HTMLElement;
  } | null;
}

interface PdfPageSurfaceProps {
  /** Omit to draw on the blank answer sheet for this page. */
  pageDocument?: ReadingDocument;
  pageNumber: number;
  /** False for a page far from the screen: it keeps its text but has no canvases, which take a lot of memory. */
  near?: boolean;
  /** CSS display width in pixels */
  displayWidth: number;
  /** Natural page aspect ratio (height / width) */
  aspectRatio: number;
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
  /** With a pen in use, a finger on the page scrolls it instead of drawing or erasing. */
  fingerScrolls: boolean;
  onPenUsed: () => void;
  handRef: React.RefObject<Hand>;
  onAnnotationsChange: (page: AnnotationPage, next: Annotation[], recordHistory?: boolean) => void;
  onLookupWord: (word: string) => void;
  onActivePageInteract?: (pageNumber: number) => void;
  onAspectRatioKnown?: (pageNumber: number, aspectRatio: number) => void;
  /** Optional ref registration for PNG export */
  registerCanvas?: (pageNumber: number, canvas: HTMLCanvasElement | null) => void;
}

function getRenderedNoteSelection(surface: HTMLElement | null) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !surface?.contains(selection.anchorNode)) return null;

  const anchor = selection.anchorNode instanceof Element ? selection.anchorNode : selection.anchorNode?.parentElement;
  const noteText = anchor?.closest<HTMLElement>('[data-note-text-id]');
  const id = noteText?.dataset.noteTextId;
  if (!id || !noteText?.contains(selection.focusNode)) return null;

  const text = selection.toString().trim();
  return text ? { id, text } : null;
}

/** How long after the pen a touch still counts as the writing hand. */
const PALM_REST_MS = 500;

export const PdfPageSurface: React.FC<PdfPageSurfaceProps> = ({
  pageDocument,
  pageNumber,
  near = true,
  displayWidth,
  aspectRatio,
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
  fingerScrolls,
  onPenUsed,
  handRef,
  onAnnotationsChange,
  onLookupWord,
  onActivePageInteract,
  onAspectRatioKnown,
  registerCanvas,
}) => {
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const lookupPressed = useRef(false);

  const [renderedKey, setRenderedKey] = useState<string>('');
  const renderedKeyRef = useRef<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteSelection, setNoteSelection] = useState<{ id: string; text: string } | null>(null);
  const [pageSelection, setPageSelection] = useState<{ text: string; left: number; top: number } | null>(null);
  const [draggingNote, setDraggingNote] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    anchor: TextAnnotation['anchor'];
  } | null>(null);

  // Active stroke drawing refs (kept in refs for 60–120fps zero-react-overhead drawing)
  const activeStrokeRef = useRef<StrokeAnnotation | null>(null);
  /** The one pointer that is drawing or erasing. Other touches, such as a palm, are ignored. */
  const activePointerRef = useRef<{ id: number; type: string } | null>(null);
  const erasingRef = useRef(false);
  const workingAnnotationsRef = useRef<Annotation[]>(annotations);
  const erasedDuringDragRef = useRef(false);

  useEffect(() => {
    workingAnnotationsRef.current = annotations;
  }, [annotations]);

  const displayHeight = Math.max(1, Math.round(displayWidth * aspectRatio));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const annotationPage: AnnotationPage = pageDocument ? pageNumber : `answer:${pageNumber}`;

  useEffect(() => {
    if (registerCanvas && renderedKey && !renderError) {
      registerCanvas(pageNumber, pageCanvasRef.current);
      return () => registerCanvas(pageNumber, null);
    }
  }, [pageNumber, registerCanvas, renderedKey, renderError]);

  const showsText = Boolean(pageDocument?.placeText);
  useLayoutEffect(() => {
    if (textLayerRef.current) pageDocument?.placeText?.(pageNumber, textLayerRef.current);
  }, [pageDocument, pageNumber]);

  // A stroke doesn't outlive its canvas.
  useEffect(() => {
    if (near) return;
    activePointerRef.current = null;
    activeStrokeRef.current = null;
    erasingRef.current = false;
  }, [near]);

  // Render the page beneath the annotation layers.
  useEffect(() => {
    if (!pageDocument) return;
    const canvas = pageCanvasRef.current;
    if (!canvas) return;

    const targetKey = `${pageNumber}:${Math.round(displayWidth)}:${dpr.toFixed(2)}:${retryToken}`;
    if (renderedKeyRef.current === targetKey) return;

    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    setRenderError(null);

    (async () => {
      try {
        const page = await pageDocument.getPage(pageNumber);
        if (cancelled) return;

        const trueAspect = page.height / Math.max(1, page.width);
        if (Math.abs(trueAspect - aspectRatio) > 0.01) {
          onAspectRatioKnown?.(pageNumber, trueAspect);
        }

        const cssScale = displayWidth / Math.max(1, page.width);
        const renderScale = clampViewportScale(page.width, page.height, cssScale * dpr);
        const targetW = Math.max(1, Math.floor(page.width * renderScale));
        const targetH = Math.max(1, Math.floor(page.height * renderScale));

        // Render onto an offscreen canvas first so resizing doesn't flash blank white
        const offscreen = document.createElement('canvas');
        offscreen.width = targetW;
        offscreen.height = targetH;

        const task = page.render(offscreen, renderScale);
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

        // Embedded text is rendered independently of the page canvas.
        if (textLayerRef.current) {
          void page.renderTextLayer?.(textLayerRef.current, cssScale);
        }

        if (!cancelled) {
          renderedKeyRef.current = targetKey;
          setRenderedKey(targetKey);
        }
      } catch (err) {
        // Ignore cancellation errors triggered during rapid zoom/page flips
        const name = (err as { name?: string })?.name;
        if (name !== 'RenderingCancelledException' && !cancelled) {
          const message = err instanceof Error ? err.message : 'Unexpected page rendering error.';
          console.error(`Failed to render page ${pageNumber}`, err);
          setRenderError(message);
        }
      }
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
  }, [pageDocument, pageNumber, displayWidth, dpr, retryToken, aspectRatio, onAspectRatioKnown]);

  // Size & repaint committed annotations canvas
  useEffect(() => {
    const canvas = inkCanvasRef.current;
    const live = liveCanvasRef.current;
    if (!canvas || !live) return;

    const scale = clampViewportScale(displayWidth, displayHeight, dpr);
    const pixelW = Math.max(1, Math.round(displayWidth * scale));
    const pixelH = Math.max(1, Math.round(displayHeight * scale));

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
    renderAnnotationsToCanvas(ctx, annotations, pixelW, pixelH);
  }, [annotations, annotationsVisible, displayWidth, displayHeight, dpr, near]);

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
    const hand = handRef.current;
    if (e.pointerType === 'pen') {
      hand.pan = null;
      hand.penAt = e.timeStamp;
      onPenUsed();
    } else if (e.pointerType === 'touch' && fingerScrolls && tool !== 'text') {
      // A touch while the pen is down, or right after it, is the writing hand.
      const scroller = containerRef.current?.closest<HTMLElement>('[data-page-scroller]');
      // A surface that has left the screen holds nothing any more.
      if (!scroller || hand.pan?.on.isConnected || hand.penOn?.isConnected || activePointerRef.current ||
          e.timeStamp - hand.penAt < PALM_REST_MS) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      hand.pan = {
        id: e.pointerId, x: e.clientX, y: e.clientY, left: scroller.scrollLeft, top: scroller.scrollTop,
        moving: false, on: e.currentTarget, scroller,
      };
      return;
    }
    if (activePointerRef.current) {
      // A palm often lands before the pen: the pen takes over and the palm's stroke is dropped.
      if (e.pointerType !== 'pen' || activePointerRef.current.type === 'pen') return;
      activeStrokeRef.current = null;
    }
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
        anchor: 'left-center',
        x: Math.max(0.01, Math.min(0.85, pt.x)),
        y: pt.y,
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
      activePointerRef.current = { id: e.pointerId, type: e.pointerType };
      if (e.pointerType === 'pen') hand.penOn = e.currentTarget;
      erasingRef.current = true;
      erasedDuringDragRef.current = false;
      eraseAtPoint(getNormalizedPoint(e));
      return;
    }

    if (tool === 'pen' || tool === 'highlighter') {
      if (!annotationsVisible) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      activePointerRef.current = { id: e.pointerId, type: e.pointerType };
      if (e.pointerType === 'pen') hand.penOn = e.currentTarget;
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
    if (e.pointerType === 'pen') handRef.current.penAt = e.timeStamp;
    const { pan } = handRef.current;
    if (pan?.id === e.pointerId) {
      const dx = e.clientX - pan.x;
      const dy = e.clientY - pan.y;
      pan.moving ||= Math.hypot(dx, dy) > 8;
      if (pan.moving) pan.scroller.scrollTo(pan.left - dx, pan.top - dy);
      return;
    }
    if (e.pointerId !== activePointerRef.current?.id) return;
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
    const hand = handRef.current;
    if (e.pointerType === 'pen') {
      hand.penAt = e.timeStamp;
      hand.penOn = null;
    }
    if (hand.pan?.id === e.pointerId) hand.pan = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (e.pointerId !== activePointerRef.current?.id) return;
    activePointerRef.current = null;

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
      const centeredHorizontally = draggingNote.anchor === 'center';
      const centeredVertically = centeredHorizontally || draggingNote.anchor === 'left-center';
      const nextX = centeredHorizontally
        ? Math.max(0, Math.min(1, draggingNote.origX + dx))
        : Math.max(0.01, Math.min(0.92, draggingNote.origX + dx));
      const nextY = centeredVertically
        ? Math.max(0, Math.min(1, draggingNote.origY + dy))
        : Math.max(0.01, Math.min(0.96, draggingNote.origY + dy));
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
    setNoteSelection(null);
    const current = workingAnnotationsRef.current;
    const next = text.trim() ? current : current.filter((ann) => ann.id !== id);
    workingAnnotationsRef.current = next;
    onAnnotationsChange(annotationPage, next);
  };

  const deleteNote = (id: string) => {
    if (editingNoteId === id) setEditingNoteId(null);
    setNoteSelection((selection) => selection?.id === id ? null : selection);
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
  const trackRenderedSelection = !editingNoteId && textNotes.length > 0 && tool !== 'eraser';

  useEffect(() => {
    if (!trackRenderedSelection) return;

    const syncSelection = () => {
      if (lookupPressed.current) return;
      const next = getRenderedNoteSelection(containerRef.current);
      setNoteSelection((current) => current?.id === next?.id && current?.text === next?.text ? current : next);
    };

    syncSelection();
    document.addEventListener('selectionchange', syncSelection);
    return () => document.removeEventListener('selectionchange', syncSelection);
  }, [trackRenderedSelection]);

  // Offer the dictionary next to words selected in the page's own text.
  useEffect(() => {
    if (!pageDocument || !near || tool !== 'select') return;
    const syncSelection = () => {
      if (lookupPressed.current) return;
      const selected = selectionInside(textLayerRef.current);
      const surface = containerRef.current?.getBoundingClientRect();
      const line = selected?.range.getBoundingClientRect();
      setPageSelection(selected && surface && line ? {
        text: selected.text,
        left: Math.max(4, Math.min(surface.width - 96, line.left - surface.left)),
        top: line.top - surface.top >= 34 ? line.top - surface.top - 32 : Math.min(surface.height - 32, line.bottom - surface.top + 4),
      } : null);
    };
    syncSelection();
    document.addEventListener('selectionchange', syncSelection);
    return () => {
      document.removeEventListener('selectionchange', syncSelection);
      setPageSelection(null);
    };
  }, [pageDocument, near, tool, displayWidth]);

  /** Pressing a lookup button must not clear the selection it looks up. */
  const keepSelection = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      lookupPressed.current = true;
    },
    onLostPointerCapture: () => { lookupPressed.current = false; },
  };

  return (
    <div
      ref={containerRef}
      data-page-number={pageDocument ? pageNumber : undefined}
      aria-label={pageDocument ? undefined : `Answer sheet for page ${pageNumber}`}
      role={pageDocument ? undefined : 'group'}
      style={{
        width: `${displayWidth}px`,
        height: `${displayHeight}px`,
      }}
      className="relative bg-white paper-shadow rounded-[3px] select-none shrink-0 overflow-hidden"
    >
      {showsText ? (
        <div ref={textLayerRef} className={`text-page ${isInteractiveInk ? 'disabled' : ''}`} />
      ) : pageDocument && (
        <>
          <canvas
            ref={pageCanvasRef}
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
      {near && (
        <canvas
          ref={inkCanvasRef}
          style={{ width: '100%', height: '100%' }}
          className="absolute inset-0 pointer-events-none z-[3]"
        />
      )}

      {/* Live in-progress stroke + pointer input capture canvas */}
      {near && (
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
      )}

      {/* Text Note Annotations Overlay */}
      {textNotes.length > 0 && (
        <div className="absolute inset-0 z-[5] pointer-events-none">
          {textNotes.map((note) => {
            const isEditing = editingNoteId === note.id;
            const selectedWord = (isEditing || trackRenderedSelection) && noteSelection?.id === note.id ? noteSelection.text : '';
            const centeredHorizontally = note.anchor === 'center';
            const centeredVertically = centeredHorizontally || note.anchor === 'left-center';
            const { fontSize: fontSizePx, room: noteWidth, maxWidth } = noteLayout(note, displayWidth, !pageDocument);
            const editorRows = Math.max(1, note.text.split('\n').length);
            const spaceAboveNote = note.y * displayHeight -
              (centeredVertically ? (editorRows * fontSizePx * NOTE_LINE_HEIGHT) / 2 + 6 : 0);
            const controlsWidth = selectedWord ? 88 : 68;
            const alignControlsRight = centeredHorizontally ? note.x * displayWidth < 76 : noteWidth < controlsWidth;
            const acceptsPointer = pageDocument || isEditing || (tool !== 'pen' && tool !== 'highlighter');

            return (
              <div
                key={note.id}
                style={{
                  left: `${note.x * 100}%`,
                  top: `${note.y * 100}%`,
                  translate: centeredVertically ? `${centeredHorizontally ? '-50%' : '0'} -50%` : undefined,
                  width: centeredHorizontally ? 'max-content' : undefined,
                  maxWidth: `${maxWidth}px`,
                }}
                onClick={(e) => {
                  if (tool === 'eraser') {
                    e.stopPropagation();
                    deleteNote(note.id);
                  } else if (!isEditing && (tool === 'text' || tool === 'select') &&
                    getRenderedNoteSelection(containerRef.current)?.id !== note.id) {
                    e.stopPropagation();
                    setNoteSelection(null);
                    setEditingNoteId(note.id);
                  }
                }}
                onBlur={(e) => {
                  if (isEditing && !e.currentTarget.contains(e.relatedTarget)) {
                    commitNote(note.id, note.text);
                  }
                }}
                onKeyDown={(e) => {
                  if (!isEditing) return;
                  e.stopPropagation();
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Escape' || (e.ctrlKey && e.key === 'Enter')) {
                    e.preventDefault();
                    commitNote(note.id, note.text);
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
                {/* Floating note controls */}
                <div
                  className={`flex items-center justify-between gap-1 absolute rounded-md px-1 py-0.5 bg-[#0a0a0a] border border-hanko/60 shadow-md transition-opacity ${
                    (isEditing || selectedWord) && spaceAboveNote < 24 ? 'top-full' : 'bottom-full -mb-px'
                  } ${
                    (isEditing || selectedWord) && alignControlsRight ? 'right-0' : 'left-0'
                  } ${
                    isEditing || selectedWord
                      ? 'opacity-100'
                      // While they can't be seen they can't be pressed: a stroke may start there.
                      : 'opacity-0 pointer-events-none group-hover/note:opacity-100 group-hover/note:pointer-events-auto group-has-[:focus-visible]/note:opacity-100 group-has-[:focus-visible]/note:pointer-events-auto'
                  }`}
                >
                  <button
                  type="button"
                  title="Drag to move note"
                  aria-label="Move note"
                  onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setDraggingNote({
                        id: note.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: note.x,
                        origY: note.y,
                        anchor: note.anchor,
                      });
                    }}
                    className="touch-none text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing p-0.5"
                  >
                    <GripHorizontal className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Delete note"
                    aria-label="Delete note"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteNote(note.id);
                    }}
                    className="text-ink-subtle hover:text-hanko p-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                  {selectedWord && (
                    <button
                      type="button"
                      title="Look up selection in dictionary"
                      aria-label="Look up selection in dictionary"
                      {...keepSelection}
                      onClick={(e) => {
                        e.stopPropagation();
                        onLookupWord(selectedWord);
                      }}
                      className="text-hanko hover:text-ink p-0.5 cursor-pointer"
                    >
                      <Search className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                  {isEditing && (
                    <button
                      type="button"
                      title="Finish editing note (Ctrl+Enter)"
                      aria-label="Finish editing note"
                      aria-keyshortcuts="Control+Enter"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        commitNote(note.id, note.text);
                      }}
                      className="text-hanko hover:text-ink p-0.5 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <textarea
                    autoFocus
                    value={note.text}
                    aria-label="Text note"
                    placeholder="Type note or 日本語…"
                    rows={editorRows}
                    style={{
                      fontSize: `${fontSizePx}px`,
                      lineHeight: NOTE_LINE_HEIGHT,
                      color: note.color,
                      minWidth: `${pageDocument ? 140 : Math.min(140, Math.max(1, noteWidth - 12))}px`,
                      maxWidth: '100%',
                    }}
                    onChange={(e) => {
                      setNoteSelection(null);
                      updateNoteText(note.id, e.target.value);
                    }}
                    onSelect={(e) => {
                      if (lookupPressed.current) return;
                      const { value, selectionStart, selectionEnd } = e.currentTarget;
                      const text = value.slice(selectionStart, selectionEnd).trim();
                      setNoteSelection(text ? { id: note.id, text } : null);
                    }}
                    className="bg-transparent outline-none resize font-medium font-sans block select-text"
                  />
                ) : (
                  <div
                    data-note-text-id={note.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Edit note: ${note.text}`}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      setNoteSelection(null);
                      setEditingNoteId(note.id);
                    }}
                    style={{
                      fontSize: `${fontSizePx}px`,
                      lineHeight: NOTE_LINE_HEIGHT,
                      color: note.color,
                    }}
                    className="whitespace-pre-wrap break-words font-medium select-text rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hanko"
                  >
                    {note.text}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pageSelection && (
        <button
          type="button"
          title="Look up selection in dictionary (D)"
          aria-label="Look up selection in dictionary"
          aria-keyshortcuts="D"
          {...keepSelection}
          onClick={() => onLookupWord(pageSelection.text)}
          style={{ left: pageSelection.left, top: pageSelection.top }}
          className="absolute z-[6] inline-flex h-7 items-center gap-1.5 rounded-md border border-hanko/60 bg-[#0a0a0a] px-2 text-xs font-semibold text-hanko shadow-md hover:text-ink cursor-pointer"
        >
          <Search className="size-3.5" aria-hidden="true" /> Look up
        </button>
      )}

      {/* Loading and retry states */}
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
      ) : pageDocument && !showsText && !renderedKey ? (
        <div className="absolute inset-0 bg-[#1a1a1a] flex flex-col items-center justify-center gap-3 z-[1]">
          <div aria-hidden="true" className="w-6 h-6 rounded-full border-2 border-border-strong border-t-hanko animate-spin" />
          <span className="text-xs text-ink-subtle tabular-nums">Loading page {pageNumber}…</span>
        </div>
      ) : null}
    </div>
  );
};
