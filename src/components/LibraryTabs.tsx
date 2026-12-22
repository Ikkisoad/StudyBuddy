import { useRef, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type { BookTab } from '../types';

interface LibraryTabsProps {
  /** 'library', 'renshuu', or the ID of one of the user's own tabs. */
  selected: string;
  tabs: BookTab[];
  onSelect: (id: string) => void;
  onAdd: (name: string) => void;
}

export function LibraryTabs({ selected, tabs, onSelect, onAdd }: LibraryTabsProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const addButton = useRef<HTMLButtonElement>(null);
  const all = [{ id: 'library', name: 'Library' }, ...tabs, { id: 'renshuu', name: 'Renshuu' }];

  const close = () => {
    setAdding(false);
    setDraft('');
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = draft.trim();
    if (name) onAdd(name);
    close();
  };

  return (
    <div className="mx-auto flex max-w-6xl items-center gap-4 overflow-x-auto px-5 sm:px-8">
      <div
        role="tablist"
        aria-label="StudyBuddy"
        className="flex shrink-0 gap-4"
        onKeyDown={(event) => {
          const index = all.findIndex(({ id }) => id === selected);
          const next = {
            ArrowLeft: (index + all.length - 1) % all.length, ArrowRight: (index + 1) % all.length, Home: 0, End: all.length - 1,
          }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          onSelect(all[next].id);
          event.currentTarget.querySelectorAll('button')[next].focus();
        }}
      >
        {all.map(({ id, name }) => (
          <button
            key={id}
            id={`study-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={selected === id}
            aria-controls={id === 'renshuu' ? 'study-panel-renshuu' : 'study-panel-library'}
            tabIndex={selected === id ? 0 : -1}
            onClick={() => onSelect(id)}
            className={`h-9 max-w-48 truncate border-b-2 px-1.5 text-sm font-medium transition-colors cursor-pointer ${
              selected === id ? 'border-hanko text-hanko' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      {adding ? (
        <form onSubmit={submit} className="flex shrink-0 items-center gap-1.5">
          <input
            autoFocus
            value={draft}
            maxLength={40}
            placeholder="Tab name"
            aria-label="Name of the new tab"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => { if (!event.currentTarget.form?.contains(event.relatedTarget)) close(); }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
              close();
              requestAnimationFrame(() => addButton.current?.focus());
            }}
            className="h-7 w-36 rounded-md border border-hanko/60 bg-paper px-2 text-sm text-ink outline-none placeholder:text-ink-subtle"
          />
          <button type="submit" disabled={!draft.trim()} className="h-7 rounded-md bg-hanko px-2.5 text-xs font-semibold text-[#0a0a0a] disabled:opacity-40 cursor-pointer">
            Create
          </button>
        </form>
      ) : (
        <button
          ref={addButton}
          type="button"
          onClick={() => setAdding(true)}
          aria-label="Add a tab"
          title="Add a tab for some of your books"
          className="grid size-7 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-paper hover:text-ink cursor-pointer"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
