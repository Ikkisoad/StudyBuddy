// Drawing and saving in the reader.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const strokes = async (page) => (await page.stored('annotations')).flatMap(({ annotations }) => annotations);

test('every page that is loading has a turning wheel', async (t) => {
  const page = await openApp(t);
  await page.addPdf(3);
  // The overlay comes and goes quickly, so each one is looked at as it appears.
  await page.run(() => {
    window.loadingScreens = [];
    new MutationObserver(() => {
      for (const span of document.querySelectorAll('span')) {
        if (!span.textContent.startsWith('Loading page') || span.dataset.seen) continue;
        span.dataset.seen = 'yes';
        window.loadingScreens.push(span.parentElement.querySelector('.animate-spin')?.getAnimations().length ?? 0);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.openBook();
  const seen = await page.run(() => window.loadingScreens);
  assert.ok(seen.length > 0, 'a page was seen loading');
  assert.deepEqual([...new Set(seen)], [1]);
});

test('a stroke followed at once by a reload is kept', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2);
  await page.openBook();
  await page.draw([[0.2, 0.3], [0.3, 0.35], [0.4, 0.3]]);
  await page.load();
  assert.equal((await strokes(page)).length, 1);
});

test('a note is saved while it is still being typed', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2);
  await page.openBook();
  await page.key('t');
  await page.draw([[0.3, 0.3]]);
  await page.until(() => document.activeElement?.tagName === 'TEXTAREA');
  // Keys never pause for as long as the save delay.
  const saved = await page.run(async () => {
    const box = document.activeElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    for (let count = 0; count < 12; count += 1) {
      setValue.call(box, box.value + '字');
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return (await testTools.stored('annotations'))[0]?.annotations[0].text;
  });
  assert.match(saved ?? '', /字{3,}/);
});

/** Sends raw pointer events, since a pen and a palm can't be sent together through real input. */
const pointers = (page, events, surface = '[data-page-number]') => page.run((list, where) => {
  const canvas = document.querySelector(where).querySelector('canvas.pointer-events-auto');
  canvas.setPointerCapture = () => {};
  const box = canvas.getBoundingClientRect();
  for (const [who, type, x, y] of list) {
    canvas.dispatchEvent(new PointerEvent(`pointer${type}`, {
      bubbles: true, cancelable: true, pointerId: who === 'pen' ? 7 : 8, pointerType: who === 'pen' ? 'pen' : 'touch',
      button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1, pressure: 0.5,
      clientX: box.left + x * box.width, clientY: box.top + y * box.height,
    }));
  }
}, events, surface);

test('a palm on the page neither draws nor spoils the pen stroke', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2);
  await page.openBook();
  const ends = async () => (await strokes(page)).map(({ points }) => [points.length, points[0].x, points.at(-1).x].map((value) => +value.toFixed(2)));
  await pointers(page, [['pen', 'down', 0.2, 0.5], ['pen', 'move', 0.3, 0.5], ['palm', 'down', 0.8, 0.9], ['palm', 'move', 0.82, 0.9],
    ['pen', 'move', 0.4, 0.5], ['palm', 'up', 0.82, 0.9], ['pen', 'move', 0.5, 0.5], ['pen', 'up', 0.5, 0.5]]);
  await page.until(async () => (await testTools.stored('annotations')).length === 1);
  assert.deepEqual(await ends(), [[4, 0.2, 0.5]]);
  await pointers(page, [['palm', 'down', 0.8, 0.9], ['palm', 'move', 0.82, 0.9], ['pen', 'down', 0.2, 0.6], ['pen', 'move', 0.4, 0.6],
    ['palm', 'up', 0.82, 0.9], ['pen', 'up', 0.4, 0.6]]);
  await page.until(async () => (await testTools.stored('annotations'))[0].annotations.length === 2);
  assert.deepEqual((await ends())[1], [2, 0.2, 0.4]);
});

test('once a pen has been used a finger scrolls, and a button gives it back', async (t) => {
  const page = await openApp(t, { height: 500 });
  await page.addPdf(2);
  await page.openBook();
  const count = async () => (await page.stored('annotations')).reduce((sum, record) => sum + record.annotations.length, 0);
  const saved = (wanted) => page.until(async (total) => (await testTools.stored('annotations')).reduce((sum, record) => sum + record.annotations.length, 0) === total, wanted);
  const scrolled = () => page.run(() => document.querySelector('[data-page-scroller]').scrollTop);
  const swipe = [['finger', 'down', 0.5, 0.4], ['finger', 'move', 0.5, 0.3], ['finger', 'up', 0.5, 0.3]];

  await pointers(page, swipe);
  await saved(1);
  assert.equal(await page.run(() => Boolean(testTools.button('Draw with a finger'))), false, 'without a pen nothing changes');

  await pointers(page, [['pen', 'down', 0.2, 0.2], ['pen', 'move', 0.4, 0.2], ['pen', 'up', 0.4, 0.2]]);
  await saved(2);
  await pointers(page, swipe);
  assert.equal(await scrolled(), 0, 'right after the pen it is the writing hand');
  await new Promise((resolve) => setTimeout(resolve, 600));
  await pointers(page, swipe);
  const height = await page.run(() => document.querySelector('[data-page-number]').getBoundingClientRect().height);
  assert.ok(Math.abs(await scrolled() - height * 0.1) < 2, 'it scrolls as far as the finger went');
  assert.equal(await count(), 2);

  await page.load();
  await page.openBook();
  await page.click('Draw with a finger');
  await pointers(page, swipe);
  await saved(3);
});

