const API_BASE = 'https://api.renshuu.org/v1/';
const API_KEY_STORAGE = 'studybuddy.renshuu.api-key';

export interface DictionaryWord {
  spelling: string;
  reading: string;
  partOfSpeech: string;
  meanings: string[];
}

export interface DictionaryPage {
  query: string;
  page: number;
  totalPages: number;
  words: DictionaryWord[];
}

export function readRenshuuKey(): string {
  try {
    return window.localStorage.getItem(API_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function storeRenshuuKey(key: string): void {
  if (key) window.localStorage.setItem(API_KEY_STORAGE, key);
  else window.localStorage.removeItem(API_KEY_STORAGE);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function textField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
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
    if (timeout.aborted) throw new Error('Renshuu took too long to respond. Try again.');
    throw new Error('Could not reach Renshuu. Check your connection and try again.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error('Renshuu rejected the API key. Update it in the Renshuu tab.');
  }
  if (response.status === 429) {
    throw new Error('Renshuu’s API request limit was reached. Try again later.');
  }
  if (!response.ok) throw new Error('Renshuu could not complete the lookup. Try again.');

  const payload: unknown = await response.json().catch(() => null);
  if (!isRecord(payload) || !Array.isArray(payload.words)) {
    throw new Error('Renshuu returned an unexpected dictionary response. Try again.');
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
      meanings: Array.isArray(word.def) ? word.def.map(textField).filter(Boolean) : [],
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
