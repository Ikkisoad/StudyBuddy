import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { searchRenshuuWords, type DictionaryPage } from '../lib/renshuu';

export interface DictionaryLookup {
  lookUp: (query: string) => void;
}

interface DictionarySidebarProps {
  ref: Ref<DictionaryLookup>;
  apiKey: string;
  open: boolean;
  focusOnOpen: boolean;
  className: string;
  onClose: () => void;
  onConfigure: () => void;
}

export function DictionarySidebar({ ref, apiKey, open, focusOnOpen, className, onClose, onConfigure }: DictionarySidebarProps) {
  const [draft, setDraft] = useState('');
  const [result, setResult] = useState<DictionaryPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const configureButton = useRef<HTMLButtonElement>(null);
  const resultsContainer = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open && focusOnOpen) (searchInput.current ?? configureButton.current)?.focus({ preventScroll: true });
  }, [open, focusOnOpen]);

  useEffect(() => () => request.current?.abort(), []);

  const search = async (query: string, page: number) => {
    if (!apiKey || !query) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const next = await searchRenshuuWords(apiKey, query, page, controller.signal);
      if (!controller.signal.aborted) {
        resultsContainer.current?.scrollTo({ top: 0 });
        setResult(next);
      }
    } catch (lookupError) {
      if (!controller.signal.aborted) {
        setError(lookupError instanceof Error ? lookupError.message : 'Could not look up this word.');
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
  };

  const searchFirstPage = (query: string) => {
    setResult(null);
    void search(query, 1);
  };

  useImperativeHandle(ref, () => ({
    lookUp(query) {
      setDraft(query);
      searchFirstPage(query);
    },
  }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = draft.trim();
    if (loading || !query) return;
    searchFirstPage(query);
  };

  return (
    <aside
      id="reader-dictionary"
      hidden={!open}
      aria-labelledby="reader-dictionary-heading"
      className={className}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex h-full min-h-0 flex-col bg-paper border-l border-border-warm">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-warm bg-washi px-3 py-1.5">
          <h2 id="reader-dictionary-heading" className="flex items-center gap-2 text-sm font-semibold text-ink">
            <BookOpen className="size-4 text-hanko" aria-hidden="true" /> Dictionary
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dictionary"
            className="flex size-8 items-center justify-center rounded-lg text-ink-muted hover:bg-paper hover:text-ink cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {apiKey ? (
          <>
            <form role="search" aria-label="Renshuu vocabulary" onSubmit={submit} className="flex shrink-0 gap-2 border-b border-border-warm p-3">
              <input
                ref={searchInput}
                type="search"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Japanese or English"
                aria-label="Search words in Japanese or English"
                autoComplete="off"
                spellCheck={false}
                className="h-9 min-w-0 flex-1 rounded-lg border border-border-strong bg-washi px-3 text-sm text-ink placeholder:text-ink-muted focus:border-hanko focus:outline-none"
              />
              <button
                type="submit"
                title="Search dictionary"
                aria-label="Search dictionary"
                disabled={loading || !draft.trim()}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-hanko text-washi hover:bg-hanko-dark disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                <Search className="size-4" aria-hidden="true" />
              </button>
            </form>

            <div ref={resultsContainer} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {error && <p role="alert" className="px-3 pt-3 text-sm leading-relaxed text-red-300">{error}</p>}
              <div role="status" className="px-3 text-xs text-ink-muted">
                {loading && <p className="py-3">Searching Renshuu…</p>}
                {!loading && result && (
                  <p className="py-3 wrap-break-word">
                    {result.words.length ? 'Results for' : 'No matches for'} “{result.query}”
                  </p>
                )}
              </div>
              {result && result.words.length > 0 && (
                <ul className="divide-y divide-border-warm border-t border-border-warm">
                  {result.words.map((word, index) => (
                    <li key={index} className="px-3 py-3 wrap-break-word">
                      <h3 lang="ja" className="text-base font-semibold text-ink">{word.spelling}</h3>
                      {word.reading && <p lang="ja" className="text-sm text-ink-muted">{word.reading}</p>}
                      {word.partOfSpeech && <p className="mt-1 text-xs text-ink-muted">{word.partOfSpeech}</p>}
                      {word.meanings.length > 0 ? (
                        <ol className={`mt-1.5 space-y-1 text-sm leading-relaxed text-ink ${word.meanings.length > 1 ? 'list-decimal pl-5' : ''}`}>
                          {word.meanings.map((meaning, meaningIndex) => <li key={meaningIndex}>{meaning}</li>)}
                        </ol>
                      ) : (
                        <p className="mt-1.5 text-sm text-ink-muted">No definition available.</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {result && result.totalPages > 1 && (
              <nav aria-label="Dictionary result pages" className="flex shrink-0 items-center justify-between gap-2 border-t border-border-warm px-3 py-2">
                <button
                  type="button"
                  disabled={loading || result.page <= 1}
                  onClick={() => void search(result.query, result.page - 1)}
                  aria-label="Previous result page"
                  className="flex size-8 items-center justify-center rounded-lg border border-border-strong text-ink hover:bg-washi disabled:opacity-35 cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <span className="text-xs tabular-nums text-ink-muted">Page {result.page} of {result.totalPages}</span>
                <button
                  type="button"
                  disabled={loading || result.page >= result.totalPages}
                  onClick={() => void search(result.query, result.page + 1)}
                  aria-label="Next result page"
                  className="flex size-8 items-center justify-center rounded-lg border border-border-strong text-ink hover:bg-washi disabled:opacity-35 cursor-pointer disabled:cursor-default"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        ) : (
          <div className="min-h-0 overflow-y-auto p-4">
            <p className="text-sm leading-relaxed text-ink-muted">Add a Renshuu API key to search the dictionary.</p>
            <button
              ref={configureButton}
              type="button"
              onClick={onConfigure}
              className="mt-3 h-9 rounded-lg bg-hanko px-3 text-sm font-semibold text-washi hover:bg-hanko-dark cursor-pointer"
            >
              Open Renshuu settings
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
