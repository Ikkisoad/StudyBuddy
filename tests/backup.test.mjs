// Backup and restore. A restore must bring everything back, or change nothing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkStudyBackup, findSameFile, mergeTabs } from '../src/lib/backup.ts';
import { openApp } from './app.mjs';

const toast = (page, words) => page.until((text) => document.querySelector('[role=status][aria-live]')?.innerText.includes(text), words);

const restoreFile = (page, content) => page.run((text) => testTools.choose(
  document.querySelector('input[accept*="json"]'), [new File([text], 'backup.json', { type: 'application/json' })],
), typeof content === 'string' ? content : JSON.stringify(content));

/** A book with ink on page 1 and on its answer sheet, a bookmark, homework, a new title, stopped at page 3. */
async function studiedBook(page) {
  await page.addPdf(5);
  return page.run(async () => {
    const db = await import('/src/lib/db.ts');
    const [{ id }] = await db.listPdfs();
    const stroke = { id: 's', type: 'stroke', tool: 'pen', color: '#c83226', width: 0.003, opacity: 1, createdAt: 1, points: [{ x: 0.1, y: 0.1, p: 0.5 }, { x: 0.3, y: 0.2, p: 0.5 }] };
    const note = { id: 'n', type: 'text', x: 0.2, y: 0.5, text: '練習', color: '#1c1917', fontSize: 0.022, createdAt: 1, updatedAt: 1 };
    await db.saveAnnotations(id, new Map([[1, [stroke, note]], ['answer:2', [stroke]]]));
    await db.updatePdfMeta(id, { title: '私の教科書', lastPage: 3, maxPageReached: 4, bookmarks: [2] });
    await db.updateHomework(id, { type: 'add', pages: [1, 2] });
    await db.updateHomework(id, { type: 'set-done', page: 1, done: true });
    return JSON.parse(JSON.stringify(await db.exportStudyBackup()));
  });
}

async function assertStudiedBook(page, backup) {
  const books = await page.stored('pdfs');
  assert.equal(books.length, 1);
  const [book] = books;
  assert.equal(book.title, '私の教科書');
  assert.deepEqual([book.lastPage, book.maxPageReached, book.bookmarks, book.annotatedPages], [3, 4, [2], [1, 2]]);
  const [{ doneAt }] = backup.pdfs[0].homeworkPages;
  assert.equal(typeof doneAt, 'number');
  assert.deepEqual(book.homeworkPages, [{ page: 1, done: true, doneAt }, { page: 2, done: false }]);
  const pages = await page.stored('annotations');
  assert.deepEqual(pages.map(({ key, pdfId, annotations }) => [key, pdfId, annotations.length]).sort(),
    [[`${book.id}:1`, book.id, 2], [`${book.id}:answer:2`, book.id, 1]]);
  return book;
}

test('a backup restores after the book was removed and added again', async (t) => {
  const page = await openApp(t);
  const backup = await studiedBook(page);
  await page.run((id) => import('/src/lib/db.ts').then((db) => db.deletePdf(id)), backup.pdfs[0].id);
  await page.load();
  await page.addPdf(5, 'renamed_since.pdf');
  await restoreFile(page, backup);
  await toast(page, 'Restored 1 book and 2 annotated pages.');
  assert.equal((await assertStudiedBook(page, backup)).needsFile, undefined);
  await page.openBook('私の教科書');
});

test('in a new browser, a restored book waits for its file', async (t) => {
  const backup = await studiedBook(await openApp(t));
  const page = await openApp(t);
  await restoreFile(page, backup);
  await toast(page, '1 needs its file');
  assert.equal((await assertStudiedBook(page, backup)).needsFile, true);
  assert.match(await page.run(() => document.querySelector('article').innerText), /File needed/);
  await page.shot('file-needed');

  await page.run(() => testTools.choose(document.querySelector('input[accept*="pdf"]'), [testTools.pdf(4, 'another.pdf')]));
  await page.until(() => document.querySelectorAll('article').length === 2);
  await page.run(() => testTools.choose(document.querySelector('input[accept*="pdf"]'), [testTools.pdf(5, 'test_book.pdf')]));
  await toast(page, 'notes and progress from your backup are back');
  const books = await page.stored('pdfs');
  assert.equal(books.length, 2, 'the file joins the book that was waiting');
  await page.run((id) => import('/src/lib/db.ts').then((db) => db.deletePdf(id)), books.find((book) => book.pageCount === 4).id);
  assert.equal((await assertStudiedBook(page, backup)).needsFile, undefined);
  await page.load();
  await page.openBook('私の教科書');
});

