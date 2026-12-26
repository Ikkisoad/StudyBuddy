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

### <a id="n4"></a>N4. The library never seems to vanish because the port was taken

- N4. **The library never seems to vanish because the port was taken (S).** Added 21
  December 2026. **Read:** when another project is already using port 5173, Vite quietly starts
  StudyBuddy on 5174. The browser keeps each address's data apart, so the library looks empty, and
  books added there are stranded when the port is free again.
  - Refuse to start on another port (`strictPort`), and have `start-studybuddy.bat` say in plain
    words what to close. The port itself stays 5173: changing it would hide today's library.
  - **Done when:** starting it with 5173 taken shows that message and opens nothing.
  - ✅ **Built (21 December 2026, by Opus 5.6).** StudyBuddy only ever starts on
    `http://localhost:5173`. If something else is using that address, the start window says so, says
    what to close, and that your library is safe.
    - **Tests:** the server refuses to move to another port. The start window's message was tried
      with the port taken.

### <a id="n5"></a>N5. The last stroke is kept when the page closes

- N5. **The last stroke is kept when the page closes (S).** Added 21 December 2026.
  **Seen:** a stroke drawn just before a reload was lost. Saving waits for 0.3 seconds without a
  change, so a note typed without a pause also stays unsaved until the pause.
  - Save a stroke as soon as the pen lifts, save long typing every so often, and save when the tab
    is hidden or closed.
  - **Done when:** a stroke followed at once by a reload is still there.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Each stroke is saved as the pen lifts. Notes are
    saved while you type, and everything still waiting is saved when the tab is hidden or closed.
    - **Tests:** a stroke followed at once by a reload, a note typed without a pause, and the page
      reached just before closing.
  - **Corrected with N25, the same day:** on a real close, a note typed in the last third of a second
    and the page just scrolled to were still lost, because my test only imitated a close. What isn't
    saved yet is now left in `localStorage` and saved at the next start. The tests reload for real.

### <a id="n6"></a>N6. Continuous scroll stops using gigabytes on long PDFs

- N6. **Continuous scroll stops using gigabytes on long PDFs (M).** Added 21
  December 2026. **Seen:** a 200-page PDF used 8 MB of canvas in single-page mode and 1,085 MB
  (601 canvases) in continuous mode, on a normal-density screen; a sharper one multiplies that.
  Every page gets its ink layers at once, even far off screen. Image folders already avoid this.
  - Give PDFs the same empty placeholders for pages out of view.
  - **Done when:** the same 200 pages stay under 100 MB however far you scroll, and notes, page
    tracking and PNG export still work.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Only the pages near the screen are drawn in
    continuous scroll, for PDFs as for image folders.
    - **The numbers:** at most 73 MB of canvas on 200 pages, down from 1,085 MB.
    - **Tests:** the size while jumping through 200 pages, the page number, and ink that comes back.
    - **Try by hand:** scroll fast through a heavy scan. A page can show white for a moment before
      it is drawn.

### <a id="n7"></a>N7. A palm or second finger doesn't spoil a pen stroke

- N7. **A palm or second finger doesn't spoil a pen stroke (S).** Added 21 December
  2026. **Seen, with simulated touches:** a touch during a pen stroke threw away the stroke and
  drew a line between the palm and the pen. To be confirmed on a real tablet.
  - Follow only the pointer that began the stroke, and ignore touches while a pen is down.
  - **Done when:** a pen stroke with a palm on the glass is saved whole, and nothing else is.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Only the pointer that began a stroke draws it. A pen
    takes over from a palm that landed first, and that palm leaves no mark.
    - **Tests:** a palm landing during and before a pen stroke, with simulated touches. Not tried on
      a real tablet.
    - **For you to decide:** a finger alone still draws. See the question.

### <a id="n8"></a>N8. Books open from the keyboard

- N8. **Books open from the keyboard (S).** Added 21 December 2026. **Seen:** Tab
  reaches a book's rename and remove buttons but never the book, so it can only be opened with a
  mouse or a touch.
  - **Done when:** Tab reaches each book in the grid and the list, shows where the focus is, and
    Enter opens it.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Tab reaches each book's cover in the grid and the
    list, with a yellow outline, and Enter opens it.
    - **Tests:** both views, with real key presses.

### <a id="n28"></a>N28. What a review of the code found

