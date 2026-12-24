import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileText,
  FolderPlus,
  LayoutGrid,
  List,
  MoreVertical,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { InstallWay } from '../lib/installedApp';
import { InstallHint } from './InstallHint';
import type { BookTab, LibraryFilter, LibraryLayout, LibrarySort, PdfMeta, StudyTimeRecord } from '../types';
import { droppedImports, fileImports, folderImport, type DocumentImport } from '../lib/documentImport';
import {
  formatFileSize,
  formatRelativeTime,
  getProgressPercent,
  getStudyStatus,
} from '../lib/format';
import { formatStudyDuration, studyDay, totalStudyTime } from '../lib/studyTime';
import { EditableTitle } from './EditableTitle';
import { LibraryTabs } from './LibraryTabs';
import { RenshuuSettings } from './RenshuuSettings';

interface LibraryViewProps {
  pdfs: PdfMeta[];
  /** 'library', 'renshuu', or the ID of one of the user's tabs. */
  tab: string;
  onTabChange: (tab: string) => void;
  tabs: BookTab[];
  onAddTab: (name: string) => void;
  onRenameTab: (id: string, name: string) => void;
  onMoveTab: (id: string, by: -1 | 1) => void;
  onRemoveTab: (id: string) => void;
  onPutInTab: (pdfId: string, tabId: string | undefined) => void;
  renshuuConfigured: boolean;
  onSaveRenshuuKey: (key: string) => Promise<void>;
  loading: boolean;
  importing: boolean;
  importStatus?: string;
  onImport: (items: DocumentImport[]) => void;
  onOpenPdf: (id: string) => void;
  onRenamePdf: (id: string, title: string) => void;
  onDeletePdf: (id: string) => void;
  onResetProgress: (id: string) => void;
  /** Whether the browser promised not to delete the library when it needs space. */
  storageKept: boolean;
  /** How this phone or browser can add StudyBuddy as an app, if it can. */
  installWay: InstallWay;
  onInstall: () => void;
  studyTime: StudyTimeRecord[];
  onOpenStudyTime: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

function openLabel(pdf: PdfMeta): string {
  if (pdf.needsFile) return `Add the file for ${pdf.title} again`;
  return `Open ${pdf.title}, page ${pdf.lastPage} of ${pdf.pageCount}`;
}

interface TabPickerProps {
  pdf: PdfMeta;
  tabs: BookTab[];
  onPutInTab: (pdfId: string, tabId: string | undefined) => void;
}

function TabPicker({ pdf, tabs, onPutInTab }: TabPickerProps) {
  if (tabs.length === 0) return null;
  return (
    <select
      value={tabs.some(({ id }) => id === pdf.tabId) ? pdf.tabId : ''}
      onChange={(e) => onPutInTab(pdf.id, e.target.value || undefined)}
      onClick={(e) => e.stopPropagation()}
      aria-label={`Tab for ${pdf.title}`}
      className="h-6 w-fit max-w-full truncate rounded-md border border-border-warm bg-washi px-1 text-[11px] text-ink-muted hover:text-ink cursor-pointer"
    >
      <option value="">No tab</option>
      {tabs.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select>
  );
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  pdfs,
  tab,
  onTabChange,
  tabs,
  onAddTab,
  onRenameTab,
  onMoveTab,
  onRemoveTab,
  onPutInTab,
  renshuuConfigured,
  onSaveRenshuuKey,
  loading,
  importing,
  importStatus,
  onImport,
  onOpenPdf,
  onRenamePdf,
  onDeletePdf,
  onResetProgress,
  storageKept,
  installWay,
  onInstall,
  studyTime,
  onOpenStudyTime,
  onExportBackup,
  onImportBackup,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [sort, setSort] = useState<LibrarySort>('recent');
  const [layout, setLayout] = useState<LibraryLayout>('grid');
  const [isDragging, setIsDragging] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; action: 'delete' | 'reset' } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const activeTab = tabs.find(({ id }) => id === tab);
  const [confirmTab, setConfirmTab] = useState<string | null>(null);
  const books = useMemo(() => activeTab ? pdfs.filter((pdf) => pdf.tabId === activeTab.id) : pdfs, [activeTab, pdfs]);

  const stats = useMemo(() => {
    let reading = 0;
    let completed = 0;
    let totalAnnotatedPages = 0;
    let totalPagesReached = 0;
    for (const p of books) {
      const s = getStudyStatus(p.lastPage, p.pageCount, p.lastOpenedAt, p.addedAt);
      if (s === 'reading') reading += 1;
      if (s === 'completed') completed += 1;
      totalAnnotatedPages += p.annotatedPages?.length ?? 0;
      totalPagesReached += Math.min(p.lastPage, p.pageCount);
    }
    return { total: books.length, reading, completed, totalAnnotatedPages, totalPagesReached };
  }, [books]);

  const filteredPdfs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = books.filter((pdf) => {
      if (filter !== 'all') {
        const status = getStudyStatus(pdf.lastPage, pdf.pageCount, pdf.lastOpenedAt, pdf.addedAt);
        if (status !== filter) return false;
      }
      if (q) {
        return (
          pdf.title.toLowerCase().includes(q) ||
          pdf.fileName.toLowerCase().includes(q) ||
          (pdf.tag?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sort) {
        case 'title':
          return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
        case 'progress':
          return getProgressPercent(b.lastPage, b.pageCount) - getProgressPercent(a.lastPage, a.pageCount);
        case 'added':
          return b.addedAt - a.addedAt;
        case 'recent':
        default:
          return b.lastOpenedAt - a.lastOpenedAt;
      }
    });

    return list;
  }, [books, search, filter, sort]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (!importing && e.dataTransfer.files.length > 0) onImport(droppedImports(e.dataTransfer));
  };

  const triggerUpload = () => fileInputRef.current?.click();
  const triggerFolderUpload = () => folderInputRef.current?.click();
  const openBook = (pdf: PdfMeta) => {
    if (!pdf.needsFile) onOpenPdf(pdf.id);
    else if (!importing) (pdf.sourceType === 'images' && !/\.cbz$/i.test(pdf.fileName) ? triggerFolderUpload : triggerUpload)();
  };

  return (
    <div
      className="min-h-screen washi-bg relative flex flex-col"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,.cbz,.txt"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImport(fileImports(e.target.files));
            e.target.value = '';
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        className="hidden"
        aria-label="Choose an image folder"
        onChange={(e) => {
          if (e.target.files?.length) {
            onImport(folderImport(e.target.files));
            e.target.value = '';
          }
        }}
      />
      <input
        ref={backupInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onImportBackup(f);
            e.target.value = '';
          }
        }}
      />

