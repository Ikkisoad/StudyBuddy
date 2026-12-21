import type { Annotation, PageAnnotationsRecord, PdfMeta, StudyBackup } from '../types';

const DB_NAME = 'studybuddy-japanese-pdf';
const DB_VERSION = 1;

const STORE_PDFS = 'pdfs';
const STORE_FILES = 'pdfFiles';
const STORE_ANNOTATIONS = 'annotations';

interface PdfFileRecord {
  id: string;
  data: ArrayBuffer;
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

export function annotationKey(pdfId: string, pageNumber: number): string {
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

export async function getPdfFile(id: string): Promise<ArrayBuffer | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_FILES, 'readonly');
  const record = await reqToPromise(
    tx.objectStore(STORE_FILES).get(id) as IDBRequest<PdfFileRecord | undefined>
  );
  return record?.data;
}

export async function saveNewPdf(meta: PdfMeta, fileData: ArrayBuffer): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_PDFS, STORE_FILES], 'readwrite');
  tx.objectStore(STORE_PDFS).put(meta);
  tx.objectStore(STORE_FILES).put({ id: meta.id, data: fileData } satisfies PdfFileRecord);
  await txDone(tx);
}

export async function updatePdfMeta(id: string, patch: Partial<PdfMeta>): Promise<PdfMeta | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_PDFS, 'readwrite');
  const store = tx.objectStore(STORE_PDFS);
  const existing = await reqToPromise(store.get(id) as IDBRequest<PdfMeta | undefined>);
  if (!existing) {
    await txDone(tx);
    return undefined;
  }
  const updated: PdfMeta = { ...existing, ...patch, id };
  store.put(updated);
  await txDone(tx);
  return updated;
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

export async function getAllAnnotationsForPdf(pdfId: string): Promise<Map<number, Annotation[]>> {
  const db = await openDB();
  const tx = db.transaction(STORE_ANNOTATIONS, 'readonly');
  const index = tx.objectStore(STORE_ANNOTATIONS).index('pdfId');
  const records = await reqToPromise(
    index.getAll(IDBKeyRange.only(pdfId)) as IDBRequest<PageAnnotationsRecord[]>
  );
  const map = new Map<number, Annotation[]>();
  for (const rec of records) {
    if (rec.annotations && rec.annotations.length > 0) {
      map.set(rec.pageNumber, rec.annotations);
    }
  }
  return map;
}

export async function savePageAnnotations(
  pdfId: string,
  pageNumber: number,
  annotations: Annotation[]
): Promise<number[]> {
  const db = await openDB();
  const tx = db.transaction([STORE_ANNOTATIONS, STORE_PDFS], 'readwrite');
  const annStore = tx.objectStore(STORE_ANNOTATIONS);
  const key = annotationKey(pdfId, pageNumber);

  if (annotations.length === 0) {
    annStore.delete(key);
  } else {
    const record: PageAnnotationsRecord = {
      key,
      pdfId,
      pageNumber,
      annotations,
      updatedAt: Date.now(),
    };
    annStore.put(record);
  }

  // Keep annotatedPages summary in PdfMeta synchronized
  const pdfStore = tx.objectStore(STORE_PDFS);
  const meta = await reqToPromise(pdfStore.get(pdfId) as IDBRequest<PdfMeta | undefined>);
  let nextAnnotatedPages: number[] = meta?.annotatedPages ? [...meta.annotatedPages] : [];
  const has = nextAnnotatedPages.includes(pageNumber);
  if (annotations.length > 0 && !has) {
    nextAnnotatedPages.push(pageNumber);
    nextAnnotatedPages.sort((a, b) => a - b);
  } else if (annotations.length === 0 && has) {
    nextAnnotatedPages = nextAnnotatedPages.filter((p) => p !== pageNumber);
  }
  if (meta) {
    pdfStore.put({ ...meta, annotatedPages: nextAnnotatedPages });
  }

  await txDone(tx);
  return nextAnnotatedPages;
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
      pdfStore.put({
        ...existing,
        title: incoming.title,
        lastPage: incoming.lastPage,
        maxPageReached: incoming.maxPageReached,
        bookmarks: incoming.bookmarks ?? existing.bookmarks,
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