- N28. **What a review of the code found (M).** Added 22 December 2026. **Read** in the code by an
  independent reviewer, and checked again before fixing.
  - Two tabs on one book undid each other's notes, without a word.
  - A pen stroke that began just above a text note could press its hidden bin and delete the note.
  - A PDF with no pages made every later backup impossible to restore.
  - Some failed saves said nothing, and a full disk was reported as a damaged backup.
  - Notes could not be opened or deleted from the keyboard.
  - ✅ **Built (23 December 2026).** Written and reviewed by Opus 5.6, two separate runs, on 22
    December; checked, finished and tested by Sonnet 5.6.
    - **One tab per book:** a book open in another tab waits with a message, and opens by itself with
      everything written there once that tab closes it. While it waits, it writes nothing: the
      bookmark button is off and the page doesn't turn.
    - **Notes:** their buttons can only be pressed while they are visible. **Enter** opens a note, and
      its buttons can be reached with **Tab**.
    - **Backups:** a PDF with no pages is refused, one already in the library no longer spoils the
      backup, and each export is checked before it says it worked.
    - **Failures are said:** bookmark, title, progress reset, removing a book and study time. A backup
      is called damaged only when it is, a PDF only when the PDF is the problem, and a full disk no
      longer keeps a book from opening.
    - **Smaller:** pages saved with the wrong ending (a PNG named `.jpg`) are read, **Update** works on
      a first visit, dialogs give the focus back, a book's buttons show on touch screens, and the
      library opens again if the browser closed it.
    - **Tests:** a new file, `tests/safety.test.mjs` (6 tests), one more in `installed-app` and a wider one in
      `library`. All 73 tests pass. Not tested: the browser closing the library by itself, and
      dragging a note with a real finger.
    - **Try by hand:** open one book in two tabs; draw just above a text note; reach a note with
      **Tab**.

### <a id="n29"></a>N29. The dictionary finds conjugated words and several at once

