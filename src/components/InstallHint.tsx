import { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import type { InstallWay } from '../lib/installedApp';

const DISMISSED_KEY = 'studybuddy.installHint.dismissed';

function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === 'yes';
  } catch {
    return false;
  }
}

/** On a phone or tablet, says once that StudyBuddy can be added to the Home screen. */
export function InstallHint({ way, onInstall }: { way: InstallWay; onInstall: () => void }) {
  const [dismissed, setDismissed] = useState(wasDismissed);
  if (!way || dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_KEY, 'yes');
    } catch {
      // It comes back next time.
    }
  };

  return (
    <aside aria-label="Add StudyBuddy to your Home screen" className="mb-6 hidden items-start gap-3 rounded-xl border border-border-warm bg-paper p-3 text-sm pointer-coarse:flex">
      <Smartphone className="mt-0.5 size-5 shrink-0 text-hanko" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {way === 'ask' ? (
          <>
            <p>Add StudyBuddy to your Home screen to open it like an app, even offline.</p>
            <button type="button" onClick={onInstall} className="mt-2 rounded-lg bg-hanko px-3 py-1.5 text-xs font-semibold text-[#0a0a0a] cursor-pointer">Install</button>
          </>
        ) : (
          <p>
            To use StudyBuddy as an app, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Do it before
            adding books: that app has its own library, separate from Safari’s.
          </p>
        )}
      </div>
      <button type="button" onClick={dismiss} aria-label="Hide this tip" title="Hide this tip" className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-washi hover:text-ink cursor-pointer">
        <X className="size-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
