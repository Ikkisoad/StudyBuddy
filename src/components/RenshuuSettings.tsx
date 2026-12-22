import { useState, type FormEvent } from 'react';
import { ExternalLink, KeyRound } from 'lucide-react';

interface RenshuuSettingsProps {
  configured: boolean;
  onSaveKey: (key: string) => Promise<void>;
}

export function RenshuuSettings({ configured, onSaveKey }: RenshuuSettingsProps) {
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const save = async (key: string) => {
    setStatus('');
    setError('');
    try {
      await onSaveKey(key);
      setDraft('');
      setStatus(key ? 'API key saved.' : 'API key removed.');
    } catch {
      setError('Could not update the API key in this browser.');
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const key = draft.trim();
    if (!/^[\x21-\x7e]+$/.test(key)) {
      setStatus('');
      setError('Enter the API key as shown in Renshuu, without spaces.');
      return;
    }
    void save(key);
  };

  return (
    <section className="max-w-xl" aria-labelledby="renshuu-heading">
      <h2 id="renshuu-heading" className="text-2xl font-semibold tracking-tight text-ink">Renshuu</h2>
      <p className="mt-1.5 text-sm text-ink-muted">Use your Renshuu account to look up vocabulary in the reader.</p>

      <form onSubmit={submit} className="mt-6 rounded-xl border border-border-warm bg-paper p-4 sm:p-6 card-shadow">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="renshuu-api-key" className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <KeyRound className="size-4 text-hanko" aria-hidden="true" />
            API key
          </label>
          {configured && <span className="text-xs text-ink-muted">Key saved</span>}
        </div>
        <input
          id="renshuu-api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={configured ? 'Enter a replacement key' : 'Paste your read-only key'}
          aria-describedby="renshuu-key-help"
          className="mt-2.5 h-10 w-full rounded-lg border border-border-strong bg-washi px-3 text-sm text-ink placeholder:text-ink-muted focus:border-hanko focus:outline-none"
        />
        <p id="renshuu-key-help" className="mt-2.5 text-sm leading-relaxed text-ink-muted">
          In Renshuu, open <strong className="font-medium text-ink">Tools → Renshuu API</strong> and copy your read-only key.
          StudyBuddy keeps the key encrypted in this browser, sends it only to Renshuu, and leaves it out of backups.
        </p>
        <a
          href="https://www.renshuu.org/"
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-hanko hover:underline"
        >
          Open Renshuu <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={!draft.trim()}
            className="h-9 rounded-lg bg-hanko px-3.5 text-sm font-semibold text-washi hover:bg-hanko-dark disabled:opacity-40 cursor-pointer disabled:cursor-default"
          >
            Save key
          </button>
          {configured && (
            <button
              type="button"
              onClick={() => void save('')}
              className="h-9 rounded-lg border border-border-strong px-3.5 text-sm font-medium text-ink-muted hover:bg-washi hover:text-ink cursor-pointer"
            >
              Remove key
            </button>
          )}
        </div>
        {status && <p role="status" className="mt-3 text-sm text-ink-muted">{status}</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
      </form>
    </section>
  );
}
