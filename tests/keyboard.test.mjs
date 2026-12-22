// Using the app from the keyboard.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const toolIs = (page, label) => page.run((name) =>
  [...document.querySelectorAll('button')].find((button) => button.title.startsWith(name)).className.includes('bg-hanko'), label);

test('letters pick tools only when pressed alone', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2);
  await page.openBook();
  await page.key('e', { ctrl: true });
  await page.key('m', { ctrl: true });
  assert.equal(await toolIs(page, 'Pen ('), true);
  await page.key('e');
  await page.until(() => [...document.querySelectorAll('button')].find((button) => button.title.startsWith('Eraser')).className.includes('bg-hanko'));
  await page.draw([[0.2, 0.3], [0.4, 0.3]]);
  await page.key('p');
  await page.draw([[0.2, 0.3], [0.4, 0.3]]);
  await page.until(async () => (await testTools.stored('annotations')).length === 1);
  await page.key('z', { ctrl: true });
  await page.until(async () => (await testTools.stored('annotations')).length === 0);
});

for (const view of ['Grid view', 'List view']) {
  test(`a book opens from the keyboard in ${view.toLowerCase()}`, async (t) => {
    const page = await openApp(t);
    await page.addPdf(2);
    await page.click(view);
    const reached = [];
    while (!reached.at(-1)?.startsWith('Open test book') && reached.length < 40) {
      await page.key('Tab');
      reached.push(await page.run(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.innerText));
    }
    assert.equal(reached.at(-1), 'Open test book, page 1 of 2');
    await page.shot(`focus-${view.slice(0, 4).toLowerCase()}`);
    await page.key('Enter');
    await page.until(() => document.querySelector('[data-page-number] canvas'));
  });
}
