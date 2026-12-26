// Finished homework is kept: through clearing it, reloading and restoring.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkStudyBackup } from '../src/lib/backup.ts';
import { openApp } from './app.mjs';

const MINUTE = 60_000;

/** Runs one function of the database module in the page. */
const database = (page, name, ...args) => page.run(async (method, values) => {
  const db = await import('/src/lib/db.ts');
  return JSON.parse(JSON.stringify(await db[method](...values) ?? null));
}, name, args);

const restoreFile = (page, backup) => page.run((text) => testTools.choose(
  document.querySelector('input[accept*="json"]'), [new File([text], 'backup.json', { type: 'application/json' })],
), JSON.stringify(backup));
const toast = (page, words) => page.until((text) => document.querySelector('[role=status][aria-live]')?.innerText.includes(text), words);

/** The rows of the History tab, each as one line. */
const rows = (page) => page.run(() => [...document.querySelectorAll('[aria-label="Finished homework"] li')]
  .map((row) => row.innerText.replace(/\s+/g, ' ').trim()));
const summary = (page) => page.run(() => document.querySelector('#homework-panel-history p').innerText);
const stored = async (page) => (await page.stored('pdfs'))
  .map(({ homeworkPages = [], homeworkHistory = [] }) => ({ homeworkPages, homeworkHistory }));
/** A day as the page writes it. */
const written = (page, at) => page.run((time) =>
  new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), at);
const openHistory = async (page) => {
  await page.click('Homework');
  await page.until(() => document.querySelector('dialog [role=tab]'));
  await page.run(() => document.querySelector('#homework-tab-history').click());
  await page.until(() => !document.querySelector('#homework-panel-history').hidden);
};
const tick = async (page, number, done = true) => {
  const label = `Mark grammar, page ${number} ${done ? 'done' : 'unfinished'}`;
  await page.until((name) => { const box = document.querySelector(`dialog [aria-label="${name}"]`); return box && !box.disabled; }, label);
  await page.run((name) => document.querySelector(`dialog [aria-label="${name}"]`).click(), label);
  await page.until((name) => !document.querySelector(`dialog [aria-label="${name}"]`), label);
};

test('a ticked page is in the history after it is cleared or removed, and after a reload', async (t) => {
  const page = await openApp(t);
  await page.addPdf(5, 'grammar.pdf');
  const [{ id }] = await page.stored('pdfs');
  await database(page, 'updateHomework', id, { type: 'add', pages: [1, 2, 3, 4] });
  await database(page, 'saveHomeworkTime', id, 1, 12 * MINUTE);
  await page.load();

  await openHistory(page);
  assert.match(await page.run(() => document.querySelector('#homework-panel-history').innerText), /Nothing finished yet/);
  await page.run(() => document.querySelector('#homework-tab-todo').click());

  const before = Date.now();
  await tick(page, 1);
  await tick(page, 2);
  await tick(page, 3);
  // Unticked, a page is not finished any more.
  await tick(page, 3, false);
  const [{ homeworkPages }] = await stored(page);
  assert.ok(homeworkPages[0].doneAt >= before && homeworkPages[0].doneAt <= Date.now());
  assert.equal('doneAt' in homeworkPages[2], false);

  // One leaves by its X, with an unfinished one that goes nowhere, and one by clearing.
  await page.click('Remove grammar, page 2 from homework');
  await page.click('Remove grammar, page 4 from homework');
  await page.click('Clear done pages');
  await page.until(() => document.querySelector('dialog').innerText.includes('Clear 1 done page from the list? It stays in History.'));
  await page.click('Clear');
  await page.until(() => document.querySelector('dialog').innerText.includes('0 of 1 pages done'));

  // The open window already shows them, without a reload.
  await page.run(() => document.querySelector('#homework-tab-history').click());
  const day = await written(page, homeworkPages[0].doneAt);
  const expected = [`${day} grammar · Page 2`, `${day} grammar · Page 1 12 min`];
  await page.until(() => document.querySelectorAll('[aria-label="Finished homework"] li').length === 2);
  assert.deepEqual(await rows(page), expected);
  assert.equal(await summary(page), '2 pages finished · 12 min in total');

  await page.load();
  const [book] = await stored(page);
  assert.deepEqual(book.homeworkPages, [{ page: 3, done: false }]);
  assert.deepEqual(book.homeworkHistory, [
    { page: 2, doneAt: homeworkPages[1].doneAt }, { page: 1, doneAt: homeworkPages[0].doneAt, ms: 12 * MINUTE },
  ]);
  await openHistory(page);
  assert.deepEqual(await rows(page), expected);
  await page.shot('homework-history');

  // Resetting the progress keeps it, and it goes with its book.
  await database(page, 'updatePdfMeta', id, { lastPage: 1, maxPageReached: 1 });
  assert.equal((await stored(page))[0].homeworkHistory.length, 2);
  await database(page, 'deletePdf', id);
  await page.load();
  await openHistory(page);
  assert.match(await page.run(() => document.querySelector('#homework-panel-history').innerText), /Nothing finished yet/);
});

