# Waiting on you

The questions for the owner from [ROADMAP.md](ROADMAP.md), each linked to its item, in the
roadmap's order. Answer after a question, here. Each answer becomes an item in the roadmap (or a
note that it's kept as it is), and its question comes off this list.

**This file is the owner's to edit.** Claude never writes to it while it has changes not yet
committed: the questions of items landed meanwhile wait, and are added once your answers are
taken in. So save, then say so.

**Before the queue starts**
- The work of 21 December 2026 (image folders, dictionary and Renshuu, remembered zoom, note
  anchors, a movable Geovanna) is not committed. It passes the typecheck and builds. Should it be
  committed as it stands? Nothing in the roadmap starts before that.
  - **Your answer (21 December 2026):** commit
- Is the proposed order right? Move, drop or add items as you like.

**Tier A**
- [N1](ROADMAP.md#n1) (first automated tests). Saving and restoring need a database to test
  against:
  - Add `fake-indexeddb`, a small package used only by the tests, or run those tests in a real
    browser with nothing new to install?
    - **Your answer (21 December 2026):** real browser
- [N3](ROADMAP.md#n3) (older backups). When a page has changed since the backup:
  - Always keep the newer page, or let you choose to go back to the backup?
    - **Your answer (21 December 2026):** Keep it as it is.
- [N7](ROADMAP.md#n7) (palm and fingers). On which device do you write, and with what?
  - Once a pen has been used, should a finger scroll the page instead of drawing?

**Tier B**
- [N11](ROADMAP.md#n11) (phones and small tablets). Do you use StudyBuddy on one, or only on the
  computer? If only there, this can move to Tier E.
  - **Your answer (21 December 2026):** Only on computer, but it would be useful to have it as a phone app
- The fonts come from Google each time the app loads, so without internet it falls back to the
  computer's own, and Google sees each visit. Should they be kept in the project? That means
  downloading Inter, Noto Sans JP and Noto Serif JP (SIL Open Font License); the size will be
  given before anything is downloaded.
  - **Your answer (21 December 2026):** Keep it as it is.
- Geovanna's five pictures have no credit. Who made them, and under what licence? The answer goes
  in a new `CREDITS.md`, and matters if the repository is public.
  - **Your answer (21 December 2026):** Geovanna is my OC, the sprites were made with GPT

**Tier D**
- The dictionary button appears only for words selected in your own notes. Should it also appear
  for text selected in a PDF?
  - **Your answer (21 December 2026):** Yes.
- Study time is forgotten when a session ends or the page reloads. Should it be kept, for example
  per day and per book?
  - **Your answer (21 December 2026):** It should be kept
- Manga: do you want right-to-left page turning, two pages side by side, or WebP and CBZ files?
  Today it is one page at a time, left to right, from PNG and JPEG.
  - **Your answer (21 December 2026):** Add support to CBZ files
- A book counts as Done as soon as its last page is opened, even by jumping there. Is that fine,
  or should you mark it yourself?
  - **Your answer (21 December 2026):** fine, but allow the user to reset the progress
- The Renshuu key is saved in this browser as plain text and left out of backups. Fine as it is?
  - **Your answer (21 December 2026):** Make sure it is safely stored
