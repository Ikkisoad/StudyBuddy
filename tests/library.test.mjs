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
