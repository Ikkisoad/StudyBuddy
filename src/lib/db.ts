import type { Annotation, AnnotationPage, BookTab, HomeworkPage, PageAnnotationsRecord, PdfMeta, StudyBackup, StudyTimeRecord } from '../types';
import { checkStudyBackup, findSameFile, mergeTabs } from './backup';
import {
  changeHomeworkPages, finishedPages, joinHistory, keepFinished, keepLongerTimes, timeHomeworkPage, unfinishedPages,
  type HomeworkChange,
} from './homework';
import type { ImagePage } from './imageDocument';
import { studyTimeKey } from './studyTime';
import type { UnsavedWork } from './unsaved';

const DB_NAME = 'studybuddy-japanese-pdf';
const DB_VERSION = 3;

const STORE_PDFS = 'pdfs';
const STORE_FILES = 'pdfFiles';
const STORE_ANNOTATIONS = 'annotations';
const STORE_STUDY_TIME = 'studyTime';
const STORE_TABS = 'tabs';

/** A PDF or a text file is a Blob, so a PDF can be read in parts. A folder is a list of its images. */
type DocumentData = Blob | ImagePage[];

interface DocumentFileRecord {
  id: string;
  /** PDFs added before version 1.1.1 are an ArrayBuffer until they are next opened. */
  data: DocumentData | ArrayBuffer;
}

/**
 * One step per version, each run once and in order. Never change a step that has shipped: libraries
 * have already been through it. Add a step, raise DB_VERSION, and test it on an older library.
 */
const UPGRADES: Array<(db: IDBDatabase) => void> = [
  (db) => {
    db.createObjectStore(STORE_PDFS, { keyPath: 'id' }).createIndex('lastOpenedAt', 'lastOpenedAt', { unique: false });
    db.createObjectStore(STORE_FILES, { keyPath: 'id' });
    db.createObjectStore(STORE_ANNOTATIONS, { keyPath: 'key' }).createIndex('pdfId', 'pdfId', { unique: false });
  },
  (db) => {
    db.createObjectStore(STORE_STUDY_TIME, { keyPath: 'key' });
  },
  (db) => {
    db.createObjectStore(STORE_TABS, { keyPath: 'id' });
  },
];

/** 'reload': another tab has a newer version. 'close-others': an older tab holds up the update. */
export type LibraryNotice = 'reload' | 'close-others' | null;

let notify: (notice: LibraryNotice) => void = () => {};

export function watchLibraryNotices(listener: (notice: LibraryNotice) => void): () => void {
  notify = listener;
  return () => { notify = () => {}; };
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = ({ oldVersion }) => {
      for (const upgrade of UPGRADES.slice(oldVersion)) upgrade(request.result);
    };
    request.onblocked = () => notify('close-others');
    request.onsuccess = () => {
      const db = request.result;
      // Another tab wants to update the library: let go of it, or that tab waits forever.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
        notify('reload');
      };
      // The browser itself may close it, a phone in the background for one: the next use opens it again.
      db.onclose = () => { dbPromise = null; };
      notify(null);
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      if (request.error?.name === 'VersionError') notify('reload');
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

function annotationKey(pdfId: string, pageNumber: AnnotationPage): string {
  return `${pdfId}:${pageNumber}`;
}

export async function listPdfs(): Promise<PdfMeta[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readonly');
  const items = await reqToPromise(tx.objectStore(STORE_PDFS).getAll() as IDBRequest<PdfMeta[]>);
  return items.map((item) => ({
    ...item,
    bookmarks: Array.isArray(item.bookmarks) ? item.bookmarks : [],
    annotatedPages: Array.isArray(item.annotatedPages) ? item.annotatedPages : [],
    maxPageReached: item.maxPageReached ?? item.lastPage ?? 1,
  }));
}

export async function getPdfMeta(id: string): Promise<PdfMeta | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readonly');
  return reqToPromise(tx.objectStore(STORE_PDFS).get(id) as IDBRequest<PdfMeta | undefined>);
}

