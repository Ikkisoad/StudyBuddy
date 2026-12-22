export interface StudySession {
  elapsedMs: number;
  startedAt: number | null;
  awaySince: number | null;
  pausedForAway: boolean;
}

export function studyElapsed(session: StudySession | null, now: number): number {
  if (!session) return 0;
  const activeMs = session.startedAt === null ? 0 : Math.max(0, now - session.startedAt);
  return session.elapsedMs + activeMs;
}

/** Time that will not be taken back. While the user is away, that is the time until they left. */
export function countedStudyTime(session: StudySession | null, now: number): number {
  return studyElapsed(session, session?.awaySince ?? now);
}

export function startStudySession(session: StudySession | null, now: number): StudySession {
  return { elapsedMs: session?.elapsedMs ?? 0, startedAt: now, awaySince: null, pausedForAway: false };
}

export function pauseStudySession(session: StudySession, at: number, pausedForAway = false): StudySession {
  return { elapsedMs: studyElapsed(session, at), startedAt: null, awaySince: null, pausedForAway };
}

export function updateStudyFocus(
  session: StudySession,
  away: boolean,
  now: number,
  awayLimitMs: number,
): StudySession {
  if (session.startedAt === null) return session;
  if (session.awaySince !== null && now - session.awaySince >= awayLimitMs) {
    return pauseStudySession(session, session.awaySince, true);
  }
  const awaySince = away ? (session.awaySince ?? now) : null;
  return awaySince === session.awaySince ? session : { ...session, awaySince };
}

export function formatStudyTime(elapsedMs: number): string {
  const seconds = Math.floor(elapsedMs / 1000);
  const clockSeconds = String(seconds % 60).padStart(2, '0');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}:${clockSeconds}`;
  const clockMinutes = String(minutes % 60).padStart(2, '0');
  return `${Math.floor(minutes / 60)}:${clockMinutes}:${clockSeconds}`;
}