      {/* Drag & drop overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-washi/90 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="border-2 border-dashed border-hanko bg-paper/95 rounded-2xl px-12 py-14 text-center card-shadow-hover max-w-md">
            <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-hanko/10 text-hanko flex items-center justify-center">
              <Upload className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-semibold text-ink">Drop PDFs, CBZs, text files or image folders</h2>
          </div>
        </div>
      )}

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-washi/85 backdrop-blur-md border-b border-border-warm">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-lg bg-hanko text-[#0a0a0a] flex items-center justify-center font-serif font-bold text-lg shadow-xs shrink-0 select-none"
              aria-hidden="true"
            >
              学
            </div>
            <div className="min-w-0">
              <h1 className="text-[17px] font-semibold tracking-tight text-ink leading-tight truncate">
                StudyBuddy
              </h1>
              <p className="text-[11px] text-ink-muted leading-tight hidden sm:block">
                Japanese Study Desk
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Backup options"
                title="Backup notes & progress"
                className="h-9 w-9 rounded-lg border border-border-warm bg-paper hover:bg-desk/50 text-ink-muted hover:text-ink flex items-center justify-center transition-colors"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-paper border border-border-warm card-shadow-hover py-1.5 z-50">
                    <div className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                      Notes & Progress
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onExportBackup();
                      }}
                      disabled={pdfs.length === 0}
                      className="disabled:opacity-40 disabled:pointer-events-none w-full px-3 py-2 text-left text-sm text-ink hover:bg-washi flex items-center gap-2.5 transition-colors"
                    >
                      <Download className="w-4 h-4 text-ink-muted" />
                      Export backup (JSON)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        backupInputRef.current?.click();
                      }}
                      className="w-full px-3 py-2 text-left text-sm text-ink hover:bg-washi flex items-center gap-2.5 transition-colors"
                    >
                      <Upload className="w-4 h-4 text-ink-muted" />
                      Restore backup (JSON)
                    </button>
                    <p className="px-3 pt-1.5 pb-1 text-[11px] text-ink-subtle leading-snug">
                      Saves titles, tabs, progress, bookmarks, homework, study time, and notes. Book files aren’t included, so keep your copies.
                    </p>
                    {installWay && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onInstall();
                        }}
                        className="w-full border-t border-border-warm mt-1 px-3 py-2 text-left text-sm text-ink hover:bg-washi flex items-center gap-2.5 transition-colors"
                      >
                        <Smartphone className="w-4 h-4 text-ink-muted" />
                        Install as an app
                      </button>
                    )}
                    {!storageKept && (
                      <p role="note" className="px-3 pt-1.5 pb-1 text-[11px] text-ink-muted leading-snug">
                        This browser hasn’t promised to keep your library if the disk fills up. Export a backup now and then.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={triggerUpload}
              disabled={importing}
              aria-label="Add PDF, CBZ or text"
              title="Add PDF, CBZ or text"
              className="h-9 px-2.5 sm:px-4 rounded-lg bg-hanko hover:bg-hanko-dark active:scale-[0.99] text-[#0a0a0a] text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden min-[480px]:inline">Add PDF, CBZ or text</span>
            </button>
            <button
              type="button"
              onClick={triggerFolderUpload}
              disabled={importing}
              aria-label="Add image folder"
              title="Add image folder"
              className="h-9 px-2.5 sm:px-4 rounded-lg border border-border-warm bg-paper hover:bg-desk/50 text-ink text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <FolderPlus className="w-4 h-4" />
              <span className="hidden min-[480px]:inline">Add image folder</span>
            </button>
          </div>
        </div>
        <LibraryTabs selected={activeTab || tab === 'renshuu' ? tab : 'library'} tabs={tabs} onSelect={onTabChange} onAdd={onAddTab} />
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-7 sm:py-9">
        <div id="study-panel-renshuu" role="tabpanel" aria-labelledby="study-tab-renshuu" hidden={tab !== 'renshuu'}>
          {tab === 'renshuu' && <RenshuuSettings configured={renshuuConfigured} onSaveKey={onSaveRenshuuKey} />}
        </div>
        <div id="study-panel-library" role="tabpanel" aria-labelledby={`study-tab-${activeTab?.id ?? 'library'}`} hidden={tab === 'renshuu'}>
        <InstallHint way={installWay} onInstall={onInstall} />
        {importing && importStatus && (
          <div className="mb-5 px-4 py-2.5 rounded-xl bg-paper border border-border-warm text-sm text-ink-muted flex items-center gap-2.5 card-shadow">
            <div className="w-4 h-4 rounded-full border-2 border-hanko/30 border-t-hanko animate-spin shrink-0" />
            <span>{importStatus}</span>
          </div>
        )}

        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center text-ink-muted gap-3">
            <div className="w-6 h-6 rounded-full border-2 border-border-strong border-t-hanko animate-spin" />
            <span className="text-sm">Opening your study desk…</span>
          </div>
        ) : pdfs.length === 0 && !activeTab ? (
          /* Empty State */
          <div className="max-w-xl mx-auto py-14 sm:py-20 text-center">
            <div className="bg-paper border border-dashed border-border-strong rounded-2xl px-8 py-14 card-shadow">
              <div className="w-16 h-16 mx-auto mb-5 rounded-2xl bg-washi border border-border-warm flex items-center justify-center">
                <span className="font-serif text-3xl text-hanko font-bold select-none">本</span>
              </div>
              <h2 className="text-xl font-semibold text-ink tracking-tight mb-2">
                Your Japanese study shelf is empty
              </h2>
              <p className="text-sm text-ink-muted max-w-sm mx-auto mb-7 leading-relaxed">
                Add a PDF, a CBZ, a text file or a folder of images to start reading and taking notes.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={triggerUpload}
                  disabled={importing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-hanko hover:bg-hanko-dark text-[#0a0a0a] text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  Choose PDF, CBZ or text files
                </button>
                <button
                  type="button"
                  onClick={triggerFolderUpload}
                  disabled={importing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border-warm bg-washi hover:bg-desk/50 text-ink text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <FolderPlus className="w-4 h-4" />
                  Choose image folder
                </button>
              </div>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="mt-4 text-sm font-medium text-hanko hover:underline cursor-pointer"
              >
                Restore a backup
              </button>
              <p className="mt-5 text-[12px] text-ink-subtle">
                Stored privately in your browser — no uploads, works offline.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Compact Study Summary */}
            <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3 mb-6">
              <div className="min-w-0">
                <h2 className="text-2xl font-semibold tracking-tight text-ink">
                  {activeTab ? (
                    <EditableTitle
                      key={activeTab.id}
                      title={activeTab.name}
                      onSave={(name) => onRenameTab(activeTab.id, name)}
                      alwaysShowEdit
                      placeholder="Tab name"
                      ariaLabel={`Rename the tab ${activeTab.name}`}
                    />
                  ) : 'Library'}
                </h2>
                <p className="text-sm text-ink-muted mt-0.5">
                  {stats.total} {stats.total === 1 ? 'document' : 'documents'}
                  {stats.reading > 0 && ` · ${stats.reading} in progress`}
                  {stats.completed > 0 && ` · ${stats.completed} finished`}
                  {stats.totalAnnotatedPages > 0 && ` · ${stats.totalAnnotatedPages} annotated ${stats.totalAnnotatedPages === 1 ? 'page' : 'pages'}`}
                </p>
              </div>
              {!activeTab && (
                <button
                  type="button"
                  onClick={onOpenStudyTime}
                  title="Open study time"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium tabular-nums text-ink-muted hover:bg-paper hover:text-ink cursor-pointer"
                >
                  <Clock className="size-3.5 text-hanko" aria-hidden="true" />
                  Studied today: {formatStudyDuration(totalStudyTime(studyTime.filter(({ day }) => day === studyDay(new Date()))))}
                </button>
              )}
              {activeTab && (
                <div className="flex items-center gap-1 text-xs">
                  {confirmTab === activeTab.id ? (
                    <>
                      <span className="text-ink-muted">Its books stay in your library.</span>
                      <button type="button" onClick={() => { setConfirmTab(null); onRemoveTab(activeTab.id); }} className="h-8 rounded-lg bg-hanko px-2.5 font-semibold text-[#0a0a0a] hover:bg-hanko-dark cursor-pointer">
                        Remove tab
                      </button>
                      <button type="button" onClick={() => setConfirmTab(null)} className="h-8 rounded-lg bg-desk px-2.5 font-medium text-ink hover:bg-border-strong cursor-pointer">
                        Cancel
                      </button>
                    </>
                  ) : ([
                    ['Move this tab left', ArrowLeft, activeTab === tabs[0], () => onMoveTab(activeTab.id, -1)],
                    ['Move this tab right', ArrowRight, activeTab === tabs.at(-1), () => onMoveTab(activeTab.id, 1)],
                    ['Remove this tab', Trash2, false, () => setConfirmTab(activeTab.id)],
                  ] as const).map(([label, Icon, disabled, onClick]) => (
                    <button key={label} type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className="grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-paper hover:text-ink disabled:opacity-35 disabled:pointer-events-none cursor-pointer">
                      <Icon className="size-4" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Search, Filters & Sort Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search titles or filenames…"
                    aria-label="Search titles or filenames"
                    className="w-full h-9 pl-9 pr-8 rounded-lg bg-paper border border-border-warm text-sm text-ink placeholder:text-ink-subtle outline-none focus:border-hanko/50 focus:ring-2 focus:ring-hanko/10 transition-all"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center rounded-lg bg-paper p-0.5 border border-border-warm">
                  {(['all', 'reading', 'completed', 'unstarted'] as LibraryFilter[]).map((key) => {
                    const labels: Record<LibraryFilter, string> = {
                      all: 'All',
                      reading: 'Reading',
                      completed: 'Done',
                      unstarted: 'New',
                    };
                    const active = filter === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFilter(key)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                          active
                            ? 'bg-hanko text-[#0a0a0a] font-semibold shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {labels[key]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="relative">
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as LibrarySort)}
                    aria-label="Sort library"
                    className="appearance-none h-9 pl-3 pr-8 rounded-lg bg-paper border border-border-warm text-xs font-medium text-ink outline-none focus:border-hanko/50 cursor-pointer"
                  >
                    <option value="recent">Recently studied</option>
                    <option value="title">Title A–Z</option>
                    <option value="progress">Progress</option>
                    <option value="added">Date added</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-ink-muted pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>

                <div className="inline-flex items-center rounded-lg bg-paper border border-border-warm p-0.5">
                  <button
                    type="button"
                    onClick={() => setLayout('grid')}
                    title="Grid view"
                    aria-label="Grid view"
                    aria-pressed={layout === 'grid'}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      layout === 'grid' ? 'bg-desk/80 text-ink' : 'text-ink-subtle hover:text-ink'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout('list')}
                    title="List view"
                    aria-label="List view"
                    aria-pressed={layout === 'list'}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      layout === 'list' ? 'bg-desk/80 text-ink' : 'text-ink-subtle hover:text-ink'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Filtered empty state */}
            {activeTab && books.length === 0 ? (
              <div className="py-16 px-6 text-center rounded-2xl border border-dashed border-border-warm bg-paper/50 text-sm text-ink-muted">
                Nothing in “{activeTab.name}” yet. Books you add now go here. For one you already have, choose this tab on its card in Library.
              </div>
            ) : filteredPdfs.length === 0 ? (
              <div className="py-16 text-center rounded-2xl border border-dashed border-border-warm bg-paper/50">
                <p className="text-sm text-ink-muted mb-2">
                  No books match your current search or filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                  className="text-sm font-medium text-hanko hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : layout === 'grid' ? (
              /* Grid View */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {filteredPdfs.map((pdf) => {
                  const pct = getProgressPercent(pdf.lastPage, pdf.pageCount);
                  const status = getStudyStatus(pdf.lastPage, pdf.pageCount, pdf.lastOpenedAt, pdf.addedAt);
                  const hasStarted = status !== 'unstarted';
                  const noteCount = pdf.annotatedPages?.length ?? 0;
                  const bookmarkCount = pdf.bookmarks?.length ?? 0;
                  const confirming = confirm?.id === pdf.id ? confirm.action : null;

                  return (
                    <article
                      key={pdf.id}
                      onClick={() => openBook(pdf)}
                      className="group/card bg-paper rounded-2xl border border-border-warm hover:border-border-strong card-shadow hover:card-shadow-hover transition-all duration-200 overflow-hidden flex flex-col cursor-pointer"
                    >
                      {/* Thumbnail Cover */}
                      <button
                        type="button"
                        aria-label={openLabel(pdf)}
                        onClick={(e) => { e.stopPropagation(); openBook(pdf); }}
                        className="relative aspect-[4/4.6] bg-desk/70 border-b border-border-warm/80 overflow-hidden flex items-center justify-center p-4 cursor-pointer focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-hanko"
                      >
                        {pdf.thumbnailDataUrl ? (
                          <img
                            src={pdf.thumbnailDataUrl}
                            alt=""
                            className="w-full h-full object-contain rounded-[4px] bg-white shadow-sm group-hover/card:scale-[1.02] transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-3/4 h-full bg-white rounded-[4px] shadow-sm flex items-center justify-center text-ink-subtle">
                            {pdf.needsFile ? (
                              <p className="px-3 text-center text-xs text-[#525252] wrap-anywhere">
                                <span className="block font-semibold text-[#0a0a0a]">File needed</span>
                                Add {pdf.fileName} again to read on. Your notes are safe.
                              </p>
                            ) : <FileText className="w-10 h-10 opacity-40" />}
                          </div>
                        )}

                        {/* Top-left Page / Status Pill */}
                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                          {status === 'completed' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#0a0a0a] text-[11px] font-semibold shadow-sm">
                              <CheckCircle2 className="w-3 h-3" />
                              Done
                            </span>
                          ) : hasStarted ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#0a0a0a]/90 border border-hanko/45 text-hanko text-[11px] font-semibold tabular-nums shadow-sm">
                              p. {pdf.lastPage} / {pdf.pageCount}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#0a0a0a]/85 border border-border-strong text-white text-[11px] font-medium tabular-nums">
                              {pdf.pageCount} {pdf.pageCount === 1 ? 'page' : 'pages'}
                            </span>
                          )}
                        </div>

                        {/* Top-right indicators */}
                        {(noteCount > 0 || bookmarkCount > 0) && (
                          <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                            {noteCount > 0 && (
                              <span
                                title={`${noteCount} annotated ${noteCount === 1 ? 'page' : 'pages'}`}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#0a0a0a]/90 border border-hanko/50 text-[11px] text-hanko font-semibold tabular-nums"
                              >
                                <PenTool className="w-2.5 h-2.5" />
                                {noteCount}
                              </span>
                            )}
                            {bookmarkCount > 0 && (
                              <span
                                title={`${bookmarkCount} ${bookmarkCount === 1 ? 'bookmark' : 'bookmarks'}`}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#0a0a0a]/90 border border-white/30 text-[11px] text-white font-semibold tabular-nums"
                              >
                                <Bookmark className="w-2.5 h-2.5 fill-current" />
                                {bookmarkCount}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Hover resume overlay */}
                        <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/35 to-transparent opacity-0 group-hover/card:opacity-100 group-has-focus-visible/card:opacity-100 transition-opacity duration-200 flex justify-center">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-hanko text-[#0a0a0a] text-xs font-semibold shadow-md">
                            <BookOpen className="w-3.5 h-3.5" />
                            {pdf.needsFile ? 'Add the file again' : hasStarted ? `Resume page ${pdf.lastPage}` : 'Start reading'}
                          </span>
                        </div>
                      </button>

                      {/* Thin Progress Bar */}
                      <div className="h-[3px] w-full bg-desk/70">
                        <div
                          className={`h-full transition-all duration-300 ${
                            status === 'completed' ? 'bg-matcha' : 'bg-hanko'
                          }`}
                          style={{ width: `${hasStarted ? pct : 0}%` }}
                        />
                      </div>

                      {/* Card Body */}
                      <div className="p-3.5 flex flex-col gap-1.5 flex-1">
                        <div className="min-w-0">
                          <EditableTitle
                            title={pdf.title}
                            onSave={(next) => onRenamePdf(pdf.id, next)}
                            className="text-[14px] font-semibold text-ink leading-snug"
                            ariaLabel={`Edit title for ${pdf.title}`}
                          />
                        </div>
                        <TabPicker pdf={pdf} tabs={tabs} onPutInTab={onPutInTab} />

                        <div className="mt-auto pt-1 flex items-center justify-between gap-2 text-[12px] text-ink-muted">
                          <span className="truncate tabular-nums">
                            {hasStarted ? `${pct}% · ` : ''}
                            {hasStarted ? formatRelativeTime(pdf.lastOpenedAt) : formatFileSize(pdf.fileSize)}
                          </span>

                          {confirming ? (
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirm(null);
                                  (confirming === 'delete' ? onDeletePdf : onResetProgress)(pdf.id);
                                }}
                                className="px-1.5 py-0.5 rounded bg-hanko text-[#0a0a0a] text-[11px] font-semibold hover:bg-hanko-dark cursor-pointer"
                              >
                                {confirming === 'delete' ? 'Delete' : 'Reset progress'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirm(null)}
                                className="px-1.5 py-0.5 rounded bg-desk text-ink text-[11px] font-medium hover:bg-border-strong cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <div className="flex shrink-0 items-center">
                            {hasStarted && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirm({ id: pdf.id, action: 'reset' });
                                }}
                                title="Reset progress to page 1"
                                aria-label={`Reset progress of ${pdf.title}`}
                                className="p-1 rounded-md text-ink-subtle hover:text-hanko hover:bg-hanko/8 opacity-0 group-hover/card:opacity-100 focus:opacity-100 pointer-coarse:opacity-100 transition-all shrink-0 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirm({ id: pdf.id, action: 'delete' });
                              }}
                              title="Remove from library"
                              aria-label={`Remove ${pdf.title}`}
                              className="p-1 rounded-md text-ink-subtle hover:text-hanko hover:bg-hanko/8 opacity-0 group-hover/card:opacity-100 focus:opacity-100 pointer-coarse:opacity-100 transition-all shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              /* List View */
              <div className="bg-paper rounded-2xl border border-border-warm card-shadow divide-y divide-border-warm/80 overflow-hidden">
                {filteredPdfs.map((pdf) => {
                  const pct = getProgressPercent(pdf.lastPage, pdf.pageCount);
                  const status = getStudyStatus(pdf.lastPage, pdf.pageCount, pdf.lastOpenedAt, pdf.addedAt);
                  const hasStarted = status !== 'unstarted';
                  const noteCount = pdf.annotatedPages?.length ?? 0;
                  const bookmarkCount = pdf.bookmarks?.length ?? 0;
                  const confirming = confirm?.id === pdf.id ? confirm.action : null;

                  return (
                    <div
                      key={pdf.id}
                      onClick={() => openBook(pdf)}
                      className="group/card flex items-center gap-4 px-4 py-3 hover:bg-washi/70 transition-colors cursor-pointer"
                    >
                      <button
                        type="button"
                        aria-label={openLabel(pdf)}
                        onClick={(e) => { e.stopPropagation(); openBook(pdf); }}
                        className="w-11 h-14 rounded-md bg-desk/70 border border-border-warm overflow-hidden shrink-0 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hanko"
                      >
                        {pdf.thumbnailDataUrl ? (
                          <img
                            src={pdf.thumbnailDataUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileText className="w-5 h-5 text-ink-subtle" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <EditableTitle
                          title={pdf.title}
                          onSave={(next) => onRenamePdf(pdf.id, next)}
                          className="text-sm font-semibold text-ink"
                          ariaLabel={`Edit title for ${pdf.title}`}
                        />
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-xs text-ink-muted">
                          <span className="truncate max-w-[260px]" title={pdf.fileName}>
                            {pdf.needsFile && <span className="font-semibold text-hanko">File needed · </span>}{pdf.fileName}
                          </span>
                          <span>·</span>
                          <span>{formatFileSize(pdf.fileSize)}</span>
                          {noteCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-hanko">
                              <PenTool className="w-3 h-3" />
                              {noteCount}
                            </span>
                          )}
                          {bookmarkCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-indigo-jp">
                              <Bookmark className="w-3 h-3" />
                              {bookmarkCount}
                            </span>
                          )}
                        </div>
                      </div>

                      <TabPicker pdf={pdf} tabs={tabs} onPutInTab={onPutInTab} />

                      <div className="hidden sm:flex flex-col items-end gap-1.5 w-36 shrink-0">
                        <div className="text-xs font-medium text-ink tabular-nums">
                          {status === 'completed'
                            ? `Done (${pdf.pageCount} p.)`
                            : hasStarted
                              ? `Page ${pdf.lastPage} / ${pdf.pageCount}`
                              : `${pdf.pageCount} pages`}
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-desk overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              status === 'completed' ? 'bg-matcha' : 'bg-hanko'
                            }`}
                            style={{ width: `${hasStarted ? pct : 0}%` }}
                          />
                        </div>
                      </div>

                      <div className="hidden md:block text-xs text-ink-muted w-20 text-right shrink-0">
                        {hasStarted ? formatRelativeTime(pdf.lastOpenedAt) : 'New'}
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirm(null);
                                (confirming === 'delete' ? onDeletePdf : onResetProgress)(pdf.id);
                              }}
                              className="px-2 py-1 rounded-md bg-hanko text-[#0a0a0a] text-xs font-semibold hover:bg-hanko-dark cursor-pointer"
                            >
                              {confirming === 'delete' ? 'Delete' : 'Reset progress'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirm(null)}
                              className="px-2 py-1 rounded-md bg-desk text-ink text-xs font-medium hover:bg-border-strong cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                          {hasStarted && (
                            <button
                              type="button"
                              onClick={() => setConfirm({ id: pdf.id, action: 'reset' })}
                              title="Reset progress to page 1"
                              aria-label={`Reset progress of ${pdf.title}`}
                              className="p-2 rounded-lg text-ink-subtle hover:text-hanko hover:bg-hanko/8 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirm({ id: pdf.id, action: 'delete' })}
                            title="Remove from library"
                            aria-label={`Remove ${pdf.title}`}
                            className="p-2 rounded-lg text-ink-subtle hover:text-hanko hover:bg-hanko/8 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
        </div>
      </main>
    </div>
  );
};
