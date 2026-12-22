// The pure rules: no browser needed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { getProgressPercent, getStudyStatus } from '../src/lib/format.ts';
import { changeHomeworkPages, parseHomeworkPages } from '../src/lib/homework.ts';
import { hitTestStroke } from '../src/lib/ink.ts';
import { formatStudyTime, pauseStudySession, startStudySession, studyElapsed, updateStudyFocus } from '../src/lib/studySession.ts';
import { cleanFileNameToTitle, deriveProperTitle } from '../src/lib/titleUtils.ts';

test('homework pages are read from numbers and ranges', () => {
  assert.deepEqual(parseHomeworkPages('14, 3, 7–10, 8', 20), [3, 7, 8, 9, 10, 14]);
  for (const wrong of ['', '0', '21', '9-7', 'three', '3,,4']) assert.throws(() => parseHomeworkPages(wrong, 20), wrong);
});

test('homework changes keep what was done', () => {
  const start = [{ page: 3, done: true }];
  assert.deepEqual(changeHomeworkPages(start, { type: 'add', pages: [3, 2, 99] }, 10), [{ page: 2, done: false }, { page: 3, done: true }]);
  assert.deepEqual(changeHomeworkPages(start, { type: 'set-done', page: 3, done: false }, 10), [{ page: 3, done: false }]);
  assert.deepEqual(changeHomeworkPages(start, { type: 'remove', page: 3 }, 10), []);
});

test('the study timer stops at the moment you left', () => {
  let session = startStudySession(null, 1_000);
  session = updateStudyFocus(session, true, 61_000, 300_000);
  assert.equal(updateStudyFocus(session, false, 100_000, 300_000).awaySince, null, 'a short absence counts as study');
  session = updateStudyFocus(session, true, 400_000, 300_000);
  assert.equal(session.pausedForAway, true);
  assert.equal(studyElapsed(session, 999_000), 60_000);
  assert.equal(studyElapsed(pauseStudySession(startStudySession(session, 1_000_000), 1_005_000), 2_000_000), 65_000);
  assert.equal(formatStudyTime(3_725_000), '1:02:05');
});

test('titles come from the PDF unless they say nothing', () => {
  assert.equal(cleanFileNameToTitle('genki_1-3rd_edition.pdf'), 'genki 1 3rd edition');
  assert.equal(deriveProperTitle('Microsoft Word - みんなの日本語.docx', 'x.pdf'), 'みんなの日本語');
  assert.equal(deriveProperTitle('Untitled', 'yotsuba_vol_01.pdf'), 'yotsuba vol 01');
});

test('progress and status follow the last page', () => {
  assert.equal(getStudyStatus(1, 20, 5, 5), 'unstarted');
  assert.equal(getStudyStatus(1, 20, 6, 5), 'reading');
  assert.equal(getStudyStatus(20, 20, 6, 5), 'completed');
  assert.equal(getProgressPercent(5, 20), 25);
});

test('the eraser reaches a stroke, and only from close by', () => {
  const stroke = { type: 'stroke', width: 0.003, points: [{ x: 0.2, y: 0.5, p: 0.5 }, { x: 0.8, y: 0.5, p: 0.5 }] };
  assert.equal(hitTestStroke(stroke, 0.5, 0.505, 1.4), true);
  assert.equal(hitTestStroke(stroke, 0.5, 0.55, 1.4), false);
});
