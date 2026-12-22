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

## B. Small improvements

## C. Bigger improvements

## D. New features (last)

## E. Lower priority for now