export async function getDocumentFile(id: string): Promise<DocumentData | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_FILES, 'readonly');
  const record = await reqToPromise(
    tx.objectStore(STORE_FILES).get(id) as IDBRequest<DocumentFileRecord | undefined>
  );
  if (!(record?.data instanceof ArrayBuffer)) return record?.data;
  const data = new Blob([record.data], { type: 'application/pdf' });
  try {
    const change = db.transaction(STORE_FILES, 'readwrite');
    change.objectStore(STORE_FILES).put({ id, data } satisfies DocumentFileRecord);
    await txDone(change);
  } catch (error) {
    // It still opens from the old record, such as when the disk is too full for both.
    console.warn('Could not store the PDF in its new form', error);
  }
  return data;
}

/** Adds a book. If a restored book was waiting for this file, it gets it and keeps its notes. */
export async function saveNewDocument(meta: PdfMeta, fileData: DocumentData): Promise<PdfMeta> {
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_FILES], 'readwrite');
  const done = txDone(tx);
  const books = await reqToPromise(tx.objectStore(STORE_PDFS).getAll() as IDBRequest<PdfMeta[]>);
  const waiting = findSameFile(meta, books.filter((book) => book.needsFile));
  const saved: PdfMeta = waiting
    ? { ...waiting, fileName: meta.fileName, pdfInfoTitle: meta.pdfInfoTitle, thumbnailDataUrl: meta.thumbnailDataUrl, needsFile: undefined }
    : meta;
  tx.objectStore(STORE_PDFS).put(saved);
  tx.objectStore(STORE_FILES).put({ id: saved.id, data: fileData } satisfies DocumentFileRecord);
  await done;
  return saved;
}

export async function updatePdfMeta(
  id: string,
  patch: Partial<PdfMeta> | ((existing: PdfMeta) => Partial<PdfMeta>),
): Promise<PdfMeta | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readwrite');
  const store = tx.objectStore(STORE_PDFS);
  const existing = await reqToPromise(store.get(id) as IDBRequest<PdfMeta | undefined>);
  if (!existing) {
    await txDone(tx);
    return undefined;
  }
  const changes = typeof patch === 'function' ? patch(existing) : patch;
  const updated: PdfMeta = { ...existing, ...changes, id };
  store.put(updated);
  await txDone(tx);
  return updated;
}

export async function listTabs(): Promise<BookTab[]> {
  const db = await openDB();
  const tabs = await reqToPromise(db.transaction(STORE_TABS).objectStore(STORE_TABS).getAll() as IDBRequest<BookTab[]>);
  return tabs.sort((a, b) => a.order - b.order);
}

/** Adds or changes tabs. Others are left alone. */
export async function saveTabs(tabs: BookTab[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_TABS, 'readwrite');
  for (const tab of tabs) tx.objectStore(STORE_TABS).put(tab);
  await txDone(tx);
}

/** Removes a tab. Its books stay in the library. */
export async function deleteTab(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_TABS, STORE_PDFS], 'readwrite');
  const done = txDone(tx);
  tx.objectStore(STORE_TABS).delete(id);
  const books = await reqToPromise(tx.objectStore(STORE_PDFS).getAll() as IDBRequest<PdfMeta[]>);
  for (const book of books) {
    if (book.tabId === id) tx.objectStore(STORE_PDFS).put({ ...book, tabId: undefined } satisfies PdfMeta);
  }
  await done;
}

export async function listStudyTime(): Promise<StudyTimeRecord[]> {
  const db = await openDB();
  return reqToPromise(db.transaction(STORE_STUDY_TIME).objectStore(STORE_STUDY_TIME).getAll() as IDBRequest<StudyTimeRecord[]>);
}

/** Adds to the time studied on a day with a book. An empty `pdfId` means no book was open. */
export async function saveStudyTime(day: string, pdfId: string, ms: number): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_STUDY_TIME, 'readwrite');
  const done = txDone(tx);
  const store = tx.objectStore(STORE_STUDY_TIME);
  const key = studyTimeKey(day, pdfId);
  const existing = await reqToPromise(store.get(key) as IDBRequest<StudyTimeRecord | undefined>);
  store.put({ key, day, pdfId, ms: (existing?.ms ?? 0) + ms } satisfies StudyTimeRecord);
  await done;
}

