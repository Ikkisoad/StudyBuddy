import { useLayoutEffect, useRef } from 'react';
import { Clock, X } from 'lucide-react';
import { formatStudyDuration, studyDay, studyWeek, totalStudyTime } from '../lib/studyTime';
import type { PdfMeta, StudyTimeRecord } from '../types';

interface StudyTimeDialogProps {
  records: StudyTimeRecord[];
  pdfs: PdfMeta[];
  onDismiss: () => void;
}

/** The week starts on the day the browser's language and region use, or on Monday. */
export function currentStudyWeek(now: Date): Date[] {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } };
  return studyWeek(now, locale.getWeekInfo?.().firstDay ?? 1);
}

export function StudyTimeDialog({ records, pdfs, onDismiss }: StudyTimeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Closed before React takes it off the page, so the focus goes back to where it was.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const today = studyDay(new Date());
  const week = currentStudyWeek(new Date()).map((date) => {
    const day = studyDay(date);
    return { date, day, ms: totalStudyTime(records.filter((record) => record.day === day)) };
  });

  const titles = new Map(pdfs.map(({ id, title }) => [id, title]));
  const byBook = new Map<string, number>();
  for (const { pdfId, ms } of records) {
    const name = pdfId === '' ? 'No book open' : titles.has(pdfId) ? pdfId : 'Removed books';
    byBook.set(name, (byBook.get(name) ?? 0) + ms);
  }
  const books = [...byBook].sort((a, b) => b[1] - a[1]);

  const totals = [
    ['Today', totalStudyTime(records.filter((record) => record.day === today))],
    ['This week', week.reduce((total, { ms }) => total + ms, 0)],
    ['In all', totalStudyTime(records)],
  ] as const;

  return (
    <dialog
      ref={dialogRef}
      className="m-auto w-[min(30rem,calc(100%-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border border-border-strong bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/65"
      aria-labelledby="study-time-heading"
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
    >
      <div className="sticky top-0 flex items-center gap-3 border-b border-border-warm bg-paper px-4 py-4 sm:px-6">
        <Clock className="size-5 text-hanko" aria-hidden="true" />
        <h2 id="study-time-heading" className="mr-auto text-lg font-semibold leading-tight">Study time</h2>
        <button type="button" onClick={onDismiss} aria-label="Close study time" className="rounded-lg p-2 text-ink-muted hover:bg-washi hover:text-ink">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-col gap-6 p-4 sm:p-6">
        <dl className="grid grid-cols-3 gap-3">
          {totals.map(([label, ms]) => (
            <div key={label}>
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{formatStudyDuration(ms)}</dd>
            </div>
          ))}
        </dl>
        {records.length === 0 && <p className="text-sm text-ink-muted">Start the timer next to Homework, and the time you study is kept here.</p>}
        <section aria-labelledby="study-week-heading">
          <h3 id="study-week-heading" className="mb-1 text-sm font-semibold">This week</h3>
          <ul className="divide-y divide-border-warm text-sm">
            {week.map(({ date, day, ms }) => (
              <li key={day} className="flex justify-between gap-3 py-1.5">
                <span className={day === today ? 'font-semibold text-hanko' : 'text-ink-muted'}>
                  {date.toLocaleDateString('en', { weekday: 'long' })}{day === today && ' (today)'}
                </span>
                <span className="tabular-nums">{ms > 0 ? formatStudyDuration(ms) : <span className="text-ink-subtle">–</span>}</span>
              </li>
            ))}
          </ul>
        </section>
        {books.length > 0 && (
          <section aria-labelledby="study-books-heading">
            <h3 id="study-books-heading" className="mb-1 text-sm font-semibold">By book, in all</h3>
            <ul className="divide-y divide-border-warm text-sm">
              {books.map(([id, ms]) => (
                <li key={id} className="flex justify-between gap-3 py-1.5">
                  <span className="min-w-0 wrap-anywhere">{titles.get(id) ?? id}</span>
                  <span className="shrink-0 tabular-nums">{formatStudyDuration(ms)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </dialog>
  );
}
