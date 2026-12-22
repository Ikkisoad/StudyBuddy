# Notes for finishing N27 and N28

Drafts of their Built notes, to move into docs/roadmap-built.md once the tests pass. Then delete this file.

## N27

- ✅ **Built (22 December 2026, by Opus 5.6).** After the first pen stroke, a finger scrolls the
  page with the pen, highlighter or eraser chosen. **Draw with a finger** appears in the toolbar and
  is remembered. A touch while the pen is down, or half a second after it, is taken for the writing
  hand and does nothing. With the text tool a finger still places a note.
  - **Tests:** with simulated touches: before a pen, right after it, scrolling, and the button after
    a reload. Not tried on a real tablet; the page doesn't glide on after a quick swipe.

## N28

- ✅ **Built (22 December 2026, by Opus 5.6; reviewed by a separate Opus 5.6).**
  - **One tab per book:** a book open in another tab waits with a message, and opens by itself with
    everything written there once that tab closes it.
  - **Notes:** their buttons can only be pressed while they are visible. **Enter** opens a note, and
    its buttons can be reached with **Tab**.
  - **Backups:** a PDF with no pages is refused, one already in the library no longer spoils the
    backup, and each export is checked before it says it worked.
  - **Failures are said:** bookmark, title, progress reset, removing a book and study time. A backup
    is called damaged only when it is, and a PDF only when the PDF is the problem.
  - **Smaller:** pages saved with the wrong ending (a PNG named `.jpg`) are read, **Update** works on
    a first visit, dialogs give the focus back, a book's buttons show on touch screens, and the
    library opens again if the browser closed it.
  - **Tests:** a new file, `tests/safety.test.mjs`, and more in the others. Not tested: the browser
    closing the library by itself, and dragging a note with a real finger.