- N29. **The dictionary finds conjugated words and several at once (M).** Added 23 December 2026,
  from the dashboard: "I tried searching for はきます、かぶります　and got no results, then I searched
  for かぶり and I got results but none of the mhad definitions available."
  - A conjugated form leads to its dictionary word: はきます to 履く and 穿く, かぶります and かぶり to 被る.
  - Several words, separated by commas or spaces, are each looked up.
  - A result shows its definition, or says why it has none.
  - **Done when:** each of those searches shows the dictionary words with their definitions.
  - ✅ **Built (23 December 2026, by Sonnet 5.6).**
    - **Conjugated words:** the ます forms, ます-stems such as かぶり, て and た forms (with ている and
      てください), ない, たい, the usual い-adjective endings, and する, くる and 行く. The dictionary
      words come first, under a line such as **かぶります → かぶる**, then whatever matches the word
      as you typed it. Only a verb or adjective spelled or read exactly like the guess is shown.
    - **Several words:** up to 5, parted by commas, 、 or spaces. English with spaces, such as
      "wake up", stays one search. One word failing keeps the others; a rejected key or the request
      limit stops the rest.
    - **Definitions:** probably because Renshuu sends them in another shape than its own
      description says, and StudyBuddy only read a plain list (I couldn't check). It now also reads a single
      text and text filed under a language, English first. A word that still has none says so.
    - **Requests to Renshuu** (about 2,000 a day are allowed): a plain word or English costs 1, as
      before. かぶります, はきます or かぶり cost 2 each, so your pair costs 4; some forms cost 3 or 4. No
      word costs more than 5.
      A noun that looks like a verb stem, such as それ, costs 2.
    - **Tests:** 4 new rules tests and 2 in the browser, with a made-up Renshuu: your searches, the
      requests counted, a definition sent as a single text, the turning wheel, failures and pages.
      All 81 tests pass. **Not tried against the real Renshuu.**
    - **Try by hand:** はきます、かぶります, then かぶり. If a word still has no definition, tell me
      which.
    - **For you to decide:** a noun that looks like a verb stem shows the verb above it (それ shows
      逸れる before "that"), as かぶり shows 被る first. The noun could come first instead.

## B. Small improvements

### <a id="n12"></a>N12. Ctrl shortcuts don't switch tools

- N12. **Ctrl shortcuts don't switch tools (S).** Added 21 December 2026.
  **Seen:** Ctrl+E picks the eraser. **Read:** Ctrl+P (print), Ctrl+V and Ctrl+H do the same with
  their letters.
  - **Done when:** the letters switch tools only when pressed alone.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Letters pick a tool only without Ctrl, Alt or Cmd.
    Ctrl+Z and Ctrl+Y still undo and redo.
    - **Tests:** Ctrl+E and Ctrl+M leave the pen chosen; E, P and Ctrl+Z work.

### <a id="n9"></a>N9. Ask the browser to keep the library

- N9. **Ask the browser to keep the library (S).** Added 21 December 2026.
  **Seen:** the storage isn't marked as persistent, so a browser short of disk space may delete it.
  - **Done when:** the app asks for it when a book is added, and says so if the browser refuses.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Adding a book asks the browser to keep the library when the
    disk fills up. If it refuses, the backup menu says so and suggests a backup now and then.
    - **Tests:** the question is asked, and the line shows only when the answer is no.

### <a id="n10"></a>N10. Safe ground for database changes

- N10. **Safe ground for database changes (S).** Added 21 December 2026. **Read:**
  the database is still version 1, so no upgrade has ever run, and with StudyBuddy open in two
  tabs a first one would wait forever. After N1.
  - **Done when:** a test upgrades a version 1 library with nothing lost, and an older tab is told
    to reload.
  - ✅ **Built (21 December 2026, by Opus 5.6).** The database is now version 2, upgraded one step at a time. The
    new, empty part is for study time (N25). A tab left open during an update lets go of the library
    and offers **Reload**; an update held up by an older tab says to close it.
    - **Tests:** a version 1 library with a book, notes, homework and its file comes through
      unchanged and opens; both messages.

### <a id="n13"></a>N13. One bad image doesn't stop a whole folder

- N13. **One bad image doesn't stop a whole folder (S).** Added 21 December 2026.
  **Read:** a single unreadable page refuses the import, and so would the hidden `._` files that a
  Mac leaves in copied folders.
  - **Done when:** hidden files are skipped, and the other pages are added with a message naming
    the ones that weren't.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Hidden files are left out, and a page that can't be read is
    skipped with a message naming it. The first good page is the cover.
    - **Tests:** a folder with a `._` file, a false JPEG and half a PNG next to two good pages.

### <a id="n14"></a>N14. Exported PNGs wrap notes like the screen does

- N14. **Exported PNGs wrap notes like the screen does (S).** Added 21 December
  2026. **Read:** on screen a long note wraps at the page's edge; in the PNG it is one line that
  runs off the page.
  - **Done when:** a long Japanese note looks the same in both.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Notes in the PNG break their lines where the screen does,
    Japanese rules included, and sit in the same place.
    - **Tests:** long Japanese and English notes in all three positions, compared with the screen.
      They found that a wrapped, centred note would have been about 170 pixels off.

### <a id="n15"></a>N15. Contrast and screen reader names

- N15. **Contrast and screen reader names (S).** Added 21 December 2026. **Read:**
  the dimmest grey text is about 3.8:1 on the panels, under the usual 4.5:1, and often tiny. The
  chosen tool, filter and layout are shown by colour alone.
  - **Done when:** small text reaches 4.5:1, and a screen reader says which one is chosen.
  - ✅ **Built (21 December 2026, by Opus 5.6).** The dimmest grey is lighter and reaches 4.5:1 on every panel.
    A screen reader now says which tool, width, size, filter, layout and page is chosen.
    - **Tests:** the contrast of every text colour on every panel. Not tried with a real screen
      reader.

### <a id="n16"></a>N16. Lighter start

- N16. **Lighter start (S).** Added 21 December 2026. **Seen in the build:**
  Geovanna's five pictures are 3.1 MB, and the code is one 792 KB file that includes the PDF
  reader even for the library.
  - **Done when:** the pictures are under 0.5 MB together with no visible change at her largest
    size, and the PDF code loads with the first book.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Geovanna's pictures are WebP copies; the originals moved to
    `art/geovanna/`. PDF.js loads with the first PDF.
    - **The numbers:** pictures 474 KB, down from 3.1 MB. Starting script 358 KB, down from 792 KB.
    - **Tests:** PDF.js isn't loaded by the library alone. The old and new picture were compared
      side by side, larger than she is ever shown.

### <a id="n17"></a>N17. README covers the whole app

- N17. **README covers the whole app (S).** Added 21 December 2026. It leaves out
  homework, Geovanna, the dictionary and the Renshuu key, and doesn't say that a backup holds no
  book files.
  - **Done when:** each has a short entry.
  - ✅ **Built (21 December 2026, by Opus 5.6).** The README covers homework, Geovanna, the dictionary and its key,
    and says what a backup leaves out.

### <a id="n19"></a>N19. The Renshuu key isn't kept as plain text

- N19. **The Renshuu key isn't kept as plain text (S).** Added 21 December 2026, from
  your answer: "Make sure it is safely stored".
  - Keep it encrypted, with a browser key that scripts can use but never read out. A key saved
    before this is moved over and its plain copy removed.
  - **Done when:** the key is nowhere in `localStorage` or a backup, and lookups still work after
    a reload.
  - ✅ **Built (21 December 2026, by Opus 5.6).** The key is encrypted with a second key that the browser makes and
    never shows, in a database of its own. A key saved before is moved over by itself and its plain
    copy removed.
    - **Tests:** the key is in no storage and no backup, survives a reload and is sent with a
      lookup (to a stand-in, never to Renshuu); an old key is moved; removing works.
    - **Try by hand:** one lookup with your real key.
    - What it doesn't stop: someone using your unlocked browser can still use StudyBuddy with it.

### <a id="n20"></a>N20. Reset a book's progress

- N20. **Reset a book's progress (S).** Added 21 December 2026, from your answer on
  books counting as Done at the last page: "fine, but allow the user to reset the progress".
  - **Done when:** a book can be set back to New from the library, after a confirmation, with its
    notes, bookmarks and homework kept.
  - ✅ **Built (21 December 2026, by Opus 5.6).** A round arrow next to the bin sets a book back to page 1 and New,
    after a confirmation. Notes, bookmarks and homework stay.
    - **Tests:** both views, with nothing changed before confirming.

### <a id="n21"></a>N21. Credits

- N21. **Credits (S).** Added 21 December 2026, from your answer: "Geovanna is my OC,
  the sprites were made with GPT".
  - **Done when:** `CREDITS.md` lists Geovanna, the PDF.js files in `public/` and the packages,
    with their licences.
  - ✅ **Built (21 December 2026, by Opus 5.6).** `CREDITS.md` lists Geovanna, the PDF.js files, the fonts, the
    packages and Renshuu.

### <a id="n27"></a>N27. Once a pen is used, a finger scrolls

- N27. **Once a pen is used, a finger scrolls (S).** Added 22 December 2026, from N7's question,
  which you haven't answered yet: this is Claude's choice.
  - With the pen, highlighter or eraser chosen, a finger scrolls the page. Before a pen is ever
    used, a finger draws as now, and a button gives drawing back to it.
  - ✅ **Built (23 December 2026).** Written by Opus 5.6 on 22 December; finished and tested by
    Sonnet 5.6. After the first pen stroke, a finger scrolls the page with the pen, highlighter or
    eraser chosen. **Draw with a finger** appears in the toolbar and is remembered. A touch while the
    pen is down, or half a second after it, is taken for the writing hand and does nothing, whether
    it lands on the same page, another one or the answer sheet. With the text tool a finger still
    places a note.
    - **Tests:** two in `reader`, with simulated pen and touches. All 75 tests pass. Also tried that
      way in the browser, at desktop and phone width.
    - **Not tried:** a real tablet or phone with a pen.
    - **Known gaps:** the page doesn't glide on after a quick swipe, and on a narrow phone the button
      is at the far end of the toolbar, which scrolls sideways.
    - **Try by hand:** write with the pen, scroll with a finger, and rest your hand on the screen
      while writing.
    - **For you to decide:** the question under [N7](../QUESTIONS.md).

### <a id="n30"></a>N30. Clear done homework

- N30. **Clear done homework (S).** Added 23 December 2026, from the dashboard: "Add a button
  to clear all done homework from the homework list".
  - One button in **Homework** takes every ticked page off the list. Unfinished pages stay.
  - **Done when:** after pressing it, only unfinished pages are listed, also after a reload.
  - ✅ **Built (23 December 2026, by Sonnet 5.6).** **Homework** has a **Clear done pages** button
    whenever something is ticked. It asks once, saying how many pages, with **Clear** and **Keep**.
    Clear takes the ticked pages of every book off the list, also of books still waiting for their
    file. Unfinished pages and the books themselves stay.
    - Cleared pages are gone for good. Restoring a backup made before brings them back.
    - If saving fails, nothing is removed and it says so.
    - **Tests:** a new browser test with two books (Keep, a failed write, Clear, a reload) and one
      for the rule.
    - **Try by hand:** tick a page or two, press **Clear done pages**, then **Keep**, then **Clear**.
    - **For you to decide:** nothing.

### <a id="n31"></a>N31. Picking homework stops the timer

- N31. **Picking homework stops the timer (S).** Added 23 December 2026, from the dashboard:
  "When selecting from the homework list, the timer should automatically stop".
  - Opening a page from the homework list, or **Open next**, pauses a running timer.
  - **Done when:** the timer is paused after a page is opened from the list, and can be resumed.
  - ✅ **Built (23 December 2026, by Sonnet 5.6).** Opening a page from **Homework**, with its
    page button or **Open next**, now pauses a running study timer and says **Timer paused.**
    **Resume session** carries on from the same time.
    - The time up to the pause is counted for the book you were reading, not the one you open.
    - Ticking a page done leaves the timer running. So does a page that can't be opened, for
      example a book still waiting for its file. A timer that isn't running is left alone.
    - Pausing only when a page is picked is our reading of "selecting".
    - **Tests:** a new browser test (ticking, a page in another book, the time kept per book,
      resume, **Open next**).
    - **Try by hand:** start the timer, open **Homework**, pick a page, then press
      **Resume session**.
    - **For you to decide:** should ticking a page done pause the timer too?

### <a id="n32"></a>N32. How long until Geovanna calls you back

- N32. **How long until Geovanna calls you back (S).** Added 23 December 2026, from the
  dashboard: "The time for Geo to ask for attention should be configurable".
  - Her settings take any number of minutes away, not only the six in the list, and say in plain
    words that this is when she calls you back.
  - **Done when:** a time of your own is kept after a reload and used by the timer.
  - ✅ **Built (23 December 2026, by Sonnet 5.6).** Geovanna's settings now say **Call me back
    after** a number of **min away**, with "She pauses the timer then." under it. You type any
    whole number of minutes from 1 to 240, instead of picking from six.
    - What you type counts when you leave the field, press Enter or close her menu, so the "4" on
      the way to "45" is never used.
    - Left empty, the old time stays. A number out of range becomes 1 or 240, and a fraction is
      rounded. A time you had chosen before is kept.
    - **Tests:** two new browser tests (45 minutes kept after a reload and used by the timer, with
      a clock moved by hand; empty and out-of-range input, arrow keys, Escape and closing the menu,
      values saved before).
    - **Try by hand:** set 1, start the timer, switch to another window for over a minute and come
      back.
    - **For you to decide:** nothing.
  - **Your answer (25 December 2026):** "Keep Claude's choice." She asks for you only after time
    away, the time you set.

### <a id="n35"></a>N35. Every waiting screen has a turning wheel

- N35. **Every waiting screen has a turning wheel (S).** Added 24 December 2026, from your rule for
  every project that a loading screen has an animation that loops.
  - **Done when:** no screen that waits stands still.
  - ✅ **Built (24 December 2026, by Sonnet 5.6).** A page that is loading, and a book waiting for
    another tab, now show the same wheel as the other waits.
    - **Tests:** every "Loading page" screen is watched as it appears and has a moving wheel; so has
      the book waiting for its other tab.
    - **Try by hand:** turn pages quickly in a large book.

## C. Bigger improvements

### <a id="n18"></a>N18. Big PDFs open with less memory

- N18. **Big PDFs open with less memory (M).** Added 21 December 2026. **Read:**
  opening a PDF loads the whole file and then copies it, so a 300 MB scan needs about 600 MB
  before the first page. Not measured yet: that comes first. After N10.
  - Keep new PDFs in a form that can be read in pieces. Books already stored must still open.
  - **Done when:** the memory and the time to the first page are measured before and after on a
    large made-up scan, and both are lower.
  - ✅ **Built (21 December 2026, by Opus 5.6).** A PDF is stored so that it can be read in parts, and
    only the parts the page needs are read. A book already in the library is changed over the first
    time it is opened.
    - **The numbers**, on a made-up 301 MB scan of 107 pages: opening it peaks at 418 MB instead of
      944, and the first page shows after about 0.5 s instead of 1.0. Adding it peaks at 415 MB
      instead of 1,300, but takes about 6 s instead of 4.
    - **Tests:** opening a 20 MB PDF reads under a tenth of it, an old book opens before and after it
      is changed over, and a file that can't be read gives a message.
    - **Try by hand:** your biggest scan. Going fast through its pages reads them as you go.

### <a id="n33"></a>N33. How long each homework page took

- N33. **How long each homework page took (M).** Added 23 December 2026, from the dashboard:
  "Would be interesting to see how much time I took to complete a homework".
  - The time the timer counts while a homework page is open is added to that page until it is ticked
    done. **Homework** shows it beside each page, and each book's total.
  - It is kept in the library and in backups.
  - **Done when:** a page worked on with the timer shows its time in the list after a reload and
    after a restore.
  - ✅ **Built (23 December 2026, by Sonnet 5.6).** **Homework** now shows the time beside each
    page, with **so far** while it isn't ticked, and each book's total. Ticking a page that has time
    also says it: **Page 3 done in 12 min.**
    - **What counts:** the study timer running while that page is on screen in the reader, its
      answer sheet too. In continuous scroll it is the page the reader says you are on. The rules for
      time away are the same as for study time. A dialog over the reader, such as **Homework**, leaves
      the page open, so it still counts.
    - **What doesn't:** a paused or stopped timer, the library, a page that isn't in the homework,
      and a ticked page. Untick it and it goes on adding. Time from before this can't be known.
    - Removing or clearing a page drops its time. It is part of the backup, and a restore keeps the
      longer of the two times for each page. As before, a restore brings back the backup's homework
      list, so a page added since the backup goes, with its time.
    - As with study time, closing or reloading the page with the timer running can lose the last
      5 seconds.
    - **Tests:** three browser tests with a clock moved by hand (turning pages, ticking, unticking,
      pausing, another book, a reload; backups, older ones and damaged ones; a failed save said once)
      and three for the rules.
    - **Try by hand:** put two pages in the homework, start the timer, work on one for a few minutes,
      turn to the other, then tick one and open **Homework**.
    - **For you to decide:** nothing.
  - **Your answer (25 December 2026):** "Make a homework history tab". It is N37.

## D. New features (last)

### <a id="n22"></a>N22. Look up words selected in a PDF

- N22. **Look up words selected in a PDF (S).** Added 21 December 2026. The dictionary
  button appears only for words selected in notes. Asked whether PDF text should have it too:
  "Yes."
  - **Done when:** selecting text in a PDF offers the lookup, by mouse and by keyboard.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Select words in a PDF with **Read / Copy** and press
    **Look up**, or `D` on the keyboard. With nothing selected, `D` opens the dictionary. A word
    broken over two lines is joined before it is looked up.
    - Found on the way and fixed: text in PDFs could not be selected at all, and its invisible copy
      was under a third of the size of the print. Copying from PDFs works now too.
    - **Tests:** the selectable text lies on the print at two zooms, a real mouse drag and the `D`
      key, with a stand-in for Renshuu.
    - **Try by hand:** one of your Japanese PDFs. Scans have no text to select. Vertical text was
      not tried.

### <a id="n23"></a>N23. Library tabs with your own names

- N23. **Library tabs with your own names (M).** Added 21 December 2026, from the
  dashboard: "Add a feature where the user can create tabs with custom name, in which they can
  store their items. So users can have a tab with only mangá, another with only study PDFs."
  - Tabs can be added, renamed, reordered and removed; removing one never removes its books.
  - Tabs are part of the backup.
  - **Done when:** books can be put in a tab from the library, the tab shows only those, and it is
    all there after a reload and a restore.
  - ✅ **Built (21 December 2026, by Opus 5.6).** **+** next to the tabs makes one with your name for
    it. Choose the tab on a book's card, or add books while it is open. Inside a tab you can rename
    it, move it left or right, or remove it; its books stay in **Library**, which always shows
    everything. Closing a book goes back to the tab you opened it from.
    - Tabs are in the backup. Restoring joins tabs with the same name, and a backup from before tabs
      leaves yours alone.
    - **Tests:** adding, filling, renaming, moving and removing, arrow keys, a reload, and a restore
      into another library.
    - **For you to decide:** a book is in one tab at a time. Say if you want it in several.
  - **Your answer (25 December 2026):** "Keep Claude's choice." A book is in one tab at a time.

### <a id="n24"></a>N24. CBZ manga files

- N24. **CBZ manga files (M).** Added 21 December 2026, from your answer: "Add support
  to CBZ files".
  - A CBZ is a ZIP of page images. The browser can unpack it with no new package.
  - **Done when:** a CBZ added by button or by drop opens like an image folder, with its pages in
    order, and a broken or protected one gives a clear message.
  - ✅ **Built (21 December 2026, by Opus 5.6).** Add a CBZ with **Add PDF or CBZ**, or drop it on
    the library. Its pages are put in order, chapter folders included, and it opens like an image
    folder. WebP pages work too, in folders as well, since many CBZs use them. No new package.
    - A damaged or password-protected file, a RAR with a CBZ name and one with no images each say so.
      A single bad page is left out and named.
    - **Tests:** packed and unpacked files, Japanese names old and new, and every message. An archive
      made by Windows was read back byte for byte.
    - **Try by hand:** a few of your own. CBR files and archives over 4 GB aren't read.

### <a id="n25"></a>N25. Study time is kept

- N25. **Study time is kept (M).** Added 21 December 2026, from your answer: "It should
  be kept".
  - Kept per day and per book, saved while the timer runs so a reload doesn't lose it, and part
    of the backup.
  - **Done when:** the time studied today, this week and in each book can be seen after a reload.
  - ✅ **Built (21 December 2026, by Opus 5.6).** What Geovanna's timer counts is kept for each day
    and each book. **Studied today** in the library, or **Study time** in Geovanna's menu, shows
    today, this week, everything, and each book.
    - It is saved every 5 seconds, so a closed tab loses at most that. Time away counts only if you
      come back before the timer pauses, and hours the computer slept aren't counted.
    - It is part of the backup, and restoring twice doesn't count it twice. A removed book's time
      stays, under "Removed books".
    - The clock itself still starts again from 0:00 after a reload.
    - **Tests:** three books' worth of time through a reload, a restore and a removed book, a pause,
      and eight hours of sleep.

### <a id="n34"></a>N34. Google Translate in the reader

- N34. **Google Translate in the reader (M).** Added 23 December 2026, from the dashboard: "Also
  add google translate built in if possible".
  - Only what needs no account, key or payment. Selected or typed text is translated in the
    dictionary panel where the browser can do it on the computer; a button opens the same text in
    Google Translate.
  - Nothing is sent anywhere until you press for it.
  - **Done when:** a Japanese sentence can be translated from the reader.
  - ✅ **Built (24 December 2026, by Sonnet 5.6).** Under the dictionary's box, for all the text in
    it (typed, or filled by looking up a selection), there are two things. Japanese goes to English,
    anything else to Japanese. Neither needs a Renshuu key.
    - **Translate to English / Japanese** uses the translator built into the browser, so the text
      stays on your computer. The first time, the browser downloads a language pack, and a turning
      wheel shows how far it is. The result disappears when you change the text.
    - **Open in Google Translate** opens the same text on Google's site in a new tab. That sends it
      to Google; nothing goes there until you click.
    - **Which browsers:** the button is for Chrome 138 or newer and Edge 148 or newer, on a
      computer. Elsewhere, and where the browser can't do the pair, only the link shows.
    - With a Renshuu key saved, **Look up** and Enter still search Renshuu for the text, as before.
      The translate button asks Renshuu nothing.
    - **Tests:** 7 in the browser, with a made-up translator: both directions, the download, a late
      result, failures, no translator, no key, and the link's address. **Not tried with a real
      browser translator or on Google's site.**
    - **Try by hand:** type a Japanese sentence in **Dictionary** and press **Translate to
      English** (the first time needs the internet, for the pack). Then try the link.
    - **For you to decide:** Google's own results inside the panel would need your own Google Cloud
      key and payment. Only English and Japanese for now. A selection longer than 60 characters
      is put in the box to translate, and Renshuu isn't asked about it.
  - **Your answer (25 December 2026):** Google's own results inside the panel: "Keep it as it is."
    Portuguese: "Keep Claude's choice", English only.

### <a id="n36"></a>N36. Text files, with your furigana extension

- N36. **Text files, with your furigana extension (M).** Added 24 December 2026, from you in chat:
  "Allow study buddy to load a .txt file with japanese for me to study and be able to use my furigana
  extension on the text, example attached". The example is a transcript: a time and a line, 360 times.
  - **Done when:** a Japanese .txt opens as a book, and furigana added by an extension shows in it.
  - ✅ **Built (24 December 2026, by Opus 5.6).** Add a .txt with **Add PDF, CBZ or text**, or drop it
    on the library. Its pages are real text, not a picture, so an extension can reach and change it.
    - Furigana goes in space kept between the lines, so no line moves and ink stays where it was. If
      it makes a page too long, that page's letters get a little smaller and nothing is cut off.
    - It opens in continuous scroll with **Read / Copy** on, so the whole text is there for an
      extension at once. What it added stays while you scroll, zoom, turn pages or draw. Closing the
      book drops it.
    - Times such as `[00:01:35]` have their own column. They and the furigana are left out of what
      you copy, look up or translate.
    - Ink, notes, answers, bookmarks, homework, study time and the backup work as in other books. An
      exported PNG shows the furigana.
    - UTF-8, UTF-16 and Shift JIS files are read. Others, and empty ones, say why they weren't added.
    - **Also fixed:** scrolling within the first moments of continuous scroll could leave the page
      number, and your saved place, on the page before.
    - **The numbers:** your example is 19 pages, with all 360 lines.
    - **Tests:** 10 for text files, with a stand-in for the extension that turns kanji into furigana,
      and 1 for the scrolling fix. **Not tried with a real furigana extension.**
    - **Try by hand:** open your transcript and turn your extension on.
    - **For you to decide:** whether a text should open this way, and which extension you use.

### <a id="n37"></a>N37. Homework history

- N37. **Homework history (M).** Added 26 December 2026, from your answer to N33's question:
  "Make a homework history tab".
  - Finished homework is kept with the day it was finished and how long it took, also after
    **Clear done pages**.
  - **Done when:** a finished page is in the history after it is cleared, a reload and a restore.
  - ✅ **Built (26 December 2026, by Sonnet 5.6).** **Homework** now has two tabs: **To do**, which is
    what you had, and **History**. History lists every book's finished pages, newest first, with the
    day, the book, the page and the time it took, and a total at the top.
    - A page is in the history as soon as you tick it, and unticking takes it out. **Clear done
      pages** and the X on a ticked page take it off the list but keep it in the history. Removing an
      unfinished page keeps nothing.
    - Pages you ticked before this show **date not known**. Pages you had already cleared are gone.
    - The history belongs to its book: removing the book removes it, as it does its notes. Resetting
      the progress keeps it.
    - It is part of the backup. A restore joins what is here with what the backup has, listing the
      same finish once with the longer of its times, so a restore never takes a finish away.
      If you untick a page, tick it again and then restore a backup made before that, History
      lists the page twice, once for each time it was ticked.
    - **Tests:** five in a new file (ticking, removing, clearing and reloading; saving your place in
      the reader; the keyboard between the tabs; restores over newer data, from an older backup, into
      an empty library and from a damaged one; the backup checks) and three for the rules.
    - **Try by hand:** tick a homework page, press **Clear done pages**, then open **History**.
    - **For you to decide:** whether you want to delete single entries from the history. There is no
      way to yet, short of removing the book.

## E. Lower priority for now

### <a id="n11"></a>N11. Zoom and reading mode on phones and small tablets

- N11. **Zoom and reading mode on phones and small tablets (S).** Added 21 December
  2026. **Seen:** at phone width the zoom, reading mode and PNG buttons are hidden, and the page
  also forbids pinch zoom, so there is no way to zoom.
  - **Done when:** all three can be reached at 375 pixels wide, and a page can be enlarged.
  - **Your answer (21 December 2026):** "Only on computer, but it would be useful to have it as a
    phone app".
  - ✅ **Built (21 December 2026, by Opus 5.6).** Zoom, reading mode and PNG are there at every
    width, on a second or third row when it is narrow, and two fingers can enlarge the page.
    - **Tests:** every button can be reached at 375 pixels wide, nothing sticks out, and zoom
      enlarges the page. Not tried on a real phone.

### <a id="n26"></a>N26. StudyBuddy as a phone app

- N26. **StudyBuddy as a phone app (L).** Added 21 December 2026, from the same answer.
  After N11. A phone would have its own library, and the app would have to be put online or
  packaged for a store, so it starts with a short study and your choice between them.
  - **Studied (21 December 2026):** [the choices](phone-app.md). **You answered:** "Installable
    web app".
  - ✅ **Built (21 December 2026, by Opus 5.6).** A built copy can be added to a phone's Home screen,
    opens without a connection, and offers new versions with an **Update** button. It isn't online
    yet: that is your choice of host.
    - The library shows how to add it, once, on a phone or tablet; it stays in the **⋮** menu.
    - An update fetches only the files that changed. One that isn't complete changes nothing.
    - On a phone Geovanna waits as a small round picture beside the timer, off the page.
    - `npm run dev` does none of this, so the library on the PC works as before.
    - **Tests:** the built app reads a book with its host stopped, an incomplete and a complete
      update with a note not saved yet, the tip on iPhone and Android, and Geovanna's place.
    - **Not tried:** a real phone, saving a backup or a PNG from the Home screen app, and Renshuu from
      another address.
    - **Known gap:** without a connection the text uses the phone's own fonts, because Google's
      aren't kept.
    - **For you to decide:** where it is hosted ([the steps](phone-app.md)).
