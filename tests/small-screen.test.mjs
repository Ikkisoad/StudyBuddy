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
