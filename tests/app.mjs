// Drives the app in the browser that run.mjs started. Each openApp() is a separate, empty library.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const KEYS = { Enter: 13, Tab: 9, Escape: 27, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39 };

async function connect() {
  const socket = new WebSocket(process.env.STUDYBUDDY_TEST_BROWSER);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map();
  const listeners = [];
  let last = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach((listener) => listener(message));
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  return {
    listeners,
    close: () => socket.close(),
    send: (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++last;
      waiting.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    }),
  };
}

/** Runs inside the page: small helpers the tests use through `page.run`. */
function installHelpers() {
  window.testTools = {
    /** A PDF with `count` pages that say "Test page 1", "Test page 2"... */
    pdf(count, name) {
      let out = '%PDF-1.4\n';
      const offsets = [];
      const add = (body) => { offsets.push(out.length); out += `${offsets.length} 0 obj\n${body}\nendobj\n`; };
      const pages = Array.from({ length: count }, (_, index) => index);
      add('<< /Type /Catalog /Pages 2 0 R >>');
      add(`<< /Type /Pages /Count ${count} /Kids [${pages.map((index) => `${4 + index * 2} 0 R`).join(' ')}] >>`);
      add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
      for (const index of pages) {
        const text = `BT /F1 36 Tf 72 700 Td (Test page ${index + 1}) Tj ET`;
        add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`);
        add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
      }
      const start = out.length;
      out += `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`;
      out += `trailer << /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
      return new File([out], name, { type: 'application/pdf' });
    },
    async image(label, name) {
      const canvas = new OffscreenCanvas(350, 500);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 350, 500);
      ctx.fillStyle = '#000';
      ctx.font = '60px sans-serif';
      ctx.fillText(label, 40, 120);
      return new File([await canvas.convertToBlob()], name, { type: 'image/png' });
    },
    choose(input, files, paths) {
      const transfer = new DataTransfer();
      files.forEach((file) => transfer.items.add(file));
      input.files = transfer.files;
      if (paths) [...input.files].forEach((file, index) => Object.defineProperty(file, 'webkitRelativePath', { value: paths[index] }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
    button(label) {
      return [...document.querySelectorAll('button')].find((button) => button.checkVisibility() &&
        (button.getAttribute('aria-label') ?? button.innerText.trim()) === label);
    },
    async stored(store) {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('studybuddy-japanese-pdf');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      } finally {
        db.close();
      }
    },
  };
}

/** Opens the app in an empty library. It closes, and fails on any script error, when the test ends. */
export async function openApp(t, { width = 1280, height = 900, url = process.env.STUDYBUDDY_TEST_URL, userAgent } = {}) {
  const browser = await connect();
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const errors = [];
  browser.listeners.push(({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') {
      errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    }
  });
  await Promise.all([send('Page.enable'), send('Runtime.enable')]);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (userAgent) {
    await send('Emulation.setUserAgentOverride', { userAgent });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${installHelpers})()` });

  const page = {
    send,
    errors,
    /** Runs a function in the page and returns its result. It can only use its arguments. */
    async run(fn, ...args) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    /** Waits until a function in the page returns something true. */
    async until(fn, ...args) {
      const deadline = Date.now() + 20_000;
      while (true) {
        let failure;
        try {
          const { result, exceptionDetails } = await send('Runtime.evaluate', {
            expression: `(async () => Boolean(await (${fn})(...${JSON.stringify(args)})))()`, awaitPromise: true, returnByValue: true,
          });
          if (result.value === true) return;
          failure = exceptionDetails && new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        } catch (error) {
          failure = error;
        }
        if (Date.now() > deadline) throw failure ?? new Error(`Timed out waiting for ${fn} ${JSON.stringify(args)}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    },
    async load() {
      await send('Page.navigate', { url });
      await page.until(() => document.querySelector('h1')?.innerText === 'StudyBuddy' && !document.body.innerText.includes('Opening your study desk'));
    },
    /** Runs a function in the page and reloads for real in the same moment, as closing the tab would. */
    async reloadAfter(fn) {
      await page.run(`async () => { await (${fn})(); window.old = true; setTimeout(() => location.reload(), 0); }`);
      await page.until(() => !window.old && document.querySelector('h1')?.innerText === 'StudyBuddy' && !document.body.innerText.includes('Opening your study desk'));
    },
    async click(label) {
      await page.until((name) => { const button = testTools.button(name); return button && !button.disabled; }, label);
      await page.run((name) => testTools.button(name).click(), label);
    },
    async key(key, { ctrl = false, shift = false } = {}) {
      const text = key === 'Enter' ? '\r' : key.length === 1 && !ctrl ? key : undefined;
      const event = {
        key, text, modifiers: (ctrl ? 2 : 0) + (shift ? 8 : 0),
        code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
        windowsVirtualKeyCode: KEYS[key] ?? key.toUpperCase().charCodeAt(0),
      };
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...event });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event, text: undefined });
    },
    async addPdf(count = 3, name = 'test_book.pdf') {
      const before = await page.run(() => document.querySelectorAll('article').length);
      await page.run((pages, file) => testTools.choose(document.querySelector('input[accept*="pdf"]'), [testTools.pdf(pages, file)]), count, name);
      await page.until((books) => document.querySelectorAll('article').length > books, before);
    },
    async openBook(title = 'test book') {
      await page.until((name) => [...document.querySelectorAll('article')].some((card) => card.innerText.includes(name)), title);
      await page.run((name) => [...document.querySelectorAll('article')].find((card) => card.innerText.includes(name)).click(), title);
      await page.until(() => document.querySelector('[data-page-number] canvas') && !document.body.innerText.includes('Loading page') &&
        !document.body.innerText.includes('Opening page'));
    },
    /** Where a fraction of the first page on screen is, in window pixels. */
    pagePoint: (x, y) => page.run((fx, fy) => {
      const box = document.querySelector('[data-page-number]').getBoundingClientRect();
      return { x: box.left + fx * box.width, y: box.top + fy * box.height };
    }, x, y),
    /** Draws across the page with real mouse or pen input. Points are fractions of the page. */
    async draw(points, pointerType = 'mouse') {
      const at = await Promise.all(points.map(([x, y]) => page.pagePoint(x, y)));
      const mouse = (type, point, buttons) => send('Input.dispatchMouseEvent', {
        type, ...point, button: 'left', buttons, clickCount: 1, pointerType, force: buttons ? 0.5 : 0,
      });
      await mouse('mousePressed', at[0], 1);
      for (const point of at.slice(1)) await mouse('mouseMoved', point, 1);
      await mouse('mouseReleased', at.at(-1), 0);
    },
    /** Saves a picture to look at, only when STUDYBUDDY_SHOTS names a folder. */
    async shot(name) {
      if (!process.env.STUDYBUDDY_SHOTS) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(process.env.STUDYBUDDY_SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
    },
    stored: (store) => page.run((name) => testTools.stored(name), store),
  };

  t.after(async () => {
    await browser.send('Target.disposeBrowserContext', { browserContextId });
    browser.close();
    assert.deepEqual(errors, [], 'the page had script errors');
  });
  await page.load();
  return page;
}

/**
 * Stands in for Renshuu. It answers every lookup with one word, or, given `answers`, each word
 * with its entry there: a list of words, `{ words, total_pg }`, or an HTTP status. Others get
 * nothing. What was asked is kept in `window.asked` (the last) and `window.calls` (every value).
 * While `window.gate` is a promise, answers wait for it.
 */
export const fakeRenshuu = (page, answers) => page.run((table) => {
  window.calls = [];
  window.fetch = async (url, options) => {
    const value = new URL(url).searchParams.get('value');
    window.asked = { url: String(url), key: options.headers.Authorization };
    window.calls.push(value);
    await window.gate;
    const answer = table
      ? table[value] ?? []
      : [{ kanji_full: '猫', hiragana_full: 'ねこ', typeofspeech: 'noun', def: ['cat'] }];
    if (typeof answer === 'number') return new Response('', { status: answer });
    return new Response(JSON.stringify(Array.isArray(answer) ? { total_pg: 1, words: answer } : answer));
  };
}, answers ?? null);
