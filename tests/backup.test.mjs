import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from './app.mjs';

test('a backup brings back notes and progress in the same library', async (t) => {
  const page = await openApp(t);
  await page.addPdf(3);
  await page.openBook();
  await page.draw([[0.2, 0.3], [0.4, 0.3]]);
  await page.until(async () => (await testTools.stored('annotations')).length === 1);
  const result = await page.run(async () => {
    const db = await import('/src/lib/db.ts');
    const backup = JSON.parse(JSON.stringify(await db.exportStudyBackup()));
    const { id } = backup.pdfs[0];
    await db.saveAnnotations(id, new Map([[1, []]]));
    await db.updatePdfMeta(id, { title: 'Changed' });
    await db.importStudyBackup(backup);
    return { fields: Object.keys(backup).sort(), books: await testTools.stored('pdfs'), pages: await testTools.stored('annotations') };
  });
  assert.deepEqual(result.fields, ['annotations', 'exportedAt', 'pdfs', 'version']);
  assert.equal(result.books[0].title, 'test book');
  assert.deepEqual(result.books[0].annotatedPages, [1]);
  assert.equal(result.pages[0].annotations.length, 1);
});
