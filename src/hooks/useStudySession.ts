import { useCallback, useEffect, useRef, useState } from 'react';
import { countedStudyTime, pauseStudySession, startStudySession, studyElapsed, updateStudyFocus, type StudySession } from '../lib/studySession';

interface StudySessionOptions {
  awayMinutes: number;
  desktopReminders: boolean;
  quiet: boolean;
  /** The book being read, or '' for none. */
  pdfId: string;
  /** The page on screen in that book, or 0 for none. */
  page: number;
  /** Called every few seconds with newly studied time, and at once when the timer, the book or the page changes. */
  onStudied: (pdfId: string, page: number, ms: number) => void;
}

/** At most this much is lost when the page closes with the timer running. */
const RECORD_EVERY_MS = 5000;

export function useStudySession({ awayMinutes, desktopReminders, quiet, pdfId, page, onStudied }: StudySessionOptions) {
  const [session, setSession] = useState<StudySession | null>(null);
  const sessionRef = useRef(session);
  const [now, setNow] = useState(Date.now);
  const [keepRunning, setKeepRunning] = useState(false);
  const active = session !== null && session.startedAt !== null;
  const pausedForAway = session?.pausedForAway ?? false;

  const pdfIdRef = useRef(pdfId);
  const pageRef = useRef(page);
  const onStudiedRef = useRef(onStudied);
  const recorded = useRef({ total: 0, at: 0 });

  useEffect(() => {
    onStudiedRef.current = onStudied;
  }, [onStudied]);

  const record = useCallback((current: StudySession | null) => {
    const total = countedStudyTime(current, Date.now());
    const ms = total - recorded.current.total;
    recorded.current.at = Date.now();
    if (ms <= 0) return;
    recorded.current.total = total;
    onStudiedRef.current(pdfIdRef.current, pageRef.current, ms);
  }, []);

  // Time up to a change of book or page belongs to the one before it.
  useEffect(() => {
    pdfIdRef.current = pdfId;
    pageRef.current = page;
    return () => record(sessionRef.current);
  }, [pdfId, page, record]);

  /** Records the time so far now, before something changes where it would go. */
  const flush = () => record(sessionRef.current);

  const publish = useCallback((next: StudySession | null) => {
    if (next?.startedAt === null) record(next);
    sessionRef.current = next;
    setSession(next);
    setNow(Date.now());
  }, [record]);

  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const tick = window.setInterval(() => {
      const previous = last;
      last = Date.now();
      const current = sessionRef.current;
      // The computer slept: nothing ran for a while, although nobody left the tab.
      if (current && current.awaySince === null && !keepRunning && last - previous >= awayMinutes * 60_000) {
        publish(pauseStudySession(current, previous, true));
        return;
      }
      if (last - recorded.current.at >= RECORD_EVERY_MS) record(current);
      setNow(last);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [active, awayMinutes, keepRunning, publish, record]);

  useEffect(() => {
    if (!active || keepRunning) return;
    const awayLimitMs = awayMinutes * 60_000;
    let timeout: number | undefined;

    const checkFocus = () => {
      window.clearTimeout(timeout);
      const current = sessionRef.current;
      if (!current || current.startedAt === null) return;

      const timestamp = Date.now();
      const away = document.hidden || !document.hasFocus();
      const next = updateStudyFocus(current, away, timestamp, awayLimitMs);
      if (next !== current) publish(next);

      if (next.pausedForAway && away && !quiet && desktopReminders &&
          typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          const notice = new Notification('Geovanna paused your study timer', {
            body: 'Return to StudyBuddy whenever you’re ready to resume.',
            tag: 'studybuddy-away',
          });
          notice.onclick = () => {
            window.focus();
            notice.close();
          };
        } catch {
          // The tab title still signals the pause if desktop notifications are unavailable.
        }
      }

      if (next.awaySince !== null) {
        timeout = window.setTimeout(checkFocus, next.awaySince + awayLimitMs - timestamp);
      }
    };

    window.addEventListener('focus', checkFocus);
    window.addEventListener('blur', checkFocus);
    document.addEventListener('visibilitychange', checkFocus);
    checkFocus();
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('focus', checkFocus);
      window.removeEventListener('blur', checkFocus);
      document.removeEventListener('visibilitychange', checkFocus);
    };
  }, [active, awayMinutes, desktopReminders, keepRunning, publish, quiet]);

  useEffect(() => {
    if (!pausedForAway || quiet) return;
    const previous = document.title;
    document.title = `Study paused · ${previous}`;
    return () => { document.title = previous; };
  }, [pausedForAway, quiet]);

  const startOrResume = () => {
    const current = sessionRef.current;
    if (current && current.startedAt !== null) return;
    publish(startStudySession(current, Date.now()));
  };

  /** Says whether a running timer was stopped. */
  const pause = () => {
    const current = sessionRef.current;
    if (!current || current.startedAt === null) return false;
    const timestamp = Date.now();
    const checked = updateStudyFocus(current, false, timestamp, awayMinutes * 60_000);
    publish(checked.pausedForAway ? checked : pauseStudySession(current, timestamp));
    return true;
  };

  const end = () => {
    const current = sessionRef.current;
    const timestamp = Date.now();
    const checked = current && updateStudyFocus(current, false, timestamp, awayMinutes * 60_000);
    const elapsed = studyElapsed(checked, timestamp);
    record(checked);
    recorded.current.total = 0;
    publish(null);
    setKeepRunning(false);
    return elapsed;
  };

  const changeKeepRunning = (enabled: boolean) => {
    setKeepRunning(enabled);
    const current = sessionRef.current;
    if (enabled && current && current.awaySince !== null) {
      publish(updateStudyFocus(current, false, Date.now(), awayMinutes * 60_000));
    }
  };

  return {
    active, hasSession: session !== null, pausedForAway, keepRunning,
    elapsedMs: studyElapsed(session, now), startOrResume, pause, flush, end, changeKeepRunning,
  };
}
