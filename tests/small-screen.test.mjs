// The reader at phone width.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

test('zoom, reading mode and PNG can be used at 375 pixels wide', async (t) => {
  const page = await openApp(t, { width: 375, height: 740 });
  await page.addPdf(3);
  await page.shot('phone-library');
  await page.openBook();
  await page.click('Save page to homework');
  await page.until(() => testTools.button('Complete homework page'));
  await page.shot('phone-reader');
  const covered = await page.run(() => ['Dictionary', 'Open homework', 'Complete homework page', 'Answer sheet', 'Bookmark this page', 'Switch to continuous scroll', 'Zoom out', 'Zoom in', 'Export page as PNG']
    .filter((label) => {
      const button = testTools.button(label);
      const box = button?.getBoundingClientRect();
      return !box || box.left < 0 || box.right > innerWidth || !button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }));
  assert.deepEqual(covered, []);
  assert.ok(await page.run(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways');

  const width = () => page.run(() => document.querySelector('[data-page-number]').getBoundingClientRect().width);
  const before = await width();
  await page.click('Zoom in');
  await page.click('Zoom in');
  assert.ok(await width() > before * 1.2);
  await page.click('Switch to continuous scroll');
  await page.until(() => document.querySelectorAll('[data-page-number]').length === 3);
  assert.doesNotMatch(await page.run(() => document.querySelector('meta[name=viewport]').content), /user-scalable|maximum-scale/);
});

test('Geovanna leaves the page free on a phone, and still opens her settings', async (t) => {
  const page = await openApp(t, { width: 375, height: 740 });
  await page.addPdf(1);
  await page.openBook();
  const boxes = await page.run(() => ['[aria-label="Geovanna settings"]', '[data-page-number]', '[aria-label="Homework"]']
    .map((selector) => { const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom }; }));
  const [her, paper, homework] = boxes;
  assert.ok(her.top >= paper.bottom, 'she is below the page');
  assert.ok(her.right < homework.left, 'and beside the timer');
  await page.click('Geovanna settings');
  const menu = await page.run(() => { const { left, right, top, bottom } = document.querySelector('#geovanna-settings').getBoundingClientRect(); return { left, right, top, bottom }; });
  assert.ok(menu.left >= 0 && menu.right <= 375 && menu.top >= 0 && menu.bottom <= her.top, JSON.stringify(menu));
});
