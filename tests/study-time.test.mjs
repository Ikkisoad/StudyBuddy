// The study timer's time is kept per day and per book. The page's clock is moved forward by hand.
import assert from 'node:assert/strict';
import test from 'node:test';
import { countedStudyTime, startStudySession, updateStudyFocus } from '../src/lib/studySession.ts';
import { addToStudyTime, formatStudyDuration, studyDay, studyWeek } from '../src/lib/studyTime.ts';
import { openApp } from './app.mjs';

const MINUTE = 60_000;

test('days and weeks follow the calendar', () => {
  assert.equal(studyDay(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  const days = (date, first) => studyWeek(date, first).map(studyDay);
  assert.deepEqual([days(new Date(2026, 11, 21), 1)[0], days(new Date(2026, 11, 21), 1)[6]], ['2026-12-21', '2026-12-27']);
  assert.deepEqual([days(new Date(2026, 11, 21), 7)[0], days(new Date(2026, 11, 20), 7)[0]], ['2026-12-20', '2026-12-20']);
  assert.equal(days(new Date(2027, 0, 1), 1)[0], '2026-12-28');
});

test('time is added up and written in words', () => {
  let records = addToStudyTime([], '2026-12-21', 'a', 1000);
  records = addToStudyTime(records, '2026-12-21', 'a', 500);
  records = addToStudyTime(records, '2026-12-22', 'a', 7);
  assert.deepEqual(records.map(({ key, ms }) => [key, ms]), [['2026-12-21:a', 1500], ['2026-12-22:a', 7]]);
  assert.deepEqual([0, 30_000, 25 * MINUTE, 60 * MINUTE, 130 * MINUTE].map(formatStudyDuration),
    ['0 min', 'under a minute', '25 min', '1 h', '2 h 10 min']);
});

test('time away counts only once the user is back', () => {
  const left = updateStudyFocus(startStudySession(null, 0), true, 10_000, 5 * MINUTE);
  assert.equal(countedStudyTime(left, 40_000), 10_000);
  assert.equal(countedStudyTime(updateStudyFocus(left, false, 40_000, 5 * MINUTE), 40_000), 40_000);
  assert.equal(countedStudyTime(updateStudyFocus(left, false, 20 * MINUTE, 5 * MINUTE), 20 * MINUTE), 10_000);
});

const movableClock = (page) => page.run(() => {
  const real = Date.now.bind(Date);
  window.ahead = 0;
  Date.now = () => real() + window.ahead;
});
/** Moves the clock, and gives the timer a second to notice: two jumps at once look like sleep. */
const pass = async (page, minutes) => {
  await page.run((ms) => { window.ahead += ms; }, minutes * MINUTE);
  await new Promise((resolve) => setTimeout(resolve, 1200));
};
/** Minutes kept so far, by book title. */
const kept = async (page) => {
  const books = new Map((await page.stored('pdfs')).map(({ id, title }) => [id, title]));
  return Object.fromEntries((await page.stored('studyTime')).map(({ pdfId, ms }) => [books.get(pdfId) ?? pdfId, Math.floor(ms / MINUTE)]));
};
const keptMinutes = (page, minutes) => page.until(async (ms) =>
  (await testTools.stored('studyTime')).reduce((sum, record) => sum + record.ms, 0) >= ms, minutes * MINUTE);

test('time is kept per book while the timer runs, through a reload, a restore and a removed book', async (t) => {
  const page = await openApp(t);
  await page.addPdf(1, 'grammar.pdf');
  await page.addPdf(2, 'reading.pdf');
  await movableClock(page);
  await page.click('Start session');
  await pass(page, 2);
  await keptMinutes(page, 2);
  await page.openBook('grammar');
  await pass(page, 4);
  await page.click('Back to Library');
  await keptMinutes(page, 6);
  await page.openBook('reading');
  await pass(page, 3);
  await keptMinutes(page, 9);
  // No pause and no end: the page just goes away.
  await page.load();
  assert.deepEqual(await kept(page), { '': 2, grammar: 4, reading: 3 });

  await page.until(() => document.body.innerText.includes('Studied today: 9 min'));
  await page.click('Studied today: 9 min');
  await page.until(() => document.querySelector('dialog[open]')?.innerText.includes('grammar'));
  const words = await page.run(() => document.querySelector('dialog').innerText.replace(/\s+/g, ' '));
  for (const line of ['Today 9 min', 'This week 9 min', 'In all 9 min', '(today) 9 min', 'grammar 4 min reading 3 min No book open 2 min']) {
    assert.ok(words.includes(line), `${line} in ${words}`);
  }
  await page.shot('study-time');
  await page.key('Escape');
  await page.until(() => !document.querySelector('dialog'));

  const backup = await page.run(() => import('/src/lib/db.ts').then((db) => db.exportStudyBackup()));
  await page.run((file) => import('/src/lib/db.ts').then((db) => db.importStudyBackup(file)), backup);
  assert.deepEqual(await kept(page), { '': 2, grammar: 4, reading: 3 }, 'restoring twice counts once');
  const other = await openApp(t);
  await other.run((file) => import('/src/lib/db.ts').then((db) => db.importStudyBackup(file)), backup);
  assert.deepEqual(await kept(other), { '': 2, grammar: 4, reading: 3 });

  await page.click('Remove grammar');
  await page.click('Delete');
  await page.click('Studied today: 9 min');
  await page.until(() => document.querySelector('dialog[open]')?.innerText.includes('Removed books'));
});

test('opening a page from the homework list pauses the timer, and ticking a box does not', async (t) => {
  const page = await openApp(t);
  await page.addPdf(2, 'grammar.pdf');
  await page.addPdf(2, 'reading.pdf');
  for (const title of ['grammar', 'reading']) {
    await page.openBook(title);
    await page.click('Save page to homework');
    await page.click('Back to Library');
  }
  await movableClock(page);
  const paused = () => page.run(() => document.body.innerText.includes('Timer paused.'));

  // With no timer running there is nothing to stop, or to say.
  await page.click('Homework');
  await page.click('Open grammar, page 1');
  await page.until(() => !document.querySelector('dialog'));
  assert.equal(await paused(), false);

  await page.click('Start session');
  await pass(page, 2);
  await page.click('Homework');
  await page.run(() => document.querySelector('dialog input[type="checkbox"]').click());
  await page.until(async () => (await testTools.stored('pdfs')).some((book) => book.homeworkPages.some((item) => item.done)));
  assert.equal(await page.run(() => Boolean(testTools.button('Pause session'))), true, 'ticking leaves it running');

  await page.click('Open reading, page 1');
  await page.until(() => testTools.button('Resume session') && document.body.innerText.includes('Timer paused.'));
  await keptMinutes(page, 2);
  await page.shot('homework-paused');
  const clock = () => page.run(() => testTools.button('Resume session').innerText.trim());
  const stopped = await clock();
  await pass(page, 5);
  assert.equal(await clock(), stopped);
  assert.deepEqual(await kept(page), { grammar: 2 }, 'the time is the book that was being read');

  await page.click('Resume session');
  await pass(page, 3);
  // The next unfinished page is in the book that is open.
  await page.click('Homework');
  await page.click('Open next');
  await page.until(() => testTools.button('Resume session'));
  await keptMinutes(page, 5);
  assert.deepEqual(await kept(page), { grammar: 2, reading: 3 });
});

test('pausing keeps the time, and time the computer slept is not counted', async (t) => {
  const page = await openApp(t);
  await movableClock(page);
  await page.click('Start session');
  await pass(page, 3);
  await page.click('Pause session');
  await keptMinutes(page, 3);
  await pass(page, 30);
  await page.click('Resume session');
  await new Promise((resolve) => setTimeout(resolve, 1200));
  await pass(page, 480);
  await page.until(() => document.body.innerText.includes('I stopped the clock at'));
  assert.deepEqual(await kept(page), { '': 3 });
});

const awayField = (page) => page.run(() => document.querySelector('#geovanna-away')?.value);
const savedAway = (page) => page.run(() => JSON.parse(localStorage.getItem('studybuddy.geovanna.preferences')).awayMinutes);
const openSettings = async (page) => {
  await page.click('Geovanna settings');
  await page.until(() => document.querySelector('#geovanna-away'));
};
/** Types over what is in the field, key by key, without leaving it. */
const typeAway = async (page, text) => {
  await page.run(() => { const field = document.querySelector('#geovanna-away'); field.focus(); field.select(); });
  if (!text) return page.key('Backspace');
  for (const key of text) await page.send('Input.insertText', { text: key });
};

test('a time away of your own is kept after a reload and is when Geovanna calls you back', async (t) => {
  const page = await openApp(t);
  await openSettings(page);
  assert.equal(await awayField(page), '5');
  await typeAway(page, '45');
  assert.equal(await savedAway(page), 5, 'nothing changes until the field is left');
  await page.key('Enter');
  await page.until(() => JSON.parse(localStorage.getItem('studybuddy.geovanna.preferences')).awayMinutes === 45);
  await page.shot('geovanna-away');

  await page.load();
  await openSettings(page);
  assert.equal(await awayField(page), '45');
  await page.key('Escape');
  await page.until(() => !document.querySelector('#geovanna-settings'));

  await movableClock(page);
  await page.click('Start session');
  await page.run(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const look = async (minutes) => {
    await pass(page, minutes);
    await page.run(() => document.dispatchEvent(new Event('visibilitychange')));
  };
  await look(6);
  await look(38);
  assert.equal(await page.run(() => Boolean(testTools.button('Pause session'))), true, 'still running after 44 minutes');
  await look(2);
  await page.until(() => testTools.button('Resume session') && document.body.innerText.includes('I stopped the clock at'));
});

test('a time away that is half typed or out of range never breaks the setting', async (t) => {
  const page = await openApp(t);
  await page.addPdf(3);
  await page.openBook();
  await openSettings(page);

  // Empty, or not yet a number: the value in use comes back.
  for (const junk of ['', '-', 'e']) {
    await typeAway(page, junk);
    await page.key('Tab');
    await page.until(() => document.querySelector('#geovanna-away').value === '5');
    assert.equal(await savedAway(page), 5);
  }
  for (const [typed, used] of [['0', 1], ['999', 240], ['12.6', 13]]) {
    await typeAway(page, typed);
    await page.key('Tab');
    await page.until((value) => document.querySelector('#geovanna-away').value === value, String(used));
    assert.equal(await savedAway(page), used);
  }

  // Arrow keys belong to the field: neither the page nor Geovanna moves.
  await typeAway(page, '20');
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp']) await page.key(key);
  assert.equal(await awayField(page), '21');
  assert.equal(await page.run(() => document.querySelector('[data-page-number]').dataset.pageNumber), '1');
  assert.equal(await page.run(() => JSON.parse(localStorage.getItem('studybuddy.geovanna.preferences')).position), null);

  // Closing the menu keeps what was typed.
  await page.key('Escape');
  await page.until(() => !document.querySelector('#geovanna-settings'));
  await openSettings(page);
  assert.equal(await awayField(page), '21');
  await typeAway(page, '30');
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 450, button: 'left', buttons: 1, clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 450, button: 'left', buttons: 0, clickCount: 1 });
  await page.until(() => !document.querySelector('#geovanna-settings'));
  await page.until(() => JSON.parse(localStorage.getItem('studybuddy.geovanna.preferences')).awayMinutes === 30);

  // What an older version saved still counts, and anything else is five minutes.
  for (const [saved, used] of [[30, '30'], [1, '1'], [240, '240'], [0, '5'], [241, '5'], [2.5, '5'], ['45', '5'], [null, '5']]) {
    await page.reloadAfter(`() => localStorage.setItem('studybuddy.geovanna.preferences', JSON.stringify({ awayMinutes: ${JSON.stringify(saved)} }))`);
    await openSettings(page);
    assert.equal(await awayField(page), used, `saved ${JSON.stringify(saved)}`);
    await page.key('Escape');
  }
});