export async function updateHomework(pdfId: string, change: HomeworkChange) {
  let newlyCompleted = false;
  const updated = await updatePdfMeta(pdfId, (existing) => {
    const previous = existing.homeworkPages ?? [];
    newlyCompleted = change.type === 'set-done' && change.done &&
      previous.some((item) => item.page === change.page && !item.done);
    const homeworkPages = changeHomeworkPages(previous, change, existing.pageCount);
    if (change.type !== 'remove') return { homeworkPages };
    const leaving = previous.filter((item) => item.page === change.page);
    return { homeworkPages, homeworkHistory: keepFinished(existing.homeworkHistory, leaving) };
  });
  return updated && {
    homeworkPages: updated.homeworkPages ?? [], homeworkHistory: updated.homeworkHistory, newlyCompleted,
  };
}

/**
 * Adds studied time to a homework page that isn't ticked. Read and written in one go, so it can't undo
 * a tick made meanwhile. Returns the book's homework, or nothing when the page doesn't collect time.
 */
export async function saveHomeworkTime(pdfId: string, page: number, ms: number): Promise<HomeworkPage[] | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readwrite');
  const done = txDone(tx);
  const store = tx.objectStore(STORE_PDFS);
  const book = await reqToPromise(store.get(pdfId) as IDBRequest<PdfMeta | undefined>);
  const homeworkPages = timeHomeworkPage(book?.homeworkPages ?? [], page, ms);
  if (book && homeworkPages) store.put({ ...book, homeworkPages } satisfies PdfMeta);
  await done;
  return homeworkPages ?? undefined;
}

/** Moves the ticked pages off every book's homework into its history, all or none. Returns the books it changed. */
export async function clearDoneHomework(): Promise<PdfMeta[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readwrite');
  const done = txDone(tx);
  const store = tx.objectStore(STORE_PDFS);
  const books = await reqToPromise(store.getAll() as IDBRequest<PdfMeta[]>);
  const changed = books
    .filter((book) => book.homeworkPages?.some((item) => item.done))
    .map((book) => ({
      ...book,
      homeworkPages: unfinishedPages(book.homeworkPages ?? []),
      homeworkHistory: keepFinished(book.homeworkHistory, book.homeworkPages ?? []),
    }));
  for (const book of changed) store.put(book);
  await done;
  return changed;
}

export async function deletePdf(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_FILES, STORE_ANNOTATIONS], 'readwrite');
  tx.objectStore(STORE_PDFS).delete(id);
  tx.objectStore(STORE_FILES).delete(id);

  const annIndex = tx.objectStore(STORE_ANNOTATIONS).index('pdfId');
  const keys = await reqToPromise(annIndex.getAllKeys(IDBKeyRange.only(id)));
  const annStore = tx.objectStore(STORE_ANNOTATIONS);
  for (const key of keys) {
    annStore.delete(key);
  }
  await txDone(tx);
}

export async function getAllAnnotationsForPdf(pdfId: string): Promise<Map<AnnotationPage, Annotation[]>> {
  const db = await openDB();
  const tx = db.transaction(STORE_ANNOTATIONS, 'readonly');
  const index = tx.objectStore(STORE_ANNOTATIONS).index('pdfId');
  const records = await reqToPromise(
    index.getAll(IDBKeyRange.only(pdfId)) as IDBRequest<PageAnnotationsRecord[]>
  );
  const map = new Map<AnnotationPage, Annotation[]>();
  for (const rec of records) {
    if (rec.annotations && rec.annotations.length > 0) {
      map.set(rec.pageNumber, rec.annotations);
    }
  }
  return map;
}

