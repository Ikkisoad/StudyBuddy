/**
 * Waits until no other tab has this book open, then keeps it for this one until `signal` aborts.
 * The reader writes whole pages, so two tabs on one book would undo each other's notes. The browser
 * lets go by itself when a tab closes.
 */
export function holdBook(pdfId: string, signal: AbortSignal, onWaiting: () => void): Promise<void> {
  if (!navigator.locks) return Promise.resolve();
  return new Promise((resolve) => {
    // Coming back to a book right away waits a moment for its last save. That needs no message.
    const waiting = window.setTimeout(onWaiting, 400);
    const released = new Promise<void>((release) => {
      signal.addEventListener('abort', () => {
        window.clearTimeout(waiting);
        release();
      }, { once: true });
    });
    navigator.locks.request(`studybuddy.book.${pdfId}`, { signal }, () => {
      window.clearTimeout(waiting);
      resolve();
      return released;
    }).catch((error) => {
      if (!signal.aborted) console.error('Could not hold the book', error);
    });
  });
}
