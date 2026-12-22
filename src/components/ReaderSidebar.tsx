import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, PenTool } from 'lucide-react';
import { renderPageThumbnail, type ReadingDocument } from '../lib/readingDocument';

interface ReaderSidebarProps {
  pageDocument: ReadingDocument;
  pageCount: number;
  currentPage: number;
  bookmarks: number[];
  annotatedPages: number[];
  onJumpToPage: (page: number) => void;
}

const ThumbnailItem: React.FC<{
  pageDocument: ReadingDocument;
  pageNumber: number;
  isCurrent: boolean;
  isBookmarked: boolean;
  hasNotes: boolean;
  cachedUrl?: string;
  onCache: (pageNumber: number, url: string) => void;
  onClick: () => void;
}> = ({
  pageDocument,
  pageNumber,
  isCurrent,
  isBookmarked,
  hasNotes,
  cachedUrl,
  onCache,
  onClick,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | undefined>(cachedUrl);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || url) return;
    let cancelled = false;
    renderPageThumbnail(pageDocument, pageNumber, 180).then((dataUrl) => {
      if (!cancelled && dataUrl) {
        setUrl(dataUrl);
        onCache(pageNumber, dataUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [visible, url, pageDocument, pageNumber, onCache]);

  useEffect(() => {
    if (isCurrent && ref.current) {
      ref.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isCurrent]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={`Page ${pageNumber}${isBookmarked ? ', bookmarked' : ''}${hasNotes ? ', has notes' : ''}`}
      aria-current={isCurrent ? 'page' : undefined}
      className={`group w-full flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all cursor-pointer ${
        isCurrent
          ? 'bg-hanko/10 ring-1 ring-hanko/40'
          : 'hover:bg-desk/70'
      }`}
    >
      <div
        className={`relative w-full aspect-[3/4] rounded-[4px] bg-white overflow-hidden flex items-center justify-center ${
          isCurrent ? 'shadow-md ring-2 ring-hanko' : 'shadow-xs ring-1 ring-white/15'
        }`}
      >
        {url ? (
          <img src={url} alt="" className="w-full h-full object-contain" />
        ) : (
          <span className="text-[11px] text-[#737373] tabular-nums">{pageNumber}</span>
        )}

        {(isBookmarked || hasNotes) && (
          <div className="absolute top-1 right-1 flex flex-col gap-1">
            {isBookmarked && (
              <span
                title="Bookmarked"
                className="w-4 h-4 rounded-full bg-[#0a0a0a] border border-white/70 text-white flex items-center justify-center shadow-sm"
              >
                <Bookmark className="w-2.5 h-2.5 fill-current" />
              </span>
            )}
            {hasNotes && (
              <span
                title="Has notes/scribbles"
                className="w-4 h-4 rounded-full bg-hanko text-[#0a0a0a] flex items-center justify-center shadow-sm"
              >
                <PenTool className="w-2.5 h-2.5" />
              </span>
            )}
          </div>
        )}
      </div>
      <span
        className={`text-[11px] tabular-nums font-medium ${
          isCurrent ? 'text-hanko' : 'text-ink-muted'
        }`}
      >
        {pageNumber}
      </span>
    </button>
  );
};

export const ReaderSidebar: React.FC<ReaderSidebarProps> = ({
  pageDocument,
  pageCount,
  currentPage,
  bookmarks,
  annotatedPages,
  onJumpToPage,
}) => {
  const [tab, setTab] = useState<'pages' | 'marks'>('pages');
  const thumbCacheRef = useRef<Map<number, string>>(new Map());

  const bookmarkSet = new Set(bookmarks);
  const annotatedSet = new Set(annotatedPages);
  const sortedBookmarks = [...bookmarks].sort((a, b) => a - b);
  const sortedAnnotated = [...annotatedPages].sort((a, b) => a - b);
  const totalMarks = sortedBookmarks.length + sortedAnnotated.length;

  const handleCache = (pageNum: number, url: string) => {
    thumbCacheRef.current.set(pageNum, url);
  };

  return (
    <aside className="w-52 shrink-0 bg-paper border-r border-border-warm flex flex-col h-full overflow-hidden">
      <div className="p-2 border-b border-border-warm flex gap-1 bg-washi/80">
        <button
          type="button"
          aria-pressed={tab === 'pages'}
          onClick={() => setTab('pages')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'pages' ? 'bg-hanko text-[#0a0a0a] shadow-xs' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Pages
        </button>
        <button
          type="button"
          aria-pressed={tab === 'marks'}
          onClick={() => setTab('marks')}
          className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            tab === 'marks' ? 'bg-hanko text-[#0a0a0a] shadow-xs' : 'text-ink-muted hover:text-ink'
          }`}
        >
          Marks {totalMarks > 0 && <span className={`tabular-nums ${tab === 'marks' ? 'text-[#0a0a0a]/75' : 'text-ink-subtle'}`}>({totalMarks})</span>}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5">
        {tab === 'pages' ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => (
              <ThumbnailItem
                key={pageNum}
                pageDocument={pageDocument}
                pageNumber={pageNum}
                isCurrent={pageNum === currentPage}
                isBookmarked={bookmarkSet.has(pageNum)}
                hasNotes={annotatedSet.has(pageNum)}
                cachedUrl={thumbCacheRef.current.get(pageNum)}
                onCache={handleCache}
                onClick={() => onJumpToPage(pageNum)}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <div className="px-1.5 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-subtle flex items-center gap-1.5">
                <Bookmark className="w-3 h-3 text-indigo-jp" />
                Bookmarks ({sortedBookmarks.length})
              </div>
              {sortedBookmarks.length === 0 ? (
                <p className="px-1.5 text-xs text-ink-subtle">No bookmarked pages yet.</p>
              ) : (
                <div className="flex flex-col gap-1">
                  {sortedBookmarks.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onJumpToPage(p)}
                      className={`px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                        p === currentPage
                          ? 'bg-indigo-jp/10 text-indigo-jp'
                          : 'hover:bg-washi text-ink'
                      }`}
                    >
                      <span className="tabular-nums">Page {p}</span>
                      {annotatedSet.has(p) && (
                        <PenTool className="w-3 h-3 text-hanko opacity-75" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="px-1.5 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-subtle flex items-center gap-1.5">
                <PenTool className="w-3 h-3 text-hanko" />
                Notes & Ink ({sortedAnnotated.length})
              </div>
              {sortedAnnotated.length === 0 ? (
                <p className="px-1.5 text-xs text-ink-subtle">
                  Scribble or add a text note on any page to see it listed here.
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {sortedAnnotated.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onJumpToPage(p)}
                      className={`px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                        p === currentPage
                          ? 'bg-hanko/10 text-hanko'
                          : 'hover:bg-washi text-ink'
                      }`}
                    >
                      <span className="tabular-nums">Page {p}</span>
                      {bookmarkSet.has(p) && (
                        <Bookmark className="w-3 h-3 text-indigo-jp fill-current opacity-75" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