test('saving your place in the reader leaves the history on screen', async (t) => {
  const page = await openApp(t);
  await page.addPdf(3, 'grammar.pdf');
  const [{ id }] = await page.stored('pdfs');
  await database(page, 'updateHomework', id, { type: 'add', pages: [1, 2] });
  await page.load();
  await page.openBook('grammar');
  await page.click('Complete homework page');
  await toast(page, 'marked complete');
  await page.click('Open homework');
  await page.click('Clear done pages');
  await page.click('Clear');
  await page.until(() => document.querySelector('dialog').innerText.includes('0 of 1 pages done'));
  await page.key('Escape');
  await page.until(() => !document.querySelector('dialog'));
  await page.click('Next page');
  await page.until(async () => (await testTools.stored('pdfs'))[0].lastPage === 2);
  await page.click('Open homework');
  await page.until(() => document.querySelector('dialog [role=tab]'));
  await page.run(() => document.querySelector('#homework-tab-history').click());
  await page.until(() => document.querySelectorAll('[aria-label="Finished homework"] li').length === 1);
  assert.equal((await stored(page))[0].homeworkHistory.length, 1);
});

test('the keyboard moves between the two tabs', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2, 'grammar.pdf');
  await page.click('Homework');
  await page.until(() => document.querySelector('dialog [role=tab]'));
  const state = () => page.run(() => ({
    focused: document.activeElement.innerText,
    selected: [...document.querySelectorAll('dialog [role=tab][aria-selected=true]')].map((tab) => tab.innerText),
    reachable: [...document.querySelectorAll('dialog [role=tab][tabindex="0"]')].map((tab) => tab.innerText),
    panels: [...document.querySelectorAll('dialog [role=tabpanel]')].filter((panel) => panel.checkVisibility())
      .map((panel) => document.getElementById(panel.getAttribute('aria-labelledby')).innerText),
  }));
  const on = (name) => ({ focused: name, selected: [name], reachable: [name], panels: [name] });
  await page.run(() => document.querySelector('#homework-tab-todo').focus());
  assert.deepEqual(await state(), on('To do'));
  for (const [key, name] of [['ArrowRight', 'History'], ['ArrowRight', 'To do'], ['ArrowLeft', 'History'], ['Home', 'To do'], ['End', 'History']]) {
    await page.key(key);
    await page.until((words) => document.activeElement.innerText === words, name);
    assert.deepEqual(await state(), on(name), key);
  }
});

