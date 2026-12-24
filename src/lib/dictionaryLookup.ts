/** What one search in the dictionary panel asks Renshuu for: each word, and its dictionary form. */
import { deconjugate, type Candidate } from './deconjugate.ts';
import type { DictionaryPage, DictionaryWord } from './renshuu.ts';

export const MAX_TERMS = 5;
/** Dictionary forms asked for, on top of the word as typed. */
const MAX_GUESSES = 4;

const JAPANESE_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export const isJapanese = (text: string) => JAPANESE_CHARACTER.test(text);

/**
 * The words in a search. Commas and the like always part them; spaces only between Japanese,
 * so that "wake up" stays whole.
 */
export function splitTerms(query: string): { terms: string[]; dropped: boolean } {
  const all = query.split(/[、，,;；/／。\n\r]+/).flatMap((part) => {
    const words = part.trim().split(/\s+/);
    return words.every(isJapanese) ? words : [part.trim()];
  }).map((term) => term.replace(/[！？!?]+$/, '').trim()).filter(Boolean);
  const unique = [...new Set(all)];
  return { terms: unique.slice(0, MAX_TERMS), dropped: unique.length > MAX_TERMS };
}

export interface FoundForm {
  /** The dictionary form, such as かぶる for かぶります. */
  form: string;
  words: DictionaryWord[];
}

export interface TermResult {
  term: string;
  /** Verbs and adjectives the typed word is a form of. */
  forms: FoundForm[];
  /** What Renshuu answered for the word as typed. */
  words: DictionaryWord[];
  page: number;
  totalPages: number;
  error: string;
}

const isForm = (entry: DictionaryWord, text: string) =>
  entry.spelling === text || entry.reading === text || entry.otherForms.includes(text);
/** "adverb" is not a verb. */
const inflects = (entry: DictionaryWord) => /\bverb|\badj(ective)?\b|動詞|形容詞/i.test(entry.partOfSpeech);
const takesSuru = (entry: DictionaryWord) => /\bverb|\bvs\b|suru|する/i.test(entry.partOfSpeech);

const matches = (entry: DictionaryWord, candidate: Candidate) =>
  isForm(entry, candidate.word) && (candidate.suru ? takesSuru(entry) : inflects(entry));

export type Search = (query: string) => Promise<DictionaryPage>;

/**
 * Looks up one word. `stop` says that asking again is no use (a bad key, the request limit).
 * A failure keeps what was found before it.
 */
export async function lookUpTerm(term: string, search: Search): Promise<{ result: TermResult; stop: boolean }> {
  const result: TermResult = { term, forms: [], words: [], page: 1, totalPages: 1, error: '' };
  try {
    const typed = await search(term);
    result.words = typed.words;
    result.totalPages = typed.totalPages;
    // Already a verb or adjective as typed: nothing to work out.
    if (typed.words.some((entry) => isForm(entry, term) && inflects(entry))) return { result, stop: false };

    let left = MAX_GUESSES;
    for (const group of deconjugate(term)) {
      for (const candidate of group.slice(0, left)) {
        left -= 1;
        const words = (await search(candidate.word)).words.filter((entry) => matches(entry, candidate));
        if (words.length) result.forms.push({ form: candidate.suru ? `${candidate.word}する` : candidate.word, words });
      }
      if (result.forms.length || left <= 0) break;
    }
    return { result, stop: false };
  } catch (error) {
    result.error = error instanceof Error ? error.message : 'Could not look up this word.';
    return { result, stop: (error as { stops?: boolean } | null)?.stops === true };
  }
}
