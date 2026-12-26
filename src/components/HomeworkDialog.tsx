import { type FormEvent, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, ClipboardList, Plus, X } from 'lucide-react';
import { homeworkHistoryOf, parseHomeworkPages, totalHomeworkTime, type HomeworkChange, type HomeworkReaction } from '../lib/homework';
import { formatStudyDuration } from '../lib/studyTime';
import type { PdfMeta } from '../types';
import { GeovannaSprite } from './GeovannaSprite';
import { HomeworkHistory } from './HomeworkHistory';

const TABS = [{ id: 'todo', name: 'To do' }, { id: 'history', name: 'History' }] as const;

interface HomeworkDialogProps {
  pdfs: PdfMeta[];
  groups: PdfMeta[];
  activePdfId?: string;
  reaction: HomeworkReaction | null;
  showGeovanna: boolean;
  onChange: (pdfId: string, change: HomeworkChange) => Promise<boolean>;
  onClearDone: () => Promise<boolean>;
  onOpenPage: (pdfId: string, page: number) => Promise<boolean>;
  onDismiss: () => void;
}

export function HomeworkDialog({ pdfs, groups, activePdfId, reaction, showGeovanna, onChange, onClearDone, onOpenPage, onDismiss }: HomeworkDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('todo');
  const [selectedId, setSelectedId] = useState(activePdfId ?? '');
  const [expression, setExpression] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const selectedPdf = pdfs.find((pdf) => pdf.id === selectedId) ?? pdfs[0];
  const nextPdf = groups.find((pdf) => pdf.homeworkPages?.some((item) => !item.done));
  const nextPage = nextPdf?.homeworkPages?.find((item) => !item.done);
  const total = groups.reduce((count, pdf) => count + (pdf.homeworkPages?.length ?? 0), 0);
  const done = groups.reduce((count, pdf) => count + (pdf.homeworkPages?.filter((item) => item.done).length ?? 0), 0);
  const complete = total > 0 && done === total;

  // Closed before React takes it off the page, so the focus goes back to where it was.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const showTab = (id: typeof tab) => {
    setTab(id);
    setConfirmingClear(false);
    setError('');
  };

  const save = async (pdfId: string, change: HomeworkChange) => {
    setPending(true);
    setError('');
    setConfirmingClear(false);
    try {
      const saved = await onChange(pdfId, change);
      if (!saved) setError('Could not save the homework change. Try again.');
      return saved;
    } finally {
      setPending(false);
    }
  };

  // The focused button is leaving: render first, then give the focus to the one that stays.
  const keepDone = () => {
    flushSync(() => setConfirmingClear(false));
    clearRef.current?.focus();
  };

  const clearDone = async () => {
    setPending(true);
    setError('');
    const cleared = await onClearDone();
    flushSync(() => {
      setPending(false);
      setConfirmingClear(false);
      if (!cleared) setError('Could not clear the done pages, so none were removed. Try again.');
    });
    (cleared ? closeRef : clearRef).current?.focus();
  };

  const addPages = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPdf || pending) return;
    let pages: number[];
    try {
      pages = parseHomeworkPages(expression, selectedPdf.pageCount);
    } catch (error) {
      setError((error as Error).message);
      return;
    }
    if (await save(selectedPdf.id, { type: 'add', pages })) setExpression('');
  };

  const openPage = async (pdfId: string, page: number) => {
    setPending(true);
    setError('');
    try {
      if (!(await onOpenPage(pdfId, page))) {
        setError('Could not switch pages. Check that your reader changes have been saved, then try again.');
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="m-auto w-[min(36rem,calc(100%-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border border-border-strong bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/65"
      aria-labelledby="homework-heading"
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-border-warm bg-paper px-4 pt-4 sm:px-6">
        <span className="relative grid w-7 shrink-0 place-items-center self-stretch text-hanko" aria-hidden="true">
          {reaction && showGeovanna ? (
            <span className="absolute top-1/2 left-1/2 size-14 -translate-1/2">
              <GeovannaSprite key={reaction.sequence} pose={reaction.kind} />
            </span>
          ) : <ClipboardList className="size-5" />}
        </span>
        <div className="mr-auto">
          <h2 id="homework-heading" className="text-lg font-semibold leading-tight">Homework</h2>
          <p className="text-xs text-ink-muted tabular-nums" aria-live="polite">
            {done} of {total} pages done{complete && <span className="text-hanko"> · Homework complete!</span>}
          </p>
        </div>
        {nextPdf && nextPage && (
          <button
            type="button"
            disabled={pending}
            onClick={() => void openPage(nextPdf.id, nextPage.page)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-hanko px-3 py-2 text-xs font-semibold text-washi hover:bg-hanko-dark disabled:opacity-50"
          >
            Open next <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <button ref={closeRef} type="button" onClick={onDismiss} aria-label="Close homework" className="rounded-lg p-2 text-ink-muted hover:bg-washi hover:text-ink">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
        <div
          role="tablist"
          aria-label="Homework"
          className="flex w-full gap-4"
          onKeyDown={(event) => {
            const index = TABS.findIndex(({ id }) => id === tab);
            const next = {
              ArrowLeft: (index + TABS.length - 1) % TABS.length, ArrowRight: (index + 1) % TABS.length, Home: 0, End: TABS.length - 1,
            }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            showTab(TABS[next].id);
            event.currentTarget.querySelectorAll('button')[next].focus();
          }}
        >
          {TABS.map(({ id, name }) => (
            <button
              key={id}
              id={`homework-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`homework-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => showTab(id)}
              className={`h-9 border-b-2 px-1.5 text-sm font-medium transition-colors cursor-pointer ${
                tab === id ? 'border-hanko text-hanko' : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div
        role="tabpanel"
        id="homework-panel-history"
        aria-labelledby="homework-tab-history"
        hidden={tab !== 'history'}
        className="p-4 sm:p-6"
      >
        {tab === 'history' && <HomeworkHistory entries={homeworkHistoryOf(pdfs)} />}
      </div>

      <div
        role="tabpanel"
        id="homework-panel-todo"
        aria-labelledby="homework-tab-todo"
        hidden={tab !== 'todo'}
        className="flex flex-col gap-5 p-4 sm:p-6"
      >
        {selectedPdf ? (
          <form onSubmit={(event) => void addPages(event)} className="grid gap-3 rounded-xl border border-border-warm bg-desk p-3">
            <label className="grid min-w-0 gap-1 text-xs font-medium text-ink-muted">
              Book
              <select
                value={selectedPdf.id}
                onChange={(event) => { setSelectedId(event.target.value); setError(''); }}
                className="h-9 min-w-0 rounded-lg border border-border-strong bg-washi px-2 text-sm text-ink"
              >
                {pdfs.map((pdf) => <option key={pdf.id} value={pdf.id}>{pdf.title}</option>)}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-ink-muted">
                Pages (1–{selectedPdf.pageCount})
                <input
                  value={expression}
                  onChange={(event) => { setExpression(event.target.value); setError(''); }}
                  placeholder="3, 7–10, 14"
                  className="h-9 min-w-0 rounded-lg border border-border-strong bg-washi px-2 text-sm text-ink placeholder:text-ink-subtle"
                />
              </label>
              <button
                type="submit"
                disabled={pending || !expression.trim()}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-border-strong px-2.5 text-xs font-semibold text-ink hover:border-hanko disabled:opacity-50"
              >
                <Plus className="h-4 w-4 text-hanko" aria-hidden="true" /> Add pages
              </button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-ink-muted">Add a book to your library to assign homework pages.</p>
        )}

        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {groups.length === 0 && selectedPdf && (
          <p className="text-sm text-ink-muted">Add pages here or save the current page from the reader.</p>
        )}
        {done > 0 && (confirmingClear ? (
          <div role="group" aria-labelledby="clear-done-question" className="flex flex-wrap items-center justify-end gap-2 text-xs">
            <p id="clear-done-question" className="mr-auto text-sm">
              Clear {done} done {done === 1 ? 'page' : 'pages'} from the list? {done === 1 ? 'It stays' : 'They stay'} in History.
            </p>
            <button
              type="button"
              disabled={pending}
              onClick={() => void clearDone()}
              className="h-8 rounded-lg bg-hanko px-2.5 font-semibold text-washi hover:bg-hanko-dark disabled:opacity-50"
            >
              Clear
            </button>
            <button
              type="button"
              autoFocus
              disabled={pending}
              onClick={keepDone}
              className="h-8 rounded-lg border border-border-strong px-2.5 font-medium text-ink hover:border-hanko disabled:opacity-50"
            >
              Keep
            </button>
          </div>
        ) : (
          <button
            ref={clearRef}
            type="button"
            disabled={pending}
            onClick={() => { setError(''); setConfirmingClear(true); }}
            className="self-end rounded-lg border border-border-strong px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-hanko disabled:opacity-50"
          >
            Clear done pages
          </button>
        ))}
        {groups.length > 0 && (
          <p className="text-xs text-ink-muted">Time on a page is counted while the study timer runs with that page open.</p>
        )}
        {groups.map((pdf) => (
          <section key={pdf.id} aria-label={pdf.title} className="min-w-0 overflow-hidden rounded-xl border border-border-warm">
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 bg-washi px-3 py-2 text-sm font-semibold">
              <span className="min-w-0 wrap-anywhere">{pdf.title}</span>
              {totalHomeworkTime(pdf.homeworkPages ?? []) > 0 && (
                <span className="text-xs font-normal text-ink-muted tabular-nums">
                  {formatStudyDuration(totalHomeworkTime(pdf.homeworkPages ?? []))} in total
                </span>
              )}
            </h3>
            <ul className="divide-y divide-border-warm">
              {pdf.homeworkPages?.map(({ page, done, ms }) => (
                <li key={page} className="flex items-center gap-2 px-3 py-1.5">
                  <input
                    type="checkbox"
                    checked={done}
                    disabled={pending}
                    aria-label={`Mark ${pdf.title}, page ${page} ${done ? 'unfinished' : 'done'}`}
                    onChange={() => void save(pdf.id, { type: 'set-done', page, done: !done })}
                    className="h-4 w-4 shrink-0 accent-hanko"
                  />
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`Open ${pdf.title}, page ${page}`}
                    onClick={() => void openPage(pdf.id, page)}
                    className={`rounded px-2 py-1 text-sm hover:bg-washi hover:text-hanko ${done ? 'text-ink-muted line-through' : 'text-ink'}`}
                  >
                    Page {page}
                  </button>
                  <span className="mr-auto text-xs text-ink-muted tabular-nums">
                    {ms ? `${formatStudyDuration(ms)}${done ? '' : ' so far'}` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void save(pdf.id, { type: 'remove', page })}
                    aria-label={`Remove ${pdf.title}, page ${page} from homework`}
                    className="rounded p-1.5 text-ink-muted hover:bg-washi hover:text-ink disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </dialog>
  );
}
