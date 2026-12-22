// StudyBuddy as an app on the phone: offline use, updates, and adding it to the Home screen.
// Only a built copy does this. `npm run dev` never does, so the owner's library at localhost:5173
// always runs the code that is on disk.

interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** How this phone or browser can add the app: by asking, by hand on an iPhone or iPad, or not (or already done). */
export type InstallWay = 'ask' | 'by-hand' | null;

const UPDATE_CHECK_MS = 60 * 60 * 1000;
let promptEvent: InstallPromptEvent | null = null;

function installWay(): InstallWay {
  const isInstalled = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as { standalone?: boolean }).standalone === true;
  if (!import.meta.env.PROD || isInstalled) return null;
  if (promptEvent) return 'ask';
  const isApple = /iPhone|iPad/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return isApple ? 'by-hand' : null;
}

export function watchInstallWay(listener: (way: InstallWay) => void): () => void {
  const onPrompt = (event: Event) => {
    if (!import.meta.env.PROD) return;
    event.preventDefault();
    promptEvent = event as InstallPromptEvent;
    listener(installWay());
  };
  const onInstalled = () => {
    promptEvent = null;
    listener(null);
  };
  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
  listener(installWay());
  return () => {
    window.removeEventListener('beforeinstallprompt', onPrompt);
    window.removeEventListener('appinstalled', onInstalled);
  };
}

/** The browser's own question. It can be asked once, so the way to install is gone afterwards. */
export async function askToInstall(): Promise<void> {
  const event = promptEvent;
  promptEvent = null;
  await event?.prompt();
}

/** Keeps the app for offline use, and says when a newer version has been fetched and waits. */
export function keepForOffline(onUpdateReady: (update: () => void) => void): () => void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return () => {};
  const stop = new AbortController();
  const { signal } = stop;
  const { serviceWorker } = navigator;
  let hadWorker = Boolean(serviceWorker.controller);
  // A page of the old version can't go on once the new one has taken over: its files are gone.
  serviceWorker.addEventListener('controllerchange', () => {
    if (hadWorker) window.location.reload();
    hadWorker = true;
  }, { signal });

  serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((registration) => {
    if (signal.aborted) return;
    const offer = () => {
      const { waiting } = registration;
      if (waiting && registration.active) onUpdateReady(() => {
        // A first visit isn't run by the worker yet, so nothing would tell this page to reload.
        if (!serviceWorker.controller) {
          waiting.addEventListener('statechange', () => {
            if (waiting.state === 'activated') window.location.reload();
          }, { signal });
        }
        waiting.postMessage('update');
      });
    };
    const follow = () => registration.installing?.addEventListener('statechange', offer, { signal });
    offer();
    follow();
    registration.addEventListener('updatefound', follow, { signal });
    // An app on the Home screen can stay open for days, and browsers only look when a page loads.
    let checkedAt = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - checkedAt < UPDATE_CHECK_MS) return;
      checkedAt = Date.now();
      registration.update().catch(() => {});
    }, { signal });
  }).catch((error) => console.error('StudyBuddy could not be kept for offline use', error));
  return () => stop.abort();
}
