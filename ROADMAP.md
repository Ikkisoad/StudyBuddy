# Roadmap

What is planned for StudyBuddy, roughly in order. This file is updated as items land.

## Done

- The first version: PDF library, reader, ink, highlighter, text notes, eraser, bookmarks, backup.
- Tool colours that are remembered, and image sources.
- Homework tracking, and Geovanna, the study companion with a timer.
- Manga image folders, the Renshuu dictionary, remembered zoom, and a Geovanna you can move and
  resize (21 December 2026).

## Now

What's waiting on you, then the work queue, ranked in tiers A to E.

The order was proposed on 21 December 2026 from reading the code and trying the app. You answered
the questions and said to continue the same day, so it is worked as it stands until you move
something.

Size: **S** is up to a day, **M** a few days, **L** a week or more.

### Waiting on you
The questions for you are in [QUESTIONS.md](QUESTIONS.md). Answer there.

### Work queue (proposed 21 December 2026)
Work goes **top to bottom, one task at a time**. An item that builds on another waits for it.
Fixes and improvements come first; new features come last.

**Claiming.** Before starting an item, add `(being built: <name>)` to its line under **Open
items**, commit and push. Skip items already marked.

**The version** (`package.json`'s `version`) goes up with every landing on main: a new feature
raises the middle number and sets the last to 0 (1.0.3 → 1.1.0); a fix or a small change raises
the last (1.1.0 → 1.1.1). Docs-only and test-only changes don't bump.

**Effort follows size.** Small changes: make the change, run the tests that cover it, update the
item here, commit and report. Bigger ones (L, or across many systems) are reviewed before they're
reported. Anything that touches stored data ships with a test, whatever its size.

#### Open items
The queue at a glance, in its order.

**Tier A**
- N1 (S) - first automated tests
- N2 (M) - a backup restores into a new browser or a re-added book
- N3 (S) - a damaged backup changes nothing (after N2)
- N4 (S) - the library never seems to vanish because the port was taken
- N5 (S) - the last stroke is kept when the page closes
- N6 (M) - continuous scroll stops using gigabytes on long PDFs
- N7 (S) - a palm or second finger doesn't spoil a pen stroke
- N8 (S) - books open from the keyboard

**Tier B**
- N9 (S) - ask the browser to keep the library
- N10 (S) - safe ground for database changes (after N1)
- N12 (S) - Ctrl shortcuts don't switch tools
- N13 (S) - one bad image doesn't stop a whole folder
- N14 (S) - exported PNGs wrap notes like the screen does
- N15 (S) - contrast and screen reader names
- N16 (S) - lighter start: smaller Geovanna images, PDF code loaded when needed
- N17 (S) - README covers the whole app
- N19 (S) - the Renshuu key isn't kept as plain text
- N20 (S) - reset a book's progress
- N21 (S) - credits for Geovanna and the PDF files

**Tier C**
- N18 (M) - big PDFs open with less memory (after N10)

**Tier D**
- N22 (S) - look up words selected in a PDF
- N23 (M) - library tabs with your own names
- N24 (M) - CBZ manga files
- N25 (M) - study time is kept

**Tier E**
- N11 (S) - zoom and reading mode on phones and small tablets
- N26 (L) - StudyBuddy as a phone app (after N11)

#### Added, by date

**Added 21 December 2026:** the first 18 items, N1–N18, from a read of all the code and a trial in
a separate copy with made-up books. Data loss and broken controls are in A, with the tests first
because the fixes after them need tests. Each item says whether the problem was **seen** in the
trial or only **read** in the code. New features aren't listed: they are questions in
QUESTIONS.md.

**Added 21 December 2026, from your answers and the dashboard:** N19–N26. The key (N19), resetting
progress (N20) and the credits (N21) are small and went to B; the dictionary in PDFs (N22), your
request for tabs (N23), CBZ (N24) and kept study time (N25) are new features, in D. You use
StudyBuddy only on the computer, so N11 moved to E, next to the phone app (N26). The fonts stay as
they are, and a book still counts as Done at its last page.

#### A. Top priority: performance, bugs and broken controls
- <a id="n1"></a>N1. **First automated tests (S).** Added 21 December 2026. There are none today.
  - Node's own test runner already runs the pure rules with no new package (tried with
    `homework.ts` and `format.ts` on Node 23): page ranges, homework changes, the study timer,
    titles, progress, and which strokes the eraser hits.
  - Saving, backup and restore are tested in a real browser.
  - **Your answer (21 December 2026):** "real browser" (over adding `fake-indexeddb`).
  - **Done when:** `npm test` passes, and fails when one of those rules is broken on purpose.
