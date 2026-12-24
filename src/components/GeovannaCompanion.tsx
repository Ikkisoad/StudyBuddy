import {
  useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type Ref,
} from 'react';
import { ClipboardList, Eye, Pause, Play } from 'lucide-react';
import {
  GEOVANNA_MAX_AWAY_MINUTES, GEOVANNA_MAX_SIZE, GEOVANNA_MIN_AWAY_MINUTES, GEOVANNA_MIN_SIZE, toAwayMinutes,
  type GeovannaPosition, type GeovannaPreferences,
} from '../hooks/useGeovannaPreferences';
import { useStudySession } from '../hooks/useStudySession';
import type { HomeworkReaction } from '../lib/homework';
import { formatStudyTime } from '../lib/studySession';
import { GeovannaSprite, preloadGeovannaPoses } from './GeovannaSprite';

export interface StudyTimerControls {
  /** Pauses a running timer, and says whether there was one. */
  pause: () => boolean;
  /** Records the time counted so far, without waiting for the next save. */
  flush: () => void;
}

interface GeovannaCompanionProps {
  timerRef: Ref<StudyTimerControls>;
  unfinished: number;
  reaction: HomeworkReaction | null;
  preferences: GeovannaPreferences;
  onPreferencesChange: (changes: Partial<GeovannaPreferences>) => void;
  quiet: boolean;
  onQuietChange: (quiet: boolean) => void;
  onOpenHomework: () => void;
  /** The book being read, or '' for none. */
  pdfId: string;
  /** The page on screen in that book, or 0 for none. */
  page: number;
  onStudied: (pdfId: string, page: number, ms: number) => void;
  onOpenStudyTime: () => void;
  onNotify: (message: string) => void;
}

interface DragGesture {
  pointerId: number;
  startX: number;
  startY: number;
  originLeft: number;
  originTop: number;
  position: GeovannaPosition | null;
}

const ARROW_MOVES: Partial<Record<string, GeovannaPosition>> = {
  ArrowLeft: { x: -16, y: 0 },
  ArrowRight: { x: 16, y: 0 },
  ArrowUp: { x: 0, y: -16 },
  ArrowDown: { x: 0, y: 16 },
};

/**
 * How long Geovanna waits before calling you back. What is typed counts once the field is left,
 * with Enter or by closing the menu, so the "4" on the way to "45" is never used.
 */
