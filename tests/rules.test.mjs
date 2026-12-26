// The pure rules: no browser needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { deconjugate } from '../src/lib/deconjugate.ts';
import { lookUpTerm, splitTerms } from '../src/lib/dictionaryLookup.ts';
import { parseDefinitions } from '../src/lib/renshuu.ts';
import { lookupText } from '../src/lib/selection.ts';
import { getProgressPercent, getStudyStatus } from '../src/lib/format.ts';
import {
  changeHomeworkPages, finishedPages, homeworkHistoryOf, joinHistory, keepFinished, keepLongerTimes, parseHomeworkPages,
  timeHomeworkPage, totalHomeworkTime, unfinishedPages,
} from '../src/lib/homework.ts';
import { hitTestStroke } from '../src/lib/ink.ts';
import { formatStudyTime, pauseStudySession, startStudySession, studyElapsed, updateStudyFocus } from '../src/lib/studySession.ts';
import { cleanFileNameToTitle, deriveProperTitle } from '../src/lib/titleUtils.ts';

test('homework pages are read from numbers and ranges', () => {
  assert.deepEqual(parseHomeworkPages('14, 3, 7–10, 8', 20), [3, 7, 8, 9, 10, 14]);
  for (const wrong of ['', '0', '21', '9-7', 'three', '3,,4']) assert.throws(() => parseHomeworkPages(wrong, 20), wrong);
});

test('clearing done homework leaves the unfinished pages', () => {
  assert.deepEqual(unfinishedPages([{ page: 1, done: true }, { page: 2, done: false }, { page: 3, done: true }]), [{ page: 2, done: false }]);
  assert.deepEqual(unfinishedPages([]), []);
});

test('homework changes keep what was done', () => {
  const start = [{ page: 3, done: true }];
  assert.deepEqual(changeHomeworkPages(start, { type: 'set-done', page: 3, done: true }, 10), start, 'no date is made up');
  assert.deepEqual(changeHomeworkPages(start, { type: 'add', pages: [3, 2, 99] }, 10), [{ page: 2, done: false }, { page: 3, done: true }]);
  assert.deepEqual(changeHomeworkPages(start, { type: 'set-done', page: 3, done: false }, 10), [{ page: 3, done: false }]);
  assert.deepEqual(changeHomeworkPages(start, { type: 'remove', page: 3 }, 10), []);
});

test('only an unticked homework page collects time', () => {
  const pages = [{ page: 2, done: false }, { page: 3, done: true, ms: 50 }];
  const once = timeHomeworkPage(pages, 2, 100);
  assert.deepEqual(once, [{ page: 2, done: false, ms: 100 }, { page: 3, done: true, ms: 50 }]);
  assert.equal(timeHomeworkPage(once, 2, 5)[0].ms, 105);
  assert.equal(timeHomeworkPage(pages, 3, 100), null, 'ticked');
  assert.equal(timeHomeworkPage(pages, 4, 100), null, 'not homework');
  assert.equal(totalHomeworkTime(once), 150);
  assert.equal(totalHomeworkTime([]), 0);
});

test('a homework time survives ticking, unticking and adding pages, and goes with its page', () => {
  const start = [{ page: 2, done: false, ms: 100 }];
  const ticked = changeHomeworkPages(start, { type: 'set-done', page: 2, done: true }, 10, 5000);
  assert.deepEqual(ticked, [{ page: 2, done: true, ms: 100, doneAt: 5000 }]);
  assert.deepEqual(changeHomeworkPages(ticked, { type: 'set-done', page: 2, done: true }, 10, 9000), ticked, 'the first day stays');
  const unticked = changeHomeworkPages(ticked, { type: 'set-done', page: 2, done: false }, 10);
  assert.equal(timeHomeworkPage(unticked, 2, 1)[0].ms, 101);
  assert.equal(changeHomeworkPages(start, { type: 'add', pages: [1, 2] }, 10)[1].ms, 100);
  assert.deepEqual(changeHomeworkPages(start, { type: 'remove', page: 2 }, 10), []);
});

test('a restore keeps the longer time of each page, never the sum', () => {
  const restored = [{ page: 1, done: true, ms: 100 }, { page: 2, done: false, ms: 900 }, { page: 3, done: false }, { page: 4, done: false }];
  const here = [{ page: 1, done: false, ms: 500 }, { page: 2, done: false, ms: 200 }, { page: 3, done: false, ms: 7 }, { page: 9, done: false, ms: 9 }];
  assert.deepEqual(keepLongerTimes(restored, here),
    [{ page: 1, done: true, ms: 500 }, { page: 2, done: false, ms: 900 }, { page: 3, done: false, ms: 7 }, { page: 4, done: false }]);
});