test('a hand resting on the page does not scroll it while the pen writes on the answer sheet', async (t) => {
  const page = await openApp(t, { height: 500 });
  await page.addPdf(2);
  await page.openBook();
  const sheet = '[aria-label^="Answer sheet for"]';
  const scrolled = () => page.run(() => document.querySelector('[data-page-scroller]').scrollTop);
  const swipe = [['finger', 'down', 0.5, 0.4], ['finger', 'move', 0.5, 0.3], ['finger', 'up', 0.5, 0.3]];
  await page.click('Answer sheet');
  await page.until((where) => document.querySelector(where)?.querySelector('canvas.pointer-events-auto'), sheet);

  await pointers(page, [['pen', 'down', 0.2, 0.2], ['pen', 'move', 0.4, 0.2]], sheet);
  await new Promise((resolve) => setTimeout(resolve, 600));
  await pointers(page, swipe);
  assert.equal(await scrolled(), 0, 'the pen is still down');
  await pointers(page, [['pen', 'up', 0.4, 0.2]], sheet);
  await pointers(page, swipe);
  assert.equal(await scrolled(), 0, 'right after the pen');

  await new Promise((resolve) => setTimeout(resolve, 600));
  await pointers(page, [['finger', 'down', 0.5, 0.4]]);
  await pointers(page, [['pen', 'down', 0.2, 0.4], ['pen', 'move', 0.4, 0.4]], sheet);
  await pointers(page, [['finger', 'move', 0.5, 0.3], ['finger', 'up', 0.5, 0.3]]);
  assert.equal(await scrolled(), 0, 'a hand that landed before the pen stops scrolling');
  await pointers(page, [['pen', 'up', 0.4, 0.4]], sheet);

  await new Promise((resolve) => setTimeout(resolve, 600));
  await pointers(page, swipe);
  assert.ok(await scrolled() > 0, 'a finger scrolls again afterwards');
});

test('a big PDF is read in parts, and a file that cannot be read says so', async (t) => {
  const page = await openApp(t);
  const size = await page.run(() => {
    // 20 MB that no page uses, before the table at the file's end that PDF.js reads first.
    const small = testTools.pdf(3, 'x.pdf');
    return small.text().then((text) => {
      const cut = text.indexOf('xref\n');
      const filler = `9999 0 obj\n<< /Length ${20 * 2 ** 20} >>\nstream\n${' '.repeat(20 * 2 ** 20)}\nendstream\nendobj\n`;
      const file = new File([text.slice(0, cut), filler, text.slice(cut).replace(`startxref\n${cut}`, `startxref\n${cut + filler.length}`)], 'big.pdf');
      testTools.choose(document.querySelector('input[accept*="pdf"]'), [file]);
      return file.size;
    });
  });
  await page.until(() => document.querySelector('article'));
  await page.load();
  await page.run(() => {
    window.read = 0;
    const slice = Blob.prototype.slice;
    Blob.prototype.slice = function (begin, end) { window.read += end - begin; return slice.call(this, begin, end); };
  });
  await page.openBook('big');
  const read = await page.run(() => window.read);
  assert.ok(read > 0 && read < size / 10, `read ${read} of ${size} bytes`);

  await page.load();
  await page.run(() => { Blob.prototype.arrayBuffer = () => Promise.reject(new Error('unreadable')); });
  await page.run(() => document.querySelector('article').click());
  await page.until(() => document.body.innerText.includes('Unable to open this PDF'));
});

test('a note typed just before closing is kept, unless something newer was saved', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2);
  await page.openBook();
  await page.key('t');
  await page.draw([[0.3, 0.3]]);
  await page.until(() => document.activeElement?.tagName === 'TEXTAREA');
  await page.reloadAfter(() => document.execCommand('insertText', false, '最後の字'));
  assert.deepEqual((await strokes(page)).map(({ text }) => text), ['最後の字']);
  assert.equal(await page.run(() => Object.keys(localStorage).filter((key) => key.includes('unsaved')).length), 0);
  assert.deepEqual((await page.stored('pdfs'))[0].annotatedPages, [1]);

  // Left behind long ago by another tab.
  await page.run(async () => localStorage.setItem('studybuddy.unsaved.x', JSON.stringify({
    pdfId: (await testTools.stored('pdfs'))[0].id, at: 1000, progress: { lastPage: 2, maxPageReached: 2 }, pages: [[1, []]],
  })));
  await page.load();
  assert.equal((await strokes(page)).length, 1);
  assert.equal((await page.stored('pdfs'))[0].lastPage, 1);
});
