import type { Annotation, BookTab, PageAnnotationsRecord, PdfMeta, StudyBackup, StudyTimeRecord } from '../types';

type BackupBook = StudyBackup['pdfs'][number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A time taken, or a moment since 1970. */
function isAmount(value: unknown): boolean {
  return isNumber(value) && value >= 0;
}

function isFinish(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && isPage(value.page) && isOptional(value.doneAt, isAmount) && isOptional(value.ms, isAmount);
}

function isPage(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1;
}

function isOptional(value: unknown, check: (value: unknown) => boolean): boolean {
  return value === undefined || check(value);
}

function isListOf(value: unknown, check: (value: unknown) => boolean): boolean {
  return Array.isArray(value) && value.every(check);
}

function isBook(value: unknown): value is BackupBook {
  return isRecord(value) &&
    typeof value.id === 'string' && value.id !== '' &&
    typeof value.title === 'string' && typeof value.fileName === 'string' &&
    isNumber(value.fileSize) && (value.pageCount === 0 || isPage(value.pageCount)) &&
    isPage(value.lastPage) && isOptional(value.maxPageReached, isPage) &&
    isNumber(value.addedAt) && isNumber(value.lastOpenedAt) &&
    isOptional(value.sourceType, (type) => type === 'pdf' || type === 'images' || type === 'text') &&
    isOptional(value.tag, (tag) => typeof tag === 'string') &&
    isOptional(value.tabId, (tabId) => typeof tabId === 'string') &&
    isOptional(value.bookmarks, (pages) => isListOf(pages, isPage)) &&
    isOptional(value.annotatedPages, (pages) => isListOf(pages, isPage)) &&
    isOptional(value.homeworkPages, (items) => isListOf(items, (item) => isFinish(item) && typeof item.done === 'boolean')) &&
    isOptional(value.homeworkHistory, (items) => isListOf(items, isFinish));
}

function isAnnotation(value: unknown): value is Annotation {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.color !== 'string') return false;
  if (value.type === 'text') {
    return typeof value.text === 'string' && isNumber(value.x) && isNumber(value.y) && isNumber(value.fontSize);
  }
  return value.type === 'stroke' && (value.tool === 'pen' || value.tool === 'highlighter') &&
    isNumber(value.width) && isNumber(value.opacity) &&
    isListOf(value.points, (point) => isRecord(point) && isNumber(point.x) && isNumber(point.y) && isNumber(point.p));
}

function isAnnotatedPage(value: unknown): value is PageAnnotationsRecord {
  return isRecord(value) && typeof value.pdfId === 'string' &&
    (isPage(value.pageNumber) || (typeof value.pageNumber === 'string' && /^answer:[1-9]\d*$/.test(value.pageNumber))) &&
    isListOf(value.annotations, isAnnotation);
}

function isTab(value: unknown): value is BookTab {
  return isRecord(value) && typeof value.id === 'string' && value.id !== '' &&
    typeof value.name === 'string' && value.name.trim() !== '' && isNumber(value.order);
}

function isStudyTime(value: unknown): value is StudyTimeRecord {
  return isRecord(value) && typeof value.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(value.day) &&
    typeof value.pdfId === 'string' && isNumber(value.ms) && value.ms >= 0;
}

/** Checks a whole backup file before any of it is used. Throws if any part is damaged. */
export function checkStudyBackup(value: unknown): StudyBackup {
  if (!isRecord(value) || value.version !== 1 || !isListOf(value.pdfs, isBook) || !isListOf(value.annotations, isAnnotatedPage) ||
      !isOptional(value.tabs, (tabs) => isListOf(tabs, isTab)) ||
      !isOptional(value.studyTime, (records) => isListOf(records, isStudyTime))) {
    throw new Error('Invalid StudyBuddy backup file.');
  }
  return value as unknown as StudyBackup;
}

/**
 * Joins a backup's tabs with the ones here: the same tab by ID, or else by name. The backup's names
 * and order win, and tabs it doesn't have go last. `ids` leads from the backup's tabs to the result's.
 */
export function mergeTabs(here: BookTab[], incoming: BookTab[]): { tabs: BookTab[]; ids: Map<string, string> } {
  const byOrder = (a: BookTab, b: BookTab) => a.order - b.order;
  const left = new Map([...here].sort(byOrder).map((tab) => [tab.id, tab]));
  const ids = new Map(incoming.filter(({ id }) => left.has(id)).map(({ id }) => [id, id]));
  const free = [...left.values()].filter(({ id }) => !ids.has(id));
  const tabs = [...incoming].sort(byOrder).map(({ id, name }) => {
    const sameName = ids.has(id) ? undefined : free.find((tab) => tab.name === name);
    if (sameName) free.splice(free.indexOf(sameName), 1);
    ids.set(id, sameName?.id ?? id);
    return { id: sameName?.id ?? id, name };
  });
  return { tabs: [...tabs, ...free].map(({ id, name }, order) => ({ id, name, order })), ids };
}

type BookFile = Pick<PdfMeta, 'fileName' | 'fileSize' | 'pageCount' | 'sourceType'>;

/**
 * Finds the same file among other books. IDs are made up at import, so a file that was added again
 * is recognised by its exact size and page count, and by its name if several fit.
 */
export function findSameFile<T extends BookFile>(file: BookFile, books: T[]): T | undefined {
  const same = books.filter((book) => book.fileSize === file.fileSize && book.pageCount === file.pageCount &&
    (book.sourceType ?? 'pdf') === (file.sourceType ?? 'pdf'));
  return same.find((book) => book.fileName === file.fileName) ?? same[0];
}
