import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Languages, LoaderCircle } from 'lucide-react';
import { availabilityOnComputer, googleTranslateUrl, languagesFor, translateOnComputer, type Availability } from '../lib/translate';

interface Job {
  id: number;
  text: string;
  status: 'busy' | 'done' | 'failed';
  needsPack: boolean;
  /** How much of the language pack is here, from 0 to 1, once the browser says. */
  loaded: number | null;
  result: string;
}

/** Translation of the whole text in the dictionary's box. Nothing happens until a press. */
export function TextTranslation({ text }: { text: string }) {
  const { sourceLanguage, targetLanguage } = languagesFor(text);
  const [checked, setChecked] = useState<{ source: string; availability: Availability } | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const runs = useRef(0);
  const computerNote = useId();
  const googleNote = useId();

  useEffect(() => {
    let stale = false;
    void availabilityOnComputer({ sourceLanguage, targetLanguage }).then((availability) => {
      if (!stale) setChecked({ source: sourceLanguage, availability });
    });
    return () => { stale = true; };
  }, [sourceLanguage, targetLanguage]);

  // A result belongs to the text it was made from. One that arrives later finds no job and is dropped.
  if (job && job.text !== text) setJob(null);

  const availability = checked?.source === sourceLanguage ? checked.availability : 'unavailable';
  const busy = job?.status === 'busy';

  const translate = async () => {
    if (busy) return;
    const id = ++runs.current;
    const update = (change: Partial<Job>) => setJob((current) => (current?.id === id ? { ...current, ...change } : current));
    setJob({ id, text, status: 'busy', needsPack: availability !== 'available', loaded: null, result: '' });
    try {
      // No await before this: see translateOnComputer.
      const result = await translateOnComputer({ sourceLanguage, targetLanguage }, text, (loaded) => update({ loaded }));
      setChecked({ source: sourceLanguage, availability: 'available' });
      update({ status: 'done', result });
    } catch (error) {
      console.error('Could not translate on this computer', error);
      update({ status: 'failed' });
    }
  };

  return (
    <section aria-label="Translation" className="max-h-[45%] shrink-0 overflow-y-auto overscroll-contain border-b border-border-warm px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {availability !== 'unavailable' && (
          // Not `disabled` while it works: that would take the keyboard's focus away.
          <button
            type="button"
            onClick={() => void translate()}
            aria-disabled={busy}
            aria-describedby={computerNote}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-hanko px-3 text-xs font-semibold text-washi hover:bg-hanko-dark aria-disabled:opacity-40 cursor-pointer aria-disabled:cursor-default"
          >
            <Languages className="size-3.5" aria-hidden="true" /> Translate to {targetLanguage === 'en' ? 'English' : 'Japanese'}
          </button>
        )}
        <a
          href={googleTranslateUrl(text)}
          target="_blank"
          rel="noopener noreferrer"
          aria-describedby={googleNote}
          className="flex h-8 items-center gap-1.5 text-xs text-ink underline underline-offset-2 hover:text-hanko"
        >
          Open in Google Translate <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-ink-muted">
        {availability !== 'unavailable' && (
          <span id={computerNote}>
            The button translates on this computer.{availability !== 'available' && ' The first time, your browser downloads a language pack.'}{' '}
          </span>
        )}
        <span id={googleNote}>The link sends this text to Google.</span>
      </p>

      <div role="status" className="text-xs text-ink-muted">
        {job?.status === 'busy' && (
          <p className="flex items-center gap-2 pt-2">
            <LoaderCircle className="size-4 shrink-0 animate-spin text-hanko" aria-hidden="true" />
            {job.needsPack && (job.loaded === null || job.loaded < 1)
              ? `Downloading the language pack…${job.loaded === null ? '' : ` ${Math.floor(job.loaded * 100)}%`}`
              : 'Translating…'}
          </p>
        )}
        {job?.status === 'done' && (
          <>
            <p className="pt-2 font-semibold">Translated on this computer</p>
            <p lang={targetLanguage} className="pt-1 text-sm leading-relaxed whitespace-pre-wrap wrap-break-word text-ink">{job.result}</p>
          </>
        )}
      </div>
      {job?.status === 'failed' && (
        <p role="alert" className="pt-2 text-xs leading-relaxed text-red-300">
          This computer could not translate it. The Google Translate link still works.
        </p>
      )}
    </section>
  );
}