- <a id="n2"></a>N2. **A backup restores into a new browser or a re-added book (M).** Added 21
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
- <a id="n3"></a>N3. **A damaged backup changes nothing (S).** Added 21 December 2026. After N2.
  - **Your answer (21 December 2026),** on whether a page changed since the backup keeps the newer
    version: "Keep it as it is." So restoring still puts back what the backup holds.
  - **Seen:** a damaged file was reported as invalid, but the title before the damage had already
    been changed. Check the whole file first, and restore all of it or none of it.
  - **Seen:** a page annotated after the backup kept its ink but left the marks list.
  - **Done when:** tests cover both cases, and the marks list always matches the stored ink.
- <a id="n4"></a>N4. **The library never seems to vanish because the port was taken (S).** Added 21
  December 2026. **Read:** when another project is already using port 5173, Vite quietly starts
  StudyBuddy on 5174. The browser keeps each address's data apart, so the library looks empty, and
  books added there are stranded when the port is free again.
  - Refuse to start on another port (`strictPort`), and have `start-studybuddy.bat` say in plain
    words what to close. The port itself stays 5173: changing it would hide today's library.
  - **Done when:** starting it with 5173 taken shows that message and opens nothing.
- <a id="n5"></a>N5. **The last stroke is kept when the page closes (S).** Added 21 December 2026.
  **Seen:** a stroke drawn just before a reload was lost. Saving waits for 0.3 seconds without a
  change, so a note typed without a pause also stays unsaved until the pause.
  - Save a stroke as soon as the pen lifts, save long typing every so often, and save when the tab
    is hidden or closed.
  - **Done when:** a stroke followed at once by a reload is still there.
- <a id="n6"></a>N6. **Continuous scroll stops using gigabytes on long PDFs (M).** Added 21
  December 2026. **Seen:** a 200-page PDF used 8 MB of canvas in single-page mode and 1,085 MB
  (601 canvases) in continuous mode, on a normal-density screen; a sharper one multiplies that.
  Every page gets its ink layers at once, even far off screen. Image folders already avoid this.
  - Give PDFs the same empty placeholders for pages out of view.
  - **Done when:** the same 200 pages stay under 100 MB however far you scroll, and notes, page
    tracking and PNG export still work.
- <a id="n7"></a>N7. **A palm or second finger doesn't spoil a pen stroke (S).** Added 21 December
  2026. **Seen, with simulated touches:** a touch during a pen stroke threw away the stroke and
  drew a line between the palm and the pen. To be confirmed on a real tablet.
  - Follow only the pointer that began the stroke, and ignore touches while a pen is down.
  - **Done when:** a pen stroke with a palm on the glass is saved whole, and nothing else is.
- <a id="n8"></a>N8. **Books open from the keyboard (S).** Added 21 December 2026. **Seen:** Tab
  reaches a book's rename and remove buttons but never the book, so it can only be opened with a
  mouse or a touch.
  - **Done when:** Tab reaches each book in the grid and the list, shows where the focus is, and
    Enter opens it.

#### B. Small improvements
- <a id="n9"></a>N9. **Ask the browser to keep the library (S).** Added 21 December 2026.
  **Seen:** the storage isn't marked as persistent, so a browser short of disk space may delete it.
  - **Done when:** the app asks for it when a book is added, and says so if the browser refuses.
- <a id="n10"></a>N10. **Safe ground for database changes (S).** Added 21 December 2026. **Read:**
  the database is still version 1, so no upgrade has ever run, and with StudyBuddy open in two
  tabs a first one would wait forever. After N1.
  - **Done when:** a test upgrades a version 1 library with nothing lost, and an older tab is told
    to reload.
- <a id="n12"></a>N12. **Ctrl shortcuts don't switch tools (S).** Added 21 December 2026.
  **Seen:** Ctrl+E picks the eraser. **Read:** Ctrl+P (print), Ctrl+V and Ctrl+H do the same with
  their letters.
  - **Done when:** the letters switch tools only when pressed alone.
- <a id="n13"></a>N13. **One bad image doesn't stop a whole folder (S).** Added 21 December 2026.
  **Read:** a single unreadable page refuses the import, and so would the hidden `._` files that a
  Mac leaves in copied folders.
  - **Done when:** hidden files are skipped, and the other pages are added with a message naming
    the ones that weren't.
- <a id="n14"></a>N14. **Exported PNGs wrap notes like the screen does (S).** Added 21 December
  2026. **Read:** on screen a long note wraps at the page's edge; in the PNG it is one line that
  runs off the page.
  - **Done when:** a long Japanese note looks the same in both.
