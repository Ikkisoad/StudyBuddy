// Selecting text in a PDF, and looking it up. Renshuu is replaced by a stand-in.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeRenshuu, openApp } from './app.mjs';

/** The text is rebuilt when the page changes size, such as when a panel opens or closes. */
const textSettled = (page) => page.until(async () => {
  const span = document.querySelector('.pdf-text-layer span');
  await new Promise((resolve) => setTimeout(resolve, 400));
  return span?.isConnected;
});

async function openWithKey(t) {
  const page = await openApp(t);
  await page.run(() => localStorage.setItem('studybuddy.renshuu.api-key', 'MADE-UP-KEY'));
  await page.load();
  await fakeRenshuu(page);
  await page.addPdf(2);
  await page.openBook();
  await page.key('v');
  await textSettled(page);
  return page;
}

test('the selectable text lies on the printed words', async (t) => {
  const page = await openWithKey(t);
  for (const zoomed of [false, true]) {
    if (zoomed) {
      await page.click('Zoom in');
      await textSettled(page);
    }
    const { text, print } = await page.run(() => {
      const canvas = document.querySelector('[data-page-number] canvas');
      const surface = canvas.getBoundingClientRect();
      const span = document.querySelector('.pdf-text-layer span').getBoundingClientRect();
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      const print = { left: Infinity, right: 0, top: Infinity, bottom: 0 };
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          if (data[(y * canvas.width + x) * 4] > 128) continue;
          print.left = Math.min(print.left, x);
          print.right = Math.max(print.right, x);
          print.top = Math.min(print.top, y);
          print.bottom = Math.max(print.bottom, y);
        }
      }
      return { print, text: { left: span.left - surface.left, right: span.right - surface.left, top: span.top - surface.top, bottom: span.bottom - surface.top } };
    });
    assert.ok(Math.abs(text.left - print.left) < 8 && Math.abs(text.right - print.right) < 16, JSON.stringify({ text, print }));
    assert.ok(text.top <= print.top + 2 && text.bottom >= print.bottom - 14, JSON.stringify({ text, print }));
  }
});

test('words dragged over in a PDF are looked up with the button', async (t) => {
  const page = await openWithKey(t);
  const box = await page.run(() => document.querySelector('.pdf-text-layer span').getBoundingClientRect().toJSON());
  const y = box.top + box.height / 2;
  const mouse = (type, x, buttons) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('mousePressed', box.left + 2, 1);
  for (const part of [0.3, 0.7, 1]) await mouse('mouseMoved', box.left + box.width * part + (part === 1 ? 3 : 0), 1);
  await mouse('mouseReleased', box.right + 3, 0);
  assert.equal(await page.run(() => getSelection().toString()), 'Test page 1');
  await page.until(() => testTools.button('Look up selection in dictionary'));
  await page.shot('lookup');
  await page.click('Look up selection in dictionary');
  await page.until(() => document.querySelector('#reader-dictionary').innerText.includes('cat'));
  assert.equal(new URL((await page.run(() => window.asked)).url).searchParams.get('value'), 'Test page 1');
});

test('D looks up the selection, and opens the dictionary when nothing is selected', async (t) => {
  const page = await openWithKey(t);
  await page.key('d');
  await page.until(() => document.activeElement?.type === 'search');
  await page.click('Close dictionary');
  await textSettled(page);
  await page.run(() => getSelection().selectAllChildren(document.querySelector('.pdf-text-layer span')));
  await page.key('d');
  await page.until(() => window.asked && document.querySelector('#reader-dictionary').innerText.includes('cat'));
  await page.key('p');
  await page.until(() => !testTools.button('Look up selection in dictionary'));
});
