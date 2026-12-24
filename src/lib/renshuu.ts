const API_BASE = 'https://api.renshuu.org/v1/';

export interface DictionaryWord {
  spelling: string;
  reading: string;
  partOfSpeech: string;
  meanings: string[];
  /** Other ways of writing it, such as 穿く for 履く. */
  otherForms: string[];
}

export interface DictionaryPage {
  query: string;
  page: number;
  totalPages: number;
  words: DictionaryWord[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function textField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * A word's definitions. The API's description says a list of English strings, but some answers
 * give one string, or text under language codes. English is taken where there is a choice.
 */
export function parseDefinitions(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap(parseDefinitions);
  if (!isRecord(value)) return [];
  const languages = ['eng', 'en', 'english', ...Object.keys(value).filter((key) => /^[a-z]{3}$/.test(key))];
  for (const language of languages) {
    const found = parseDefinitions(value[language]);
    if (found.length) return found;
  }
  return [];
}

/** A lookup that failed. `stops` says that further lookups would fail the same way. */
export class RenshuuError extends Error {
  readonly stops: boolean;

  constructor(message: string, stops = false) {
    super(message);
    this.stops = stops;
  }
}

export async function searchRenshuuWords(
  key: string,
  query: string,
  page: number,
  signal: AbortSignal,
): Promise<DictionaryPage> {
  const url = new URL('word/search', API_BASE);
  url.searchParams.set('value', query);
  url.searchParams.set('pg', String(page));
  const timeout = AbortSignal.timeout(15000);
  let response: Response;

  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${key}` },
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([signal, timeout]),
    });
  } catch {
    if (timeout.aborted) throw new RenshuuError('Renshuu took too long to respond. Try again.');
    throw new RenshuuError('Could not reach Renshuu. Check your connection and try again.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new RenshuuError('Renshuu rejected the API key. Update it in the Renshuu tab.', true);
  }
  if (response.status === 429) {
    throw new RenshuuError('Renshuu’s API request limit was reached. Try again later.', true);
  }
  if (!response.ok) throw new RenshuuError('Renshuu could not complete the lookup. Try again.');

  const payload: unknown = await response.json().catch(() => null);
  if (!isRecord(payload) || !Array.isArray(payload.words)) {
    throw new RenshuuError('Renshuu returned an unexpected dictionary response. Try again.');
  }

  const words: DictionaryWord[] = [];
  for (const word of payload.words) {
    if (!isRecord(word)) continue;
    const reading = textField(word.hiragana_full);
    const spelling = textField(word.kanji_full) || reading;
    if (!spelling) continue;
    words.push({
      spelling,
      reading: reading === spelling ? '' : reading,
      partOfSpeech: textField(word.typeofspeech),
      meanings: parseDefinitions(word.def),
      otherForms: Array.isArray(word.aforms)
        ? word.aforms.map((form) => (isRecord(form) ? textField(form.term) : '')).filter(Boolean)
        : [],
    });
  }

  const totalPages = Number(payload.total_pg);
  return {
    query,
    page,
    totalPages: Number.isSafeInteger(totalPages) && totalPages >= page ? totalPages : page,
    words,
  };
}
