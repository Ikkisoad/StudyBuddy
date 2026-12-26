import { totalHomeworkTime, type HistoryEntry } from '../lib/homework';
import { formatStudyDuration } from '../lib/studyTime';

/** The finished homework of every book, in the order given. */
export function HomeworkHistory({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        Nothing finished yet. Pages you tick done are listed here, also after they are cleared from the list.
      </p>
    );
  }
  const time = totalHomeworkTime(entries);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-muted tabular-nums">
        {entries.length} {entries.length === 1 ? 'page' : 'pages'} finished
        {time > 0 && ` · ${formatStudyDuration(time)} in total`}
      </p>
      <ul aria-label="Finished homework" className="divide-y divide-border-warm rounded-xl border border-border-warm">
        {entries.map(({ pdfId, title, page, doneAt, ms }) => (
          <li key={`${pdfId}:${page}:${doneAt ?? ''}`} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
            <span className="w-24 shrink-0 text-xs text-ink-muted tabular-nums">
              {doneAt === undefined
                ? 'date not known'
                : new Date(doneAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            <span className="mr-auto min-w-0 flex-1 text-sm wrap-anywhere">{title} · Page {page}</span>
            {ms ? <span className="shrink-0 text-xs text-ink-muted tabular-nums">{formatStudyDuration(ms)}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
