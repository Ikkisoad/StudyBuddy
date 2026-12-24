// Text files: reading them, sharing them out over pages, and studying them with a furigana extension.
import assert from 'node:assert/strict';
import test from 'node:test';
import { paginate, readText } from '../src/lib/textDocument.ts';
import { fakeRenshuu, openApp } from './app.mjs';

const lettersOf = (pages) => pages.flat().map(({ text }) => text).join('');

test('text is read in the encodings Japanese files come in', async () => {
  const sjis = Buffer.from([0x8e, 0xad, 0x82, 0xc6, 0x89, 0x4a]);
  const utf16 = Buffer.from('\ufeff鹿と雨', 'utf16le');
  for (const [name, bytes] of Object.entries({
    'UTF-8': Buffer.from('鹿と雨'), 'UTF-8 with a mark': Buffer.from('\ufeff鹿と雨'), 'Shift JIS': sjis,
    'UTF-16': utf16, 'UTF-16, big end first': Buffer.from(utf16).swap16(),
  })) assert.equal(await readText(new Blob([bytes])), '鹿と雨', name);
  await assert.rejects(readText(new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13, 0xff])])), /not text/);
});

test('a transcript keeps every line, in order, with its time beside it', () => {
  const lines = Array.from({ length: 70 }, (_, index) => `[00:01:${String(index % 60).padStart(2, '0')}] ${index}番目の文です。`);
  const pages = paginate(`${lines.join('\r\n')}\r\n`);
  assert.deepEqual(pages.flat().map(({ time, text }) => `${time} ${text}`), lines);
  assert.deepEqual(pages.map(({ length }) => length), [21, 21, 21, 7]);
  assert.deepEqual(paginate('［注］\n[1] 本\n12:30 に来た'), [[{ time: undefined, text: '［注］' }, { time: undefined, text: '[1] 本' }, { time: undefined, text: '12:30 に来た' }]]);
});

test('paragraphs, empty lines and a file with no line breaks', () => {
  assert.deepEqual(paginate('\n\n一\n\n\n\n二\n').flat().map(({ text }) => text), ['一', '', '二']);
  assert.deepEqual([paginate(''), paginate(' \n　\n')], [[], []]);
  const novel = '「今日は、いい天気ですね。」と田中さんが言いました。'.repeat(200);
  const pages = paginate(novel);
  assert.equal(lettersOf(pages), novel);
  assert.ok(pages.length > 5);
  for (const [{ text }] of pages) assert.match(text, /[。」]$/);
  const unbroken = '𠮷へ'.repeat(3000);
  assert.equal(lettersOf(paginate(unbroken)), unbroken);
});

const TRANSCRIPT = Array.from({ length: 90 }, (_, index) => `[00:0${Math.floor(index / 60)}:${String(index % 60).padStart(2, '0')}] ${[
  '公園に猫が三匹いる。', '電車はとても速い。', '秋は山の色がきれいですよ。寒いのに毎朝歩いて、今帰ってきた。どうして早く起きたの？眠くない？',
][index % 3]}`).join('\n');

const addText = async (page, text, name = 'talk_01.txt') => {
  await page.run((words, file) => testTools.choose(document.querySelector('input[accept*=".txt"]'), [new File([words], file, { type: 'text/plain' })]), text, name);
};

/** Adds a text and opens it, with a stand-in for a furigana extension as `addFurigana`. */
async function openText(t, text = TRANSCRIPT) {
  const page = await openApp(t);
  await addText(page, text);
  await page.openBook('talk 01');
  await page.until(() => document.querySelector('[data-page-number="1"] .text-page p'));
  /** What such an extension does: every kanji word on the web page becomes <ruby> with its reading. */
  await page.run(() => {
    window.addFurigana = (reading = (word) => 'かな'.repeat(word.length)) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (node) =>
        /\p{Script=Han}/u.test(node.data) && !node.parentElement.closest('ruby, script, style, textarea') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP);
      const found = [];
      while (walker.nextNode()) found.push(walker.currentNode);
      for (const node of found) {
        node.replaceWith(...node.data.split(/(\p{Script=Han}+)/u).filter(Boolean).map((part) => {
          if (!/\p{Script=Han}/u.test(part)) return part;
          const ruby = document.createElement('ruby');
          const rt = document.createElement('rt');
          rt.textContent = reading(part);
          ruby.append(part, rt);
          return ruby;
        }));
      }
      return found.length;
    };
  });
  return page;
}

