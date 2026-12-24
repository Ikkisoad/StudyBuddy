// Translating the dictionary's text. The browser's Translator and Renshuu are stand-ins, and the
// Google Translate link is never opened.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeRenshuu, openApp } from './app.mjs';

/**
 * Stands in for the browser's Translator, or takes it away when `availability` is null. While
 * `window.gate` is a promise, creating waits for it. `fail` is 'create' or 'translate'.
 */
const fakeTranslator = (page, availability = 'downloadable') => page.run((answer) => {
  window.translator = { created: [], translated: [], destroyed: 0 };
  if (answer === null) {
    delete window.Translator;
    return;
  }
  window.Translator = {
    availability: async () => answer,
    async create({ sourceLanguage, targetLanguage, monitor }) {
      // A language pack is only fetched when this is called straight from the press.
      window.translator.created.push({ pair: `${sourceLanguage}-${targetLanguage}`, during: window.event?.type });
      const target = new EventTarget();
      monitor(target);
      window.progress = (loaded) => target.dispatchEvent(new ProgressEvent('downloadprogress', { loaded, total: 1 }));
      await window.gate;
      if (window.fail === 'create') throw new DOMException('made up', 'NotSupportedError');
      return {
        async translate(text) {
          if (window.fail === 'translate') throw new DOMException('made up', 'OperationError');
          window.translator.translated.push(text);
          return `[${targetLanguage}] ${text}`;
        },
        destroy() { window.translator.destroyed += 1; },
      };
    },
  };
}, availability);

async function openDictionary(t, { key = true, availability } = {}) {
  const page = await openApp(t);
  if (key) await page.run(() => localStorage.setItem('studybuddy.renshuu.api-key', 'MADE-UP-KEY'));
  await page.load();
  await fakeRenshuu(page);
  await fakeTranslator(page, availability);
  await page.addPdf(1);
  await page.openBook();
  await page.click('Dictionary');
  await page.until(() => document.activeElement?.matches('#reader-dictionary input'));
  return page;
}

/** Replaces what is in the dictionary's box, as typing does. */
async function type(page, text) {
  await page.run(() => {
    const input = document.querySelector('#reader-dictionary input');
    input.focus();
    input.select();
  });
  await page.send('Input.insertText', { text });
}

/** Presses the button with the keyboard, which is also what lets a browser fetch a language pack. */
async function press(page, label) {
  await page.until((name) => testTools.button(name), label);
  await page.run((name) => testTools.button(name).focus(), label);
  await page.key('Enter');
}

const translation = (page) => page.run(() => document.querySelector('section[aria-label="Translation"]')?.innerText ?? '');
const shows = (page, text) => page.until((wanted) => document.querySelector('section[aria-label="Translation"]')?.innerText.includes(wanted), text);
const hold = (page) => page.run(() => { window.gate = new Promise((resolve) => { window.release = resolve; }); });
const release = (page) => page.run(() => { window.gate = undefined; window.release(); });
const link = (page) => page.run(() => {
  const found = document.querySelector('#reader-dictionary a');
  return found && { href: found.getAttribute('href'), target: found.target, rel: found.rel, text: found.innerText.trim() };
});

test('a press translates on the computer, showing the download, in both directions', async (t) => {
  const page = await openDictionary(t);
  assert.equal(await translation(page), '', 'nothing to translate yet');

  await type(page, '猫が好きです');
  await shows(page, 'Translate to English');
  assert.match(await translation(page), /The first time, your browser downloads a language pack\./);
  assert.match(await translation(page), /The link sends this text to Google\./);
  assert.deepEqual(await page.run(() => window.translator.created), [], 'nothing before the press');

  await hold(page);
  await press(page, 'Translate to English');
  await shows(page, 'Downloading the language pack…');
  await page.run(() => window.progress(0.4));
  await shows(page, 'Downloading the language pack… 40%');
  await page.until(() => document.querySelector('#reader-dictionary .animate-spin')?.getAnimations()
    .some((animation) => animation.playState === 'running' && animation.effect.getTiming().iterations === Infinity));
  // The button keeps the keyboard's focus, and a second press starts nothing.
  assert.equal(await page.run(() => document.activeElement.getAttribute('aria-disabled')), 'true');
  await page.key('Enter');
  await page.run(() => window.progress(1));
  await shows(page, 'Translating…');
  await release(page);
  await shows(page, '[en] 猫が好きです');
  assert.match(await translation(page), /Translated on this computer/);
  assert.doesNotMatch(await translation(page), /language pack/);
  assert.equal(await page.run(() => document.querySelector('#reader-dictionary [role="status"] p[lang="en"]').innerText), '[en] 猫が好きです');
  assert.equal(await page.run(() => document.querySelector('#reader-dictionary .animate-spin')), null);
  assert.deepEqual(await page.run(() => window.translator), {
    created: [{ pair: 'ja-en', during: 'click' }], translated: ['猫が好きです'], destroyed: 1,
  });
  await page.shot('translate-result');

  await type(page, 'I like cats');
  await shows(page, 'Translate to Japanese');
  assert.doesNotMatch(await translation(page), /Translated on this computer|\[en\]/, 'the old result is gone');
  await press(page, 'Translate to Japanese');
  await shows(page, '[ja] I like cats');
  assert.equal(await page.run(() => document.querySelector('#reader-dictionary p[lang="ja"]').innerText), '[ja] I like cats');
  assert.equal(await page.run(() => window.translator.created.at(-1).pair), 'en-ja');
  assert.deepEqual(await page.run(() => window.calls), [], 'translating asks Renshuu nothing');
});

