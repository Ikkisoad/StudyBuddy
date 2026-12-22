// Continuous scroll.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const canvasMegabytes = (page) => page.run(() =>
  [...document.querySelectorAll('canvas')].reduce((total, canvas) => total + canvas.width * canvas.height * 4, 0) / 2 ** 20);

test('hiding the tab saves the page you scrolled to', async (t) => {
  const page = await openApp(t);
  await page.addPdf(6);
  await page.openBook();
  await page.click('Switch to continuous scroll');
  await page.until(() => document.querySelectorAll('[data-page-number]').length === 6);
  const last = await page.run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    document.querySelector('[data-page-number="4"]').scrollIntoView();
    await new Promise((resolve) => setTimeout(resolve, 60));
    window.dispatchEvent(new Event('pagehide'));
    return (await testTools.stored('pdfs'))[0].lastPage;
  });
  assert.equal(last, 4);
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
