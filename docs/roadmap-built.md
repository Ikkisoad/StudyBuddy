# Roadmap: built items

The finished items of [ROADMAP.md](../ROADMAP.md), each word for word as it stood, in the
roadmap's order. In the roadmap each leaves a one-line stub that links here.

## A. Top priority: performance, bugs and broken controls

### <a id="n1"></a>N1. First automated tests

- N1. **First automated tests (S).** Added 21 December 2026. There are none today.
  - Node's own test runner already runs the pure rules with no new package (tried with
    `homework.ts` and `format.ts` on Node 23): page ranges, homework changes, the study timer,
    titles, progress, and which strokes the eraser hits.
  - Saving, backup and restore are tested in a real browser.
  - **Your answer (21 December 2026):** "real browser" (over adding `fake-indexeddb`).
  - **Done when:** `npm test` passes, and fails when one of those rules is broken on purpose.
  - ✅ **Built (21 December 2026, by Opus 5.6).** `npm test` checks the app's rules and drives the
    real app in the Chrome (or Edge) already on the computer, hidden, with an empty temporary
    library and no internet. It can't reach your books or Renshuu. No package was added.
    - **The numbers:** 9 tests in 12 seconds.
    - **Tests:** homework pages, the study timer, titles, progress, the eraser; ink, page and
      homework after a reload; the order of image pages; a backup round trip. Breaking the page
      range and the restored title on purpose made them fail.

### <a id="n2"></a>N2. A backup restores into a new browser or a re-added book

- N2. **A backup restores into a new browser or a re-added book (M).** Added 21
  December 2026. **Seen:** a book with ink was backed up, removed and added again from the same
  file. The restore brought back 0 books and 0 pages. A backup only finds a book by an ID that is
  made up anew at each import, so today it can't rescue notes after the browser's data is cleared
  or on another computer.
  - The library's backup menu is also hidden while the library is empty, which is when it is
    needed most.
  - Recognise a book by its contents (or, for backups made before this, by file name, size and
    page count), and keep notes whose book isn't there yet until it is added.
  - **Done when:** after clearing the browser, adding the same file and restoring brings back
    titles, progress, bookmarks, homework, ink and answers, and the app names any book it couldn't
    match.
  - ✅ **Built (21 December 2026, by Opus 5.6).** A backup now brings everything back after a book was
    removed and added again, and in a new browser. A restored book whose file isn't in the library
    is shown with its notes and progress and marked **File needed**. Add the same file (its name can
    have changed) and it opens as before. Backups made before today work too. The restore option is
    there with an empty library as well.
    - A file is recognised by its exact size and number of pages, and by its name if several fit.
    - **Tests:** both cases, in the real app, with ink, answers, notes, bookmarks, homework, title
      and progress.
    - **Try by hand:** export a backup, then restore it in another browser and add one of the books.
    - **For you to decide:** backups still leave out the book files, so keep your own copies.

### <a id="n3"></a>N3. A damaged backup changes nothing

- N3. **A damaged backup changes nothing (S).** Added 21 December 2026. After N2.
  - **Your answer (21 December 2026),** on whether a page changed since the backup keeps the newer
    version: "Keep it as it is." So restoring still puts back what the backup holds.
  - **Seen:** a damaged file was reported as invalid, but the title before the damage had already
    been changed. Check the whole file first, and restore all of it or none of it.
  - **Seen:** a page annotated after the backup kept its ink but left the marks list.
  - **Done when:** tests cover both cases, and the marks list always matches the stored ink.
  - ✅ **Built (21 December 2026, by Opus 5.6, together with N2).** The whole backup is checked before
    anything is changed, and it is restored completely or not at all. A page you annotated after the
    backup stays on the marks list. As you asked, restoring still puts back what the backup holds.
    - **Tests:** a damaged, a cut-off and an empty file each leave the library exactly as it was.

## B. Small improvements

## C. Bigger improvements

## D. New features (last)

## E. Lower priority for now
