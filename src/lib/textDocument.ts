import { renderPageThumbnail, type ReadingDocument } from './readingDocument.ts';
import { cleanFileNameToTitle } from './titleUtils.ts';

export interface TextLine {
  /** What a transcript puts before each line, such as "[00:01:35]". */
  time?: string;
  text: string;
}

// The page, in the same units as a PDF's. index.css draws it with these numbers.
// Ink is kept by page, so changing any number here moves the notes in books already added.
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 865;
/** Full-width letters in a row. One more fits, for a 。 that may not start the next row. */
const ROW_LETTERS = 31;
const TIME_LETTERS = 5;
/** Rows on a page. Three more fit, for lines that get longer when furigana is added. */
const PAGE_ROWS = 21;

const TIME = /^\[\d{1,2}(?::\d{2}){1,2}(?:[.,]\d{1,3})?\]\s*/;

/** Reads UTF-8, UTF-16 and Shift JIS, which older Japanese files are often in. */
export async function readText(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mark = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
  for (const encoding of mark ? [mark] : ['utf-8', 'shift_jis']) {
    try {
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
      if (!text.includes('\0')) return text;
    } catch {
      // Not in this encoding.
    }
  }
  throw new Error('is not text that StudyBuddy can read.');
}

function letterWidth(letter: string): number {
  return /[\u0000-\u024f\uff61-\uff9f]/.test(letter) ? 0.6 : 1;
}

function rowLetters({ time }: TextLine): number {
  return time ? ROW_LETTERS - TIME_LETTERS : ROW_LETTERS;
}

function rowsOf(line: TextLine): number {
  let width = 0;
  for (const letter of line.text) width += letterWidth(letter);
  return Math.max(1, Math.ceil(width / rowLetters(line)));
}

/** Cuts a paragraph that is longer than a page, at the end of a sentence if it can. */
function cutLong(line: TextLine): TextLine[] {
  const limit = PAGE_ROWS * rowLetters(line);
  const parts: TextLine[] = [];
  let text = '';
  let width = 0;
  let sentenceEnd = 0;
  for (const letter of line.text) {
    if (width + letterWidth(letter) > limit) {
      const end = sentenceEnd || text.length;
      parts.push({ time: parts.length ? undefined : line.time, text: text.slice(0, end) });
      text = text.slice(end);
      width = [...text].reduce((total, kept) => total + letterWidth(kept), 0);
      sentenceEnd = 0;
    }
    text += letter;
    width += letterWidth(letter);
    if (width > limit / 2 && '。！？」』.!?'.includes(letter)) sentenceEnd = text.length;
  }
  return [...parts, { time: parts.length ? undefined : line.time, text }];
}

/** Shares a text out over pages. It counts letters and measures nothing, so every browser gets the same pages. */
export function paginate(text: string): TextLine[][] {
  const pages: TextLine[][] = [];
  let page: TextLine[] = [];
  let rows = 0;
  for (const written of text.trimEnd().split(/\r\n|\r|\n/)) {
    const time = TIME.exec(written)?.[0] ?? '';
    for (const line of cutLong({ time: time.trim() || undefined, text: written.slice(time.length).trimEnd() })) {
      const needed = rowsOf(line);
      if (page.length > 0 && rows + needed > PAGE_ROWS) {
        pages.push(page);
        page = [];
        rows = 0;
      }
      const last = page.at(-1);
      // One empty line is enough between paragraphs, and none at the top of a page.
      if (!line.time && !line.text && (!last || (!last.time && !last.text))) continue;
      page.push(line);
      rows += needed;
    }
  }
  return page.length > 0 ? [...pages, page] : pages;
}

/**
 * Furigana wider than its kanji can push a line onto one more row. A page that is over full gets
 * smaller letters, so its last lines are never cut off.
 */
