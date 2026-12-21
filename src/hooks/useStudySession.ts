import { useCallback, useEffect, useRef, useState } from 'react';
import { pauseStudySession, startStudySession, studyElapsed, updateStudyFocus, type StudySession } from '../lib/studySession';

interface StudySessionOptions {
  awayMinutes: number;
  desktopReminders: boolean;
  quiet: boolean;
}

export function useStudySession({ awayMinutes, desktopReminders, quiet }: StudySessionOptions) {
  const [session, setSession] = useState<StudySession | null>(null);
  const sessionRef = useRef(session);
  const [now, setNow] = useState(Date.now);
  const [keepRunning, setKeepRunning] = useState(false);
  const active = session !== null && session.startedAt !== null;
  const pausedForAway = session?.pausedForAway ?? false;

  const publish = useCallback((next: StudySession | null) => {
    sessionRef.current = next;
    setSession(next);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    if (!active) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [active]);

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

  const pause = () => {
    const current = sessionRef.current;
    if (!current || current.startedAt === null) return;
    const timestamp = Date.now();
    const checked = updateStudyFocus(current, false, timestamp, awayMinutes * 60_000);
    publish(checked.pausedForAway ? checked : pauseStudySession(current, timestamp));
  };

  const end = () => {
    const current = sessionRef.current;
    const timestamp = Date.now();
    const checked = current && updateStudyFocus(current, false, timestamp, awayMinutes * 60_000);
    const elapsed = studyElapsed(checked, timestamp);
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
    elapsedMs: studyElapsed(session, now), startOrResume, pause, end, changeKeepRunning,
  };
}