test('a result that comes after the text changed is dropped', async (t) => {
  const page = await openDictionary(t, { availability: 'available' });
  await type(page, '古い文');
  await shows(page, 'Translate to English');
  assert.doesNotMatch(await translation(page), /language pack/);

  await hold(page);
  await press(page, 'Translate to English');
  await shows(page, 'Translating…');
  await type(page, '新しい文');
  await page.until(() => !document.querySelector('#reader-dictionary .animate-spin'));
  await release(page);
  await page.until(() => window.translator.destroyed === 1);
  assert.doesNotMatch(await translation(page), /Translated|古い/);

  await press(page, 'Translate to English');
  await shows(page, '[en] 新しい文');
});

test('a failure says so and leaves the link', async (t) => {
  const page = await openDictionary(t);
  await type(page, '猫');
  for (const fail of ['create', 'translate']) {
    await page.run((what) => { window.fail = what; }, fail);
    await press(page, 'Translate to English');
    await page.until(() => document.querySelector('section[aria-label="Translation"] [role="alert"]'));
    assert.match(await translation(page), /could not translate it/);
    assert.equal(await page.run(() => document.querySelector('#reader-dictionary .animate-spin')), null);
    assert.ok(await link(page));
    await type(page, fail === 'create' ? '犬' : '鳥');
    await page.until(() => !document.querySelector('section[aria-label="Translation"] [role="alert"]'));
  }
  assert.equal(await page.run(() => window.translator.destroyed), 1, 'the translator that failed is let go');
});

for (const [name, availability] of [['a browser with no Translator', null], ['a language pair it cannot do', 'unavailable']]) {
  test(`${name} shows only the link`, async (t) => {
    const page = await openDictionary(t, { availability });
    await type(page, '猫が好きです');
    await shows(page, 'Open in Google Translate');
    assert.match(await translation(page), /sends this text to Google/);
    assert.doesNotMatch(await translation(page), /Translate to|on this computer|language pack/);
    assert.equal(await page.run(() => document.querySelectorAll('section[aria-label="Translation"] button').length), 0);
  });
}

test('the Google Translate link carries the text exactly, and nothing is sent for it', async (t) => {
  const page = await openDictionary(t);
  for (const [text, from, to] of [['猫 と 犬 & 鳥 #1 100%?', 'ja', 'en'], ['cats & dogs #2 = a+b', 'en', 'ja']]) {
    await type(page, text);
    await page.until((start) => document.querySelector('#reader-dictionary a')?.getAttribute('href').includes(start), `sl=${from}`);
    const found = await link(page);
    assert.equal(found.href, `https://translate.google.com/?sl=${from}&tl=${to}&op=translate&text=${encodeURIComponent(text)}`);
    assert.equal(new URL(found.href).searchParams.get('text'), text);
    assert.equal(found.target, '_blank');
    assert.equal(found.rel, 'noopener noreferrer');
    assert.equal(found.text, 'Open in Google Translate');
  }
  assert.deepEqual(await page.run(() => [window.translator.created, window.calls]), [[], []]);
});

test('without a Renshuu key, a selection from the PDF is still translated', async (t) => {
  const page = await openDictionary(t, { key: false, availability: 'available' });
  assert.match(await page.run(() => document.querySelector('#reader-dictionary').innerText), /Add a Renshuu API key to search the dictionary\./);
  assert.ok(await page.run(() => testTools.button('Open Renshuu settings') && !testTools.button('Search dictionary')));
  await page.click('Close dictionary');

  await page.key('v');
  // The text is rebuilt when the page changes size, such as when the panel closes.
  await page.until(async () => {
    const span = document.querySelector('.pdf-text-layer span');
    await new Promise((resolve) => setTimeout(resolve, 400));
    return span?.isConnected;
  });
  await page.run(() => getSelection().selectAllChildren(document.querySelector('.pdf-text-layer span')));
  await page.key('d');
  await shows(page, 'Translate to Japanese');
  assert.equal(await page.run(() => document.querySelector('#reader-dictionary input').value), 'Test page 1');
  assert.deepEqual(await page.run(() => window.translator.created), []);
  await press(page, 'Translate to Japanese');
  await shows(page, '[ja] Test page 1');
  await page.shot('translate-no-key');
  // Enter in the box searches nothing and translates nothing.
  await page.run(() => document.querySelector('#reader-dictionary input').focus());
  await page.key('Enter');
  assert.deepEqual(await page.run(() => [window.translator.created.length, window.calls]), [1, []]);
});

test('a long selection is offered for translating, and Renshuu is not asked about it', async (t) => {
  const page = await openDictionary(t, { availability: 'available' });
  await page.click('Close dictionary');
  await page.key('v');
  await page.until(async () => {
    const span = document.querySelector('.pdf-text-layer span');
    await new Promise((resolve) => setTimeout(resolve, 400));
    return span?.isConnected;
  });
  const passage = 'これは長い文章です、'.repeat(12);
  await page.run((text) => {
    const span = document.querySelector('.pdf-text-layer span');
    span.textContent = text;
    getSelection().selectAllChildren(span);
  }, passage);
  await page.until(() => testTools.button('Look up selection in dictionary'));
  await page.key('d');
  await shows(page, 'Translate to English');
  assert.equal(await page.run(() => document.querySelector('#reader-dictionary input').value), passage);
  await press(page, 'Translate to English');
  await shows(page, '[en] これは');
  assert.deepEqual(await page.run(() => window.translator.translated), [passage]);
  assert.deepEqual(await page.run(() => window.calls), []);
});
