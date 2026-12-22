// The exported PNG must look like the page on screen.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

const TEXTS = {
  japanese: '「今日は、とても天気がいいですね。」と田中さんが言いました。明日は学校で漢字のテストがありますから、今晩はたくさん勉強しなければなりません。',
  english: 'A long note in English that has to wrap at spaces, with one unbreakablewordunbreakablewordunbreakableword inside.\n\nAnd a second paragraph.',
};

for (const [name, text] of Object.entries(TEXTS)) {
  for (const anchor of [undefined, 'left-center', 'center']) {
    test(`a long ${name} note (${anchor ?? 'top left'}) fills the same place in the PNG`, async (t) => {
      const page = await openApp(t);
      await page.addPdf(1);
      const note = { id: 'n', type: 'text', anchor, x: anchor === 'center' ? 0.5 : 0.62, y: 0.6, text, color: '#c83226', fontSize: 0.022, createdAt: 1, updatedAt: 1 };
      await page.run(async (annotation) => {
        const db = await import('/src/lib/db.ts');
        await db.saveAnnotations((await db.listPdfs())[0].id, new Map([[1, [annotation]]]));
      }, note);
      await page.openBook();
      await page.until(() => document.querySelector('[data-note-text-id]'));
      const { screen, png } = await page.run(async (annotation) => {
        const { renderAnnotationsToCanvas } = await import('/src/lib/ink.ts');
        const surface = document.querySelector('[data-page-number]').getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(document.querySelector('[data-note-text-id]'));
        const rects = [...range.getClientRects()].filter(({ width }) => width > 0);
        const canvas = document.createElement('canvas');
        canvas.width = surface.width * 2;
        canvas.height = surface.height * 2;
        const ctx = canvas.getContext('2d');
        renderAnnotationsToCanvas(ctx, [annotation], canvas.width, canvas.height, { textAtWidth: surface.width });
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const box = { left: Infinity, top: Infinity, right: 0, bottom: 0 };
        for (let y = 0; y < canvas.height; y += 1) {
          for (let x = 0; x < canvas.width; x += 1) {
            if (data[(y * canvas.width + x) * 4 + 3] < 128) continue;
            box.left = Math.min(box.left, x / 2);
            box.right = Math.max(box.right, x / 2);
            box.top = Math.min(box.top, y / 2);
            box.bottom = Math.max(box.bottom, y / 2);
          }
        }
        return {
          screen: {
            left: Math.min(...rects.map((rect) => rect.left)) - surface.left, right: Math.max(...rects.map((rect) => rect.right)) - surface.left,
            top: Math.min(...rects.map((rect) => rect.top)) - surface.top, bottom: Math.max(...rects.map((rect) => rect.bottom)) - surface.top,
          },
          png: box,
        };
      }, note);
      const near = (side, slack) => assert.ok(Math.abs(screen[side] - png[side]) < slack, `${side}: ${screen[side]} on screen, ${png[side]} in the PNG`);
      // Letters don't fill their line's whole height or width.
      near('left', 14);
      near('right', 16);
      near('top', 14);
      near('bottom', 14);
      if (!anchor) await page.shot(`note-${name}`);
    });
  }
}
