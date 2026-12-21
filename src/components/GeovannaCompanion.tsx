import { useEffect, useRef, useState } from 'react';
import { ClipboardList, Eye, Pause, Play } from 'lucide-react';
import { GEOVANNA_AWAY_OPTIONS, type GeovannaPreferences } from '../hooks/useGeovannaPreferences';
import { useStudySession } from '../hooks/useStudySession';
import type { HomeworkReaction } from '../lib/homework';
import { formatStudyTime } from '../lib/studySession';
import { GeovannaSprite, preloadGeovannaPoses } from './GeovannaSprite';

interface GeovannaCompanionProps {
  unfinished: number;
  reaction: HomeworkReaction | null;
  preferences: GeovannaPreferences;
  onPreferencesChange: (changes: Partial<GeovannaPreferences>) => void;
  quiet: boolean;
  onQuietChange: (quiet: boolean) => void;
  onOpenHomework: () => void;
  onNotify: (message: string) => void;
}

export function GeovannaCompanion({
  unfinished, reaction, preferences: prefs, onPreferencesChange, quiet, onQuietChange, onOpenHomework, onNotify,
}: GeovannaCompanionProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const container = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const settings = useRef<HTMLElement>(null);
  const subdued = quiet || prefs.hidden;
  const timer = useStudySession({ awayMinutes: prefs.awayMinutes, desktopReminders: prefs.desktopReminders, quiet: subdued });
  const time = formatStudyTime(timer.elapsedMs);
  const timerAction = timer.active ? 'Pause session' : timer.hasSession ? 'Resume session' : 'Start session';
  const TimerActionIcon = timer.active ? Pause : Play;
  const activeReaction = subdued ? null : reaction;
  const pose = activeReaction?.kind ?? (timer.pausedForAway ? 'away' : timer.active ? 'reading' : 'idle');
  const corner = prefs.corner === 'right' ? 'right-3 sm:right-5 items-end' : 'left-3 sm:left-5 items-start';
  const alignment = prefs.corner === 'right' ? 'right-0' : 'left-0';

  useEffect(() => {
    if (!prefs.hidden) preloadGeovannaPoses();
  }, [prefs.hidden]);

  useEffect(() => {
    if (!menuOpen) return;
    settings.current?.focus();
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
    <aside ref={container} aria-label="Geovanna study companion" className={`pointer-events-none fixed bottom-3 z-40 flex max-w-[calc(100%-1.5rem)] flex-col gap-2 sm:bottom-5 ${corner}`}>
      {!subdued && !menuOpen && (timer.pausedForAway || activeReaction) && (
        <div role="status" className="pointer-events-auto max-w-64 rounded-xl border border-border-strong bg-paper p-3 text-xs text-ink shadow-xl">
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

      <div className={`relative flex flex-col gap-2 ${prefs.corner === 'left' ? 'items-start' : 'items-end'}`}>
        {menuOpen && (
          <section ref={settings} id="geovanna-settings" aria-label="Geovanna settings" tabIndex={-1} className={`pointer-events-auto absolute bottom-[calc(100%+0.5rem)] ${alignment} max-h-[calc(100dvh-12rem)] w-60 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-border-strong bg-paper p-3 text-sm shadow-2xl focus:outline-none`}>
            <h2 className="mb-2 font-semibold">Geovanna</h2>
            <label className="flex min-h-9 items-center justify-between gap-2 text-xs">
              Pause after time away
              <select
                value={prefs.awayMinutes}
                onChange={(event) => onPreferencesChange({ awayMinutes: Number(event.target.value) })}
                className="rounded-lg border border-border-strong bg-washi p-1.5 text-xs"
              >
                {GEOVANNA_AWAY_OPTIONS.map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}
              </select>
            </label>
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
              <button type="button" onClick={() => onPreferencesChange({ corner: prefs.corner === 'right' ? 'left' : 'right' })} className="rounded-lg p-2 text-left hover:bg-washi">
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
            title="Geovanna settings"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? 'geovanna-settings' : undefined}
            onClick={() => setMenuOpen((open) => !open)}
            className="geo-avatar pointer-events-auto cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hanko"
          >
            <GeovannaSprite key={activeReaction?.sequence ?? pose} pose={pose} />
          </button>
        )}

        <div className="pointer-events-auto inline-flex h-9 items-center gap-1 rounded-xl border border-border-strong bg-paper p-1 text-xs font-medium shadow-xl">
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
