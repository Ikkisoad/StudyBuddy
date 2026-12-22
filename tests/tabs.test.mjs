// The user's own tabs in the library.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const tabNames = (page) => page.run(() => [...document.querySelectorAll('[role=tab]')].map((tab) => tab.innerText));
const cards = (page) => page.run(() => [...document.querySelectorAll('article h2, article span[title*="double-click"]')].map((title) => title.innerText).sort());

async function addTab(page, name) {
  await page.click('Add a tab');
  await page.until(() => document.activeElement?.getAttribute('aria-label') === 'Name of the new tab');
  await page.send('Input.insertText', { text: name });
  await page.key('Enter');
  await page.until((text) => document.querySelector('[role=tab][aria-selected=true]').innerText === text, name);
}

const putIn = async (page, book, tab) => {
  await page.run((title, name) => {
    const select = document.querySelector(`[aria-label="Tab for ${title}"]`);
    select.value = [...select.options].find((option) => option.innerText === name).value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, book, tab);
  await page.until(async (title, name) => {
    const [books, tabs] = await Promise.all([testTools.stored('pdfs'), testTools.stored('tabs')]);
    return books.find((item) => item.title === title).tabId === tabs.find((item) => item.name === name)?.id;
  }, book, tab);
};

test('books are kept in tabs, and stay there after a reload', async (t) => {
  const page = await openApp(t);
  await page.addPdf(1, 'grammar.pdf');
  assert.equal(await page.run(() => document.querySelectorAll('article select').length), 0);
  await addTab(page, '漫画');
  await page.until(() => document.body.innerText.includes('Nothing in “漫画” yet.'));
  await page.addPdf(2, 'yotsuba.pdf');
  assert.deepEqual(await cards(page), ['yotsuba']);
  await addTab(page, 'Study PDFs');
  await page.click('Library');
  assert.deepEqual(await cards(page), ['grammar', 'yotsuba']);
  await putIn(page, 'grammar', 'Study PDFs');
  await page.shot('tabs-library');
  await page.load();
  assert.deepEqual(await tabNames(page), ['Library', '漫画', 'Study PDFs', 'Renshuu']);
  await page.click('Study PDFs');
  assert.deepEqual(await cards(page), ['grammar']);
  await page.shot('tabs-one');

  // Closing a book goes back to the tab it was opened from.
  await page.openBook('grammar');
  await page.click('Back to Library');
  await page.until(() => document.querySelector('[role=tab][aria-selected=true]')?.innerText === 'Study PDFs');
});

test('tabs are renamed, moved and removed, and removing one keeps its books', async (t) => {
  const page = await openApp(t);
  await addTab(page, 'One');
  await addTab(page, 'Two');
  await page.addPdf(1, 'grammar.pdf');
  await page.click('Move this tab left');
  await page.until(() => document.querySelectorAll('[role=tab]')[1].innerText === 'Two');
  await page.click('Rename the tab Two');
  await page.until(() => document.activeElement?.tagName === 'INPUT');
  await page.send('Input.insertText', { text: 'Second' });
  await page.key('Enter');
  await page.until(() => document.querySelectorAll('[role=tab]')[1].innerText === 'Second');
  await page.load();
  assert.deepEqual(await tabNames(page), ['Library', 'Second', 'One', 'Renshuu']);

  await page.click('Second');
  await page.click('Remove this tab');
  assert.equal((await page.stored('tabs')).length, 2);
  await page.click('Remove tab');
  await page.until(() => document.querySelectorAll('[role=tab]').length === 3);
  assert.deepEqual(await cards(page), ['grammar']);
  await page.load();
  assert.deepEqual(await tabNames(page), ['Library', 'One', 'Renshuu']);
  assert.equal((await page.stored('pdfs'))[0].tabId, undefined);
});

test('arrow keys move through every tab, and Escape leaves a new one uncreated', async (t) => {
  const page = await openApp(t);
  await addTab(page, 'Manga');
  await page.click('Library');
  await page.run(() => document.querySelector('[role=tab]').focus());
  const seen = [];
  for (let count = 0; count < 3; count += 1) {
    await page.key('ArrowRight');
    seen.push(await page.run(() => document.activeElement.innerText));
  }
  assert.deepEqual(seen, ['Manga', 'Renshuu', 'Library']);
  await page.click('Add a tab');
  await page.until(() => document.activeElement?.tagName === 'INPUT');
  await page.send('Input.insertText', { text: 'No' });
  await page.key('Escape');
  await page.until(() => document.activeElement?.getAttribute('aria-label') === 'Add a tab');
  assert.equal((await page.stored('tabs')).length, 1);
});

test('tabs come back with a backup', async (t) => {
  const page = await openApp(t);
  await addTab(page, 'Manga');
  await page.addPdf(2, 'yotsuba.pdf');
  const backup = await page.run(() => import('/src/lib/db.ts').then((db) => db.exportStudyBackup()));
  assert.equal(backup.tabs[0].name, 'Manga');

  const other = await openApp(t);
  await addTab(other, 'Mine');
  await other.run((file) => testTools.choose(document.querySelector('input[accept*="json"]'), [new File([JSON.stringify(file)], 'backup.json')]), backup);
  await other.until(() => document.querySelectorAll('[role=tab]').length === 4);
  assert.deepEqual(await tabNames(other), ['Library', 'Manga', 'Mine', 'Renshuu']);
  await other.click('Manga');
  await other.until(() => document.body.innerText.includes('yotsuba'));

  // A backup from before tabs leaves them as they are.
  const { tabs: _tabs, ...old } = backup;
  await page.run((file) => import('/src/lib/db.ts').then((db) => db.importStudyBackup(file)), old);
  assert.equal((await page.stored('pdfs'))[0].tabId, backup.tabs[0].id);
  assert.equal((await page.stored('tabs')).length, 1);
});
