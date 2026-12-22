// CBZ files: reading the archive, and adding one as a book.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readZip } from '../src/lib/zip.ts';
import { openApp } from './app.mjs';
import { makeZip } from './zip.mjs';

const zip = (...args) => new Blob([makeZip(...args)]);
const text = async (entry) => (await entry.read()).text();

test('an archive is read, packed or not, with Japanese names of both kinds', async () => {
  const long = 'ページ'.repeat(5000);
  const entries = await readZip(zip([
    ['第1話/', ''], ['第1話/001.png', long, { deflate: true, size: Buffer.byteLength(long) }], ['b\\2.png', 'two'],
    [Buffer.from([0x96, 0x9f, 0x89, 0xe6, 0x2e, 0x70, 0x6e, 0x67]), 'manga'],
  ], 'a comment at the end'));
  assert.deepEqual(entries.map(({ path }) => path), ['第1話/001.png', 'b/2.png', '漫画.png']);
  assert.deepEqual([await text(entries[0]) === long, await text(entries[1]), await text(entries[2])], [true, 'two', 'manga']);
});

test('archives that cannot be used say why', async () => {
  await assert.rejects(readZip(new Blob(['nothing like a zip'])), /damaged/);
  await assert.rejects(readZip(new Blob([])), /damaged/);
  await assert.rejects(readZip(new Blob([makeZip([['1.png', 'one']]).subarray(0, -30)])), /damaged/);
  await assert.rejects(readZip(new Blob(['Rar!\x1a\x07\x00 and more'])), /RAR/);
  await assert.rejects(readZip(zip([['1.png', 'secret', { flags: 1 }]])), /password/);
  const [tooBig, cut, odd] = await readZip(zip([
    ['1.png', 'x'.repeat(1000), { deflate: true, size: 10 }], ['2.png', 'x', { size: 5 }], ['3.png', 'x', { method: 14 }],
  ]));
  await assert.rejects(tooBig.read());
  await assert.rejects(cut.read());
  await assert.rejects(odd.read(), /can’t read/);
});

/** Page images made in the browser, as buffers. */
const images = async (page, names) => (await page.run((all) => Promise.all(all.map(async (name) => {
  const png = await testTools.image(name, name);
  if (!name.endsWith('.webp')) return Array.from(new Uint8Array(await png.arrayBuffer()));
  const canvas = new OffscreenCanvas(350, 500);
  canvas.getContext('2d').drawImage(await createImageBitmap(png), 0, 0);
  return Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp' })).arrayBuffer()));
})), names)).map((bytes) => Buffer.from(bytes));

const choose = (page, name, bytes) => page.run((file, base64) => testTools.choose(
  document.querySelector('input[accept*="cbz"]'), [new File([Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))], file)],
), name, bytes.toString('base64'));

test('a CBZ is added like a folder, in page order, and opens', async (t) => {
  const page = await openApp(t);
  const [one, two, ten] = await images(page, ['1.png', '2.webp', '10.png']);
  const archive = makeZip([
    ['ch1/10.png', ten, { deflate: true, size: ten.length }], ['ch1/2.webp', two], ['ch1/1.png', one, { deflate: true, size: one.length }],
    ['__MACOSX/ch1/._1.png', 'junk'], ['ComicInfo.xml', '<ComicInfo/>'], ['ch1/3.png', one.subarray(0, 30), { deflate: true, size: one.length }],
  ]);
  await choose(page, 'yotsuba_vol_01.cbz', archive);
  await page.until(() => document.querySelector('[role=status][aria-live]')?.innerText.includes('Left out a page that couldn’t be read: ch1/3.png.'));
  const [book] = await page.stored('pdfs');
  assert.deepEqual([book.title, book.fileName, book.pageCount, book.sourceType], ['yotsuba vol 01', 'yotsuba_vol_01.cbz', 3, 'images']);
  assert.deepEqual(await page.run(async () => (await testTools.stored('pdfFiles'))[0].data.map(({ image }) => image.size)), [one, two, ten].map(({ length }) => length));
  await page.openBook('yotsuba vol 01');
  await page.key('ArrowRight');
  await page.until(() => document.querySelector('[data-page-number="2"] canvas')?.width > 300);
  await page.shot('cbz');
});

test('a broken, locked or empty CBZ adds nothing and says why', async (t) => {
  const page = await openApp(t);
  for (const [name, bytes, words] of [
    ['broken.cbz', Buffer.from('not a zip'), '“broken.cbz” is damaged or isn’t a CBZ.'],
    ['locked.cbz', makeZip([['1.png', 'x', { flags: 1 }]]), '“locked.cbz” is protected by a password.'],
    ['notes.cbz', makeZip([['read me.txt', 'x']]), '“notes.cbz” has no PNG, JPEG or WebP pages.'],
  ]) {
    await choose(page, name, bytes);
    await page.until((text) => document.querySelector('[role=status][aria-live]')?.innerText.includes(text), words);
  }
  assert.deepEqual(await page.stored('pdfs'), []);
});
