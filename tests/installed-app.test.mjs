// The built app, as a phone gets it: in a folder of some host, kept for offline use, and updated.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import test, { after, before } from 'node:test';
import { build } from 'vite';
import { writeServiceWorker } from '../pwa/plugin.mjs';
import { openApp } from './app.mjs';

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp',
};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const work = mkdtempSync(join(tmpdir(), 'studybuddy-test-built-'));
const built = join(work, 'built');

before(() => {
  // The test server set this to development, and only a production build is kept for offline use.
  process.env.NODE_ENV = 'production';
  return build({ root: join(import.meta.dirname, '..'), logLevel: 'error', build: { outDir: built, emptyOutDir: true } });
});
after(() => rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

/** A plain file host with the app in a folder, like GitHub Pages. */
async function host(t, name) {
  const folder = join(work, name);
  cpSync(built, folder, { recursive: true });
  const asked = [];
  let online = true;
  const server = createServer((request, response) => {
    if (!online) return void request.socket.destroy();
    const path = decodeURI(request.url.split('?')[0]);
    asked.push(path);
    const file = join(folder, path.replace(/^\/app\//, '').replace(/^$/, 'index.html'));
    if (!path.startsWith('/app/') || !existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'max-age=600' });
    response.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, 'localhost', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { folder, asked, url: `http://localhost:${server.address().port}/app/`, setOnline: (value) => { online = value; } };
}

const keptForOffline = (page) => page.until(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');

test('the built app opens and reads a book with no connection', async (t) => {
  const site = await host(t, 'offline');
  const page = await openApp(t, { url: site.url, width: 375, height: 740 });
  await keptForOffline(page);
  await page.addPdf(3);

  site.setOnline(false);
  site.asked.length = 0;
  assert.equal(await page.run(() => fetch('nothing-here').then(() => true, () => false)), false, 'the host is really gone');
  await page.load();
  await page.openBook();
  const inked = await page.run(() => {
    const canvas = document.querySelector('[data-page-number] canvas');
    return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 0 && value < 100);
  });
  assert.ok(inked, 'the page is drawn');
  await page.shot('phone-offline');
  // Character maps, decoders and pictures too, not only what was already used.
  const missing = await page.run(async () => {
    const wanted = ['cmaps/90ms-RKSJ-H.bcmap', 'wasm/openjpeg.wasm', 'icons/icon-512.png', 'manifest.webmanifest'];
    const found = await Promise.all(wanted.map((path) => fetch(path).then((response) => response.ok, () => false)));
    return wanted.filter((_, index) => !found[index]);
  });
  assert.deepEqual(missing, []);
  assert.deepEqual(site.asked, []);
});

test('a new version waits for “Update”, keeps unsaved writing, and fetches only what changed', async (t) => {
  const site = await host(t, 'update');
  const page = await openApp(t, { url: site.url });
  await keptForOffline(page);
  await page.load();
  await page.addPdf(2);

  const publish = (text) => {
    writeFileSync(join(site.folder, 'index.html'), readFileSync(join(site.folder, 'index.html'), 'utf8').replace(/<title>.*<\/title>/, `<title>${text}</title>`));
    writeServiceWorker(site.folder);
  };
  const lookForUpdate = () => page.run(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });

  // A half-uploaded version changes nothing.
  publish('Broken');
  const worker = join(site.folder, 'sw.js');
  writeFileSync(worker, readFileSync(worker, 'utf8').replace('[["', '[["not-uploaded.js","0"],["'));
  await lookForUpdate();
  await page.until(async () => { const kept = await navigator.serviceWorker.getRegistration(); return !kept.installing && !kept.waiting; });
  await page.load();
  assert.notEqual(await page.run(() => document.title), 'Broken');

  publish('Version two');
  site.asked.length = 0;
  await lookForUpdate();
  await page.until(() => testTools.button('Update'));
  await page.shot('update');
  assert.deepEqual([...new Set(site.asked)].filter((path) => path !== '/app/sw.js'), ['/app/']);
  // Not pressed: the old version goes on, in the reader too, where the notice stays away.
  await page.load();
  assert.notEqual(await page.run(() => document.title), 'Version two');
  await page.openBook();
  assert.equal(await page.run(() => Boolean(testTools.button('Update'))), false);
  await page.key('t');
  await page.draw([[0.3, 0.3]]);
  await page.until(() => document.activeElement?.tagName === 'TEXTAREA');
  await page.send('Input.insertText', { text: '字' });
  await page.click('Back to Library');

  await page.click('Update');
  await page.until(() => document.title === 'Version two' && document.querySelectorAll('article').length === 1);
  assert.deepEqual((await page.stored('annotations')).flatMap((record) => record.annotations.map(({ text }) => text)), ['字']);
  await page.until(async () => {
    const keys = await (await caches.open('studybuddy-files')).keys();
    return keys.filter(({ url }) => url.includes('/app/?kept=')).length === 1;
  });
});

test('“Update” also works on the first visit, before the worker runs the page', async (t) => {
  const site = await host(t, 'first-visit');
  const page = await openApp(t, { url: site.url });
  await keptForOffline(page);
  assert.equal(await page.run(() => Boolean(navigator.serviceWorker.controller)), false);
  const index = join(site.folder, 'index.html');
  writeFileSync(index, readFileSync(index, 'utf8').replace(/<title>.*<\/title>/, '<title>Version two</title>'));
  writeServiceWorker(site.folder);
  await page.run(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  await page.click('Update');
  await page.until(() => document.title === 'Version two' && !testTools.button('Update'));
});

test('a phone is told how to add the app, once', async (t) => {
  const site = await host(t, 'install');
  const page = await openApp(t, { url: site.url, width: 375, height: 740, userAgent: IPHONE });
  const hint = () => page.run(() => {
    const tip = document.querySelector('aside[aria-label^="Add StudyBuddy"]');
    return tip?.checkVisibility() ? tip.innerText : '';
  });
  assert.match(await hint(), /Share, then Add to Home Screen.*own library/s);
  await page.shot('phone-install');
  await page.click('Hide this tip');
  await page.load();
  assert.equal(await hint(), '');

  // Android asks by itself, and the app shows its own button for it.
  const android = await openApp(t, { url: site.url, width: 375, height: 740, userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/142.0.0.0 Mobile Safari/537.36' });
  assert.equal(await android.run(() => Boolean(testTools.button('Install'))), false);
  await android.run(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { window.prompted = true; return { outcome: 'accepted' }; };
    window.dispatchEvent(event);
  });
  await android.click('Install');
  assert.equal(await android.run(() => window.prompted), true);
  await android.until(() => !testTools.button('Install'));
});

test('the copy on the PC is never kept for offline use', async (t) => {
  const page = await openApp(t);
  assert.equal(await page.run(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
});
