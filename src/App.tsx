import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GeovannaCompanion, type StudyTimerControls } from './components/GeovannaCompanion';
import { HomeworkDialog } from './components/HomeworkDialog';
import { LibraryView } from './components/LibraryView';
import { ReaderView, type HomeworkPageRequest, type ReaderNavigation, type ShownPage } from './components/ReaderView';
import { StudyTimeDialog } from './components/StudyTimeDialog';
import { useGeovannaPreferences } from './hooks/useGeovannaPreferences';
import {
  deletePdf,
  deleteTab,
  exportStudyBackup,
  importStudyBackup,
  listPdfs,
  listStudyTime,
  listTabs,
  saveHomeworkTime,
  saveNewDocument,
  saveStudyTime,
  saveTabs,
  saveUnsavedWork,
  updateHomework,
  clearDoneHomework,
  updatePdfMeta,
  watchLibraryNotices,
  type LibraryNotice,
} from './lib/db';
import type { DocumentImport } from './lib/documentImport';
import { createId } from './lib/format';
import type { HomeworkChange, HomeworkReaction } from './lib/homework';
import { prepareImagePages } from './lib/imageDocument';
import { prepareText } from './lib/textDocument';
import { readReaderZoom, storeReaderZoom, type ReaderZoom } from './lib/readerZoom';
import { loadRenshuuKey, storeRenshuuKey } from './lib/renshuuKey';
import { addToStudyTime, formatStudyDuration, studyDay } from './lib/studyTime';
import { askToInstall, keepForOffline, watchInstallWay, type InstallWay } from './lib/installedApp';
import { saveLeftWork } from './lib/unsaved';
import { checkStudyBackup } from './lib/backup';
import type { BookTab, PdfMeta, StudyBackup, StudyTimeRecord } from './types';