test('restoring puts back what the backup holds and lists newer pages too', async (t) => {
  const page = await openApp(t);
  const backup = await studiedBook(page);
  await page.run(async (id) => {
    const db = await import('/src/lib/db.ts');
    const [first] = (await db.getAllAnnotationsForPdf(id)).get(1);
    await db.saveAnnotations(id, new Map([[1, [first]], [5, [first]]]));
  }, backup.pdfs[0].id);
  await restoreFile(page, backup);
  await toast(page, 'Restored');
  const [book] = await page.stored('pdfs');
  assert.deepEqual(book.annotatedPages, [1, 2, 5]);
  assert.equal((await page.stored('annotations')).find(({ pageNumber }) => pageNumber === 1).annotations.length, 2);
});

test('a damaged backup changes nothing', async (t) => {
  const page = await openApp(t);
  const backup = await studiedBook(page);
  const before = [await page.stored('pdfs'), await page.stored('annotations')];
  const damaged = structuredClone(backup);
  damaged.pdfs[0].title = 'Half restored';
  damaged.annotations[1].annotations[0].points = null;
  for (const content of [damaged, JSON.stringify(backup).slice(0, -20), 'null']) {
    await restoreFile(page, content);
    await toast(page, 'Nothing was changed');
    assert.deepEqual([await page.stored('pdfs'), await page.stored('annotations')], before);
  }
});

test('every damaged part of a backup is noticed', () => {
  const book = { id: 'a', title: 'A', fileName: 'a.pdf', fileSize: 1, pageCount: 2, lastPage: 1, addedAt: 1, lastOpenedAt: 1 };
  const good = { version: 1, exportedAt: 1, pdfs: [book], annotations: [{ key: 'a:1', pdfId: 'a', pageNumber: 1, annotations: [], updatedAt: 1 }] };
  assert.equal(checkStudyBackup(good), good, 'fields added later are optional');
  checkStudyBackup({ ...good, pdfs: [{ ...book, homeworkPages: [{ page: 1, done: false }, { page: 2, done: true, ms: 0 }] }] });
  for (const change of [{ version: 2 }, { pdfs: [null] }, { pdfs: [{ ...book, title: 3 }] }, { pdfs: [{ ...book, bookmarks: 'x' }] },
    { pdfs: [{ ...book, homeworkPages: [{ page: 1 }] }] }, ...[-1, '5', null].map((ms) => ({ pdfs: [{ ...book, homeworkPages: [{ page: 1, done: false, ms }] }] })), { pdfs: [{ ...book, tabId: 1 }] }, { tabs: [{ id: 'm', order: 0 }] }, { tabs: {} }, { studyTime: [{ day: 'today', pdfId: 'a', ms: 1 }] }, { studyTime: [{ day: '2026-12-21', pdfId: 'a', ms: -1 }] }, { annotations: undefined }, { annotations: [{ pdfId: 'a', pageNumber: 'answer:x', annotations: [] }] }]) {
    assert.throws(() => checkStudyBackup({ ...good, ...change }), /Invalid/, JSON.stringify(change));
  }
});

test('the same file is known by size and pages, then by name', () => {
  const file = { fileName: 'a.pdf', fileSize: 10, pageCount: 2 };
  assert.equal(findSameFile(file, [{ ...file, pageCount: 3 }, { ...file, fileSize: 11 }, { ...file, sourceType: 'images' }]), undefined);
  const copies = [{ ...file, fileName: 'b.pdf' }, { ...file, sourceType: 'pdf' }];
  assert.equal(findSameFile(file, copies), copies[1]);
});

test('tabs from a backup join the ones here by ID, then by name', () => {
  const here = [{ id: 'a', name: 'Manga', order: 0 }, { id: 'b', name: 'Mine', order: 1 }, { id: 'c', name: 'Old name', order: 2 }];
  const { tabs, ids } = mergeTabs(here, [{ id: 'x', name: 'Manga', order: 5 }, { id: 'c', name: 'Grammar', order: 1 }, { id: 'y', name: 'New', order: 7 }]);
  assert.deepEqual(tabs.map(({ id, name }) => `${id} ${name}`), ['c Grammar', 'a Manga', 'y New', 'b Mine']);
  assert.deepEqual(tabs.map(({ order }) => order), [0, 1, 2, 3]);
  assert.deepEqual([...ids], [['c', 'c'], ['x', 'a'], ['y', 'y']]);
});