test('a text file is a book of real, visible text', async (t) => {
  const page = await openText(t);
  const [book] = await page.stored('pdfs');
  assert.deepEqual([book.title, book.fileName, book.sourceType, book.lastPage], ['talk 01', 'talk_01.txt', 'text', 1]);
  assert.match(book.thumbnailDataUrl, /^data:image\/jpeg/);
  const seen = await page.run(() => {
    const words = document.querySelector('[data-page-number="1"] p span:last-child');
    const { left, top, height } = words.getBoundingClientRect();
    return {
      pages: document.querySelectorAll('.text-page').length,
      lines: document.querySelectorAll('.text-page p').length,
      color: getComputedStyle(words).color, lang: words.closest('[lang]').lang,
      // The words themselves are under the mouse, for extensions that look there.
      hit: document.elementFromPoint(left + 5, top + height / 2) === words,
      cut: [...document.querySelectorAll('.text-page')].filter((box) => box.firstElementChild.offsetHeight > box.clientHeight).length,
    };
  });
  assert.deepEqual(seen, { pages: book.pageCount, lines: 90, color: 'rgb(26, 26, 26)', lang: 'ja', hit: true, cut: 0 });
  await page.shot('text');
});

test('furigana from an extension fits, stays, and moves no line', async (t) => {
  const page = await openText(t);
  const tops = () => page.run(() => [...document.querySelectorAll('[data-page-number="1"] p')].map((line) => {
    const paper = line.closest('[data-page-number]').getBoundingClientRect();
    return Math.round((line.getBoundingClientRect().top - paper.top) / paper.width * 1000);
  }));
  const readings = () => page.run(() => document.querySelectorAll('.text-page rt').length);
  const before = await tops();
  assert.ok(await page.run(() => window.addFurigana()) >= 90, 'the whole text is there at once');
  assert.deepEqual(await tops(), before);
  await page.shot('text-furigana');
  const all = await readings();

  await page.click('Zoom in');
  await page.run(() => document.querySelector('[data-page-number="4"]').scrollIntoView());
  await page.until(() => document.querySelector('[aria-label="Current page number"]').value === '4');
  assert.equal(await readings(), all, 'after zooming and scrolling');
  assert.equal(await page.run(() => document.querySelectorAll('[data-page-number="1"] canvas').length), 0, 'far pages have no canvases');
  await page.run(() => document.querySelector('[data-page-number="1"]').scrollIntoView());
  await page.until(() => document.querySelectorAll('[data-page-number="1"] canvas').length === 2);
  await page.click('Switch to single page view');
  await page.until(() => document.querySelectorAll('.text-page rt').length > 0 && document.querySelectorAll('.text-page').length === 1);
  const once = await readings();
  await page.key('ArrowRight');
  await page.until(() => document.querySelector('[data-page-number="2"] rt'));
  await page.key('ArrowLeft');
  await page.until(() => document.querySelector('[data-page-number="1"] rt'));
  assert.equal(await readings(), once, 'after turning pages');

  await page.click('Back to Library');
  await page.openBook('talk 01');
  await page.until(() => document.querySelectorAll('.text-page p').length === 90);
});

test('very long furigana shrinks the letters instead of hiding lines', async (t) => {
  const page = await openText(t, '承る志と鹿。'.repeat(400));
  await page.run(() => window.addFurigana((word) => 'うけたまわる'.repeat(word.length)));
  await page.until(() => document.querySelector('.text-page > div').style.getPropertyValue('--fit'));
  const cut = await page.run(() => [...document.querySelectorAll('.text-page')].filter((box) => box.firstElementChild.offsetHeight > box.clientHeight).length);
  assert.equal(cut, 0);
  await page.shot('text-long-furigana');
});

