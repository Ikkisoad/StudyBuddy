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

const verb = (spelling, reading, def, more = {}) => ({ kanji_full: spelling, hiragana_full: reading, typeofspeech: '(る verb/transitive)', def, ...more });
const DICTIONARY = {
  はく: [
    verb('履く', 'はく', ['to put on (shoes)']),
    verb('穿く', 'はく', { eng: ['to put on (trousers)'], fre: ['porter'] }),
    { kanji_full: '白', hiragana_full: 'はく', typeofspeech: 'noun', def: ['white, in compounds'] },
    verb('働く', 'はたらく', ['to work']),
  ],
  // One string instead of a list, as some answers have it.
  かぶる: [verb('被る', 'かぶる', 'to put on (on the head)', { aforms: [{ id: 1, term: '冠る' }] })],
  かぶり: [{ kanji_full: '頭', hiragana_full: 'かぶり', typeofspeech: 'noun' }],
  ねこ: [{ kanji_full: '猫', hiragana_full: 'ねこ', typeofspeech: 'noun', def: ['cat'] }],
  いぬ: { total_pg: 2, words: [{ kanji_full: '犬', hiragana_full: 'いぬ', typeofspeech: 'noun', def: ['dog'] }] },
};

async function openDictionary(t, answers) {
  const page = await openApp(t);
  await page.run(() => localStorage.setItem('studybuddy.renshuu.api-key', 'MADE-UP-KEY'));
  await page.load();
  await fakeRenshuu(page, answers);
  await page.addPdf(1);
  await page.openBook();
  await page.click('Dictionary');
  await page.until(() => document.querySelector('#reader-dictionary input'));
  return page;
}

/** Types a search, presses Enter and waits for it to end. Returns what was asked of Renshuu. */
async function search(page, query, calls) {
  await page.run(() => {
    window.calls = [];
    const input = document.querySelector('#reader-dictionary input');
    input.focus();
    input.select();
  });
  await page.send('Input.insertText', { text: query });
  await page.key('Enter');
  await page.until((count) => window.calls.length >= count && !document.querySelector('#reader-dictionary .animate-spin'), calls);
  return page.run(() => window.calls);
}

const panel = (page) => page.run(() => document.querySelector('#reader-dictionary').innerText);
const section = (page, term) => page.run((name) => document.querySelector(`section[aria-label="Dictionary results for ${name}"]`).innerText, term);

test('conjugated words and several at once show their dictionary words and definitions', async (t) => {
  const page = await openDictionary(t, DICTIONARY);

  // The owner's search, with the ideographic space it ended in.
  assert.deepEqual(await search(page, 'はきます、かぶります　', 4), ['はきます', 'はく', 'かぶります', 'かぶる']);
  const first = await section(page, 'はきます');
  for (const wanted of ['はきます → はく', '履く', 'to put on (shoes)', '穿く', 'to put on (trousers)']) assert.ok(first.includes(wanted), wanted);
  for (const unwanted of ['porter', '働く', '白', 'No matches']) assert.ok(!first.includes(unwanted), unwanted);
  const second = await section(page, 'かぶります');
  for (const wanted of ['かぶります → かぶる', '被る', 'to put on (on the head)']) assert.ok(second.includes(wanted), wanted);
  await page.shot('dictionary-two-words');

  assert.deepEqual(await search(page, 'かぶります', 2), ['かぶります', 'かぶる']);
  assert.match(await panel(page), /かぶります → かぶる[\s\S]*被る[\s\S]*to put on \(on the head\)/);

  // かぶり is a noun too: the verb comes first, and the noun says why it has no definition.
  assert.deepEqual(await search(page, 'かぶり', 2), ['かぶり', 'かぶる']);
  assert.match(await panel(page), /かぶり → かぶる[\s\S]*被る[\s\S]*to put on[\s\S]*as typed[\s\S]*頭[\s\S]*Renshuu sent no definition for this word\./);
  await page.shot('dictionary-stem');
  assert.equal(await page.run(() => [...document.querySelectorAll('#reader-dictionary h4')].every((word) => word.lang === 'ja')), true);

  // A plain word, a dictionary form and English cost one lookup each.
  assert.deepEqual(await search(page, 'ねこ', 1), ['ねこ']);
  assert.deepEqual(await search(page, 'はく', 1), ['はく']);
  assert.deepEqual(await search(page, 'wake up', 1), ['wake up']);
  assert.match(await panel(page), /No matches for “wake up”/);
});

test('a search shows it is working, and one failing word keeps the others', async (t) => {
  const page = await openDictionary(t, { ...DICTIONARY, はく: 429, とり: 500 });
  await page.run(() => { window.gate = new Promise((resolve) => { window.answer = resolve; }); });
  await page.run(() => document.querySelector('#reader-dictionary input').focus());
  await page.send('Input.insertText', { text: 'ねこ' });
  await page.key('Enter');
  await page.until(() => {
    const spinner = document.querySelector('#reader-dictionary .animate-spin');
    return spinner?.getAnimations().some((animation) => animation.playState === 'running' && animation.effect.getTiming().iterations === Infinity);
  });
  await page.run(() => { window.gate = undefined; window.answer(); });
  await page.until(() => !document.querySelector('#reader-dictionary .animate-spin'));

  // Some other failure: the words after it are still looked up.
  assert.deepEqual(await search(page, 'とり、ねこ', 2), ['とり', 'ねこ']);
  assert.match(await section(page, 'とり'), /could not complete the lookup/);
  assert.match(await section(page, 'ねこ'), /cat/);

  // The request limit: nothing more is asked.
  assert.deepEqual(await search(page, 'ねこ、はきます、かぶり', 3), ['ねこ', 'はきます', 'はく']);
  assert.match(await section(page, 'ねこ'), /cat/);
  assert.match(await section(page, 'はきます'), /request limit/);
  assert.match(await section(page, 'かぶり'), /Not searched\./);

  // Pages of a single word still turn, one lookup each.
  assert.deepEqual(await search(page, 'いぬ', 1), ['いぬ']);
  await page.click('Next result page');
  await page.until(() => document.querySelector('#reader-dictionary').innerText.includes('Page 2 of 2'));
  assert.deepEqual(await page.run(() => window.calls), ['いぬ', 'いぬ']);
  assert.equal(await page.run(() => new URL(window.asked.url).searchParams.get('pg')), '2');
});
