// Continuous scroll.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const canvasMegabytes = (page) => page.run(() =>
  [...document.querySelectorAll('canvas')].reduce((total, canvas) => total + canvas.width * canvas.height * 4, 0) / 2 ** 20);

test('closing at once keeps the page you scrolled to', async (t) => {
  const page = await openApp(t);
  await page.addPdf(6);
  await page.openBook();
  await page.click('Switch to continuous scroll');
  await page.until(() => document.querySelectorAll('[data-page-number]').length === 6);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await page.reloadAfter(async () => {
    document.querySelector('[data-page-number="4"]').scrollIntoView();
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
  assert.equal((await page.stored('pdfs'))[0].lastPage, 4);
});

test('a jump made while the reader is still settling on its page is followed', async (t) => {
  const page = await openApp(t);
  await page.addPdf(12);
  await page.openBook();
  await page.click('Switch to continuous scroll');
  await page.run(async () => {
    while (document.querySelectorAll('[data-page-number]').length < 12) await new Promise(requestAnimationFrame);
    // The reader has scrolled to its page by the next frames, and is not listening yet.
    for (let frame = 0; frame < 2; frame += 1) await new Promise(requestAnimationFrame);
    document.querySelector('[data-page-number="9"]').scrollIntoView();
  });
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(await page.run(() => document.querySelector('[aria-label="Current page number"]').value), '9');
});

test('continuous scroll of a long PDF stays small, and still tracks pages and ink', async (t) => {
  const page = await openApp(t);
  await page.addPdf(200);
  await page.openBook();
  await page.draw([[0.2, 0.3], [0.4, 0.3]]);
  await page.click('Switch to continuous scroll');
  await page.until(() => document.querySelectorAll('[data-page-number]').length === 200);
  await new Promise((resolve) => setTimeout(resolve, 300)); // The reader settles on its page first.
  let most = 0;
  for (const target of [20, 60, 61, 62, 120, 199]) {
    await page.run((number) => document.querySelector(`[data-page-number="${number}"]`).scrollIntoView(), target);
    await page.until((number) => document.querySelector('[aria-label="Current page number"]').value === String(number) &&
      document.querySelectorAll(`[data-page-number="${number}"] canvas`).length > 0, target);
    most = Math.max(most, await canvasMegabytes(page));
  }
  assert.ok(most < 100, `${Math.round(most)} MB of canvas`);
  await page.run(() => document.querySelector('[data-page-number="1"]').scrollIntoView());
  await page.until(() => {
    const ink = document.querySelectorAll('[data-page-number="1"] canvas')[1];
    return ink && ink.getContext('2d').getImageData(0, 0, ink.width, ink.height).data.some((value) => value > 0);
  });
  t.diagnostic(`${Math.round(most)} MB of canvas at most`);
});
