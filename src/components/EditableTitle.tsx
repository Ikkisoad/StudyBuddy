import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

interface EditableTitleProps {
  title: string;
  onSave: (nextTitle: string) => void;
  className?: string;
  inputClassName?: string;
  /** Render the pencil button permanently instead of only on hover */
  alwaysShowEdit?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}

export const EditableTitle: React.FC<EditableTitleProps> = ({
  title,
  onSave,
  className = '',
  inputClassName = '',
  alwaysShowEdit = false,
  placeholder = 'Untitled PDF',
  ariaLabel = 'Edit PDF title',
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(title);
    }
  }, [title, editing]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = () => {
    const cleaned = draft.replace(/\s+/g, ' ').trim();
    setEditing(false);
    if (cleaned && cleaned !== title) {
      onSave(cleaned);
    } else {
      setDraft(title);
    }
  };

  const cancel = () => {
    setDraft(title);
    setEditing(false);
  };

  const stop = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
  };

  if (editing) {
    return (
      <div
        className="flex items-center gap-1 min-w-0 w-full"
        onClick={stop}
        onDoubleClick={stop}
      >
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className={`flex-1 min-w-0 bg-paper text-ink border border-hanko/60 rounded-md px-2 py-0.5 text-sm font-medium outline-none ring-2 ring-hanko/15 ${inputClassName}`}
        />
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            commit();
          }}
          title="Save title"
          aria-label="Save title"
          className="p-1 rounded-md text-hanko hover:bg-hanko/15 transition-colors shrink-0 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            cancel();
          }}
          title="Cancel"
          aria-label="Cancel editing title"
          className="p-1 rounded-md text-ink-muted hover:text-ink hover:bg-desk transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="group/title flex items-center gap-1.5 min-w-0 max-w-full">
      <span
        onDoubleClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        title={`${title} (double-click to rename)`}
        className={`truncate ${className}`}
      >
        {title}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
        title="Rename PDF"
        aria-label={ariaLabel}
        className={`p-1 rounded-md text-ink-muted hover:text-hanko hover:bg-white/8 transition-all shrink-0 cursor-pointer ${
          alwaysShowEdit
            ? 'opacity-80 hover:opacity-100'
            : 'opacity-70 sm:opacity-60 group-hover/title:opacity-100 group-hover/card:opacity-100 focus:opacity-100'
        }`}
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