- <a id="n15"></a>N15. **Contrast and screen reader names (S).** Added 21 December 2026. **Read:**
  the dimmest grey text is about 3.8:1 on the panels, under the usual 4.5:1, and often tiny. The
  chosen tool, filter and layout are shown by colour alone.
  - **Done when:** small text reaches 4.5:1, and a screen reader says which one is chosen.
- <a id="n16"></a>N16. **Lighter start (S).** Added 21 December 2026. **Seen in the build:**
  Geovanna's five pictures are 3.1 MB, and the code is one 792 KB file that includes the PDF
  reader even for the library.
  - **Done when:** the pictures are under 0.5 MB together with no visible change at her largest
    size, and the PDF code loads with the first book.
- <a id="n17"></a>N17. **README covers the whole app (S).** Added 21 December 2026. It leaves out
  homework, Geovanna, the dictionary and the Renshuu key, and doesn't say that a backup holds no
  book files.
  - **Done when:** each has a short entry.
- <a id="n19"></a>N19. **The Renshuu key isn't kept as plain text (S).** Added 21 December 2026, from
  your answer: "Make sure it is safely stored".
  - Keep it encrypted, with a browser key that scripts can use but never read out. A key saved
    before this is moved over and its plain copy removed.
  - **Done when:** the key is nowhere in `localStorage` or a backup, and lookups still work after
    a reload.
- <a id="n20"></a>N20. **Reset a book's progress (S).** Added 21 December 2026, from your answer on
  books counting as Done at the last page: "fine, but allow the user to reset the progress".
  - **Done when:** a book can be set back to New from the library, after a confirmation, with its
    notes, bookmarks and homework kept.
- <a id="n21"></a>N21. **Credits (S).** Added 21 December 2026, from your answer: "Geovanna is my OC,
  the sprites were made with GPT".
  - **Done when:** `CREDITS.md` lists Geovanna, the PDF.js files in `public/` and the packages,
    with their licences.

#### C. Bigger improvements
- <a id="n18"></a>N18. **Big PDFs open with less memory (M).** Added 21 December 2026. **Read:**
  opening a PDF loads the whole file and then copies it, so a 300 MB scan needs about 600 MB
  before the first page. Not measured yet: that comes first. After N10.
  - Keep new PDFs in a form that can be read in pieces. Books already stored must still open.
  - **Done when:** the memory and the time to the first page are measured before and after on a
    large made-up scan, and both are lower.

#### D. New features (last)
- <a id="n22"></a>N22. **Look up words selected in a PDF (S).** Added 21 December 2026. The dictionary
  button appears only for words selected in notes. Asked whether PDF text should have it too:
  "Yes."
  - **Done when:** selecting text in a PDF offers the lookup, by mouse and by keyboard.
- <a id="n23"></a>N23. **Library tabs with your own names (M).** Added 21 December 2026, from the
  dashboard: "Add a feature where the user can create tabs with custom name, in which they can
  store their items. So users can have a tab with only mangá, another with only study PDFs."
  - Tabs can be added, renamed, reordered and removed; removing one never removes its books.
  - Tabs are part of the backup.
  - **Done when:** books can be put in a tab from the library, the tab shows only those, and it is
    all there after a reload and a restore.
- <a id="n24"></a>N24. **CBZ manga files (M).** Added 21 December 2026, from your answer: "Add support
  to CBZ files".
  - A CBZ is a ZIP of page images. The browser can unpack it with no new package.
  - **Done when:** a CBZ added by button or by drop opens like an image folder, with its pages in
    order, and a broken or protected one gives a clear message.
- <a id="n25"></a>N25. **Study time is kept (M).** Added 21 December 2026, from your answer: "It should
  be kept".
  - Kept per day and per book, saved while the timer runs so a reload doesn't lose it, and part
    of the backup.
  - **Done when:** the time studied today, this week and in each book can be seen after a reload.

#### E. Lower priority for now
- <a id="n11"></a>N11. **Zoom and reading mode on phones and small tablets (S).** Added 21 December
  2026. **Seen:** at phone width the zoom, reading mode and PNG buttons are hidden, and the page
  also forbids pinch zoom, so there is no way to zoom.
  - **Done when:** all three can be reached at 375 pixels wide, and a page can be enlarged.
  - **Your answer (21 December 2026):** "Only on computer, but it would be useful to have it as a
    phone app".
- <a id="n26"></a>N26. **StudyBuddy as a phone app (L).** Added 21 December 2026, from the same answer.
  After N11. A phone would have its own library, and the app would have to be put online or
  packaged for a store, so it starts with a short study and your choice between them.

### Loose ends
Bugs and gaps found while building something else, not fixed on the way.

- The Renshuu lookup has not been tried against the real service: whether it accepts calls from a
  browser page is for you to check with your key.

## Later
Ideas outside the queue, not to be started until you say so.
