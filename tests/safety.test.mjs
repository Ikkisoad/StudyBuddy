// Notes, books and backups that must not be lost, and failures that must be said.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const says = (page, text) => page.until((wanted) => document.body.innerText.includes(wanted), text);
const marks = async (page) => (await page.stored('annotations')).flatMap((record) => record.annotations);

/** Places a note at the middle of the page and finishes it. */
async function writeNote(page, text) {
  await page.key('t');
  await page.draw([[0.4, 0.4]]);
  await page.until(() => document.activeElement?.tagName === 'TEXTAREA');
  await page.send('Input.insertText', { text });
  await page.key('Escape');
  await page.until(async () => (await testTools.stored('annotations')).length === 1);
}

test('a book open in another tab waits, then opens with what was written there', async (t) => {
  const page = await openApp(t);
  await page.addPdf(3);
  // Stands in for the other tab: locks are shared by every tab of the same address.
  await page.run(async () => {
    const [{ id }] = await testTools.stored('pdfs');
    await new Promise((held) => {
      void navigator.locks.request(`studybuddy.book.${id}`, () => { held(); return new Promise((free) => { window.closeOther = free; }); });
    });
    document.querySelector('article').click();
  });
  await says(page, 'open in another StudyBuddy tab');
  // A wheel turns for as long as it waits.
  assert.equal(await page.run(() => document.querySelector('[role="status"] .animate-spin')?.getAnimations().length), 1);
  await page.click('Back to Library');
  await page.until(() => document.querySelector('article'));
  await page.run(() => document.querySelector('article').click());
  await says(page, 'open in another StudyBuddy tab');
  // While it waits, nothing here may write over what the other tab does.
  assert.equal(await page.run(() => testTools.button('Bookmark this page').disabled), true);
  await page.key('End');
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal((await page.stored('pdfs'))[0].lastPage, 1);
  await page.run(async () => {
    const db = await import('/src/lib/db.ts');
    const [{ id }] = await testTools.stored('pdfs');
    await db.updatePdfMeta(id, { bookmarks: [2], lastPage: 2 });
    await db.saveAnnotations(id, new Map([[2, [{ id: 'n', type: 'text', x: 0.5, y: 0.5, text: '別のタブ', color: '#000000', fontSize: 0.02, createdAt: 1, updatedAt: 1 }]]]));
    window.closeOther();
  });
  await says(page, '別のタブ');
  assert.equal(await page.run(() => Boolean(testTools.button('Remove bookmark'))), true, 'page 2, with its bookmark');
  await page.key('p');
  await page.draw([[0.2, 0.2], [0.3, 0.2]]);
  await page.until(async () => (await testTools.stored('annotations'))[0].annotations.length === 2);
});

test('a stroke that starts beside a note draws, and does not delete the note', async (t) => {
  const page = await openApp(t);
  await page.addPdf(1);
  await page.openBook();
  await writeNote(page, '大事なメモ');
  await page.key('p');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  // Along the row of hidden buttons above the note.
  const at = await page.run(() => {
    const note = document.querySelector('[data-note-text-id]').parentElement.getBoundingClientRect();
    const paper = document.querySelector('[data-page-number]').getBoundingClientRect();
    return [12, 32].map((x) => [(note.left + x - paper.left) / paper.width, (note.top - 12 - paper.top) / paper.height]);
  });
  await page.draw([at[1], at[0]]);
  await page.until(async () => (await testTools.stored('annotations'))[0].annotations.length === 2);
  assert.deepEqual((await marks(page)).map(({ type }) => type), ['text', 'stroke']);

  // Pointing at the note shows them, and then they work.
  await page.key('v');
  const point = (selector) => page.run((name) => { const box = document.querySelector(name).getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; }, selector);
  const text = await point('[data-note-text-id]');
  const bin = await point('[aria-label="Delete note"]');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...text });
  for (let step = 1; step <= 20; step += 1) {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: text.x + (bin.x - text.x) * step / 20, y: text.y + (bin.y - text.y) * step / 20 });
  }
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...bin, button: 'left', buttons: 1, clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...bin, button: 'left', clickCount: 1 });
  await page.until(async () => (await testTools.stored('annotations'))[0].annotations.length === 1);
});

test('a note can be edited and deleted from the keyboard, and a dialog gives the focus back', async (t) => {
  const page = await openApp(t);
  await page.addPdf(1);
  await page.openBook();
  await writeNote(page, '一');
  await page.key('v');
  await page.run(() => document.querySelector('[data-note-text-id]').focus());
  await page.key('Enter');
  await page.until(() => document.activeElement?.tagName === 'TEXTAREA');
  await page.send('Input.insertText', { text: '二' });
  await page.key('Escape');
  await page.until(async () => (await testTools.stored('annotations'))[0].annotations[0].text.includes('二'));
  assert.equal((await marks(page))[0].text.includes('\n'), false);
  await page.run(() => document.querySelector('[aria-label="Delete note"]').focus());
  await page.key('Enter');
  await page.until(async () => (await testTools.stored('annotations')).length === 0);

  await page.run(() => testTools.button('Homework').focus());
  await page.key('Enter');
  await page.until(() => document.querySelector('dialog[open]'));
  await page.key('Escape');
  await page.until(() => !document.querySelector('dialog') && document.activeElement?.getAttribute('aria-label') === 'Homework');
});

test('a PDF with no pages is refused, and one from before does not spoil the backup', async (t) => {
  const page = await openApp(t);
  await page.run(() => testTools.choose(document.querySelector('input[accept*="pdf"]'), [testTools.pdf(0, 'empty.pdf')]));
  await says(page, 'Could not import "empty.pdf"');
  assert.deepEqual(await page.stored('pdfs'), []);
  await page.addPdf(1);
  const books = await page.run(async () => {
    const db = await import('/src/lib/db.ts');
    await db.updatePdfMeta((await testTools.stored('pdfs'))[0].id, { pageCount: 0 });
    return (await db.importStudyBackup(JSON.parse(JSON.stringify(await db.exportStudyBackup())))).books;
  });
  assert.equal(books, 1);
});

test('a full disk does not keep a book from opening, or pass for a damaged PDF', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2);
  await page.run(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.openBook();
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(await page.run(() => Boolean(document.querySelector('[data-page-number] canvas'))), true);
});

test('what cannot be saved is said, and a good backup is not called damaged', async (t) => {
  const page = await openApp(t);
  await page.addPdf(1);
  const backup = await page.run(async () => JSON.stringify(await (await import('/src/lib/db.ts')).exportStudyBackup()));
  await page.openBook();
  await page.run(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.click('Bookmark this page');
  await says(page, 'Could not save the bookmark.');
  assert.equal(await page.run(() => Boolean(testTools.button('Bookmark this page'))), true, 'it does not look saved');
  await page.click('Back to Library');
  await page.until(() => document.querySelector('input[accept*="json"]'));
  await page.run((text) => testTools.choose(document.querySelector('input[accept*="json"]'), [new File([text], 'backup.json')]), backup);
  await says(page, 'The backup is fine, but it could not be saved');
});