test('selected words are looked up without their times and furigana', async (t) => {
  const page = await openText(t);
  await page.run(() => localStorage.setItem('studybuddy.renshuu.api-key', 'MADE-UP-KEY'));
  await page.load();
  await fakeRenshuu(page);
  await page.openBook('talk 01');
  await page.run(() => {
    const word = [...document.querySelectorAll('.text-page p')][0].lastElementChild;
    word.innerHTML = '公園に<ruby>猫<rp>(</rp><rt>ねこ</rt><rp>)</rp></ruby>が三匹いる。';
    getSelection().selectAllChildren(word.querySelector('ruby'));
  });
  await page.click('Look up selection in dictionary');
  await page.until(() => window.calls.length > 0);
  assert.equal(await page.run(() => window.calls[0]), '猫');
  const copied = await page.run(() => {
    const lines = document.querySelectorAll('.text-page p');
    getSelection().setBaseAndExtent(lines[0], 0, lines[1], lines[1].childNodes.length);
    return getSelection().toString().replace(/\s/g, '');
  });
  assert.equal(copied, '公園に猫が三匹いる。電車はとても速い。');
});

test('ink on a text is saved, and the exported picture has the words and furigana', async (t) => {
  const page = await openText(t);
  await page.run(() => window.addFurigana());
  await page.key('p');
  await page.draw([[0.2, 0.3], [0.6, 0.3]]);
  await page.until(async () => (await testTools.stored('annotations')).length === 1);
  const { words, reading, blank } = await page.run(async () => {
    const link = await new Promise((resolve) => {
      HTMLAnchorElement.prototype.click = function click() { resolve(this.href); };
      testTools.button('Export page as PNG').click();
    });
    const picture = await createImageBitmap(await (await fetch(link)).blob());
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(picture, 0, 0);
    const paper = document.querySelector('[data-page-number="1"]').getBoundingClientRect();
    const scale = picture.width / paper.width;
    const dark = (left, top, width, height) => {
      const { data } = ctx.getImageData((left - paper.left) * scale, (top - paper.top) * scale, width * scale, height * scale);
      return data.filter((value, index) => index % 4 === 0 && value < 128).length;
    };
    const ruby = document.querySelector('[data-page-number="1"] ruby');
    const above = ruby.querySelector('rt').getBoundingClientRect();
    const range = document.createRange();
    range.selectNode(ruby.firstChild);
    const base = range.getBoundingClientRect();
    return {
      words: dark(base.left, base.top, base.width, base.height),
      reading: dark(above.left, above.top, above.width, above.height),
      blank: dark(paper.left, paper.top, paper.width, 20),
    };
  });
  assert.ok(words > 50 && reading > 20, JSON.stringify({ words, reading }));
  assert.equal(blank, 0);
});

test('a backup with a text in it restores, and the file brings its notes back', async (t) => {
  const page = await openText(t);
  await page.key('p');
  await page.draw([[0.2, 0.5], [0.6, 0.5]]);
  await page.until(async () => (await testTools.stored('annotations')).length === 1);
  await page.click('Back to Library');
  const { needFile } = await page.run(async () => {
    const db = await import('/src/lib/db.ts');
    const backup = JSON.parse(JSON.stringify(await db.exportStudyBackup()));
    await db.deletePdf(backup.pdfs[0].id);
    return db.importStudyBackup(backup);
  });
  assert.equal(needFile, 1);
  await page.load();
  await addText(page, TRANSCRIPT);
  await page.until(() => document.querySelector('[role=status][aria-live]')?.innerText.includes('from your backup are back'));
  const books = await page.stored('pdfs');
  assert.deepEqual([books.length, books[0].needsFile, books[0].annotatedPages], [1, undefined, [1]]);
});

test('a file with no text adds nothing and says why', async (t) => {
  const page = await openApp(t);
  for (const [text, words] of [['\n \n', '“talk_01.txt” has no text in it.'], ['a\0b', '“talk_01.txt” is not text that StudyBuddy can read.']]) {
    await addText(page, text);
    await page.until((message) => document.querySelector('[role=status][aria-live]')?.innerText.includes(message), words);
  }
  assert.deepEqual(await page.stored('pdfs'), []);
});