export const App: React.FC = () => {
  const [pdfs, setPdfs] = useState<PdfMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | undefined>();
  const importInProgress = useRef(false);
  /** 'library', 'renshuu', or the ID of one of the user's tabs. */
  const [libraryTab, setLibraryTab] = useState('library');
  const [tabs, setTabs] = useState<BookTab[]>([]);
  const [renshuuKey, setRenshuuKey] = useState('');
  const [readerLocation, setReaderLocation] = useState<{ pdfId: string; request?: HomeworkPageRequest } | null>(null);
  const [readerZoom, setReaderZoom] = useState(readReaderZoom);
  const [studyTime, setStudyTime] = useState<StudyTimeRecord[]>([]);
  const [studyTimeOpen, setStudyTimeOpen] = useState(false);
  const [homeworkOpen, setHomeworkOpen] = useState(false);
  const [homeworkReaction, setHomeworkReaction] = useState<HomeworkReaction | null>(null);
  const [geovannaPreferences, updateGeovannaPreferences] = useGeovannaPreferences();
  const [geovannaQuiet, setGeovannaQuiet] = useState(false);
  const [libraryNotice, setLibraryNotice] = useState<LibraryNotice>(null);
  const [storageKept, setStorageKept] = useState(true);
  const [installWay, setInstallWay] = useState<InstallWay>(null);
  const [update, setUpdate] = useState<{ start: () => void } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const readerNavigation = useRef<ReaderNavigation>(null);
  const studyTimeFailed = useRef(false);
  const homeworkTimeFailed = useRef(false);
  const [shownPage, setShownPage] = useState<ShownPage | null>(null);
  const studyTimer = useRef<StudyTimerControls>(null);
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
      const [items, savedTabs, savedTime] = await Promise.all([listPdfs(), listTabs(), listStudyTime()]);
      setPdfs(items);
      setTabs(savedTabs);
      setStudyTime(savedTime);
    } catch (err) {
      console.error('Failed to load library', err);
      showToast('Could not open local browser storage.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => watchLibraryNotices(setLibraryNotice), []);
  useEffect(() => watchInstallWay(setInstallWay), []);
  useEffect(() => keepForOffline((start) => setUpdate({ start })), []);

  useEffect(() => {
    void saveLeftWork(saveUnsavedWork).then(refreshLibrary);
  }, [refreshLibrary]);

  useEffect(() => {
    loadRenshuuKey().then(setRenshuuKey, (error) => console.error('Failed to read the Renshuu key', error));
    navigator.storage?.persisted?.().then(setStorageKept, () => {});
  }, []);

  const install = useCallback(() => {
    if (installWay === 'by-hand') {
      showToast('Tap Share, then “Add to Home Screen”. That app has its own library, separate from Safari’s.');
      return;
    }
    setInstallWay(null);
    askToInstall().catch((error) => console.error('Could not ask to install', error));
  }, [installWay, showToast]);

  const handleImport = useCallback(
    async (imports: DocumentImport[]) => {
      if (importInProgress.current) return;
      if (imports.length === 0) {
        showToast('Choose a PDF, a CBZ, a text file (.txt) or a folder of PNG, JPEG or WebP pages.');
        return;
      }

      importInProgress.current = true;
      setLibraryTab((tab) => tab === 'renshuu' ? 'library' : tab);
      // Books added while one of the user's tabs is open go into it.
      const tabId = tabs.find(({ id }) => id === libraryTab)?.id;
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
              : item.type === 'text'
                ? await prepareText(item.file)
                : await prepareImagePages(await item.getFiles(), item.name);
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
              tabId,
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
              : item.type !== 'pdf' && err instanceof Error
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
    [libraryTab, showToast, tabs]
  );

  /** Saves a change, or says that it could not be saved. */
  const attempt = useCallback(async (change: () => Promise<void>, failure: string) => {
    try {
      await change();
    } catch (error) {
      console.error(failure, error);
      showToast(failure);
    }
  }, [showToast]);

  const handleRenamePdf = useCallback((id: string, title: string) => attempt(async () => {
    const updated = await updatePdfMeta(id, { title });
    if (updated) setPdfs((prev) => prev.map((p) => (p.id === id ? { ...p, title: updated.title } : p)));
  }, 'Could not save the new title.'), [attempt]);

  const handleResetProgress = (id: string) => attempt(async () => {
    const updated = await updatePdfMeta(id, (book) => ({ lastPage: 1, maxPageReached: 1, lastOpenedAt: book.addedAt }));
    if (!updated) return;
    setPdfs((prev) => prev.map((pdf) => pdf.id === id ? updated : pdf));
    showToast(`“${updated.title}” is back at page 1. Its notes, bookmarks and homework are kept.`);
  }, 'Could not reset the progress.');

  const changeTabs = (change: () => Promise<void>) => attempt(change, 'Could not save your tabs.');

  const addTab = (name: string) => changeTabs(async () => {
    const existing = tabs.find((tab) => tab.name === name);
    const tab = existing ?? { id: createId(), name, order: Math.max(-1, ...tabs.map(({ order }) => order)) + 1 };
    if (!existing) {
      await saveTabs([tab]);
      setTabs([...tabs, tab]);
    }
    setLibraryTab(tab.id);
  });

  const renameTab = (id: string, name: string) => changeTabs(async () => {
    const renamed = tabs.filter((tab) => tab.id === id).map((tab) => ({ ...tab, name }));
    await saveTabs(renamed);
    setTabs(tabs.map((tab) => tab.id === id ? renamed[0] : tab));
  });

  const moveTab = (id: string, by: -1 | 1) => changeTabs(async () => {
    const from = tabs.findIndex((tab) => tab.id === id);
    if (!tabs[from + by]) return;
    const moved = [...tabs];
    [moved[from], moved[from + by]] = [moved[from + by], moved[from]];
    const ordered = moved.map((tab, order) => ({ ...tab, order }));
    await saveTabs(ordered);
    setTabs(ordered);
  });

  const removeTab = (id: string) => changeTabs(async () => {
    await deleteTab(id);
    setTabs(tabs.filter((tab) => tab.id !== id));
    setPdfs((prev) => prev.map((pdf) => pdf.tabId === id ? { ...pdf, tabId: undefined } : pdf));
    setLibraryTab('library');
    showToast('Removed the tab. Its books are still in your library.');
  });

  const putInTab = (pdfId: string, tabId: string | undefined) => changeTabs(async () => {
    const updated = await updatePdfMeta(pdfId, { tabId });
    if (updated) setPdfs((prev) => prev.map((pdf) => pdf.id === pdfId ? updated : pdf));
  });

  const handleDeletePdf = useCallback((id: string) => attempt(async () => {
    await deletePdf(id);
    setPdfs((prev) => prev.filter((p) => p.id !== id));
    setReaderLocation((current) => current?.pdfId === id ? null : current);
    showToast('Removed book from library.');
  }, 'Could not remove the book.'), [attempt, showToast]);

  const handleMetaUpdated = useCallback((updated: PdfMeta) => {
    setPdfs((prev) => prev.map((p) => p.id === updated.id
      ? { ...updated, homeworkPages: p.homeworkPages, homeworkHistory: p.homeworkHistory }
      : p));
  }, []);

  const keepStudyTime = useCallback((pdfId: string, page: number, ms: number) => {
    const day = studyDay(new Date());
    saveStudyTime(day, pdfId, ms).then(() => {
      studyTimeFailed.current = false;
      setStudyTime((records) => addToStudyTime(records, day, pdfId, ms));
    }, (error) => {
      console.error('Failed to save the study time', error);
      // It is saved every few seconds: say it once.
      if (!studyTimeFailed.current) showToast('Could not save your study time.');
      studyTimeFailed.current = true;
    });
    if (!page) return;
    // Its own save: it must not touch Geovanna's reaction to a tick.
    saveHomeworkTime(pdfId, page, ms).then((homeworkPages) => {
      homeworkTimeFailed.current = false;
      if (homeworkPages) setPdfs((previous) => previous.map((pdf) => pdf.id === pdfId ? { ...pdf, homeworkPages } : pdf));
    }, (error) => {
      console.error('Failed to save the homework time', error);
      if (!homeworkTimeFailed.current) showToast('Could not save the time on your homework page.');
      homeworkTimeFailed.current = true;
    });
  }, [showToast]);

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

  /** Returns null when nothing was saved, or the time on the page this ticked, 0 for none. */
  const handleHomeworkChange = async (pdfId: string, change: HomeworkChange) => {
    // The time so far goes where it was spent, before a tick closes the page to it.
    studyTimer.current?.flush();
    try {
      const result = await updateHomework(pdfId, change);
      if (!result) return null;
      let ms = 0;
      const { homeworkPages, homeworkHistory } = result;
      setPdfs((previous) => previous.map((pdf) => pdf.id === pdfId ? { ...pdf, homeworkPages, homeworkHistory } : pdf));
      if (result.newlyCompleted && change.type === 'set-done') {
        ms = result.homeworkPages.find((item) => item.page === change.page)?.ms ?? 0;
        if (ms) showToast(`Page ${change.page} done in ${formatStudyDuration(ms)}.`);
        const hasUnfinished = result.homeworkPages.some((item) => !item.done) ||
          homeworkGroups.some((pdf) => pdf.id !== pdfId && pdf.homeworkPages?.some((item) => !item.done));
        setHomeworkReaction((previous) => ({
          kind: hasUnfinished ? 'page' : 'list',
          sequence: (previous?.sequence ?? 0) + 1,
        }));
      } else {
        setHomeworkReaction(null);
      }
      return { ms };
    } catch (error) {
      console.error('Failed to save homework', error);
      return null;
    }
  };

  const completeHomeworkPage = async (pdfId: string, page: number) => {
    const saved = await handleHomeworkChange(pdfId, { type: 'set-done', page, done: true });
    if (!saved) showToast('Could not mark the page complete. Try again.');
    else if (!saved.ms) showToast(`Page ${page} marked complete.`);
  };

  const handleClearDoneHomework = async () => {
    try {
      const changed = await clearDoneHomework();
      const books = new Map(changed.map((book) => [book.id, book]));
      setPdfs((previous) => previous.map((pdf) => {
        const book = books.get(pdf.id);
        return book ? { ...pdf, homeworkPages: book.homeworkPages, homeworkHistory: book.homeworkHistory } : pdf;
      }));
      setHomeworkReaction(null);
      return true;
    } catch (error) {
      console.error('Failed to clear done homework', error);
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
    // Before the book changes, so the time so far stays with the one that was being read.
    if (studyTimer.current?.pause()) showToast('Timer paused.');
    setReaderLocation({ pdfId, request: { page } });
    setHomeworkOpen(false);
    return true;
  };

  const handleExportBackup = useCallback(async () => {
    try {
      const backup = await exportStudyBackup();
      const text = JSON.stringify(backup, null, 2);
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `studybuddy-backup-${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      try {
        checkStudyBackup(JSON.parse(text));
        showToast('Backup exported.');
      } catch (error) {
        console.error('The backup would not restore', error);
        showToast('The backup was exported, but StudyBuddy could not restore it as it is. Keep your older backups too.');
      }
    } catch (err) {
      console.error('Export failed', err);
      showToast('Failed to export backup.');
    }
  }, [showToast]);

  const handleImportBackup = useCallback(
    async (file: File) => {
      let backup: StudyBackup;
      try {
        backup = checkStudyBackup(JSON.parse(await file.text()));
      } catch (err) {
        console.error('Not a usable backup', err);
        showToast('This backup file is damaged or isn’t from StudyBuddy. Nothing was changed.');
        return;
      }
      try {
        const result = await importStudyBackup(backup);
        await refreshLibrary();
        showToast(
          `Restored ${result.books} ${result.books === 1 ? 'book' : 'books'} and ${result.pages} annotated ${result.pages === 1 ? 'page' : 'pages'}.` +
          (result.needFile ? ` ${result.needFile} ${result.needFile === 1 ? 'needs its' : 'need their'} file: add it again to read on.` : '')
        );
      } catch (err) {
        console.error('Backup restore failed', err);
        showToast('The backup is fine, but it could not be saved in this browser. Nothing was changed.');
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
          onCompleteHomeworkPage={completeHomeworkPage}
          onPageShown={setShownPage}
          onOpenHomework={openHomework}
          onBack={() => setReaderLocation(null)}
          onMetaUpdated={handleMetaUpdated}
          onNotify={showToast}
        />
      ) : (
        <LibraryView
          pdfs={pdfs}
          tab={libraryTab}
          onTabChange={setLibraryTab}
          tabs={tabs}
          onAddTab={(name) => void addTab(name)}
          onRenameTab={(id, name) => void renameTab(id, name)}
          onMoveTab={(id, by) => void moveTab(id, by)}
          onRemoveTab={(id) => void removeTab(id)}
          onPutInTab={(pdfId, tabId) => void putInTab(pdfId, tabId)}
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
          installWay={installWay}
          onInstall={install}
          studyTime={studyTime}
          onOpenStudyTime={() => setStudyTimeOpen(true)}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
        />
      )}

      <GeovannaCompanion
        timerRef={studyTimer}
        unfinished={unfinished}
        reaction={homeworkOpen ? null : homeworkReaction}
        preferences={geovannaPreferences}
        onPreferencesChange={updateGeovannaPreferences}
        quiet={geovannaQuiet}
        onQuietChange={setGeovannaQuiet}
        onOpenHomework={openHomework}
        pdfId={activePdf?.id ?? ''}
        page={shownPage && shownPage.pdfId === activePdf?.id ? shownPage.page : 0}
        onStudied={keepStudyTime}
        onOpenStudyTime={() => setStudyTimeOpen(true)}
        onNotify={showToast}
      />
      {studyTimeOpen && <StudyTimeDialog records={studyTime} pdfs={pdfs} onDismiss={() => setStudyTimeOpen(false)} />}
      {homeworkOpen && (
        <HomeworkDialog
          pdfs={pdfs}
          groups={homeworkGroups}
          activePdfId={activePdf?.id}
          reaction={homeworkReaction}
          showGeovanna={!geovannaPreferences.hidden && !geovannaQuiet}
          onChange={async (pdfId, change) => Boolean(await handleHomeworkChange(pdfId, change))}
          onClearDone={handleClearDoneHomework}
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

      {update && !libraryNotice && !activePdf && (
        <div role="status" className="fixed inset-x-0 top-0 z-[110] flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-hanko px-4 py-3 text-sm font-semibold text-[#0a0a0a]">
          A new version of StudyBuddy is ready.
          <button type="button" onClick={update.start} className="rounded-lg bg-[#0a0a0a] px-3 py-1.5 text-xs text-[#fafafa] cursor-pointer">Update</button>
          <button type="button" onClick={() => setUpdate(null)} className="px-1 py-1.5 text-xs underline underline-offset-3 cursor-pointer">Later</button>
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