function fit(page: HTMLElement): void {
  const room = page.parentElement?.clientHeight;
  if (!room) return;
  page.style.removeProperty('--fit');
  for (let size = 0.96; page.offsetHeight > room && size > 0.5; size -= 0.04) {
    page.style.setProperty('--fit', size.toFixed(2));
  }
}

function buildPage(lines: TextLine[]): HTMLElement {
  const page = document.createElement('div');
  page.lang = 'ja';
  for (const { time, text } of lines) {
    const line = page.appendChild(document.createElement('p'));
    if (time) {
      const stamp = line.appendChild(document.createElement('span'));
      stamp.className = 'text-time';
      stamp.textContent = time;
    }
    line.appendChild(document.createElement('span')).textContent = text;
  }
  new MutationObserver(() => fit(page)).observe(page, { childList: true, subtree: true });
  return page;
}

/** Draws a page as it is laid out in the browser, furigana included. */
function drawText(shown: HTMLElement, canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create a page canvas.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const box = shown.getBoundingClientRect();
  const scale = canvas.width / box.width;
  const letters = new Intl.Segmenter('ja');
  const range = document.createRange();
  const nodes = document.createTreeWalker(shown, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const node = nodes.currentNode as Text;
    const style = getComputedStyle(node.parentElement!);
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * scale}px ${style.fontFamily}`;
    ctx.fillStyle = style.color;
    const ascent = ctx.measureText('').fontBoundingBoxAscent;
    for (const { segment, index } of letters.segment(node.data)) {
      range.setStart(node, index);
      range.setEnd(node, index + segment.length);
      const place = range.getClientRects()[0];
      if (place?.width) ctx.fillText(segment, (place.left - box.left) * scale, (place.top - box.top) * scale + ascent);
    }
  }
}

export function openTextDocument(text: string): ReadingDocument {
  const pages = paginate(text);
  // Each page's nodes are made once and kept: what an extension added to them is still there later.
  const built = new Map<number, HTMLElement>();
  const pageOf = (pageNumber: number) => {
    const page = built.get(pageNumber) ?? buildPage(pages[pageNumber - 1]);
    built.set(pageNumber, page);
    return page;
  };

  return {
    numPages: pages.length,
    pageAspects: pages.map(() => PAGE_HEIGHT / PAGE_WIDTH),
    placeText(pageNumber, container) {
      const page = pageOf(pageNumber);
      if (page.parentElement !== container) container.replaceChildren(page);
      fit(page);
    },
    async getPage(pageNumber) {
      return {
        width: PAGE_WIDTH,
        height: PAGE_HEIGHT,
        render(canvas) {
          const draw = async () => {
            const page = pageOf(pageNumber);
            if (page.isConnected && page.parentElement?.clientWidth) {
              drawText(page.parentElement, canvas);
              return;
            }
            // A page that isn't on screen is laid out unseen for a moment.
            const unseen = document.createElement('div');
            unseen.className = 'text-page';
            unseen.style.cssText = `position: fixed; inset: 0 auto auto 0; width: ${PAGE_WIDTH}px; height: ${PAGE_HEIGHT}px; visibility: hidden`;
            const copy = page.cloneNode(true) as HTMLElement;
            unseen.append(copy);
            document.body.append(unseen);
            try {
              fit(copy);
              drawText(unseen, canvas);
            } finally {
              unseen.remove();
            }
          };
          return { promise: draw(), cancel: () => {} };
        },
      };
    },
  };
}

export async function prepareText(file: File) {
  const text = await readText(file).catch((error) => {
    throw new Error(`“${file.name}” ${error instanceof Error && error.name === 'Error' ? error.message : 'could not be read.'}`);
  });
  const pageDocument = openTextDocument(text);
  if (pageDocument.numPages === 0) throw new Error(`“${file.name}” has no text in it.`);
  return {
    data: file,
    skipped: [],
    title: cleanFileNameToTitle(file.name),
    pageCount: pageDocument.numPages,
    fileSize: file.size,
    thumbnailDataUrl: await renderPageThumbnail(pageDocument, 1, 320),
  };
}
