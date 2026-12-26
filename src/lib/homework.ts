import type { FinishedHomework, HomeworkPage, PdfMeta } from '../types';

export interface HomeworkReaction {
  kind: 'page' | 'list';
  sequence: number;
}

export type HomeworkChange =
  | { type: 'add'; pages: number[] }
  | { type: 'remove'; page: number }
  | { type: 'set-done'; page: number; done: boolean };

export function parseHomeworkPages(expression: string, pageCount: number): number[] {
  const pages = new Set<number>();

  for (const part of expression.split(',')) {
    const match = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/.exec(part.trim());
    if (!match) throw new Error('Enter page numbers or ranges, like 3, 7–10, 14.');

    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first < 1 || last > pageCount || last < first) {
      throw new Error(`Use page numbers between 1 and ${pageCount}, with ranges in ascending order.`);
    }
    for (let page = first; page <= last; page++) pages.add(page);
  }

  return [...pages].sort((a, b) => a - b);
}

export function unfinishedPages(pages: HomeworkPage[]): HomeworkPage[] {
  return pages.filter((item) => !item.done);
}

/** Adds studied time to a page. Null when the page doesn't collect it: not homework, or ticked. */
export function timeHomeworkPage(pages: HomeworkPage[], page: number, ms: number): HomeworkPage[] | null {
  if (!pages.some((item) => item.page === page && !item.done)) return null;
  return pages.map((item) => item.page === page ? { ...item, ms: (item.ms ?? 0) + ms } : item);
}

/** A restored list, where each page keeps the longer of its two times. Never added up. */
export function keepLongerTimes(restored: HomeworkPage[], here: HomeworkPage[]): HomeworkPage[] {
  const times = new Map(here.map((item) => [item.page, item.ms ?? 0]));
  return restored.map((item) => {
    const ms = Math.max(item.ms ?? 0, times.get(item.page) ?? 0);
    return ms ? { ...item, ms } : item;
  });
}

export function totalHomeworkTime(pages: Array<{ ms?: number }>): number {
  return pages.reduce((total, { ms = 0 }) => total + ms, 0);
}

/** The ticked pages among these, as the history keeps them. */
export function finishedPages(pages: HomeworkPage[]): FinishedHomework[] {
  return pages.filter((item) => item.done).map(({ done: _done, ...finished }) => finished);
}

/** The history once these pages have left the list: the ticked ones join it, the others are gone. */
export function keepFinished(history: FinishedHomework[] | undefined, leaving: HomeworkPage[]): FinishedHomework[] | undefined {
  const finished = finishedPages(leaving);
  return finished.length ? [...history ?? [], ...finished] : history;
}

/**
 * Puts a restored list and every finish known from either side together. A finish is the same page at
 * the same moment: it is kept once, with the longer of its times. One that is ticked on the list is
 * only there; all the others are history.
 */
export function joinHistory(
  list: HomeworkPage[],
  finished: FinishedHomework[],
): { homeworkPages: HomeworkPage[]; homeworkHistory: FinishedHomework[] } {
  const identity = ({ page, doneAt }: FinishedHomework) => `${page}:${doneAt ?? ''}`;
  const known = new Map<string, FinishedHomework>();
  for (const item of finished) {
    const ms = Math.max(item.ms ?? 0, known.get(identity(item))?.ms ?? 0);
    known.set(identity(item), ms ? { ...item, ms } : item);
  }
  const homeworkPages = list.map((item) => {
    const same = item.done ? known.get(identity(item)) : undefined;
    if (!same) return item;
    known.delete(identity(item));
    return (same.ms ?? 0) > (item.ms ?? 0) ? { ...item, ms: same.ms } : item;
  });
  return { homeworkPages, homeworkHistory: [...known.values()] };
}

export type HistoryEntry = FinishedHomework & { pdfId: string; title: string };

/** Every book's finished pages, on the list or off it. The newest first, those with no date last. */
export function homeworkHistoryOf(books: PdfMeta[]): HistoryEntry[] {
  return books
    .flatMap(({ id, title, homeworkPages = [], homeworkHistory = [] }) =>
      [...homeworkHistory, ...finishedPages(homeworkPages)].map((item) => ({ ...item, pdfId: id, title })))
    .sort((a, b) => (b.doneAt ?? -1) - (a.doneAt ?? -1) || a.title.localeCompare(b.title) || a.page - b.page);
}

export function changeHomeworkPages(
  previous: HomeworkPage[],
  change: HomeworkChange,
  pageCount: number,
  now = Date.now(),
): HomeworkPage[] {
  switch (change.type) {
    case 'add': {
      const byPage = new Map(previous.map((item) => [item.page, item]));
      for (const page of change.pages) {
        if (Number.isInteger(page) && page >= 1 && page <= pageCount && !byPage.has(page)) {
          byPage.set(page, { page, done: false });
        }
      }
      return [...byPage.values()].sort((a, b) => a.page - b.page);
    }
    case 'remove':
      return previous.filter((item) => item.page !== change.page);
    case 'set-done':
      return previous.map((item) => {
        // Ticking a ticked page again keeps the day it was first ticked, or that none is known.
        if (item.page !== change.page || item.done === change.done) return item;
        const { doneAt: _doneAt, ...rest } = item;
        return change.done ? { ...rest, done: true, doneAt: now } : { ...rest, done: false };
      });
  }
}
