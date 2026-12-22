// A closing page can't wait for the database, but it can still write to localStorage. What was not
// saved yet is left there, and is saved the next time StudyBuddy starts.
import type { Annotation, AnnotationPage } from '../types';
import { createId } from './format';

const PREFIX = 'studybuddy.unsaved.';

export interface UnsavedWork {
  pdfId: string;
  /** When the page closed. Anything saved later than this is newer and wins. */
  at: number;
  progress?: { lastPage: number; maxPageReached: number };
  pages: Array<[AnnotationPage, Annotation[]]>;
}

export function leaveUnsaved(work: UnsavedWork): void {
  try {
    window.localStorage.setItem(PREFIX + createId(), JSON.stringify(work));
  } catch (error) {
    console.error('Could not keep the last changes', error);
  }
}

/** Saves what closed pages left. Work that fails to save stays for the next start. */
export async function saveLeftWork(save: (work: UnsavedWork) => Promise<void>): Promise<void> {
  for (const key of Object.keys(window.localStorage).filter((name) => name.startsWith(PREFIX))) {
    try {
      await save(JSON.parse(window.localStorage.getItem(key) ?? '') as UnsavedWork);
      window.localStorage.removeItem(key);
    } catch (error) {
      console.error('Could not save the last changes', error);
    }
  }
}