/** Returns the pages that have marks, or null when the book is no longer in the library. */
export async function saveAnnotations(
  pdfId: string,
  changes: ReadonlyMap<AnnotationPage, Annotation[]>
): Promise<number[] | null> {
  const db = await openDB();
  const tx = db.transaction([STORE_ANNOTATIONS, STORE_PDFS], 'readwrite');
  const annStore = tx.objectStore(STORE_ANNOTATIONS);
  const pdfStore = tx.objectStore(STORE_PDFS);
  const meta = await reqToPromise(pdfStore.get(pdfId) as IDBRequest<PdfMeta | undefined>);
  if (!meta) {
    await txDone(tx);
    return null;
  }

  const changedPages = new Set<number>();
  for (const [pageNumber, list] of changes) {
    const key = annotationKey(pdfId, pageNumber);
    const pdfPage = typeof pageNumber === 'number' ? pageNumber : Number(pageNumber.slice('answer:'.length));
    changedPages.add(pdfPage);
    const annotations = list.filter((annotation) => annotation.type !== 'text' || annotation.text.trim());
    if (annotations.length === 0) {
      annStore.delete(key);
    } else {
      annStore.put({ key, pdfId, pageNumber, annotations, updatedAt: Date.now() } satisfies PageAnnotationsRecord);
    }
  }

  const annotatedPages = new Set(meta.annotatedPages ?? []);
  await Promise.all(Array.from(changedPages, async (page) => {
    const [pdfMarks, answerMarks] = await Promise.all([
      reqToPromise(annStore.count(annotationKey(pdfId, page))),
      reqToPromise(annStore.count(annotationKey(pdfId, `answer:${page}`))),
    ]);
    if (pdfMarks || answerMarks) annotatedPages.add(page);
    else annotatedPages.delete(page);
  }));
  const sortedPages = [...annotatedPages].sort((a, b) => a - b);
  pdfStore.put({ ...meta, annotatedPages: sortedPages });

  await txDone(tx);
  return sortedPages;
}

/** Saves what a closed page left behind, except where something newer has been saved since. */
export async function saveUnsavedWork({ pdfId, at, progress, pages }: UnsavedWork): Promise<void> {
  const db = await openDB();
  const store = db.transaction(STORE_ANNOTATIONS).objectStore(STORE_ANNOTATIONS);
  const saved = await Promise.all(pages.map(([page]) =>
    reqToPromise(store.get(annotationKey(pdfId, page)) as IDBRequest<PageAnnotationsRecord | undefined>)));
  await saveAnnotations(pdfId, new Map(pages.filter((_, index) => (saved[index]?.updatedAt ?? 0) <= at)));
  if (progress) {
    await updatePdfMeta(pdfId, (book) => book.lastOpenedAt <= at ? { ...progress, lastOpenedAt: at } : {});
  }
}

export async function exportStudyBackup(): Promise<StudyBackup> {
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_ANNOTATIONS, STORE_TABS, STORE_STUDY_TIME], 'readonly');
  const pdfs = await reqToPromise(tx.objectStore(STORE_PDFS).getAll() as IDBRequest<PdfMeta[]>);
  const annotations = await reqToPromise(
    tx.objectStore(STORE_ANNOTATIONS).getAll() as IDBRequest<PageAnnotationsRecord[]>
  );
  const tabs = await reqToPromise(tx.objectStore(STORE_TABS).getAll() as IDBRequest<BookTab[]>);
  const studyTime = await reqToPromise(tx.objectStore(STORE_STUDY_TIME).getAll() as IDBRequest<StudyTimeRecord[]>);

  return {
    version: 1,
    exportedAt: Date.now(),
    pdfs: pdfs.map(({ thumbnailDataUrl: _thumb, ...rest }) => rest),
    annotations,
    tabs,
    studyTime,
  };
}

export interface RestoreResult {
  books: number;
  pages: number;
  /** Restored books whose file is not in this library. */
  needFile: number;
}

/**
 * Restores a whole backup, or none of it. What the backup holds replaces what is here; pages it
 * doesn't have are left alone. A book that isn't here is kept, waiting for its file.
 */
