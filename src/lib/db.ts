import type { Annotation, AnnotationPage, HomeworkPage, PageAnnotationsRecord, PdfMeta, StudyBackup } from '../types';
import { changeHomeworkPages, type HomeworkChange } from './homework';
import type { ImagePage } from './imageDocument';

const DB_NAME = 'studybuddy-japanese-pdf';
const DB_VERSION = 1;

const STORE_PDFS = 'pdfs';
const STORE_FILES = 'pdfFiles';
const STORE_ANNOTATIONS = 'annotations';

type DocumentData = ArrayBuffer | ImagePage[];

interface DocumentFileRecord {
  id: string;
  data: DocumentData;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        const pdfStore = db.createObjectStore(STORE_PDFS, { keyPath: 'id' });
        pdfStore.createIndex('lastOpenedAt', 'lastOpenedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ANNOTATIONS)) {
        const annStore = db.createObjectStore(STORE_ANNOTATIONS, { keyPath: 'key' });
        annStore.createIndex('pdfId', 'pdfId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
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
  return record?.data;
}

export async function saveNewDocument(meta: PdfMeta, fileData: DocumentData): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_FILES], 'readwrite');
  tx.objectStore(STORE_PDFS).put(meta);
  tx.objectStore(STORE_FILES).put({ id: meta.id, data: fileData } satisfies DocumentFileRecord);
  await txDone(tx);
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

export async function updateHomework(pdfId: string, change: HomeworkChange) {
  let newlyCompleted = false;
  const updated = await updatePdfMeta(pdfId, (existing) => {
    const previous = existing.homeworkPages ?? [];
    newlyCompleted = change.type === 'set-done' && change.done &&
      previous.some((item) => item.page === change.page && !item.done);
    return { homeworkPages: changeHomeworkPages(previous, change, existing.pageCount) };
  });
  return updated && { homeworkPages: updated.homeworkPages ?? [], newlyCompleted };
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

export async function saveAnnotations(
  pdfId: string,
  changes: ReadonlyMap<AnnotationPage, Annotation[]>
): Promise<number[]> {
  const db = await openDB();
  const tx = db.transaction([STORE_ANNOTATIONS, STORE_PDFS], 'readwrite');
  const annStore = tx.objectStore(STORE_ANNOTATIONS);
  const pdfStore = tx.objectStore(STORE_PDFS);
  const meta = await reqToPromise(pdfStore.get(pdfId) as IDBRequest<PdfMeta | undefined>);
  if (!meta) {
    await txDone(tx);
    return [];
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

export async function exportStudyBackup(): Promise<StudyBackup> {
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_ANNOTATIONS], 'readonly');
  const pdfs = await reqToPromise(tx.objectStore(STORE_PDFS).getAll() as IDBRequest<PdfMeta[]>);
  const annotations = await reqToPromise(
    tx.objectStore(STORE_ANNOTATIONS).getAll() as IDBRequest<PageAnnotationsRecord[]>
  );

  return {
    version: 1,
    exportedAt: Date.now(),
    pdfs: pdfs.map(({ thumbnailDataUrl: _thumb, ...rest }) => rest),
    annotations,
  };
}

export async function importStudyBackup(backup: StudyBackup): Promise<{ updatedPdfs: number; restoredPages: number }> {
  if (!backup || backup.version !== 1 || !Array.isArray(backup.pdfs) || !Array.isArray(backup.annotations)) {
    throw new Error('Invalid StudyBuddy backup file.');
  }
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_ANNOTATIONS], 'readwrite');
  const pdfStore = tx.objectStore(STORE_PDFS);
  const annStore = tx.objectStore(STORE_ANNOTATIONS);

  let updatedPdfs = 0;
  let restoredPages = 0;

  for (const incoming of backup.pdfs) {
    const existing = await reqToPromise(pdfStore.get(incoming.id) as IDBRequest<PdfMeta | undefined>);
    if (existing) {
      const homework = new Map<number, HomeworkPage>();
      if (Array.isArray(incoming.homeworkPages)) {
        for (const item of incoming.homeworkPages) {
          if (item && Number.isInteger(item.page) && item.page >= 1 && item.page <= existing.pageCount &&
              typeof item.done === 'boolean') {
            homework.set(item.page, { page: item.page, done: item.done });
          }
        }
      }
      pdfStore.put({
        ...existing,
        title: incoming.title,
        lastPage: incoming.lastPage,
        maxPageReached: incoming.maxPageReached,
        bookmarks: incoming.bookmarks ?? existing.bookmarks,
        homeworkPages: Array.isArray(incoming.homeworkPages)
          ? [...homework.values()].sort((a, b) => a.page - b.page)
          : existing.homeworkPages,
        annotatedPages: incoming.annotatedPages ?? existing.annotatedPages,
        tag: incoming.tag,
        lastOpenedAt: Math.max(existing.lastOpenedAt, incoming.lastOpenedAt),
      });
      updatedPdfs += 1;
    }
  }

  const existingIds = new Set(
    (await reqToPromise(pdfStore.getAllKeys())).map((k) => String(k))
  );

  for (const record of backup.annotations) {
    if (existingIds.has(record.pdfId)) {
      annStore.put(record);
      restoredPages += 1;
    }
  }

  await txDone(tx);
  return { updatedPdfs, restoredPages };
}
