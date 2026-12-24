// The library, the reader and what they store, in a real browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

test('ink, page and homework are still there after a reload', async (t) => {
  const page = await openApp(t);
  await page.addPdf(3);
  await page.openBook();
  await page.draw([[0.2, 0.3], [0.3, 0.35], [0.4, 0.3]]);
  await page.click('Save page to homework');
  await page.click('Next page');
  await page.until(async () => (await testTools.stored('annotations')).length === 1 && (await testTools.stored('pdfs'))[0].lastPage === 2);
  await page.load();

  const [book] = await page.stored('pdfs');
  assert.deepEqual(book.annotatedPages, [1]);
  assert.deepEqual(book.homeworkPages, [{ page: 1, done: false }]);
  await page.openBook();
  assert.equal(await page.run(() => document.querySelector('[aria-label="Current page number"]').value), '2');
  await page.click('Previous page');
  await page.until(() => !testTools.button('Clear page annotations').disabled);
});

test('done homework is cleared from every book, after asking once', async (t) => {
  const page = await openApp(t);
  await page.addPdf(3, 'first_book.pdf');
  await page.addPdf(2, 'second_book.pdf');
  await page.run(async () => {
    const db = await import('/src/lib/db.ts');
    for (const book of await db.listPdfs()) {
      const first = book.fileName === 'first_book.pdf';
      await db.updateHomework(book.id, { type: 'add', pages: first ? [1, 2, 3] : [1] });
      await db.updateHomework(book.id, { type: 'set-done', page: 1, done: true });
      if (first) await db.updateHomework(book.id, { type: 'set-done', page: 3, done: true });
      // A restored book that waits for its file is cleared too.
      else await db.updatePdfMeta(book.id, { needsFile: true });
    }
  });
  await page.load();
  const homework = () => page.run(async () => (await testTools.stored('pdfs'))
    .sort((a, b) => a.fileName.localeCompare(b.fileName))
    .map((book) => book.homeworkPages.map((item) => `${item.page}${item.done ? ' done' : ''}`)));
  const before = [['1 done', '2', '3 done'], ['1 done']];
  const focused = () => page.run(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.innerText);

  await page.click('Homework');
  await page.click('Clear done pages');
  await page.until(() => document.querySelector('dialog').innerText.includes('Clear 3 done pages from the list?'));
  assert.equal(await focused(), 'Keep');
  await page.key('Enter');
  await page.until(() => testTools.button('Clear done pages'));
  assert.equal(await focused(), 'Clear done pages');
  assert.deepEqual(await homework(), before);

  // A write that fails part of the way through removes nothing.
  await page.run(() => {
    const put = IDBObjectStore.prototype.put;
    let writes = 0;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (++writes === 2) {
        this.transaction.abort();
        IDBObjectStore.prototype.put = put;
      }
      return request;
    };
  });
  await page.click('Clear done pages');
  await page.click('Clear');
  await page.until(() => document.querySelector('[role="alert"]')?.innerText.includes('none were removed'));
  assert.deepEqual(await homework(), before);

  await page.click('Clear done pages');
  await page.click('Clear');
  await page.until(() => document.querySelector('dialog').innerText.includes('0 of 1 pages done'));
  assert.equal(await focused(), 'Close homework');
  assert.equal(await page.run(() => Boolean(testTools.button('Clear done pages'))), false);
  assert.deepEqual(await homework(), [['2'], []]);

  await page.load();
  assert.deepEqual(await homework(), [['2'], []]);
  await page.click('Homework');
  assert.deepEqual(await page.run(() => [...document.querySelectorAll('dialog li')].map((item) => item.innerText.trim())), ['Page 2']);
});

test('image folder pages are in reading order', async (t) => {
  const page = await openApp(t);
  await page.run(async () => {
    const names = ['10.png', '2.png', '1.png'];
    const files = await Promise.all(names.map((name) => testTools.image(name, name)));
    testTools.choose(document.querySelector('input[webkitdirectory]'), files, names.map((name) => `my_manga/ch1/${name}`));
  });
  await page.openBook('my manga');
  const names = await page.run(async () => (await testTools.stored('pdfFiles'))[0].data.map(({ image }) => image.name));
  assert.deepEqual(names, ['1.png', '2.png', '10.png']);
});

test('hidden and broken images are left out, and the rest of the folder is added', async (t) => {
  const page = await openApp(t);
  await page.run(async () => {
    const junk = (name) => new File(['not an image'], name, { type: 'image/png' });
    const half = await testTools.image('3', '3.png');
    const files = [junk('._1.png'), junk('1.jpg'), await testTools.image('2', '2.png'), new File([half.slice(0, 40)], '0.png'), await testTools.image('4', '4.png'),
      // A PNG saved with the wrong ending is still a page.
      await testTools.image('5', '5.jpg')];
    testTools.choose(document.querySelector('input[webkitdirectory]'), files, files.map(({ name }) => `my_manga/${name}`));
  });
  await page.until(() => document.querySelector('[role=status][aria-live]')?.innerText.includes('Left out 2 pages that couldn’t be read: 0.png, 1.jpg.'));
  assert.deepEqual(await page.run(async () => (await testTools.stored('pdfFiles'))[0].data.map(({ image }) => image.name)), ['2.png', '4.png', '5.jpg']);
  const [book] = await page.stored('pdfs');
  assert.equal(book.pageCount, 3);
  assert.equal('skipped' in book, false);
});

for (const view of ['Grid view', 'List view']) {
  test(`progress can be reset in ${view.toLowerCase()}, and only after confirming`, async (t) => {
    const page = await openApp(t);
    await page.addPdf(4);
    await page.run(async () => {
      const db = await import('/src/lib/db.ts');
      const [{ id }] = await db.listPdfs();
      await db.updatePdfMeta(id, { lastPage: 4, maxPageReached: 4, bookmarks: [2], lastOpenedAt: Date.now() + 1000 });
      await db.updateHomework(id, { type: 'add', pages: [3] });
    });
    await page.load();
    await page.click(view);
    await page.click('Reset progress of test book');
    await page.shot(`reset-${view.slice(0, 4).toLowerCase()}`);
    assert.equal((await page.stored('pdfs'))[0].lastPage, 4);
    await page.click('Reset progress');
    await page.until(async () => (await testTools.stored('pdfs'))[0].lastPage === 1);
    const [book] = await page.stored('pdfs');
    assert.deepEqual([book.maxPageReached, book.bookmarks, book.homeworkPages.length], [1, [2], 1]);
    await page.click('New');
    await page.until(() => document.body.innerText.includes('test book'));
  });
}

test('PDF.js loads with the first PDF, not with the library', async (t) => {
  const page = await openApp(t);
  const loaded = () => page.run(() => performance.getEntriesByType('resource').some(({ name }) => name.includes('pdfjs-dist')));
  assert.equal(await loaded(), false);
  await page.addPdf(1);
  assert.equal(await loaded(), true);
});

test('the backup menu says when the browser may delete the library', async (t) => {
  const page = await openApp(t);
  for (const kept of [false, true]) {
    await page.run((answer) => {
      navigator.storage.persist = async () => { window.asked = true; return answer; };
    }, kept);
    await page.addPdf(kept ? 2 : 1);
    await page.until(() => window.asked);
    await page.click('Backup options');
    await page.until((answer) => document.body.innerText.includes('hasn’t promised to keep your library') === !answer, kept);
    await page.run(() => document.querySelector('.fixed.inset-0.z-40').click());
  }
});