test('only a ticked page that leaves the list joins the history', () => {
  const pages = [{ page: 1, done: true, doneAt: 5, ms: 100 }, { page: 2, done: false, ms: 7 }, { page: 3, done: true }];
  assert.deepEqual(finishedPages(pages), [{ page: 1, doneAt: 5, ms: 100 }, { page: 3 }]);
  assert.deepEqual(keepFinished([{ page: 9, doneAt: 1 }], pages), [{ page: 9, doneAt: 1 }, { page: 1, doneAt: 5, ms: 100 }, { page: 3 }]);
  assert.equal(keepFinished(undefined, [pages[1]]), undefined);
});

test('the history holds cleared and ticked pages, newest first, and unticking takes a page out', () => {
  const book = {
    id: 'a', title: 'Genki',
    homeworkHistory: [{ page: 4 }, { page: 1, doneAt: 10 }],
    homeworkPages: [{ page: 2, done: true, doneAt: 30, ms: 5 }, { page: 3, done: false }],
  };
  const other = { id: 'b', title: 'Tobira', homeworkHistory: [{ page: 8, doneAt: 20 }] };
  const shown = () => homeworkHistoryOf([book, other, { id: 'c', title: 'New' }])
    .map(({ title, page, doneAt }) => [title, page, doneAt]);
  assert.deepEqual(shown(), [['Genki', 2, 30], ['Tobira', 8, 20], ['Genki', 1, 10], ['Genki', 4, undefined]]);
  book.homeworkPages = changeHomeworkPages(book.homeworkPages, { type: 'set-done', page: 2, done: false }, 10);
  assert.deepEqual(book.homeworkPages[0], { page: 2, done: false, ms: 5 });
  assert.deepEqual(shown(), [['Tobira', 8, 20], ['Genki', 1, 10], ['Genki', 4, undefined]]);
});

