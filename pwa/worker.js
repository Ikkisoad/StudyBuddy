// StudyBuddy's service worker: keeps the app's own files so it opens without a connection.
// The build fills in the list below (see plugin.mjs). Books and notes are never here: they are in
// IndexedDB, which this doesn't touch.
const FILES = new Map(__FILES__);
const CACHE = 'studybuddy-files';
const SCOPE = self.registration.scope;

/** A file is kept under its address and its content's fingerprint, so an update can't mix with the old version. */
const keyFor = (path) => `${SCOPE}${path}?kept=${FILES.get(path)}`;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // An update only fetches what changed. If anything is missing, the version before stays.
    await Promise.all([...FILES.keys()].map(async (path) => {
      if (await cache.match(keyFor(path))) return;
      const response = await fetch(SCOPE + path, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
      await cache.put(keyFor(path), response);
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const wanted = new Set([...FILES.keys()].map(keyFor));
    for (const { url } of await cache.keys()) {
      if (!wanted.has(url)) await cache.delete(url);
    }
  })());
});

// The page asks for this when "Update" is pressed. Otherwise a new version waits until StudyBuddy is closed.
self.addEventListener('message', (event) => {
  if (event.data === 'update') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const address = request.url.split(/[?#]/)[0];
  // Everything that isn't one of the app's own files goes out as if this weren't here.
  if (request.method !== 'GET' || !address.startsWith(SCOPE)) return;
  const path = decodeURI(address.slice(SCOPE.length)).replace(/^index\.html$/, '');
  if (!FILES.has(path)) return;
  event.respondWith((async () =>
    await (await caches.open(CACHE)).match(keyFor(path)) ?? fetch(request)
  )());
});
