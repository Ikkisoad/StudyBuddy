import type { HomeworkPage } from '../types';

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

export function totalHomeworkTime(pages: HomeworkPage[]): number {
  return pages.reduce((total, { ms = 0 }) => total + ms, 0);
}

export function changeHomeworkPages(
  previous: HomeworkPage[],
  change: HomeworkChange,
  pageCount: number,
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
      return previous.map((item) => item.page === change.page ? { ...item, done: change.done } : item);
  }
}