test('a restore joins the histories without listing a finish twice', () => {
  // The list after the restore, and what the library and the backup each know as finished.
  const list = [{ page: 1, done: true, doneAt: 10, ms: 50 }, { page: 2, done: false }, { page: 3, done: true }];
  const here = [{ page: 1, doneAt: 10, ms: 80 }, { page: 2, doneAt: 20, ms: 5 }, { page: 5, doneAt: 40 }, { page: 3 }];
  const backup = [{ page: 2, doneAt: 20, ms: 9 }, { page: 2, doneAt: 25 }, { page: 1, doneAt: 10, ms: 50 }, { page: 3 }, { page: 6, ms: 1 }];
  const joined = joinHistory(list, [...here, ...backup]);
  assert.deepEqual(joined.homeworkPages, [{ page: 1, done: true, doneAt: 10, ms: 80 }, { page: 2, done: false }, { page: 3, done: true }]);
  assert.deepEqual(joined.homeworkHistory, [{ page: 2, doneAt: 20, ms: 9 }, { page: 5, doneAt: 40 }, { page: 2, doneAt: 25 }, { page: 6, ms: 1 }]);
  assert.deepEqual(joinHistory(joined.homeworkPages, joined.homeworkHistory), joined, 'restoring again changes nothing');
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

test('every text colour is readable on every dark surface', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const light = (name) => {
    const hex = css.match(new RegExp(`--color-${name}: #(\\w{6});`))[1];
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const text of ['ink', 'ink-muted', 'ink-subtle', 'hanko']) {
    for (const surface of ['washi', 'desk', 'paper']) {
      const contrast = (light(text) + 0.05) / (light(surface) + 0.05);
      assert.ok(contrast >= 4.5, `${text} on ${surface} is ${contrast.toFixed(2)}:1`);
    }
  }
});

test('selected words are tidied for the dictionary', () => {
  assert.equal(lookupText(' 図書\n館 '), '図書館');
  assert.equal(lookupText('食べ\r\nられる'), '食べられる');
  assert.equal(lookupText('コー\nヒー'), 'コーヒー');
  assert.equal(lookupText('study\n desk'), 'study desk');
  assert.equal(lookupText('  \n '), '');
  // A passage is kept for translating; a whole page isn't.
  assert.equal(lookupText('長'.repeat(61)), '長'.repeat(61));
  assert.equal(lookupText('長'.repeat(1001)), '');
});

test('a search is split into its words', () => {
  assert.deepEqual(splitTerms('はきます、かぶります　'), { terms: ['はきます', 'かぶります'], dropped: false });
  assert.deepEqual(splitTerms('はく　かぶる ねこ').terms, ['はく', 'かぶる', 'ねこ']);
  assert.deepEqual(splitTerms('猫,犬，鳥;魚；馬/牛／羊\n豚。').terms, ['猫', '犬', '鳥', '魚', '馬']);
  assert.deepEqual(splitTerms('wake up').terms, ['wake up']);
  assert.deepEqual(splitTerms('wake up, ねこ').terms, ['wake up', 'ねこ']);
  assert.deepEqual(splitTerms('ねこ、ねこ').terms, ['ねこ']);
  assert.deepEqual(splitTerms('一、二、三、四、五、六'), { terms: ['一', '二', '三', '四', '五'], dropped: true });
  assert.deepEqual(splitTerms(' 、　').terms, []);
});

test('conjugated words lead back to their dictionary forms', () => {
  const guesses = (term) => deconjugate(term).map((group) => group.map((guess) => (guess.suru ? `${guess.word}+する` : guess.word)).join('|'));
  // The likeliest form of each comes first; a `|` joins forms that are asked for together.
  const first = {
    はきます: 'はく', かぶります: 'かぶる', かぶり: 'かぶる', はきました: 'はく', はきません: 'はく', はきませんでした: 'はく', はきましょう: 'はく', はきましょうか: 'はく', 食べますか: '食べる', 食べていますか: '食べる',
    食べます: '食べる', 見ました: '見る', います: 'いる', 言います: '言う', 行きます: '行く', おきます: 'おく|おきる', 来ます: '来る', きます: 'くる|きる', します: 'する',
    勉強しました: '勉強+する', 話します: '話す', はなします: 'はなす',
    かぶって: 'かぶる', 書いて: '書く', 泳いだ: '泳ぐ', 読んで: '読む', よんで: 'よむ|よぶ', 行って: '行く', 話した: '話す', 食べた: '食べる', して: 'する', きて: 'くる|きる',
    食べてください: '食べる', はいています: 'はく', かぶっていました: 'かぶる', 読んでいる: '読む', 食べている: '食べる', 寝てる: '寝る', 食べてます: '食べる|食べてる', 捨てます: '捨る|捨てる',
    かぶらない: 'かぶる', 書かなかった: '書く', 買わない: '買う', 食べない: '食べる', しない: 'する', こない: 'くる', 勉強しない: '勉強+する',
    はきたい: 'はく', 食べたかった: '食べる', したい: 'する',
    高かった: '高い', 高くない: '高い', 高くなかった: '高い', 高くて: '高い', 高ければ: '高い', よかった: 'いい',
  };
  for (const [term, expected] of Object.entries(first)) assert.equal(guesses(term)[0], expected, term);
  assert.ok(guesses('起きます').includes('起きる'));
  assert.ok(guesses('待って').includes('待つ'));
  assert.ok(guesses('分かった').includes('分かる'));
  // A stem on its own is a weak sign: a kana one gets a single guess.
  assert.deepEqual(guesses('かぶり'), ['かぶる']);
  for (const plain of ['ねこ', '猫', 'コーヒー', 'かばん', 'せんせい', 'とけい', 'wake up', 'eat', 'き', '']) assert.deepEqual(guesses(plain), [], plain);
});

test('a word costs one lookup, and a form at most four more', async () => {
  const asked = [];
  const nothing = async (query) => { asked.push(query); return { query, page: 1, totalPages: 1, words: [] }; };
  for (const [term, most] of [['ねこ', 1], ['wake up', 1], ['はきます', 3], ['かぶり', 2], ['待たなくて', 5], ['かった', 5], ['いっていました', 5]]) {
    asked.length = 0;
    await lookUpTerm(term, nothing);
    assert.ok(asked.length <= most && asked[0] === term, `${term}: ${asked}`);
  }
  // A noun that only looks like the form is not shown as its dictionary word.
  const noun = { spelling: 'はく', reading: '', partOfSpeech: 'adverb', meanings: [], otherForms: [] };
  const { result } = await lookUpTerm('はきます', async (query) => ({ query, page: 1, totalPages: 1, words: query === 'はく' ? [noun] : [] }));
  assert.deepEqual(result.forms, []);
});

test('definitions are read in every shape Renshuu might send', () => {
  assert.deepEqual(parseDefinitions(['to wear', ' to put on ']), ['to wear', 'to put on']);
  assert.deepEqual(parseDefinitions('to wear'), ['to wear']);
  assert.deepEqual(parseDefinitions({ fre: ['porter'], eng: ['to wear'] }), ['to wear']);
  assert.deepEqual(parseDefinitions({ eng: 'to wear' }), ['to wear']);
  assert.deepEqual(parseDefinitions([{ eng: 'to wear' }, { eng: ['to put on'] }]), ['to wear', 'to put on']);
  assert.deepEqual(parseDefinitions({ ger: ['tragen'] }), ['tragen']);
  for (const junk of [undefined, null, 4, true, '', '  ', [], {}, [null, 7, {}], { id: 3 }]) assert.deepEqual(parseDefinitions(junk), []);
});