test('a restore keeps the history of both sides, each finish once', async (t) => {
  const page = await openApp(t);
  await page.addPdf(6, 'grammar.pdf');
  const [{ id }] = await page.stored('pdfs');
  const change = (type, number, done) => database(page, 'updateHomework', id, { type, page: number, pages: [number], done });
  await database(page, 'updateHomework', id, { type: 'add', pages: [1, 2, 3] });
  await database(page, 'saveHomeworkTime', id, 1, 5 * MINUTE);
  await change('set-done', 1, true);
  const ticked = await database(page, 'exportStudyBackup');
  await database(page, 'clearDoneHomework');
  await change('set-done', 2, true);
  await change('remove', 2);
  await change('set-done', 3, true);
  const latest = await database(page, 'exportStudyBackup');
  const [newest] = await stored(page);
  assert.deepEqual(newest.homeworkHistory.map((item) => item.page), [1, 2]);

  const pagesOf = async () => {
    const [{ homeworkPages, homeworkHistory }] = await stored(page);
    return {
      list: homeworkPages.map((item) => `${item.page}${item.done ? ' done' : ''}`),
      history: homeworkHistory.map((item) => item.page).sort(),
    };
  };
  // Over newer data: the older list comes back, page 1 is only on it, and nothing finished is lost.
  await database(page, 'importStudyBackup', ticked);
  assert.deepEqual(await pagesOf(), { list: ['1 done', '2', '3'], history: [2, 3] });
  await database(page, 'importStudyBackup', latest);
  await database(page, 'importStudyBackup', latest);
  assert.deepEqual(await pagesOf(), { list: ['3 done'], history: [1, 2] });

  // A longer time is kept, whichever side has it.
  const longer = structuredClone(ticked);
  longer.pdfs[0].homeworkPages[0].ms = 20 * MINUTE;
  await database(page, 'importStudyBackup', longer);
  await database(page, 'importStudyBackup', latest);
  assert.equal((await stored(page))[0].homeworkHistory.find((item) => item.page === 1).ms, 20 * MINUTE);

  // A backup from before the history, with a tick that has no date.
  const old = structuredClone(ticked);
  delete old.pdfs[0].homeworkPages[0].doneAt;
  const other = await openApp(t);
  await restoreFile(other, old);
  await toast(other, 'Restored 1 book');
  await openHistory(other);
  assert.deepEqual(await rows(other), ['date not known grammar · Page 1 5 min']);

  // Into a fresh library.
  const fresh = await openApp(t);
  await restoreFile(fresh, latest);
  await toast(fresh, 'Restored 1 book');
  await fresh.load();
  await openHistory(fresh);
  assert.equal((await rows(fresh)).length, 3);
  assert.equal(await summary(fresh), '3 pages finished · 5 min in total');

  // A damaged entry rejects the whole file.
  const before = await page.stored('pdfs');
  for (const wrong of [{ page: 0 }, { doneAt: -1 }, { doneAt: 'today' }, { ms: null }]) {
    const damaged = structuredClone(latest);
    damaged.pdfs[0].title = 'Half restored';
    Object.assign(damaged.pdfs[0].homeworkHistory[0], wrong);
    await restoreFile(page, damaged);
    await toast(page, 'Nothing was changed');
    assert.deepEqual(await page.stored('pdfs'), before, JSON.stringify(wrong));
  }
});

test('the backup checks take a history, or none', () => {
  const book = { id: 'a', title: 'A', fileName: 'a.pdf', fileSize: 1, pageCount: 2, lastPage: 1, addedAt: 1, lastOpenedAt: 1 };
  const backup = (fields) => ({ version: 1, exportedAt: 1, pdfs: [{ ...book, ...fields }], annotations: [] });
  checkStudyBackup(backup({}));
  checkStudyBackup(backup({ homeworkHistory: [{ page: 1 }, { page: 2, doneAt: 0, ms: 0 }] }));
  checkStudyBackup(backup({ homeworkPages: [{ page: 1, done: true, doneAt: 5 }] }));
  for (const fields of [{ homeworkHistory: {} }, { homeworkHistory: [null] }, { homeworkHistory: [{}] }, { homeworkHistory: [{ page: 1.5 }] },
    { homeworkHistory: [{ page: 1, doneAt: null }] }, { homeworkHistory: [{ page: 1, ms: -1 }] }, { homeworkPages: [{ page: 1, done: true, doneAt: -1 }] }]) {
    assert.throws(() => checkStudyBackup(backup(fields)), /Invalid/, JSON.stringify(fields));
  }
});