export async function importStudyBackup(file: unknown): Promise<RestoreResult> {
  const backup = checkStudyBackup(file);
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_ANNOTATIONS, STORE_TABS, STORE_STUDY_TIME], 'readwrite');
  const done = txDone(tx);
  try {
    const pdfStore = tx.objectStore(STORE_PDFS);
    const annStore = tx.objectStore(STORE_ANNOTATIONS);
    const library = new Map((await reqToPromise(pdfStore.getAll() as IDBRequest<PdfMeta[]>)).map((book) => [book.id, book]));

    const tabStore = tx.objectStore(STORE_TABS);
    const { tabs, ids: tabIds } = mergeTabs(await reqToPromise(tabStore.getAll() as IDBRequest<BookTab[]>), backup.tabs ?? []);
    for (const tab of tabs) tabStore.put(tab);

    // Books still under their own ID come first, so a copy of the same file can't take their place.
    const unclaimed = new Map(library);
    for (const { id } of backup.pdfs) unclaimed.delete(id);
    const restored = new Map<string, PdfMeta>();
    for (const incoming of backup.pdfs) {
      const existing = library.get(incoming.id) ?? findSameFile(incoming, [...unclaimed.values()]);
      if (existing) unclaimed.delete(existing.id);
      const homework = incoming.homeworkPages?.filter(({ page }) => page <= incoming.pageCount);
      const list = homework ? keepLongerTimes(homework, existing?.homeworkPages ?? []) : existing?.homeworkPages;
      // Every finish from the library and from the backup, so a restore never loses one.
      const { homeworkPages, homeworkHistory } = joinHistory(list ?? [], [existing, incoming].flatMap((book) =>
        [...book?.homeworkHistory ?? [], ...finishedPages(book?.homeworkPages ?? [])]));
      restored.set(incoming.id, {
        ...(existing ?? { ...incoming, needsFile: true }),
        title: incoming.title,
        lastPage: incoming.lastPage,
        maxPageReached: incoming.maxPageReached ?? incoming.lastPage,
        bookmarks: incoming.bookmarks ?? existing?.bookmarks ?? [],
        homeworkPages: list && homeworkPages,
        homeworkHistory: homeworkHistory.length ? homeworkHistory : undefined,
        tag: incoming.tag,
        tabId: backup.tabs ? tabIds.get(incoming.tabId ?? '') : existing?.tabId,
        lastOpenedAt: Math.max(existing?.lastOpenedAt ?? 0, incoming.lastOpenedAt),
      });
    }

    let pages = 0;
    for (const { pdfId, pageNumber, annotations, updatedAt } of backup.annotations) {
      const book = restored.get(pdfId);
      if (!book || annotations.length === 0) continue;
      annStore.put({
        key: annotationKey(book.id, pageNumber), pdfId: book.id, pageNumber, annotations, updatedAt,
      } satisfies PageAnnotationsRecord);
      pages += 1;
    }

    // Time is never added up, so restoring twice counts once: the longer of the two is kept.
    const timeStore = tx.objectStore(STORE_STUDY_TIME);
    for (const { day, pdfId: savedId, ms } of backup.studyTime ?? []) {
      const pdfId = restored.get(savedId)?.id ?? savedId;
      const key = studyTimeKey(day, pdfId);
      const existing = await reqToPromise(timeStore.get(key) as IDBRequest<StudyTimeRecord | undefined>);
      timeStore.put({ key, day, pdfId, ms: Math.max(ms, existing?.ms ?? 0) } satisfies StudyTimeRecord);
    }

    // List the marked pages from the ink that is really stored, including pages newer than the backup.
    for (const book of restored.values()) {
      const keys = await reqToPromise(annStore.index('pdfId').getAllKeys(IDBKeyRange.only(book.id)));
      const marked = new Set(keys.map((key) => Number(String(key).split(':').at(-1))));
      pdfStore.put({ ...book, annotatedPages: [...marked].sort((a, b) => a - b) } satisfies PdfMeta);
    }

    await done;
    return { books: restored.size, pages, needFile: [...restored.values()].filter((book) => book.needsFile).length };
  } catch (error) {
    done.catch(() => {});
    try {
      tx.abort();
    } catch {
      // It has already been undone.
    }
    throw error;
  }
}
