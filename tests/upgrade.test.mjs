// Updating the library's database, and what other open tabs are told.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

/** Leaves the app and puts a version 1 library, as the first StudyBuddy wrote it, in its place. */
async function oldLibrary(page) {
  await page.send('Page.navigate', { url: `${process.env.STUDYBUDDY_TEST_URL}src/types.ts` });
  await page.until(() => location.pathname.endsWith('types.ts') && document.readyState === 'complete');
  await page.run(async () => {
    const name = 'studybuddy-japanese-pdf';
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
    window.old = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('pdfs', { keyPath: 'id' }).createIndex('lastOpenedAt', 'lastOpenedAt');
        db.createObjectStore('pdfFiles', { keyPath: 'id' });
        db.createObjectStore('annotations', { keyPath: 'key' }).createIndex('pdfId', 'pdfId');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const data = await testTools.pdf(3, 'old.pdf').arrayBuffer();
    const stroke = { id: 's', type: 'stroke', tool: 'pen', color: '#c83226', width: 0.004, opacity: 1, createdAt: 1, points: [{ x: 0.2, y: 0.2, p: 0.5 }, { x: 0.6, y: 0.2, p: 0.5 }] };
    const tx = window.old.transaction(['pdfs', 'pdfFiles', 'annotations'], 'readwrite');
    tx.objectStore('pdfs').put({ id: 'a', title: 'Old book', fileName: 'old.pdf', fileSize: data.byteLength, pageCount: 3, lastPage: 2, maxPageReached: 2, bookmarks: [3], annotatedPages: [2], homeworkPages: [{ page: 2, done: true }], addedAt: 1, lastOpenedAt: 2 });
    tx.objectStore('pdfFiles').put({ id: 'a', data });
    tx.objectStore('annotations').put({ key: 'a:2', pdfId: 'a', pageNumber: 2, annotations: [stroke], updatedAt: 1 });
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  });
}

const contents = async (page) => {
  const [books, notes, files] = await Promise.all(['pdfs', 'annotations'].map(page.stored)
    .concat(page.run(async () => (await testTools.stored('pdfFiles')).map(({ id, data }) => [id, data.byteLength ?? data.size]))));
  return { books, notes, files };
};

test('a version 1 library is upgraded with nothing lost, and its book opens', async (t) => {
  const page = await openApp(t);
  await oldLibrary(page);
  const before = await contents(page);
  assert.equal(before.notes.length, 1);
  await page.run(() => window.old.close());
  await page.load();
  assert.deepEqual(await contents(page), before);
  assert.deepEqual(await Promise.all(['studyTime', 'tabs'].map(page.stored)), [[], []]);
  await page.openBook('Old book');
  assert.equal(await page.run(() => document.querySelector('[aria-label="Current page number"]').value), '2');
  // Opening it once stores its file in the form that can be read in parts.
  assert.equal(await page.run(async () => (await testTools.stored('pdfFiles'))[0].data instanceof Blob), true);
  assert.deepEqual((await contents(page)).files, before.files);
  await page.load();
  await page.openBook('Old book');
});

test('an update waits for an older tab, says so, and goes on when it closes', async (t) => {
  const page = await openApp(t);
  await oldLibrary(page);
  await page.run((url) => {
    const frame = document.createElement('iframe');
    frame.src = url;
    document.body.append(frame);
  }, process.env.STUDYBUDDY_TEST_URL);
  const shows = (words) => page.until((text) => document.querySelector('iframe').contentDocument.body?.innerText.includes(text), words);
  await shows('Close its other tabs to go on.');
  await page.run(() => window.old.close());
  await shows('Old book');
  assert.equal(await page.run(() => Boolean(document.querySelector('iframe').contentDocument.querySelector('[role=alert]'))), false);
});

test('a tab left open during an update lets go of the library and asks for a reload', async (t) => {
  const page = await openApp(t);
  await page.addPdf(1);
  await page.run(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('studybuddy-japanese-pdf', 1000);
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  }));
  await page.until(() => document.querySelector('[role=alert]')?.innerText.includes('Reload this one'));
  await page.shot('reload-notice');
  assert.equal((await page.stored('pdfs')).length, 1);
});
