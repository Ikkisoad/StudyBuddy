import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GeovannaCompanion } from './components/GeovannaCompanion';
import { HomeworkDialog } from './components/HomeworkDialog';
import { LibraryView, type LibraryTab } from './components/LibraryView';
import { ReaderView, type HomeworkPageRequest, type ReaderNavigation } from './components/ReaderView';
import { useGeovannaPreferences } from './hooks/useGeovannaPreferences';
import {
  deletePdf,
  exportStudyBackup,
  importStudyBackup,
  listPdfs,
  saveNewDocument,
  updateHomework,
  updatePdfMeta,
  watchLibraryNotices,
  type LibraryNotice,
} from './lib/db';
import type { DocumentImport } from './lib/documentImport';
import { createId } from './lib/format';
import type { HomeworkChange, HomeworkReaction } from './lib/homework';
import { prepareImageFolder } from './lib/imageDocument';
import { readReaderZoom, storeReaderZoom, type ReaderZoom } from './lib/readerZoom';
import { loadRenshuuKey, storeRenshuuKey } from './lib/renshuuKey';
import type { PdfMeta } from './types';

export const App: React.FC = () => {
  const [pdfs, setPdfs] = useState<PdfMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | undefined>();
  const importInProgress = useRef(false);
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('library');
  const [renshuuKey, setRenshuuKey] = useState('');
  const [readerLocation, setReaderLocation] = useState<{ pdfId: string; request?: HomeworkPageRequest } | null>(null);
  const [readerZoom, setReaderZoom] = useState(readReaderZoom);
  const [homeworkOpen, setHomeworkOpen] = useState(false);
  const [homeworkReaction, setHomeworkReaction] = useState<HomeworkReaction | null>(null);
  const [geovannaPreferences, updateGeovannaPreferences] = useGeovannaPreferences();
  const [geovannaQuiet, setGeovannaQuiet] = useState(false);
  const [libraryNotice, setLibraryNotice] = useState<LibraryNotice>(null);
  const [storageKept, setStorageKept] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const readerNavigation = useRef<ReaderNavigation>(null);
  const activePdf = pdfs.find((pdf) => pdf.id === readerLocation?.pdfId);
  const homeworkGroups = useMemo(() => pdfs
    .filter((pdf) => pdf.homeworkPages?.length)
    .sort((a, b) => a.addedAt - b.addedAt), [pdfs]);
  const unfinished = homeworkGroups.reduce(
    (count, pdf) => count + (pdf.homeworkPages?.filter((item) => !item.done).length ?? 0), 0,
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  const updateReaderZoom = useCallback((zoom: ReaderZoom) => {
    setReaderZoom(zoom);
    storeReaderZoom(zoom);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), Math.max(2800, toast.length * 60));
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!homeworkReaction) return;
    const timeout = window.setTimeout(() => setHomeworkReaction(null), 2800);
    return () => window.clearTimeout(timeout);
  }, [homeworkReaction]);

  const refreshLibrary = useCallback(async () => {
    try {
      const items = await listPdfs();
      setPdfs(items);
    } catch (err) {
      console.error('Failed to load library', err);
      showToast('Could not open local browser storage.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => watchLibraryNotices(setLibraryNotice), []);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  useEffect(() => {
    loadRenshuuKey().then(setRenshuuKey, (error) => console.error('Failed to read the Renshuu key', error));
    navigator.storage?.persisted?.().then(setStorageKept, () => {});
  }, []);

  const handleImport = useCallback(
    async (imports: DocumentImport[]) => {
      if (importInProgress.current) return;
      if (imports.length === 0) {
        showToast('Choose a PDF or a folder of PNG or JPEG pages.');
        return;
      }

      importInProgress.current = true;
      setLibraryTab('library');
      setImporting(true);
      let importedCount = 0;
      let reunitedCount = 0;
      let errorMessage = '';
      const skippedPages: string[] = [];

      try {
        for (const [index, item] of imports.entries()) {
          setImportStatus(imports.length > 1
            ? `Importing ${index + 1} of ${imports.length} · ${item.name}…`
            : `Importing ${item.name}…`);
          try {
            const { data, skipped, ...info } = item.type === 'pdf'
              // PDF.js is most of the app's size, so it loads with the first PDF.
              ? { ...await import('./lib/pdf').then((pdf) => pdf.extractPdfImportInfo(item.file)), skipped: [] }
              : await prepareImageFolder(await item.getFiles(), item.name);
            skippedPages.push(...skipped);
            const now = Date.now();
            const meta: PdfMeta = {
              ...info,
              id: createId(),
              fileName: item.name,
              sourceType: item.type,
              lastPage: 1,
              maxPageReached: 1,
              bookmarks: [],
              annotatedPages: [],
              addedAt: now,
              lastOpenedAt: now,
            };
            const saved = await saveNewDocument(meta, data);
            setPdfs((prev) => [saved, ...prev.filter((pdf) => pdf.id !== saved.id)]);
            importedCount += 1;
            if (saved.id !== meta.id) reunitedCount += 1;
          } catch (err) {
            console.error(`Failed to import ${item.name}`, err);
            errorMessage = err instanceof DOMException && err.name === 'QuotaExceededError'
              ? 'Browser storage is full.'
              : item.type === 'images' && err instanceof Error
                ? err.message
                : `Could not import "${item.name}".`;
          }
        }
      } finally {
        importInProgress.current = false;
        setImporting(false);
        setImportStatus(undefined);
      }

      const added = importedCount === 1
        ? 'Added 1 book to your library.'
        : `Added ${importedCount} books to your library.`;
      const reunited = reunitedCount > 0 && 'The notes and progress from your backup are back.';
      const skippedMessage = skippedPages.length > 0 &&
        `Left out ${skippedPages.length === 1 ? 'a page' : `${skippedPages.length} pages`} that couldn’t be read: ${skippedPages.slice(0, 3).join(', ')}${skippedPages.length > 3 ? '…' : '.'}`;
      if (importedCount) {
        // Without this a browser that runs out of space may delete the library.
        navigator.storage?.persist?.().then(setStorageKept, () => {});
      }
      showToast(importedCount ? [added, reunited, skippedMessage, errorMessage].filter(Boolean).join(' ') : errorMessage);
    },
    [showToast]
  );

  const handleRenamePdf = useCallback(
    async (id: string, title: string) => {
      const updated = await updatePdfMeta(id, { title });
      if (updated) {
        setPdfs((prev) => prev.map((p) => (p.id === id ? { ...p, title: updated.title } : p)));
      }
    },
    []
  );

  const handleResetProgress = async (id: string) => {
    const updated = await updatePdfMeta(id, (book) => ({ lastPage: 1, maxPageReached: 1, lastOpenedAt: book.addedAt }));
    if (!updated) return;
    setPdfs((prev) => prev.map((pdf) => pdf.id === id ? updated : pdf));
    showToast(`“${updated.title}” is back at page 1. Its notes, bookmarks and homework are kept.`);
  };

  const handleDeletePdf = useCallback(
    async (id: string) => {
      await deletePdf(id);
      setPdfs((prev) => prev.filter((p) => p.id !== id));
      setReaderLocation((current) => current?.pdfId === id ? null : current);
      showToast('Removed book from library.');
    },
    [showToast]
  );

  const handleMetaUpdated = useCallback((updated: PdfMeta) => {
    setPdfs((prev) => prev.map((p) => p.id === updated.id
      ? { ...updated, homeworkPages: p.homeworkPages }
      : p));
  }, []);

  const openHomework = () => {
    setHomeworkReaction(null);
    setHomeworkOpen(true);
  };

  const saveRenshuuKey = async (key: string) => {
    await storeRenshuuKey(key);
    setRenshuuKey(key);
  };

  const openRenshuuSettings = async () => {
    if (readerNavigation.current && !(await readerNavigation.current.prepareToLeave())) return;
    setLibraryTab('renshuu');
    setReaderLocation(null);
  };

  const handleHomeworkChange = async (pdfId: string, change: HomeworkChange) => {
    try {
      const result = await updateHomework(pdfId, change);
      if (!result) return false;
      setPdfs((previous) => previous.map((pdf) => pdf.id === pdfId ? { ...pdf, homeworkPages: result.homeworkPages } : pdf));
      if (result.newlyCompleted) {
        const hasUnfinished = result.homeworkPages.some((item) => !item.done) ||
          homeworkGroups.some((pdf) => pdf.id !== pdfId && pdf.homeworkPages?.some((item) => !item.done));
        setHomeworkReaction((previous) => ({
          kind: hasUnfinished ? 'page' : 'list',
          sequence: (previous?.sequence ?? 0) + 1,
        }));
      } else {
        setHomeworkReaction(null);
      }
      return true;
    } catch (error) {
      console.error('Failed to save homework', error);
      return false;
    }
  };

  const saveCurrentHomeworkPage = async (pdfId: string, page: number) => {
    const saved = await handleHomeworkChange(pdfId, { type: 'add', pages: [page] });
    showToast(saved ? `Page ${page} saved to homework.` : 'Could not save the page to homework.');
  };

  const openHomeworkPage = async (pdfId: string, page: number) => {
    if (pdfs.find((pdf) => pdf.id === pdfId)?.needsFile) {
      setLibraryTab('library');
      setHomeworkOpen(false);
      showToast('Add this book’s file again to open it.');
      return true;
    }
    if (readerLocation?.pdfId !== pdfId && readerNavigation.current &&
        !(await readerNavigation.current.prepareToLeave())) return false;
    setReaderLocation({ pdfId, request: { page } });
    setHomeworkOpen(false);
    return true;
  };

  const handleExportBackup = useCallback(async () => {
    try {
      const backup = await exportStudyBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `studybuddy-backup-${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup exported.');
    } catch (err) {
      console.error('Export failed', err);
      showToast('Failed to export backup.');
    }
  }, [showToast]);

  const handleImportBackup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const result = await importStudyBackup(JSON.parse(text));
        await refreshLibrary();
        showToast(
          `Restored ${result.books} ${result.books === 1 ? 'book' : 'books'} and ${result.pages} annotated ${result.pages === 1 ? 'page' : 'pages'}.` +
          (result.needFile ? ` ${result.needFile} ${result.needFile === 1 ? 'needs its' : 'need their'} file: add it again to read on.` : '')
        );
      } catch (err) {
        console.error('Backup restore failed', err);
        showToast('This backup file is damaged or isn’t from StudyBuddy. Nothing was changed.');
      }
    },
    [refreshLibrary, showToast]
  );

  return (
    <>
      {activePdf ? (
        <ReaderView
          key={activePdf.id}
          pdf={activePdf}
          zoom={readerZoom}
          onZoomChange={updateReaderZoom}
          renshuuKey={renshuuKey}
          onOpenRenshuuSettings={() => void openRenshuuSettings()}
          homeworkPageRequest={readerLocation?.request}
          navigationRef={readerNavigation}
          onSaveHomeworkPage={(pdfId, page) => void saveCurrentHomeworkPage(pdfId, page)}
          onCompleteHomeworkPage={(pdfId, page) => handleHomeworkChange(pdfId, { type: 'set-done', page, done: true })}
          onOpenHomework={openHomework}
          onBack={() => {
            setLibraryTab('library');
            setReaderLocation(null);
          }}
          onMetaUpdated={handleMetaUpdated}
          onNotify={showToast}
        />
      ) : (
        <LibraryView
          pdfs={pdfs}
          tab={libraryTab}
          onTabChange={setLibraryTab}
          renshuuConfigured={Boolean(renshuuKey)}
          onSaveRenshuuKey={saveRenshuuKey}
          loading={loading}
          importing={importing}
          importStatus={importStatus}
          onImport={handleImport}
          onOpenPdf={(pdfId) => setReaderLocation({ pdfId })}
          onRenamePdf={handleRenamePdf}
          onDeletePdf={handleDeletePdf}
          onResetProgress={(id) => void handleResetProgress(id)}
          storageKept={storageKept}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
        />
      )}

      <GeovannaCompanion
        unfinished={unfinished}
        reaction={homeworkOpen ? null : homeworkReaction}
        preferences={geovannaPreferences}
        onPreferencesChange={updateGeovannaPreferences}
        quiet={geovannaQuiet}
        onQuietChange={setGeovannaQuiet}
        onOpenHomework={openHomework}
        onNotify={showToast}
      />
      {homeworkOpen && (
        <HomeworkDialog
          pdfs={pdfs}
          groups={homeworkGroups}
          activePdfId={activePdf?.id}
          reaction={homeworkReaction}
          showGeovanna={!geovannaPreferences.hidden && !geovannaQuiet}
          onChange={handleHomeworkChange}
          onOpenPage={openHomeworkPage}
          onDismiss={() => setHomeworkOpen(false)}
        />
      )}

      {libraryNotice && (
        <div role="alert" className="fixed inset-x-0 top-0 z-[110] flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-hanko px-4 py-3 text-sm font-semibold text-[#0a0a0a]">
          {libraryNotice === 'reload' ? (
            <>
              StudyBuddy was updated in another tab. Reload this one to keep studying.
              <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-[#0a0a0a] px-3 py-1.5 text-xs text-[#fafafa] cursor-pointer">
                Reload
              </button>
            </>
          ) : 'StudyBuddy is being updated. Close its other tabs to go on.'}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-[#fafafa] text-[#0a0a0a] text-xs font-semibold shadow-xl border border-hanko/40 pointer-events-none"
        >
          {toast}
        </div>
      )}
    </>
  );
};

export default App;
