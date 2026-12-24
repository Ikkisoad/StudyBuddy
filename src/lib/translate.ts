/**
 * Translating the dictionary's text: on this computer with the browser's Translator API (Chrome
 * and Edge on desktop), where no text leaves it, or in Google Translate, by a link the reader opens.
 */
import { isJapanese } from './dictionaryLookup.ts';

export interface LanguagePair {
  sourceLanguage: 'ja' | 'en';
  targetLanguage: 'ja' | 'en';
}

export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface Translator {
  translate: (text: string) => Promise<string>;
  destroy: () => void;
}

/** The part of the browser's API used here; TypeScript doesn't know it yet. */
interface TranslatorApi {
  availability: (pair: LanguagePair) => Promise<Availability>;
  create: (options: LanguagePair & { monitor: (monitor: EventTarget) => void }) => Promise<Translator>;
}

const api = () => (globalThis as { Translator?: TranslatorApi }).Translator;

/** Japanese goes to English; anything else is taken for English. */
export const languagesFor = (text: string): LanguagePair =>
  isJapanese(text) ? { sourceLanguage: 'ja', targetLanguage: 'en' } : { sourceLanguage: 'en', targetLanguage: 'ja' };

export const googleTranslateUrl = (text: string) => {
  const { sourceLanguage, targetLanguage } = languagesFor(text);
  return `https://translate.google.com/?sl=${sourceLanguage}&tl=${targetLanguage}&op=translate&text=${encodeURIComponent(text)}`;
};

export async function availabilityOnComputer(pair: LanguagePair): Promise<Availability> {
  try {
    return (await api()?.availability(pair)) ?? 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/**
 * Call it straight from a press: the browser only fetches a language pack right after one.
 * `onDownload` is told how much of the pack is here, from 0 to 1.
 */
export async function translateOnComputer(pair: LanguagePair, text: string, onDownload: (loaded: number) => void): Promise<string> {
  const translator = await api()!.create({
    ...pair,
    monitor: (monitor) => monitor.addEventListener('downloadprogress', (event) => onDownload((event as ProgressEvent).loaded)),
  });
  try {
    return await translator.translate(text);
  } finally {
    translator.destroy();
  }
}
