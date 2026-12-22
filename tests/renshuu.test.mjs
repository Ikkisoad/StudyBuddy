// The Renshuu key and lookups. Nothing here reaches Renshuu: the key is made up and fetch is replaced.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const KEY = 'MADE-UP-KEY-0123456789';

/** Everything the browser stores for the app, as text. */
const everythingStored = (page) => page.run(async () => {
  const seen = [JSON.stringify(localStorage)];
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise((resolve) => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result); });
    for (const store of db.objectStoreNames) {
      const all = await new Promise((resolve) => { const request = db.transaction(store).objectStore(store).getAll(); request.onsuccess = () => resolve(request.result); });
      seen.push(JSON.stringify(all, (_, value) => value instanceof ArrayBuffer || ArrayBuffer.isView(value)
        ? new TextDecoder('latin1').decode(value) : value));
    }
    db.close();
  }
  return seen.join('\n');
});

const fakeRenshuu = (page) => page.run(() => {
  window.fetch = async (url, options) => {
    window.asked = { url: String(url), key: options.headers.Authorization };
    return new Response(JSON.stringify({ total_pg: 1, words: [{ kanji_full: '猫', hiragana_full: 'ねこ', typeofspeech: 'noun', def: ['cat'] }] }));
  };
});

test('the key is kept encrypted, survives a reload and stays out of backups', async (t) => {
  const page = await openApp(t);
  await page.addPdf(1);
  await page.run(() => document.querySelector('#study-tab-renshuu').click());
  await page.until(() => document.querySelector('#renshuu-api-key'));
  await page.run(() => document.querySelector('#renshuu-api-key').focus());
  await page.send('Input.insertText', { text: KEY });
  await page.click('Save key');
  await page.until(() => document.body.innerText.includes('API key saved.'));
  await page.load();
  assert.equal((await everythingStored(page)).includes(KEY), false);
  const backup = await page.run(() => import('/src/lib/db.ts').then((db) => db.exportStudyBackup()).then(JSON.stringify));
  assert.doesNotMatch(backup, /renshuu|MADE-UP/i);
  assert.equal(await page.run(() => import('/src/lib/renshuuKey.ts').then((keys) => keys.loadRenshuuKey())), KEY);

  await fakeRenshuu(page);
  await page.openBook();
  await page.click('Dictionary');
  await page.until(() => document.querySelector('#reader-dictionary input'));
  await page.run(() => document.querySelector('#reader-dictionary input').focus());
  await page.send('Input.insertText', { text: 'ねこ' });
  await page.key('Enter');
  await page.until(() => document.querySelector('#reader-dictionary').innerText.includes('cat'));
  const asked = await page.run(() => window.asked);
  assert.equal(asked.key, `Bearer ${KEY}`);
  assert.equal(new URL(asked.url).host, 'api.renshuu.org');
});

test('a key saved by an older version is locked away, and can be removed', async (t) => {
  const page = await openApp(t);
  await page.run((key) => localStorage.setItem('studybuddy.renshuu.api-key', key), KEY);
  await page.load();
  await page.run(() => document.querySelector('#study-tab-renshuu').click());
  await page.until(() => document.body.innerText.includes('Key saved'));
  assert.equal((await everythingStored(page)).includes(KEY), false);
  await page.click('Remove key');
  await page.until(() => document.body.innerText.includes('API key removed.'));
  await page.load();
  assert.equal(await page.run(() => import('/src/lib/renshuuKey.ts').then((keys) => keys.loadRenshuuKey())), '');
});
