export type ReaderZoom = 'fit-width' | 'fit-page' | number;

export const MIN_READER_ZOOM = 0.4;
export const MAX_READER_ZOOM = 2.6;
const STORAGE_KEY = 'studybuddy.reader.zoom';

export function readReaderZoom(): ReaderZoom {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'fit-width' || saved === 'fit-page') return saved;

    const factor = Number(saved);
    if (factor >= MIN_READER_ZOOM && factor <= MAX_READER_ZOOM) return factor;
  } catch {
    // Fall back to Fit width if browser storage is unavailable.
  }
  return 'fit-width';
}

export function storeReaderZoom(zoom: ReaderZoom): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(zoom));
  } catch {
    // Keep using the in-memory zoom preference.
  }
}
