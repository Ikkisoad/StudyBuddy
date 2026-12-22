// Keeps the Renshuu API key encrypted. The key that locks it is made by the browser and can be used
// by this app but never read out, so neither storage nor a backup ever holds the API key as text.
// It lives in its own small database, away from the library.

const DB_NAME = 'studybuddy-secrets';
const STORE = 'secrets';
const RECORD = 'renshuu';
/** Where versions before December 2026 kept the key as plain text. */
const PLAIN_TEXT_STORAGE = 'studybuddy.renshuu.api-key';

interface LockedKey {
  lock: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

async function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = use(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Saves the key, or removes it when given an empty one. */
export async function storeRenshuuKey(key: string): Promise<void> {
  if (key) {
    const lock = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, new TextEncoder().encode(key));
    await withStore('readwrite', (store) => store.put({ lock, iv, data } satisfies LockedKey, RECORD));
  } else {
    await withStore('readwrite', (store) => store.delete(RECORD));
  }
  window.localStorage.removeItem(PLAIN_TEXT_STORAGE);
}

export async function loadRenshuuKey(): Promise<string> {
  const plain = window.localStorage.getItem(PLAIN_TEXT_STORAGE);
  if (plain) {
    await storeRenshuuKey(plain);
    return plain;
  }
  const locked = await withStore<LockedKey | undefined>('readonly', (store) => store.get(RECORD));
  if (!locked) return '';
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: locked.iv }, locked.lock, locked.data));
}
