import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, LoaderCircle, Search, X } from 'lucide-react';
import { isJapanese, lookUpTerm, MAX_TERMS, splitTerms, type TermResult } from '../lib/dictionaryLookup';
import { searchRenshuuWords, type DictionaryWord } from '../lib/renshuu';
import { MAX_LOOKUP_LENGTH } from '../lib/selection';
import { TextTranslation } from './TextTranslation';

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

const languageOf = (text: string) => (isJapanese(text) ? 'ja' : undefined);
const sameWord = (a: DictionaryWord, b: DictionaryWord) => a.spelling === b.spelling && a.reading === b.reading;

function WordList({ words }: { words: DictionaryWord[] }) {
  return (
    <ul className="divide-y divide-border-warm">
      {words.map((word, index) => (
        <li key={index} className="px-3 py-3 wrap-break-word">
          <h4 lang="ja" className="text-base font-semibold text-ink">{word.spelling}</h4>
          {word.reading && <p lang="ja" className="text-sm text-ink-muted">{word.reading}</p>}
          {word.partOfSpeech && <p className="mt-1 text-xs text-ink-muted">{word.partOfSpeech}</p>}
          {word.meanings.length > 0 ? (
            <ol className={`mt-1.5 space-y-1 text-sm leading-relaxed text-ink ${word.meanings.length > 1 ? 'list-decimal pl-5' : ''}`}>
              {word.meanings.map((meaning, meaningIndex) => <li key={meaningIndex}>{meaning}</li>)}
            </ol>
          ) : (
            <p className="mt-1.5 text-sm text-ink-muted">Renshuu sent no definition for this word.</p>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DictionarySidebar({ ref, apiKey, open, focusOnOpen, className, onClose, onConfigure }: DictionarySidebarProps) {
  const [draft, setDraft] = useState('');
  const [results, setResults] = useState<TermResult[]>([]);
  const [termCount, setTermCount] = useState(0);
  const [dropped, setDropped] = useState(false);
  const [loading, setLoading] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const resultsContainer = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open && focusOnOpen) searchInput.current?.focus({ preventScroll: true });
  }, [open, focusOnOpen]);

  useEffect(() => () => request.current?.abort(), []);

  const startRequest = () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    return controller.signal;
  };

  const search = async (query: string) => {
    const { terms, dropped: tooMany } = splitTerms(query);
    if (!apiKey || !terms.length) return;
    const signal = startRequest();
    setResults([]);
    setTermCount(terms.length);
    setDropped(tooMany);
    resultsContainer.current?.scrollTo({ top: 0 });
    const found: TermResult[] = [];
    let stopped = false;
    for (const term of terms) {
      if (stopped) {
        found.push({ term, forms: [], words: [], page: 1, totalPages: 1, error: 'Not searched.' });
      } else {
        const { result, stop } = await lookUpTerm(term, (value) => searchRenshuuWords(apiKey, value, 1, signal));
        // A newer search has taken over.
        if (signal.aborted) return;
        found.push(result);
        stopped = stop;
      }
      setResults([...found]);
    }
    setLoading(false);
  };

  const turnPage = async (result: TermResult, page: number) => {
    const signal = startRequest();
    let next: TermResult;
    try {
      const answer = await searchRenshuuWords(apiKey, result.term, page, signal);
      next = { ...result, words: answer.words, page: answer.page, totalPages: answer.totalPages, error: '' };
    } catch (lookupError) {
      next = { ...result, error: lookupError instanceof Error ? lookupError.message : 'Could not look up this word.' };
    }
    if (signal.aborted) return;
    if (!next.error) resultsContainer.current?.scrollTo({ top: 0 });
    setResults([next]);
    setLoading(false);
  };

  useImperativeHandle(ref, () => ({
    lookUp(query) {
      setDraft(query);
      if (query.length <= MAX_LOOKUP_LENGTH) {
        void search(query);
        return;
      }
      // A passage is for translating: asking Renshuu about its pieces would only spend the day's lookups.
      request.current?.abort();
      setResults([]);
      setTermCount(0);
      setDropped(false);
      setLoading(false);
    },
  }));

  const several = termCount > 1;
  const only = several ? undefined : results[0];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = draft.trim();
    if (loading || !query) return;
    void search(query);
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

        <form
          role={apiKey ? 'search' : undefined}
          aria-label={apiKey ? 'Renshuu vocabulary' : 'Text to translate'}
          onSubmit={submit}
          className="flex shrink-0 gap-2 border-b border-border-warm p-3"
        >
          <input
            ref={searchInput}
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Japanese or English"
            aria-label={apiKey ? 'Search words in Japanese or English' : 'Japanese or English text to translate'}
            autoComplete="off"
            spellCheck={false}
            className="h-9 min-w-0 flex-1 rounded-lg border border-border-strong bg-washi px-3 text-sm text-ink placeholder:text-ink-muted focus:border-hanko focus:outline-none"
          />
          {apiKey && (
            <button
              type="submit"
              title="Search dictionary"
              aria-label="Search dictionary"
              disabled={loading || !draft.trim()}
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-hanko text-washi hover:bg-hanko-dark disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              <Search className="size-4" aria-hidden="true" />
            </button>
          )}
        </form>

        {draft.trim() && <TextTranslation text={draft.trim()} />}

        {apiKey ? (
          <>
            <div ref={resultsContainer} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div role="status" className="px-3 text-xs text-ink-muted">
                {loading && (
                  <p className="flex items-center gap-2 py-3">
                    <LoaderCircle className="size-4 shrink-0 animate-spin text-hanko" aria-hidden="true" /> Searching Renshuu…
                  </p>
                )}
                {!loading && only && (only.forms.length > 0 || only.words.length > 0 || !only.error) && (
                  <p className="py-3 wrap-break-word">
                    {only.forms.length || only.words.length ? 'Results for' : 'No matches for'} “<span lang={languageOf(only.term)}>{only.term}</span>”
                  </p>
                )}
                {!loading && several && <p className="py-3">Results for {results.length} words.</p>}
                {dropped && <p className="pb-3">Only the first {MAX_TERMS} words are looked up.</p>}
              </div>
              {results.map((result) => {
                const forms = result.page === 1 ? result.forms : [];
                const typed = result.words.filter((word) => !forms.some((found) => found.words.some((other) => sameWord(word, other))));
                return (
                  <section key={result.term} aria-label={`Dictionary results for ${result.term}`} className="border-t border-border-warm">
                    {several && <h3 lang={languageOf(result.term)} className="bg-washi px-3 py-2 text-sm font-semibold text-ink wrap-break-word">{result.term}</h3>}
                    {result.error && <p role="alert" className="px-3 py-3 text-sm leading-relaxed text-red-300">{result.error}</p>}
                    {several && !result.error && !forms.length && !typed.length && (
                      <p className="px-3 py-3 text-xs text-ink-muted wrap-break-word">No matches for “<span lang={languageOf(result.term)}>{result.term}</span>”</p>
                    )}
                    {forms.map((found) => (
                      <div key={found.form}>
                        <p lang="ja" className="px-3 pt-3 text-xs font-semibold text-hanko wrap-break-word">{result.term} → {found.form}</p>
                        <WordList words={found.words} />
                      </div>
                    ))}
                    {typed.length > 0 && (
                      <div className={forms.length ? 'border-t border-border-warm' : undefined}>
                        {forms.length > 0 && (
                          <p className="px-3 pt-3 text-xs font-semibold text-ink-muted wrap-break-word">“<span lang={languageOf(result.term)}>{result.term}</span>” as typed</p>
                        )}
                        <WordList words={typed} />
                      </div>
                    )}
                    {several && result.totalPages > 1 && (
                      <button
                        type="button"
                        onClick={() => { setDraft(result.term); void search(result.term); }}
                        className="mx-3 mb-3 h-8 rounded-lg border border-border-strong px-3 text-xs text-ink hover:bg-washi cursor-pointer"
                      >
                        More results for <span lang={languageOf(result.term)}>{result.term}</span>
                      </button>
                    )}
                  </section>
                );
              })}
            </div>

            {only && only.totalPages > 1 && (
              <nav aria-label="Dictionary result pages" className="flex shrink-0 items-center justify-between gap-2 border-t border-border-warm px-3 py-2">
                <button
                  type="button"
                  disabled={loading || only.page <= 1}
                  onClick={() => void turnPage(only, only.page - 1)}
                  aria-label="Previous result page"
                  className="flex size-8 items-center justify-center rounded-lg border border-border-strong text-ink hover:bg-washi disabled:opacity-35 cursor-pointer disabled:cursor-default"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <span className="text-xs tabular-nums text-ink-muted">Page {only.page} of {only.totalPages}</span>
                <button
                  type="button"
                  disabled={loading || only.page >= only.totalPages}
                  onClick={() => void turnPage(only, only.page + 1)}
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