function AwayMinutesField({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const typed = useRef<string | null>(null);
  const change = useRef(onChange);

  useEffect(() => {
    change.current = onChange;
  });

  const commit = useCallback(() => {
    const text = typed.current;
    typed.current = null;
    setDraft(null);
    if (text?.trim() && Number.isFinite(Number(text))) change.current(toAwayMinutes(Number(text)));
  }, []);

  // A press outside the menu removes the field before it loses the focus.
  useEffect(() => commit, [commit]);

  return (
    <div className="py-1 text-xs">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="geovanna-away">Call me back after</label>
        <span className="flex items-center gap-1 whitespace-nowrap">
          <input
            id="geovanna-away"
            type="number"
            inputMode="numeric"
            min={GEOVANNA_MIN_AWAY_MINUTES}
            max={GEOVANNA_MAX_AWAY_MINUTES}
            step={1}
            value={draft ?? value}
            aria-describedby="geovanna-away-unit geovanna-away-hint"
            onChange={(event) => {
              typed.current = event.target.value;
              setDraft(event.target.value);
            }}
            onBlur={commit}
            onKeyDown={(event) => { if (event.key === 'Enter') commit(); }}
            className="w-16 rounded-lg border border-border-strong bg-washi p-1.5 text-xs tabular-nums"
          />
          <span id="geovanna-away-unit">min away</span>
        </span>
      </div>
      <p id="geovanna-away-hint" className="text-ink-muted">She pauses the timer then.</p>
    </div>
  );
}

export function GeovannaCompanion({
  unfinished, reaction, preferences: prefs, onPreferencesChange, quiet, onQuietChange, onOpenHomework, pdfId, page, onStudied,
  onOpenStudyTime, onNotify, timerRef,
}: GeovannaCompanionProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragPosition, setDragPosition] = useState<GeovannaPosition | null>(null);
  const container = useRef<HTMLElement>(null);
  const dragArea = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const settings = useRef<HTMLElement>(null);
  const gesture = useRef<DragGesture | null>(null);
  const suppressPointerClick = useRef(false);
  const subdued = quiet || prefs.hidden;
  const timer = useStudySession({ awayMinutes: prefs.awayMinutes, desktopReminders: prefs.desktopReminders, quiet: subdued, pdfId, page, onStudied });
  useImperativeHandle(timerRef, () => ({ pause: timer.pause, flush: timer.flush }));
  const time = formatStudyTime(timer.elapsedMs);
  const timerAction = timer.active ? 'Pause session' : timer.hasSession ? 'Resume session' : 'Start session';
  const TimerActionIcon = timer.active ? Pause : Play;
  const activeReaction = subdued ? null : reaction;
  const pose = activeReaction?.kind ?? (timer.pausedForAway ? 'away' : timer.active ? 'reading' : 'idle');
  const position = dragPosition ?? prefs.position;
  const dockSide = prefs.corner === 'right' ? 'right-0' : 'left-0';
  const flyoutSide = (position?.y ?? 1) >= .5 ? 'above' : 'below';
  const avatarStyle = {
    '--geo-x': position?.x ?? (prefs.corner === 'right' ? 1 : 0),
    '--geo-y': position?.y ?? 1,
    '--geo-phone-x': prefs.corner === 'right' ? 0 : 1,
    '--geo-scale': prefs.size / 100,
  } as CSSProperties;

  useEffect(() => {
    if (!prefs.hidden) preloadGeovannaPoses();
  }, [prefs.hidden]);

  useEffect(() => {
    if (!menuOpen) return;
    settings.current?.focus({ preventScroll: true });
    const closeOnOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    window.addEventListener('pointerdown', closeOnOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  const positionAt = (avatar: HTMLButtonElement, left: number, top: number): GeovannaPosition | null => {
    const bounds = dragArea.current?.getBoundingClientRect();
    if (!bounds) return null;
    const { width, height } = avatar.getBoundingClientRect();
    const horizontalTravel = bounds.width - width;
    const verticalTravel = bounds.height - height;
    return {
      x: Math.min(1, Math.max(0, (left - bounds.left) / (horizontalTravel || 1))),
      y: Math.min(1, Math.max(0, (top - bounds.top) / (verticalTravel || 1))),
    };
  };

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    const avatar = event.currentTarget.getBoundingClientRect();
    suppressPointerClick.current = false;
    gesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: avatar.left,
      originTop: avatar.top,
      position: null,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.position && Math.hypot(dx, dy) < 5) return;

    const next = positionAt(event.currentTarget, drag.originLeft + dx, drag.originTop + dy);
    if (!next) return;
    if (!drag.position) setMenuOpen(false);
    drag.position = next;
    setDragPosition(next);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    gesture.current = null;
    if (!drag.position) return;
    suppressPointerClick.current = true;
    onPreferencesChange({ position: drag.position });
    setDragPosition(null);
  };

  const moveWithKeyboard = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const delta = ARROW_MOVES[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    const avatar = event.currentTarget.getBoundingClientRect();
    const next = positionAt(event.currentTarget, avatar.left + delta.x, avatar.top + delta.y);
    if (next) onPreferencesChange({ position: next });
  };

  const changeDesktopReminders = async (enabled: boolean) => {
    if (enabled) {
      try {
        if (await Notification.requestPermission() !== 'granted') {
          onNotify('Desktop reminders need notification permission.');
          return;
        }
      } catch {
        onNotify('Desktop reminders are unavailable in this browser.');
        return;
      }
    }
    onPreferencesChange({ desktopReminders: enabled });
  };

  const endSession = () => {
    const elapsedMs = timer.end();
    onQuietChange(false);
    setMenuOpen(false);
    onNotify(`Study session ended · ${formatStudyTime(elapsedMs)}`);
  };

  return (
    <aside ref={container} aria-label="Geovanna study companion" className="pointer-events-none fixed inset-0 z-[110] overflow-clip">
      <div ref={dragArea} className="geo-area" style={avatarStyle} data-docked={!position}>
        {!subdued && !menuOpen && !dragPosition && (timer.pausedForAway || activeReaction) && (
          <div role="status" data-side={flyoutSide} className="geo-flyout pointer-events-auto overflow-y-auto rounded-xl border border-border-strong bg-paper p-3 text-xs text-ink shadow-xl">
            {activeReaction ? (
              activeReaction.kind === 'list' ? 'Homework complete!' : 'One more page done.'
            ) : (
              <>
                <p>I stopped the clock at <span className="font-semibold text-hanko tabular-nums">{time}</span>.</p>
                <button type="button" onClick={timer.startOrResume} className="mt-2 font-semibold text-hanko underline underline-offset-3">Resume session</button>
              </>
            )}
          </div>
        )}
        {menuOpen && (
          <section ref={settings} id="geovanna-settings" aria-label="Geovanna settings" tabIndex={-1} data-side={flyoutSide} className="geo-flyout geo-settings pointer-events-auto overflow-y-auto rounded-xl border border-border-strong bg-paper p-3 text-sm shadow-2xl focus:outline-none">
            <h2 className="mb-2 font-semibold">Geovanna</h2>
            <label className="mb-2 grid gap-1 text-xs">
              <span className="flex justify-between gap-2">Size <span className="tabular-nums text-ink-muted">{prefs.size}%</span></span>
              <input
                type="range"
                min={GEOVANNA_MIN_SIZE}
                max={GEOVANNA_MAX_SIZE}
                step={5}
                value={prefs.size}
                aria-label="Geovanna size"
                aria-valuetext={`${prefs.size}%`}
                onChange={(event) => onPreferencesChange({ size: event.target.valueAsNumber })}
                className="w-full accent-hanko cursor-pointer"
              />
            </label>
            <AwayMinutesField value={prefs.awayMinutes} onChange={(awayMinutes) => onPreferencesChange({ awayMinutes })} />
            <label className="flex min-h-9 items-center justify-between gap-2 text-xs">
              Keep timer running
              <input type="checkbox" checked={timer.keepRunning} onChange={(event) => timer.changeKeepRunning(event.target.checked)} className="h-4 w-4 accent-hanko" />
            </label>
            <label className="flex min-h-9 items-center justify-between gap-2 text-xs">
              Quiet for this session
              <input type="checkbox" checked={quiet} onChange={(event) => onQuietChange(event.target.checked)} className="h-4 w-4 accent-hanko" />
            </label>
            {typeof Notification !== 'undefined' && (
              <label className="flex min-h-9 items-center justify-between gap-2 text-xs">
                Desktop reminders
                <input type="checkbox" checked={prefs.desktopReminders} onChange={(event) => void changeDesktopReminders(event.target.checked)} className="h-4 w-4 accent-hanko" />
              </label>
            )}
            <div className="mt-2 grid gap-1 border-t border-border-warm pt-2 text-left text-xs font-medium">
              <button type="button" onClick={() => { setMenuOpen(false); onOpenStudyTime(); }} className="rounded-lg p-2 text-left hover:bg-washi">Study time</button>
              <button type="button" onClick={() => onPreferencesChange({ corner: prefs.corner === 'right' ? 'left' : 'right', position: null })} className="rounded-lg p-2 text-left hover:bg-washi">
                Move to {prefs.corner === 'right' ? 'left' : 'right'} corner
              </button>
              <button type="button" onClick={() => { onPreferencesChange({ hidden: true }); setMenuOpen(false); }} className="rounded-lg p-2 text-left hover:bg-washi">Hide Geovanna</button>
              {timer.hasSession && <button type="button" onClick={endSession} className="rounded-lg p-2 text-left text-hanko hover:bg-washi">End session</button>}
            </div>
          </section>
        )}

        {!prefs.hidden && (
          <button
            ref={menuButton}
            type="button"
            aria-label="Geovanna settings"
            aria-description="Drag or use the arrow keys to move Geovanna."
            title="Click for settings or drag to move"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? 'geovanna-settings' : undefined}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onLostPointerCapture={finishDrag}
            onKeyDown={moveWithKeyboard}
            onClick={(event) => {
              if (event.detail > 0 && suppressPointerClick.current) return;
              setMenuOpen((open) => !open);
            }}
            className={`geo-avatar pointer-events-auto touch-none select-none rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hanko ${dragPosition ? 'cursor-grabbing' : 'cursor-grab'}`}
          >
            <GeovannaSprite key={activeReaction?.sequence ?? pose} pose={pose} />
          </button>
        )}

        <div className={`pointer-events-auto absolute bottom-0 z-[2] ${dockSide} inline-flex h-9 items-center gap-1 rounded-xl border border-border-strong bg-paper p-1 text-xs font-medium shadow-xl`}>
          {prefs.hidden && (
            <button
              type="button"
              aria-label="Show Geovanna"
              title="Show Geovanna"
              onClick={() => onPreferencesChange({ hidden: false })}
              className="grid size-7 place-items-center rounded-md text-ink-muted hover:bg-washi hover:text-ink"
            >
              <Eye className="size-4" aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={() => { setMenuOpen(false); onOpenHomework(); }} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-washi" aria-label="Homework">
            <ClipboardList className="size-4 text-hanko" aria-hidden="true" /> Homework
            {unfinished > 0 && <span className="rounded px-1 text-hanko tabular-nums" aria-label={`${unfinished} unfinished pages`}>{unfinished}</span>}
          </button>
          <span className="mx-0.5 h-4 w-px bg-border-strong" aria-hidden="true" />
          <button
            type="button"
            aria-label={timerAction}
            title={timerAction}
            onClick={timer.active ? timer.pause : timer.startOrResume}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 tabular-nums hover:bg-washi"
          >
            <TimerActionIcon className="size-3.5 text-hanko" aria-hidden="true" />
            <span>{time}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
